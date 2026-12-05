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
import { deeplineStatus, playStatus } from '../../lib/deepline.ts';
import { domainOfAddress, normalizeDomain, sessionAddress } from '../../lib/domain.ts';
import { modelChoice } from '../../lib/model.ts';
// Who asked for drafts with a run, kept so their account page can open the review when it has closed
// (lib/outreach-intent.ts), and the browser session that says who that is (lib/rep-session.ts).
import { recordIntent } from '../../lib/outreach-intent.ts';
import { peopleLimit } from '../../lib/people.ts';
// A re-evaluation records the recommended outreach again from the saved record. It is no research run:
// lib/reevaluate.ts says what bounds it.
import { rankingOf, reevaluationKey, settleReevaluation, startReevaluation } from '../../lib/reevaluate.ts';
import { contactAllowance, orgChartSource, photoPassMode, settleRun } from '../../lib/research.ts';
// Admission, the daily limit and the wording of the request live in lib/research-start.ts, because the
// Slack channel starts runs too and must start them the same way.
import { dailyRuns, notReady, researchKey, startResearch } from '../../lib/research-start.ts';
import { sessionRep } from '../../lib/rep-session.ts';
import { githubAllowance, githubStatus, sourceAllowance } from '../../lib/signals.ts';
import { storeKind } from '../../lib/store.ts';
import { theOrgStatus } from '../../lib/theorg.ts';
import { orgChartLimit } from '../../lib/zoominfo.ts';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
// The account a session is for, read from its address: the domain, or the domain and the deployment.
const accountOf = (ctx: { channel: { continuation?: { token: string } } }) => domainOfAddress(ctx.channel.continuation?.token);
// What a session remembers between the message that starts a run and the turn that ends it: which run it is doing.
type SessionState = { runId: string };
const runOf = (ctx: { channel: { state?: Partial<SessionState> }; session: { id: string } }) => ({ runId: ctx.channel.state?.runId || undefined, sessionId: ctx.session.id });
const number = (name: string) => (process.env[name] === undefined || process.env[name] === '' ? null : Number(process.env[name]));
const authenticate = (request: Request) => routeAuth(request, [vercelOidc(), localDev()]);

// The agent's closing reply, kept with the run as its summary.
const replyOf = (view: Parameters<typeof reply>[0], turnId: string) =>
  reply(view, turnId)
    .map((part) => (typeof (part as { value?: unknown }).value === 'string' ? (part as { value: string }).value : ''))
    .join('')
    .trim()
    .slice(0, 2000) || undefined;

// What another channel names to reach an account's session: the account, and the run its message starts.
type AccountTarget = { domain: string; runId: string };

