// The way in to drafting, apart from research. A rep's request for drafts, or their feedback on one, is
// posted here for an account that is already researched, and the saved drafts are read back from here.
// The account page posts here from “Draft outreach” under its recommendation, for the person it
// recommends, and from “Draft outreach” on one signal, for that signal and the person its draft is to.
// Neither carries a note or feedback (apps/web/lib/outreach.ts).
//
// It starts no research run and spends no provider credit: the turn it starts reads the saved records.
// It takes the same callers as the research routes, this project's own server code or the machine itself
// on a local dev server, because the turn runs a model.
//
// Each request is recorded before its turn starts, with which of the two it is, and closed when the turn
// ends (openRequest and closeRequests in lib/outreach.ts). Which it is comes from the field the caller
// used: `feedback` is feedback, and `note` asks something of this one draft. No model decides that, and
// a note is never kept as feedback. The record is also how a caller tells a turn that ended without a
// new version from one still at work.
//
// A post that names a person and adds nothing can arrive from two callers at once. It is claimed in one
// write (claimDraftRequest): the first opens the request and starts the turn, and the others are answered
// `joined: true` with the same request id, start no turn and close nothing.
//
// Research and drafts in one request is the research route's `outreach: true` (agent/channels/research.ts).
//
// One more thing reaches this session, from the server's own code and never from a request: a rep's own
// edit of an email, made in Slack and already saved as a version (lib/outreach-edit.ts). Its turn brings
// that version through Prose and the review, as this session does for every version, and when the turn
// ends the edit is settled from the record and the rep's review in Slack is redrawn (settleRevisions).
//
// Two more routes serve the account pages' review of a saved draft, and they start no turn and run no
// model. `/eve/v1/outreach/rep` makes a browser a rep's and says whose it is (lib/rep-session.ts).
// `/eve/v1/outreach/review` says how a rep's ask stands, makes the review and takes the rep's press on it
// (lib/web-review.ts). Both take the same callers as every route here: this project's own server code.
// That proves the request came through the web app and nothing about who is at the page, so each names a
// session and the rep is read from this server's own record of it. No request names a rep, and a request
// with no session, or one that has ended, reviews and sends nothing.
import { defineChannel, GET, POST } from 'eve/channels';
import { localDev, routeAuth, vercelOidc } from 'eve/channels/auth';
import { failure, reply } from 'eve/events';
import { domainOfAddress, normalizeDomain, sessionAddress } from '../../lib/domain.ts';
import { modelChoice } from '../../lib/model.ts';
import { claimDraftRequest, closeRequests, openRequest, outreachReadback, type OutreachRequest, type RequestEnd } from '../../lib/outreach.ts';
import { outreachRequest } from '../../lib/outreach-tools.ts';
import { proseStatus } from '../../lib/prose.ts';
import { endSession, linkStands, redeemLink, sessionRep } from '../../lib/rep-session.ts';
import { recommendationKey, savedOutreach, standingOutreach, standingSignalDraft } from '../../lib/signals.ts';
import { botCall } from '../../lib/slack-api.ts';
import { settleRevisions } from '../../lib/slack-outreach.ts';
import { readAccount } from '../../lib/store.ts';
import { actOnWebReview, prepareWebReview, reviewStatus } from '../../lib/web-review.ts';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const authenticate = (request: Request) => routeAuth(request, [vercelOidc(), localDev()]);
const said = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
// Said to a page whose browser is no rep's, or no longer is. The page says how to link it.
const NOT_LINKED = 'This browser is not linked to you, or its link has ended. In Slack, send the app “connect web” and open the link it shows you.';
const NO_LINK = 'That link has been used or has expired. In Slack, send the app “connect web” for a new one.';

