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
import { DRAFTS_AFTER_RESEARCH } from '../../lib/outreach-tools.ts';
import { peopleLimit } from '../../lib/people.ts';
import { admitRun, contactAllowance, orgChartSource, photoPassMode, runsStartedSince, settleRun } from '../../lib/research.ts';
import { githubAllowance, githubStatus, sourceAllowance } from '../../lib/signals.ts';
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
  if (deployed() && modelChoice().mode === 'scripted') problems.push('Model: RESEARCH_MODEL is “scripted”. A deployed server needs a model, such as openai/gpt-6.2-sol through AI Gateway.');
  return problems;
}
// What the agent is asked to do. The channel starts a turn and records how it ends, and that is all it
// does: every lookup in a run is one the agent asked for through a tool. So the message for a refresh
// says what a refresh is for and leaves the choosing to the agent, which reads where the account stands
// (review_account) before it spends anything. Nothing here retries a lookup on the agent's behalf.
const requestFor = (domain: string, kind: 'first' | 'refresh') =>
  kind === 'refresh'
    ? `Refresh the account at domain ${domain}. Keep what the account page already has. Start by reading where the account stands, which lists what an earlier run left unfinished: contact fields nobody looked up or that missed, a reporting tree not read, org chart rows still waiting for a photo. Then recheck the company, look for people who are still missing, have the public signals read again, and choose which of the unfinished lookups are worth making now. Nothing is retried unless you ask for it.`
    : `Research the account at domain ${domain}. This is the first pass for this account.`;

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
        // What every model call asks for beside the model. Null means the provider's own default.
        reasoning: choice.reasoning ?? null,
        serviceTier: choice.serviceTier ?? null,
        store: storeKind(),
        // Research runs without The Org. An account then has no reporting tree, and its page says so.
        // Signals research reads public pages through Eve's own fetch and searches through the model's
        // provider, so it needs no key. GitHub is asked unsigned unless a token is set.
        providers: { deepline: deeplineStatus().via, people: orgChartSource(), photoPass: photoPassMode(), reportingLines: theOrgStatus().via, github: githubStatus(), signals: { pageReadsPerRun: sourceAllowance(), githubRequestsPerRun: githubAllowance() } },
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
      const body = (await request.json().catch(() => null)) as { domain?: unknown; outreach?: unknown } | null;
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
      // Drafts are no part of research. They follow it only when this request says the rep asked for both,
      // which the account page never does. The scripted pass has no model to draft with.
      const drafts = body?.outreach === true && choice.mode === 'agent';
      const message = requestFor(domain, run.kind) + (drafts ? DRAFTS_AFTER_RESEARCH : '');
      try {
        // The run's id makes a retried request the same message, never a second turn.
        // The address is the account on this release, so the run happens on the code and settings that admitted it.
        const delivery = await from(sessionAddress(domain)).send(message, { auth: null, idempotencyKey: 'research:' + run.id, state: { runId: run.id } });
        await updateAccount(domain, (account) => {
          if (account.run.id !== run.id) return false;
          account.run.sessionId = delivery.sessionId;
        });
        return json({ ok: true, domain, started: true, sessionId: delivery.sessionId, mode: choice.mode, model: choice.label, ...(body?.outreach === true ? { outreach: drafts } : {}) }, 202);
      } catch (error) {
        const detail = 'The agent session could not start: ' + String((error as Error)?.message ?? error).slice(0, 300);
        await settleRun(domain, 'failed', { error: detail, runId: run.id });
        return json({ ok: false, domain, error: detail }, 502);
      }
    }),
    // There is no route that starts or carries on the org chart photo pass. One used to sit here as a
    // "resume", and it was not one: called for any saved account with rows waiting, it started a new pass
    // nobody in a run had asked for, with the server's whole budget and no run to count it on. Nothing in
    // the web app called it. A pass is now launched in one way only, by an agent calling
    // enrich_roster_photos inside an open run, within what that run has left. A pass that paused is taken
    // up the same way, by the next run that chooses to (review_account lists the rows still waiting).
  ],
  events: {
    // The page reads run status from the account record, so every way a turn can end is written there.
    //
    // Closing the run is the whole of it. This handler makes no lookup and starts no work: no contact
    // detail, no reporting tree and no photo pass is launched because a turn ended. Whatever the agent did
    // not ask for stays as it is, and closing the run marks a field nobody looked up as not looked up
    // (closeRun in lib/research.ts), which is what the page then shows. A refresh is how it is taken up.
    async 'turn.settled'(event, ctx) {
      const domain = accountOf(ctx);
      if (!domain) return;
      const { turnId, outcome } = event.data as { turnId: string; outcome: string };
      const error = failure(ctx.view, turnId);
      // Only the run this turn was for. A session left on an earlier release can end its turn after a newer
      // release has started the account's next run, and that run is not this turn's to close.
      const own = runOf(ctx);
      if (outcome === 'completed') await settleRun(domain, 'completed', { ...own, summary: replyOf(ctx.view, turnId) });
      else if (error || outcome === 'failed') await settleRun(domain, 'failed', { ...own, error: [error?.message ?? 'The turn failed.', error?.hint].filter(Boolean).join(' ') });
      else await settleRun(domain, 'cancelled', own);
    },
    async 'session.ended'(event, ctx) {
      const domain = accountOf(ctx);
      const data = event.data as { outcome?: string; error?: { message?: string; hint?: string } };
      if (domain && data.outcome === 'failed') await settleRun(domain, 'failed', { ...runOf(ctx), error: [data.error?.message ?? 'The session failed.', data.error?.hint].filter(Boolean).join(' ') });
    },
  },
});
