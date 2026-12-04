// The web app's way in. One durable session per account domain: the first request starts it and a
// refresh continues it, so the agent keeps what it learned about the account.
//
// Starting research spends provider credits and model tokens, so the routes take no anonymous caller.
// On a deployed server the only accepted caller is this Vercel project's own server code, proved by the
// project's OIDC token: the web app's server action. A browser cannot mint that token, so nobody reaches
// these routes except through the page that sits behind the deployment's own protection. On a local dev
// server the caller is the machine itself.
import { defineChannel, GET, POST } from 'eve/channels';
import { localDev, routeAuth, vercelOidc } from 'eve/channels/auth';
import { failure, reply } from 'eve/events';
import { deeplineStatus, deployed, playStatus } from '../../lib/deepline.ts';
import { domainOfAddress, normalizeDomain, sessionAddress } from '../../lib/domain.ts';
import { modelChoice } from '../../lib/model.ts';
import { peopleLimit } from '../../lib/people.ts';
import { startDurablePhotoPass } from '../../lib/photo-pass-start.ts';
import { admitRun, completeContacts, completeOrgTree, contactAllowance, orgChartSource, photoPassMode, runsStartedSince, settleRun } from '../../lib/research.ts';
import { newRun, storeKind, updateAccount } from '../../lib/store.ts';
import { theOrgStatus } from '../../lib/theorg.ts';
import { orgChartLimit } from '../../lib/zoominfo.ts';

// An open run that has written nothing for this long is treated as stopped, so a refresh can replace it.
const STALE_MS = 15 * 60_000;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
// The account a session is for, read from its address: the domain, or the domain and the deployment.
const accountOf = (ctx: { channel: { continuation?: { token: string } } }) => domainOfAddress(ctx.channel.continuation?.token);
// What a session remembers between the message that starts a run and the turn that ends it: which run it is doing.
type SessionState = { runId: string };
const runOf = (ctx: { channel: { state?: Partial<SessionState> }; session: { id: string } }) => ({ runId: ctx.channel.state?.runId || undefined, sessionId: ctx.session.id });
const number = (name: string) => (process.env[name] === undefined || process.env[name] === '' ? null : Number(process.env[name]));
// Runs this server will start in a day, across every account. It bounds what a mistake or a leaked way in
// can spend. 0 turns starting research off.
const dailyRuns = () => {
  const value = number('RESEARCH_MAX_RUNS_PER_DAY');
  return value !== null && Number.isInteger(value) && value >= 0 ? value : 25;
};
const authenticate = (request: Request) => routeAuth(request, [vercelOidc(), localDev()]);

// The agent's closing reply, kept with the run as its summary.
const replyOf = (view: Parameters<typeof reply>[0], turnId: string) =>
  reply(view, turnId)
    .map((part) => (typeof (part as { value?: unknown }).value === 'string' ? (part as { value: string }).value : ''))
    .join('')
    .trim()
    .slice(0, 2000) || undefined;

// What this server needs before it can research anything, in words an operator can act on. Empty when ready.
function notReady() {
  const problems: string[] = [];
  const deepline = deeplineStatus();
  if (!deepline.ready) problems.push('Deepline: ' + deepline.via + '.');
  if (storeKind() === 'blob' && !process.env.BLOB_READ_WRITE_TOKEN) problems.push('Account store: BLOB_READ_WRITE_TOKEN is not set. Connect a private Vercel Blob store to the project.');
  if (deployed() && modelChoice().mode === 'scripted') problems.push('Model: RESEARCH_MODEL is “scripted”. A deployed server needs a model, such as anthropic/claude-opus-5.5 through AI Gateway.');
  return problems;
}
// After a run settles, the org chart photo pass carries on by itself. A failure to start it is recorded
// on the account and never fails the run that just finished.
async function continuePhotos(domain: string) {
  if (photoPassMode() !== 'durable') return;
  try {
    await startDurablePhotoPass(domain);
  } catch (error) {
    const detail = 'The photo pass could not start: ' + String((error as Error)?.message ?? error).slice(0, 200);
    await updateAccount(domain, (account) => {
      if (account.orgChart.status !== 'available') return false;
      account.orgChart.photos = { status: 'paused', updatedAt: new Date().toISOString(), error: detail };
    }).catch(() => undefined);
  }
}