// What a session remembers between the message that carries a request and the turn that answers it: the
// ids of the requests it was sent. A second request can join a turn that is still running, so it is a
// list, and the turn's end closes every one that is still open.
type SessionState = { requests: string[] };
const HELD = 12;
const accountOf = (ctx: { channel: { continuation?: { token: string } } }) => domainOfAddress(ctx.channel.continuation?.token);
const askedOf = (ctx: { channel: { state?: Partial<SessionState> } }) => (ctx.channel.state?.requests ?? []).filter((id) => typeof id === 'string' && id);
// The agent's closing reply. When a turn saved no draft, this is where it says why.
const replyOf = (view: Parameters<typeof reply>[0], turnId: string) =>
  reply(view, turnId)
    .map((part) => (typeof (part as { value?: unknown }).value === 'string' ? (part as { value: string }).value : ''))
    .join('')
    .trim()
    .slice(0, 2000) || undefined;

// What another channel names to reach an account's drafting session: the account, and the request its
// message is for.
type DraftingTarget = { domain: string; requestId: string };
// Closes the requests a turn was answering, and settles a rep's own edit that one of them was the
// review of. The edit is read from the record and never from the turn's reply, and a failure to redraw
// it in Slack changes nothing about how the request ended.
async function close(domain: string, ids: string[], end: RequestEnd) {
  const closed: OutreachRequest[] = await closeRequests(domain, ids, end);
  if (closed.some((request) => request.kind === 'revision')) await settleRevisions(botCall(), closed).catch((error) => console.error('A rep’s edit was not settled: ' + String((error as Error)?.message ?? error).slice(0, 200)));
}

