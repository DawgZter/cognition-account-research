// Starting a research run, for every way in. The account page posts a domain to the research route, and
// a rep confirms one in Slack. Both end here, so a run is admitted under the same rules, asks the agent
// for the same work and lands in the same account session whichever way it was asked for.
//
// The caller supplies only the last step: how the request reaches the account's session. The research
// route sends from its own channel. The Slack channel hands off to that channel, whose `receive` hook
// sends to the same address (agent/channels/research.ts).
import { deeplineStatus, deployed } from './deepline.ts';
import { modelChoice } from './model.ts';
import { DRAFTS_AFTER_RESEARCH, draftsDirection } from './outreach-tools.ts';
import { admitRun, runsStartedSince, settleRun } from './research.ts';
import { newRun, storeKind, updateAccount, type Run } from './store.ts';

// An open run that has written nothing for this long is treated as stopped, so a refresh can replace it.
export const STALE_MS = 15 * 60_000;
const number = (name: string) => (process.env[name] === undefined || process.env[name] === '' ? null : Number(process.env[name]));
// Runs this server will start in a day, across every account. It bounds what a mistake or a leaked way in
// can spend. 0 turns starting research off.
export const dailyRuns = () => {
  const value = number('RESEARCH_MAX_RUNS_PER_DAY');
  return value !== null && Number.isInteger(value) && value >= 0 ? value : 25;
};
// What this server needs before it can research anything, in words an operator can act on. Empty when ready.
export function notReady() {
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
export const requestFor = (domain: string, kind: 'first' | 'refresh') =>
  kind === 'refresh'
    ? `Refresh the account at domain ${domain}. Keep what the account page already has. Start by reading where the account stands, which lists what an earlier run left unfinished: contact fields nobody looked up or that missed, a reporting tree not read, org chart rows still waiting for a photo. Then recheck the company, look for people who are still missing, have the public signals read again, and choose which of the unfinished lookups are worth making now. Nothing is retried unless you ask for it.`
    : `Research the account at domain ${domain}. This is the first pass for this account.`;

// Sends the request for one admitted run to the account's session and says which session took it.
// The run's id is the message's identity: a caller passes it as the idempotency key, so a retried
// request is the same message and never a second turn, and as the session's `runId`, so the turn that
// follows settles that run and no other.
export type ResearchDelivery = (message: string, run: Run) => Promise<{ sessionId: string }>;
export const researchKey = (run: Pick<Run, 'id'>) => 'research:' + run.id;

export type ResearchStart =
  // A run was admitted and its request delivered.
  | { ok: true; started: true; domain: string; run: Run; sessionId: string; mode: Run['mode']; model: string; drafts: boolean }
  // A run is already open for the account. Nothing was started, and `run` is the one at work.
  | { ok: true; started: false; domain: string; run: Run }
  // Nothing was started. `status` is the HTTP status the research route answers with. `retryAfterSeconds`
  // is there when the same request will be admitted by waiting: a re-evaluation is open for the account
  // (409), and this is the longest it can stay open.
  | { ok: false; domain: string; status: 409 | 429 | 502 | 503; error: string; retryAfterSeconds?: number };

// Said to whoever asked for research while a re-evaluation of the account is open. It closes when its turn
// ends, which is usually well inside the time given.
const REEVALUATION_OPEN = (domain: string, minutes: number) =>
  `The recommended outreach for ${domain} is being re-evaluated from the saved record, and research does not start while that is open. Nothing was started. Ask again when it has finished, which is within ${minutes} minute${minutes === 1 ? '' : 's'} at the latest.`;

// `options.direction` is the rep's ask in their own words, where it is on record: it goes with a request
// for drafts and with nothing else (draftsDirection in lib/outreach-tools.ts).
export async function startResearch(domain: string, deliver: ResearchDelivery, options: { outreach?: boolean; direction?: string } = {}): Promise<ResearchStart> {
  // Nothing is admitted, and no record is made, on a server that cannot finish the work.
  const problems = notReady();
  if (problems.length) return { ok: false, domain, status: 503, error: 'This server is not set up to research yet. ' + problems.join(' ') };
  const allowed = dailyRuns();
  const recent = await runsStartedSince(Date.now() - 24 * 60 * 60_000);
  if (recent >= allowed)
    return { ok: false, domain, status: 429, error: `This server starts at most ${allowed} research runs in 24 hours and has started ${recent}. Try again later, or raise RESEARCH_MAX_RUNS_PER_DAY.` };

  // Admission happens under the account's lock, so two requests at once start one run between them, and a
  // request that arrives while a re-evaluation is open starts none (admitRun in lib/research.ts).
  const choice = modelChoice();
  const admission = await admitRun(domain, (kind) => newRun(kind, choice.mode, choice.label), STALE_MS);
  const { run } = admission;
  if (!admission.admitted) {
    if (!admission.held) return { ok: true, started: false, domain, run };
    const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(admission.held.until) - Date.now()) / 1000));
    return { ok: false, domain, status: 409, error: REEVALUATION_OPEN(domain, Math.ceil(retryAfterSeconds / 60)), retryAfterSeconds };
  }
  // Drafts are no part of research. They follow it only when the request says the rep asked for both: the
  // entry page's “Research and draft outreach”, the same button on the Slack card, or a caller of the
  // route that posts `outreach: true`. A refresh from an account page and the card's plain button never
  // do. The scripted pass has no model to draft with.
  const drafts = options.outreach === true && choice.mode === 'agent';
  const message = requestFor(domain, run.kind) + (drafts ? DRAFTS_AFTER_RESEARCH + draftsDirection(options.direction) : '');
  try {
    const delivery = await deliver(message, run);
    await updateAccount(domain, (account) => {
      if (account.run.id !== run.id) return false;
      account.run.sessionId = delivery.sessionId;
    });
    return { ok: true, started: true, domain, run, sessionId: delivery.sessionId, mode: choice.mode, model: choice.label, drafts };
  } catch (error) {
    const detail = 'The agent session could not start: ' + String((error as Error)?.message ?? error).slice(0, 300);
    await settleRun(domain, 'failed', { error: detail, runId: run.id });
    return { ok: false, domain, status: 502, error: detail };
  }
}
