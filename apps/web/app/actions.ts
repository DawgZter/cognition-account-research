'use server';
// Starts or refreshes research for a domain by asking the research agent, then opens the account's page.
// The agent is a local server beside this app, or the agent service of the same Vercel project.
// A read-only copy has no agent: there the same form only opens research that is already saved.
//
// The entry form has a second button, “Research and draft”. It asks the agent for the same research with
// outreach drafts to follow (`outreach: true`), and hands it this browser's session, which says which rep
// asked. That rep's account page then opens the review of the draft when it is ready (lib/review.ts). A
// browser that is no rep's is told how to link one and starts nothing, so nobody waits for a review that
// could not be made for them. Research alone asks for no session, as before.
//
// The last two actions here make a browser a rep's and undo it. The link a rep is shown in Slack carries a
// code. The agent takes it once and answers with a session (apps/agent/lib/rep-session.ts), which is kept
// in a cookie no script can read.
import { refresh } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { agentProblem, askAgent, BUNDLED_NOTE, deployed, hosted, liveBase, normalizeDomain, openSaved, readLive } from '../lib/live.ts';
import { LINK_FIRST, REP_COOKIE, REP_MARK, REP_MAX_AGE, SESSION_SHAPE } from '../lib/review-copy.ts';

// `started` is set when a refresh was admitted from an account page: the time, so each start is a new value.
export type StartState = { error?: string; domain?: string; started?: number };

export async function startResearch(_previous: StartState, formData: FormData): Promise<StartState> {
  const typed = String(formData.get('domain') ?? '');
  // Decided on the server, so a read-only copy can never reach for an agent or a provider.
  if (hosted()) {
    const saved = await openSaved(typed);
    if ('error' in saved) return { error: saved.error, domain: typed };
    redirect(saved.href);
  }
  const domain = normalizeDomain(typed);
  if (!domain) return { error: 'Enter a company domain, such as vercel.com.', domain: typed };
  // The button that was pressed says whether drafts were asked for with the research. A refresh never is.
  const drafts = formData.get('outreach') === '1' && formData.get('intent') !== 'refresh';
  // A record that exists only in the bundled snapshot is opened, never researched over: a new run would
  // start an empty record in the live store and hide the saved one.
  const existing = await readLive(domain).catch(() => null);
  if (existing?.bundled) {
    if (formData.get('intent') === 'refresh' || drafts) return { error: BUNDLED_NOTE, domain: typed };
    redirect(liveBase(domain));
  }
  // Drafts are asked for by a rep, and the review they end in is made for that rep. Which rep this is
  // comes from the browser's own session and from nothing the form carries.
  const session = drafts ? (await cookies()).get(REP_COOKIE)?.value : undefined;
  if (drafts && (!session || !SESSION_SHAPE.test(session))) return { error: LINK_FIRST, domain: typed };
  // The agent admits the run and writes the account record before it answers, so the page exists by the
  // time the browser lands on it, and fills in from there.
  const reply = await askAgent('/eve/v1/research', { method: 'POST', body: drafts ? { domain, outreach: true, session } : { domain } });
  if (!reply || reply.status >= 300 || !reply.body?.ok) return { error: agentProblem(reply), domain: typed };
  // A run someone else already had open was not asked for drafts, so none will follow it. Said here, so
  // the rep is not left on its page waiting for a review.
  if (drafts && reply.body.started === false) return { error: `Research for ${domain} is already running, and it was started without drafts. Open its page and use “Draft outreach” when it has finished.`, domain: typed };
  // Refresh is pressed on the account's own page, on whichever tab is open. A redirect to the address the
  // browser is already at keeps the layout it has, with the old run in its header and no poller running.
  // So the page stays where it is and its whole route, layout included, is rendered again from the record
  // the agent has just written the new run to.
  if (formData.get('intent') === 'refresh') {
    refresh();
    return { started: Date.now(), domain };
  }
  redirect(liveBase(domain));
}

// ---------------------------------------------------------------- This browser, as a rep
export type LinkState = { error?: string; linked?: boolean; unlinked?: boolean };
const NO_LINK = 'That link has been used or has expired. In Slack, send the app “connect web” for a new one.';

// Takes the code from the link a rep opened and keeps the session the agent answers with. The code is
// posted in the form and is in no address. It works once: the agent takes it in one step with the check
// that it may be taken, so a second browser that got hold of the same link is refused.
export async function linkBrowser(_previous: LinkState, formData: FormData): Promise<LinkState> {
  if (hosted()) return { error: 'This copy is read-only, so no browser is linked here.' };
  const code = String(formData.get('code') ?? '');
  if (!SESSION_SHAPE.test(code)) return { error: NO_LINK };
  const reply = await askAgent('/eve/v1/outreach/rep', { method: 'POST', body: { step: 'redeem', code }, timeoutMs: 15_000 });
  const session = reply?.body?.ok ? reply.body.session : null;
  if (typeof session !== 'string' || !SESSION_SHAPE.test(session)) return { error: reply?.status === 410 ? NO_LINK : agentProblem(reply) };
  const jar = await cookies();
  const kept = { path: '/', sameSite: 'lax' as const, secure: deployed(), maxAge: REP_MAX_AGE };
  jar.set(REP_COOKIE, session, { ...kept, httpOnly: true });
  // No secret: it tells the page's own script that there is a session to ask about.
  jar.set(REP_MARK, '1', kept);
  return { linked: true };
}

// Ends the session at the agent, so it opens nothing from any browser, and forgets it here.
export async function unlinkBrowser(_previous: LinkState, _formData: FormData): Promise<LinkState> {
  const jar = await cookies();
  const session = jar.get(REP_COOKIE)?.value;
  if (session && SESSION_SHAPE.test(session) && !hosted()) await askAgent('/eve/v1/outreach/rep', { method: 'POST', body: { step: 'end', session }, timeoutMs: 8000 });
  jar.delete(REP_COOKIE);
  jar.delete(REP_MARK);
  return { unlinked: true };
}
