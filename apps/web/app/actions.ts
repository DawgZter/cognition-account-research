'use server';
// Starts or refreshes research for a domain by asking the research agent, then opens the account's page.
// The agent is a local server beside this app, or the agent service of the same Vercel project.
// A read-only copy has no agent: there the same form only opens research that is already saved.
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { agentProblem, askAgent, BUNDLED_NOTE, hosted, liveBase, normalizeDomain, openSaved, readLive } from '../lib/live.ts';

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
  // A record that exists only in the bundled snapshot is opened, never researched over: a new run would
  // start an empty record in the live store and hide the saved one.
  const existing = await readLive(domain).catch(() => null);
  if (existing?.bundled) {
    if (formData.get('intent') === 'refresh') return { error: BUNDLED_NOTE, domain: typed };
    redirect(liveBase(domain));
  }
  // The agent admits the run and writes the account record before it answers, so the page exists by the
  // time the browser lands on it, and fills in from there.
  const reply = await askAgent('/eve/v1/research', { method: 'POST', body: { domain } });
  if (!reply || reply.status >= 300 || !reply.body?.ok) return { error: agentProblem(reply), domain: typed };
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
