// The send review on an account researched from a domain. Server only: the route under an account imports
// this, client components never do.
//
// A rep who asked for research and outreach drafts together, with the entry page's “Research and draft”,
// is shown the review of the draft on the account's page when it is ready: who it goes to, which of their
// own accounts it goes from, the channel and the exact copy. Their press there sends it. A rep can also
// open the review by hand from “Draft outreach”.
//
// Nothing is decided here. The agent makes the review from its saved records and holds every press to the
// rep it was made for, to the records as they stand, and to writing once (apps/agent/lib/web-review.ts and
// lib/outreach-delivery.ts). This side carries three things between the page and the agent:
//   - the browser's session, from a cookie no script can read. It is what says which rep is at the page.
//     The agent reads the rep from its own record of the session (apps/agent/lib/rep-session.ts), so this
//     app never names a rep, and the deployment's shared password, which every reviewer has, approves
//     nothing: a browser with no session of its own is told how to link one and can send nothing;
//   - the account, from the page's own address;
//   - what the rep pressed, with the id the page made for that press.
// A request from another site is refused, as for a draft (fromAnotherSite in lib/outreach.ts). A read-only
// copy has no agent, and reviews nothing.
import { agentProblem, askAgent, hosted, normalizeDomain } from './live.ts';
import { fromAnotherSite } from './outreach.ts';
import { LINK_FIRST, REP_COOKIE, SESSION_SHAPE } from './review-copy.ts';

export const REVIEW_READ_ONLY = 'This copy is read-only, so nothing is sent from here.';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// The session this browser holds, or null. It is read from the request's own cookie and from nowhere a
// page script or another site could set a value: not the address, not the body, not a header.
export function sessionOf(request: Request): string | null {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === REP_COOKIE) {
      const value = part.slice(at + 1).trim();
      return SESSION_SHAPE.test(value) ? value : null;
    }
  }
  return null;
}
// The account an address names, as the agent stores it, or null.
function named(domain: string): string | null {
  try {
    const decoded = decodeURIComponent(domain);
    return normalizeDomain(decoded) === decoded ? decoded : null;
  } catch {
    return null;
  }
}

export type ReviewDeps = { ask?: typeof askAgent };
const REVIEW = '/eve/v1/outreach/review';

// GET <account>/review: whether this browser is a rep's, and whether that rep asked for drafts with the
// research of this account and they are ready. `ready` is the page's cue to open the review unasked. It
// says nothing of the draft, and a browser with no session is answered without the agent being asked.
export async function readReview(request: Request, account: string, deps: ReviewDeps = {}): Promise<Response> {
  const domain = named(account);
  if (!domain) return reply({ error: 'not_found' }, 404);
  const session = sessionOf(request);
  if (!session || hosted()) return reply({ linked: false, pending: false, ready: false });
  const answer = await (deps.ask ?? askAgent)(REVIEW, { method: 'POST', body: { step: 'status', domain, session }, timeoutMs: 10_000 });
  if (answer?.status === 401) return reply({ linked: false, pending: false, ready: false });
  if (!answer || answer.status >= 300 || !answer.body?.ok) return reply({ error: agentProblem(answer) }, 502);
  return reply({ linked: true, pending: answer.body.pending === true, ready: answer.body.ready === true });
}

const CHANNELS = ['email', 'linkedin'];
const said = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
// POST <account>/review: `prepare` asks the agent for the review, and `act` is the rep's press on one.
// The answer is the agent's, passed on: the review as it stands, or its own sentence on why there is none.
export async function postReview(request: Request, account: string, deps: ReviewDeps = {}): Promise<Response> {
  if (fromAnotherSite(request)) return reply({ error: 'forbidden' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > 2048) return reply({ error: 'bad_request' }, 400);
  const domain = named(account);
  if (!domain) return reply({ error: 'not_found' }, 404);
  if (hosted()) return reply({ error: REVIEW_READ_ONLY }, 409);
  const session = sessionOf(request);
  if (!session) return reply({ error: LINK_FIRST, linked: false }, 401);
  const body = (await request.json().catch(() => null)) as { step?: unknown; channel?: unknown; person?: unknown; fresh?: unknown; offer?: unknown; act?: unknown; click?: unknown } | null;
  const ask = deps.ask ?? askAgent;
  if (body?.step === 'prepare') {
    const channel = CHANNELS.includes(body.channel as string) ? (body.channel as string) : undefined;
    const person = said(body.person, 80);
    const answer = await ask(REVIEW, { method: 'POST', body: { step: 'prepare', domain, session, ...(channel ? { channel } : {}), ...(person ? { person } : {}), ...(body.fresh === true ? { fresh: true } : {}) }, timeoutMs: 25_000 });
    if (answer?.status === 401) return reply({ error: LINK_FIRST, linked: false }, 401);
    if (answer?.status === 200 && answer.body?.ok && answer.body.offer) return reply({ ok: true, offer: answer.body.offer });
    // The agent's own sentence on why no review was made, with the rep's Gmail sign-in link when that is it.
    if (answer?.status === 409 && typeof answer.body?.error === 'string')
      return reply({ error: answer.body.error, ...(typeof answer.body.reason === 'string' ? { reason: answer.body.reason } : {}), ...(CHANNELS.includes(answer.body.channel) ? { channel: answer.body.channel } : {}), ...(signIn(answer.body.signIn) ? { signIn: answer.body.signIn } : {}) }, 409);
    return reply({ error: agentProblem(answer) }, 502);
  }
  if (body?.step === 'act') {
    const press = { offer: said(body.offer, 40), act: said(body.act, 20), click: said(body.click, 64) };
    if (!press.offer || !press.act || !press.click) return reply({ error: 'bad_request' }, 400);
    // A send waits for the provider's answer, so this waits longer than a read.
    const answer = await ask(REVIEW, { method: 'POST', body: { step: 'act', session, ...press }, timeoutMs: 50_000 });
    if (answer?.status === 401) return reply({ error: LINK_FIRST, linked: false }, 401);
    if (!answer || answer.status >= 300 || !answer.body?.ok || typeof answer.body.kind !== 'string') return reply({ error: agentProblem(answer) }, 502);
    const { kind, offer, why } = answer.body;
    return reply({ ok: true, kind, ...(offer ? { offer } : {}), ...(typeof why === 'string' ? { why } : {}), ...(signIn(answer.body.signIn) ? { signIn: answer.body.signIn } : {}) });
  }
  return reply({ error: 'bad_request' }, 400);
}
// A sign-in link is shown as a link only when it is one a browser should open.
const signIn = (value: unknown): value is string => typeof value === 'string' && /^https:\/\//.test(value);