export default defineChannel<SessionState, { state: SessionState }, DraftingTarget>({
  state: { requests: [] },
  // Hands the session's saved state to the hook below and to the event handlers.
  context: (state) => ({ state }),
  // Every outreach message carries the id of the request it is for, and the session keeps it until a
  // turn ends.
  deliver(payload, channel) {
    const held = channel.state.requests ?? [];
    const asked = (payload.state?.requests ?? []).filter((id) => typeof id === 'string' && id && !held.includes(id));
    if (asked.length) channel.state.requests = [...held, ...asked].slice(-HELD);
  },
  routes: [
    // The drafts, the feedback and the requests saved for an account. Reads the records and nothing else.
    GET('/eve/v1/outreach', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const result = normalizeDomain(new URL(request.url).searchParams.get('domain'));
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      // Whether Prose is set up, which every draft goes through before it has copy to show: the name of
      // a setting only, never a credential. Each draft says for itself where it stands, in `processing`,
      // and holds `copy` only when a rep may be shown it.
      return json({ ok: true, polish: proseStatus().via, ...(await outreachReadback(result.domain)) });
    }),
    POST('/eve/v1/outreach', async (request, { from }) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const body = (await request.json().catch(() => null)) as { domain?: unknown; person?: unknown; recommendationKey?: unknown; finding?: unknown; findingKey?: unknown; note?: unknown; feedback?: unknown } | null;
      const result = normalizeDomain(body?.domain);
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      const domain = result.domain;
      if (modelChoice().mode === 'scripted') return json({ ok: false, domain, error: 'Drafting needs a model, and this server runs the scripted pass (RESEARCH_MODEL).' }, 503);
      const account = await readAccount(domain);
      if (account?.identity.status !== 'resolved')
        return json({ ok: false, domain, error: `No research is saved for ${domain}. Research it first, or post { "domain": "${domain}", "outreach": true } to /eve/v1/research for research and drafts together.` }, 409);
      const person = said(body?.person, 80);
      if (person && !account.people[person]?.publishedAt) return json({ ok: false, domain, error: `“${person}” is not a published person at ${domain}.` }, 400);
      const note = said(body?.note, 400);
      const feedback = said(body?.feedback, 400);
      // The field the caller used decides which this is. A note is never feedback, whatever it says.
      const kind = feedback ? 'feedback' : 'draft';
      // A named person and nothing else is the same request whoever posts it, and two callers can post it
      // at once. It is claimed in one write of the record: the caller who finds one already being
      // answered is handed that request to wait on, and no second turn is started for it. A note or
      // feedback is the caller's own words and always opens a request of its own.
      //
      // A draft asked for from one signal names the finding. It is that signal's draft, to the person
      // named, and is scoped by the signal's own key (standingSignalDraft in lib/signals.ts): the finding
      // as the account publishes it now, and the person. A page that read an earlier wording of the
      // finding sends the key it worked out, and is told to reload when the record has moved on. Such a
      // request is never answered from the person's recommendation, and never joins a request for it.
      const finding = said(body?.finding, 160);
      if (finding && !person) return json({ ok: false, domain, error: 'A draft from one signal names the person it is to.' }, 400);
      if (finding && body?.recommendationKey !== undefined) return json({ ok: false, domain, error: 'A draft is asked for from a recommendation or from one signal, not both.' }, 400);
      const signal = finding ? standingSignalDraft(account, finding, person) : undefined;
      if (finding && (!signal || (body?.findingKey !== undefined && body.findingKey !== signal.key)))
        return json({ ok: false, domain, error: 'The signal changed or was withdrawn. Reload the account.' }, 409);
      const rec = person && !signal ? savedOutreach(account, person) : undefined;
      const key = signal?.key ?? (rec && (body?.recommendationKey !== undefined || (!note && !feedback)) ? recommendationKey(rec) : undefined);
      const version = key && !signal ? standingOutreach(account, Date.now(), person)?.version : undefined;
      if (!signal && ((body?.recommendationKey !== undefined && body.recommendationKey !== key) || (key && !version)))
        return json({ ok: false, domain, error: 'The recommendation changed or was withdrawn. Reload the account.' }, 409);
      const claim = person && !note && !feedback ? await claimDraftRequest(domain, person, Date.now(), key) : undefined;
      if (claim?.joined) return json({ ok: true, domain, kind, request: claim.request.id, joined: true, read: '/eve/v1/outreach?domain=' + domain }, 202);
      const message = outreachRequest(domain, { recommendationVersion: version, person: person || undefined, note: note || undefined, feedback: feedback || undefined, ...(signal ? { finding: signal.finding.id, findingVersion: signal.version } : {}) });
      // Recorded before the turn can start, so the first tool call of that turn already finds it.
      const asked = claim?.request ?? (await openRequest(domain, { kind, recommendationKey: key, person: person || undefined, words: feedback || note || undefined }));
      try {
        // One drafting session an account on this release, so feedback reaches the session that drafted.
        const delivery = await from(sessionAddress(domain)).send(message, { auth: null, state: { requests: [asked.id] } });
        // `request` is what to look for in the readback: it stays `open` until the turn has ended.
        return json({ ok: true, domain, kind, request: asked.id, sessionId: delivery.sessionId, read: '/eve/v1/outreach?domain=' + domain }, 202);
      } catch (error) {
        const detail = 'The agent session could not start: ' + String((error as Error)?.message ?? error).slice(0, 300);
        await closeRequests(domain, [asked.id], { outcome: 'failed', error: detail });
        return json({ ok: false, domain, error: detail }, 502);
      }
    }),
    // Whose browser this is. `check` says whether a link's code would still be taken and takes nothing.
    // `redeem` takes it, once, and answers with the session the browser keeps. `who` says whether a
    // session still stands, and `end` unlinks the browser. The session is the only thing that names a
    // rep to this server from the web, so it is posted in the body and never put in an address.
    POST('/eve/v1/outreach/rep', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const body = (await request.json().catch(() => null)) as { step?: unknown; code?: unknown; session?: unknown } | null;
      if (body?.step === 'check') return json({ ok: true, stands: await linkStands(body.code) });
      if (body?.step === 'redeem') {
        const opened = await redeemLink(body.code);
        return opened ? json({ ok: true, session: opened.token, expiresAt: opened.expiresAt }) : json({ ok: false, error: NO_LINK }, 410);
      }
      if (body?.step === 'who') return json({ ok: true, linked: Boolean(await sessionRep(body.session)) });
      if (body?.step === 'end') return json({ ok: true, ended: await endSession(body.session) });
      return json({ ok: false, error: 'bad_request' }, 400);
    }),
    // The review on an account page, for the rep the session is. `status` says whether that rep asked for
    // drafts with research of this account and whether the run has closed. `prepare` makes the review,
    // and `act` is their press on it. `prepare` reads the rep's own mailbox or LinkedIn account for who it
    // would go from. Only `act` can write to a provider, and only what that review showed.
    POST('/eve/v1/outreach/review', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const body = (await request.json().catch(() => null)) as { step?: unknown; domain?: unknown; session?: unknown; channel?: unknown; person?: unknown; fresh?: unknown; offer?: unknown; act?: unknown; click?: unknown } | null;
      const rep = await sessionRep(body?.session);
      if (!rep) return json({ ok: false, error: NOT_LINKED }, 401);
      if (body?.step === 'act') return json({ ok: true, ...(await actOnWebReview(rep, { offer: body.offer, act: body.act, click: body.click })) });
      const result = normalizeDomain(body?.domain);
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      if (body?.step === 'status') return json({ ok: true, ...(await reviewStatus(result.domain, rep)) });
      if (body?.step === 'prepare') {
        const channel = body.channel === 'email' || body.channel === 'linkedin' ? body.channel : undefined;
        const review = await prepareWebReview(result.domain, rep, { channel, person: said(body.person, 80) || undefined, fresh: body.fresh === true });
        return json(review.ok ? { ok: true, offer: review.offer } : { ok: false, channel: review.channel, reason: review.reason, error: review.why, ...(review.signIn ? { signIn: review.signIn } : {}) }, review.ok ? 200 : 409);
      }
      return json({ ok: false, error: 'bad_request' }, 400);
    }),
  ],
  // The Slack channel's way in, for a rep's own edit. It reaches this hook only from the server's own
  // code (`to(outreach, target)`), after the edit was saved and its request recorded, so here too the
  // request is on record before its turn can start. The address is the account's drafting session on
  // this release, and the message carries its request's id as the route's own send does. No request from
  // outside arrives here.
  async receive({ message, target, ...send }, { from }) {
    const account = normalizeDomain(target.domain);
    if (!account.ok || account.domain !== target.domain || !/^request-\d+$/.test(target.requestId)) throw new Error('An outreach message needs the account’s normalized domain and the id of its request.');
    return from(sessionAddress(account.domain)).send(message, { ...send, state: { requests: [target.requestId] } });
  },
  events: {
    // A caller reads how a request ended from the record, so every way a turn can end is written there.
    // Closing the request is the whole of it: nothing is drafted, kept or retried because a turn ended.
    async 'turn.settled'(event, ctx) {
      const domain = accountOf(ctx);
      const asked = askedOf(ctx);
      if (!domain || !asked.length) return;
      const { turnId, outcome } = event.data as { turnId: string; outcome: string };
      const error = failure(ctx.view, turnId);
      if (outcome === 'completed') await close(domain, asked, { outcome: 'completed', reply: replyOf(ctx.view, turnId) });
      else if (error || outcome === 'failed') await close(domain, asked, { outcome: 'failed', error: [error?.message ?? 'The turn failed.', error?.hint].filter(Boolean).join(' ') });
      else await close(domain, asked, { outcome: 'cancelled' });
    },
    async 'session.ended'(event, ctx) {
      const domain = accountOf(ctx);
      const data = event.data as { outcome?: string; error?: { message?: string; hint?: string } };
      if (domain && data.outcome === 'failed') await close(domain, askedOf(ctx), { outcome: 'failed', error: [data.error?.message ?? 'The session failed.', data.error?.hint].filter(Boolean).join(' ') });
    },
  },
});