export default defineChannel<SessionState, { state: SessionState }>({
  state: { runId: '' },
  // Hands the session's saved state to the hook below and to the event handlers.
  context: (state) => ({ state }),
  // Every research message carries the id of the run it starts. The session keeps the latest one, so the
  // turn that follows settles that run and no other.
  deliver(payload, channel) {
    const runId = payload.state?.runId;
    if (typeof runId === 'string' && runId) channel.state.runId = runId;
  },
  routes: [
    // Tells the web app which kind of research this server will run. Names and numbers only, never a credential.
    GET('/eve/v1/research', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const choice = modelChoice();
      const problems = notReady();
      const plays = playStatus();
      return json({
        ok: true,
        ready: problems.length === 0,
        problems,
        // Research still runs without these, and each lookup that needs one says so on the account page.
        warnings: plays.missing.length ? [`No saved Deepline play is named for ${plays.missing.join(', ')}. This server does not upload play code, so those lookups are skipped until the settings name the saved plays.`] : [],
        plays: plays.plays,
        mode: choice.mode,
        model: choice.label,
        store: storeKind(),
        // Research runs without The Org. An account then has no reporting tree, and its page says so.
        providers: { deepline: deeplineStatus().via, people: orgChartSource(), photoPass: photoPassMode(), reportingLines: theOrgStatus().via },
        limits: {
          runsPerDay: dailyRuns(),
          peopleMaxRows: peopleLimit(),
          orgChartMaxRows: orgChartLimit(),
          orgChartMaxRowsSet: number('ZOOMINFO_ORG_CHART_MAX_ROWS'),
          orgChart: orgChartSource() === 'off' ? 'off' : 'on',
          orgPhotoBatchesPerRun: number('ORG_PHOTO_BATCHES_PER_RUN'),
          orgPhotoGapLookups: number('ORG_PHOTO_GAP_LOOKUPS') ?? 200,
          photoLookups: number('RESEARCH_MAX_PHOTO_LOOKUPS') ?? 12,
          emailLookups: contactAllowance('email'),
          phoneLookups: contactAllowance('phone'),
        },
      });
    }),
    POST('/eve/v1/research', async (request, { from }) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const body = (await request.json().catch(() => null)) as { domain?: unknown } | null;
      const result = normalizeDomain(body?.domain);
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      const domain = result.domain;
      // Nothing is admitted, and no record is made, on a server that cannot finish the work.
      const problems = notReady();
      if (problems.length) return json({ ok: false, domain, error: 'This server is not set up to research yet. ' + problems.join(' ') }, 503);
      const allowed = dailyRuns();
      const recent = await runsStartedSince(Date.now() - 24 * 60 * 60_000);
      if (recent >= allowed)
        return json({ ok: false, domain, error: `This server starts at most ${allowed} research runs in 24 hours and has started ${recent}. Try again later, or raise RESEARCH_MAX_RUNS_PER_DAY.` }, 429);

      // Admission happens under the account's lock, so two requests at once start one run between them.
      const choice = modelChoice();
      const { admitted, run } = await admitRun(domain, (kind) => newRun(kind, choice.mode, choice.label), STALE_MS);
      if (!admitted) return json({ ok: true, domain, started: false, sessionId: run.sessionId });
      const message =
        run.kind === 'refresh'
          ? `Refresh the account at domain ${domain}. Keep what the account page already has, recheck the company, read the org chart again, and look for people who are still missing. Finish the pass even when nobody new is found: finishing looks up every contact detail an earlier run missed, failed on or never tried.`
          : `Research the account at domain ${domain}. This is the first pass for this account.`;
      try {
        // The run's id makes a retried request the same message, never a second turn.
        // The address is the account on this release, so the run happens on the code and settings that admitted it.
        const delivery = await from(sessionAddress(domain)).send(message, { auth: null, idempotencyKey: 'research:' + run.id, state: { runId: run.id } });
        await updateAccount(domain, (account) => {
          if (account.run.id !== run.id) return false;
          account.run.sessionId = delivery.sessionId;
        });
        return json({ ok: true, domain, started: true, sessionId: delivery.sessionId, mode: choice.mode, model: choice.label }, 202);
      } catch (error) {
        const detail = 'The agent session could not start: ' + String((error as Error)?.message ?? error).slice(0, 300);
        await settleRun(domain, 'failed', { error: detail, runId: run.id });
        return json({ ok: false, domain, error: detail }, 502);
      }
    }),
    // Carries on the org chart photo pass for a saved account without starting research: the page's way
    // to resume a pass that paused.
    POST('/eve/v1/research/photos', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const body = (await request.json().catch(() => null)) as { domain?: unknown } | null;
      const result = normalizeDomain(body?.domain);
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      if (photoPassMode() !== 'durable') return json({ ok: false, error: 'On this server the photo pass runs with research, or from “npm run photos”.' }, 409);
      const problems = notReady();
      if (problems.length) return json({ ok: false, error: problems.join(' ') }, 503);
      try {
        return json({ ok: true, domain: result.domain, ...(await startDurablePhotoPass(result.domain)) }, 202);
      } catch (error) {
        return json({ ok: false, domain: result.domain, error: 'The photo pass could not start: ' + String((error as Error)?.message ?? error).slice(0, 300) }, 502);
      }
    }),
  ],
  events: {
    // The page reads run status from the account record, so every way a turn can end is written there.
    async 'turn.settled'(event, ctx) {
      const domain = accountOf(ctx);
      if (!domain) return;
      const { turnId, outcome } = event.data as { turnId: string; outcome: string };
      const error = failure(ctx.view, turnId);
      // Only the run this turn was for. A session left on an earlier release can end its turn after a newer
      // release has started the account's next run, and that run is not this turn's to close.
      const own = runOf(ctx);
      // A pass that ended without recording its outcome has not looked up the contact details it left.
      // They are looked up here, for a limited time, so the buying group never depends on the model
      // remembering to finish. After a pass that did finish there is nothing left and this does nothing.
      // Only for this turn's own run: a turn that ends after a newer run has started looks nothing up.
      if (outcome === 'completed' && (own.runId || own.sessionId)) await completeContacts(domain, AbortSignal.timeout(120_000), own).catch(() => undefined);
      // The same for the reporting tree: a pass that never opened the org chart has not read it. One read,
      // for this turn's own run, and nothing when the pass already made it.
      if (outcome === 'completed' && (own.runId || own.sessionId)) await completeOrgTree(domain, AbortSignal.timeout(45_000), own).catch(() => undefined);
      if (outcome === 'completed') await settleRun(domain, 'completed', { ...own, summary: replyOf(ctx.view, turnId) });
      else if (error || outcome === 'failed') await settleRun(domain, 'failed', { ...own, error: [error?.message ?? 'The turn failed.', error?.hint].filter(Boolean).join(' ') });
      else await settleRun(domain, 'cancelled', own);
      await continuePhotos(domain);
    },
    async 'session.ended'(event, ctx) {
      const domain = accountOf(ctx);
      const data = event.data as { outcome?: string; error?: { message?: string; hint?: string } };
      if (domain && data.outcome === 'failed') await settleRun(domain, 'failed', { ...runOf(ctx), error: [data.error?.message ?? 'The session failed.', data.error?.hint].filter(Boolean).join(' ') });
    },
  },
});