export default defineChannel<SessionState, { state: SessionState }, AccountTarget>({
  state: { runId: '' },
  // Hands the session's saved state to the hook below and to the event handlers.
  context: (state) => ({ state }),
  // What a tool of the session's turn can read of that state, as `ctx.channel.metadata`: the id of the run
  // or re-evaluation the turn was started for, and nothing else. recommend_outreach reads it, and so does
  // recommend_outreach_options for the others kept beside it, so which of the two a recommendation is
  // recorded for is the id this channel was sent, never one a model gives.
  metadata: (state) => (state.runId ? { runId: state.runId } : {}),
  // Every research message carries the id of the run it starts. The session keeps the latest one, so the
  // turn that follows settles that run and no other.
  deliver(payload, channel) {
    const runId = payload.state?.runId;
    if (typeof runId === 'string' && runId) channel.state.runId = runId;
  },
  // The Slack channel's way in. A rep who confirms an account in Slack starts the run this route would
  // start, in the session the route would use: the address is the account on this release, and the
  // message carries its run's id as the route's own send does. It reaches this hook only from the
  // server's own code (`to(research, target)`), after lib/research-start.ts admitted the run. No request
  // from outside arrives here.
  async receive({ message, target, ...send }, { from }) {
    const account = normalizeDomain(target.domain);
    if (!account.ok || account.domain !== target.domain || !target.runId) throw new Error('A research message needs the account’s normalized domain and the id of its run.');
    return from(sessionAddress(account.domain)).send(message, { ...send, state: { runId: target.runId } });
  },
  routes: [
    // Tells the web app which kind of research this server will run. Names and numbers only, never a credential.
    GET('/eve/v1/research', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      // With `?domain=`, the readback of one saved account: which finding leads and who is first, with the
      // comparison that was recorded and what each place a rep reads would show today. It reads the saved
      // record, asks no provider and changes nothing. Names, ids and titles, never a contact detail.
      const asked = new URL(request.url).searchParams.get('domain');
      if (asked !== null) {
        const named = normalizeDomain(asked);
        if (!named.ok) return json({ ok: false, error: named.error }, 400);
        const ranking = await rankingOf(named.domain);
        return ranking ? json({ ok: true, ...ranking }) : json({ ok: false, domain: named.domain, error: `No account is saved for ${named.domain}.` }, 404);
      }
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
      const body = (await request.json().catch(() => null)) as { domain?: unknown; outreach?: unknown; reevaluate?: unknown; session?: unknown } | null;
      const result = normalizeDomain(body?.domain);
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      const domain = result.domain;
      // `"reevaluate": true` asks for the recommended outreach of a saved account to be recorded again from
      // its saved record, and for nothing else: no run is admitted and nothing is looked up. The word has
      // to be exactly `true`. Anything else under that name is refused here, so a request that meant a
      // re-evaluation can never fall through and start research, which spends.
      if (body && 'reevaluate' in body) {
        if (body.reevaluate !== true || body.outreach !== undefined) return json({ ok: false, domain, error: 'A re-evaluation is asked for with {"domain", "reevaluate": true} and nothing else. Nothing was started.' }, 400);
        const asked = await startReevaluation(domain, (message, id) => from(sessionAddress(domain)).send(message, { auth: null, idempotencyKey: reevaluationKey(id), state: { runId: id } }));
        if (!asked.ok) return json({ ok: false, domain, error: asked.error }, asked.status);
        if (!asked.started) return json({ ok: true, domain, reevaluation: asked.id, started: false });
        return json({ ok: true, domain, reevaluation: asked.id, started: true, sessionId: asked.sessionId, model: asked.model }, 202);
      }
      // The entry page's “Research and draft outreach” posts the browser's session with the request: it
      // says which rep asked, so that rep's page opens the review when the run has closed. The rep is read
      // from this server's own record of the session and never from the request. A session that does not
      // stand starts nothing, so a rep is never left waiting for a review that cannot be made for them.
      // A caller with no session, such as one that posts `outreach: true` by hand, is owed no review.
      const rep = body?.session === undefined ? null : await sessionRep(body.session);
      if (body?.session !== undefined && !rep)
        return json({ ok: false, domain, error: 'This browser is not linked to you, or its link has ended. Nothing was started. In Slack, send the app “connect web” and open the link it shows you.' }, 401);
      // Readiness, the daily limit and admission under the account's lock are startResearch's. Drafts
      // follow research only when this request says the rep asked for both: the entry page's combined
      // button does, and a refresh from an account page never does.
      // The run's id makes a retried request the same message, never a second turn.
      // The address is the account on this release, so the run happens on the code and settings that admitted it.
      const started = await startResearch(domain, (message, run) => from(sessionAddress(domain)).send(message, { auth: null, idempotencyKey: researchKey(run), state: { runId: run.id } }), { outreach: body?.outreach === true });
      if (!started.ok) return json({ ok: false, domain, error: started.error }, started.status);
      if (!started.started) return json({ ok: true, domain, started: false, sessionId: started.run.sessionId });
      // Kept only for a run this request started and that was asked for drafts. Failing to keep it loses
      // the automatic review and nothing else: the run is at work, and the answer says which.
      const review = rep && started.drafts ? await recordIntent(domain, { id: started.run.id, origin: 'web', rep, place: { channelId: 'web' } }).then(() => true, () => false) : false;
      return json({ ok: true, domain, started: true, sessionId: started.sessionId, mode: started.mode, model: started.model, ...(body?.outreach === true ? { outreach: started.drafts } : {}), ...(rep ? { review } : {}) }, 202);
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
      // A turn is for a research run or for a re-evaluation, and names which by the id its message carried.
      // Each of the two settles only its own: a run's id closes no re-evaluation, and a re-evaluation's id
      // closes no run, which it never opened.
      const failed = [error?.message ?? 'The turn failed.', error?.hint].filter(Boolean).join(' ');
      if (outcome === 'completed') {
        const summary = replyOf(ctx.view, turnId);
        await settleRun(domain, 'completed', { ...own, summary });
        await settleReevaluation(domain, own.runId, 'completed', { summary });
      } else if (error || outcome === 'failed') {
        await settleRun(domain, 'failed', { ...own, error: failed });
        await settleReevaluation(domain, own.runId, 'failed', { error: failed });
      } else {
        await settleRun(domain, 'cancelled', own);
        await settleReevaluation(domain, own.runId, 'cancelled');
      }
    },
    async 'session.ended'(event, ctx) {
      const domain = accountOf(ctx);
      const data = event.data as { outcome?: string; error?: { message?: string; hint?: string } };
      if (domain && data.outcome === 'failed') {
        const failed = [data.error?.message ?? 'The session failed.', data.error?.hint].filter(Boolean).join(' ');
        await settleRun(domain, 'failed', { ...runOf(ctx), error: failed });
        await settleReevaluation(domain, runOf(ctx).runId, 'failed', { error: failed });
      }
    },
  },
});
