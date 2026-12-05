// Re-evaluating the recommended outreach of an account that is already saved, from the saved record alone.
//
// Which finding leads and who a rep starts with is one decision, recorded by the account agent with the
// recommended outreach (“Which finding leads, and who is first” in lib/signals.ts). An account researched
// before that was held, or whose decision is to be made again, does not need researching again to get it:
// the findings, their sources and the buying group are on the record. A re-evaluation asks the account
// agent for that one decision and for nothing else.
//
// What bounds it is that it is not a research run, and opens none:
//
//   Nothing is looked up.  Every lookup, read and publish belongs to an open research run (openAccount in
//     lib/research.ts, openRun in lib/signals.ts and the X and LinkedIn searches beside it), and refuses
//     without one. A re-evaluation leaves `run` exactly as it was, so none of them works in its turn: no
//     provider is asked, no page is read, no finding is published or retired, and no allowance is spent.
//     The cost is the model's turn.
//
//   One thing is let through.  recommend_outreach records inside an open research run or inside an open
//     re-evaluation (reevaluating in lib/signals.ts), under the same checks either way. review_account
//     reads the saved record at any time.
//
//   Only its own turn records in it.  The request is delivered under the re-evaluation's id, the session
//     keeps that id for the turn, and the save reads it from there and checks it against the record
//     (recommendOutreach in lib/signals.ts). A call from any other turn records nothing in it.
//
//   It ends.  The turn's end closes it (settleReevaluation, called by the research channel), and one whose
//     turn never reported an end stops accepting a recommendation after fifteen minutes. Research can be
//     admitted from then on, and the turn may still be running: what it records after that is refused by
//     its id, and is never taken for the new run's.
//
// It never creates an account, stands aside while research is open for the account, and is not counted as
// a research run or listed in the account's history. What it was asked to replace is kept on it
// (`before`), so the change can be read back.
import { randomUUID } from 'node:crypto';
import { modelChoice } from './model.ts';
import { latestDraft } from './outreach.ts';
import { firstContact, namedLead, orderedFindings, rankingReadback, reevaluating, standingOutreach, standingSignals } from './signals.ts';
import { report } from './slack-report.ts';
import { now, readAccount, updateAccount, type Account, type Reevaluation } from './store.ts';

const researching = (account: Account) => account.run.status === 'running' || account.run.status === 'queued';
const published = (account: Account) => Object.values(account.people).filter((person) => person.publishedAt);

// What the agent is asked to do. It is the whole of the request: the turn is told what a re-evaluation is,
// what it may call, and what to answer.
export const reevaluationRequest = (domain: string) =>
  `Re-evaluate the recommended outreach for the saved account at domain ${domain}. This is not research and no run is open: look nothing up, delegate to nobody and draft nothing. Call review_account, and work from what it returns, not from memory of an earlier conversation. Read \`ranking\` and the published findings as they stand today, then record the recommendation again with recommend_outreach, naming in \`lead\` the finding a rep should raise first. Then answer in two or three sentences: who the first contact is, which finding leads and why, and what you set aside.`;
// The message's identity, so a request delivered twice is one turn.
export const reevaluationKey = (id: string) => 'reevaluation:' + id;

export type ReevaluationDelivery = (message: string, id: string) => Promise<{ sessionId: string }>;
export type ReevaluationStart =
  // A re-evaluation was opened and its request delivered.
  | { ok: true; started: true; domain: string; id: string; sessionId: string; model: string }
  // One is already open for the account. Nothing was started, and `id` is the one at work.
  | { ok: true; started: false; domain: string; id: string }
  // Nothing was started. `status` is the HTTP status the research route answers with.
  | { ok: false; domain: string; status: 404 | 409 | 502 | 503; error: string };

const NO_MODEL = 'A re-evaluation is the account agent’s own judgement, so it needs a model. This server runs the scripted pass, which has none.';
const NOT_SAVED = (domain: string) => `No account is saved for ${domain}. A re-evaluation reads a record research has already made, and never creates one.`;
const RESEARCH_OPEN = (domain: string) => `Research is open for ${domain}, and it records the recommended outreach itself when it finishes. Let it finish, or refresh the account if it has stopped responding.`;
const NOBODY = (domain: string) => `The account at ${domain} has no published person, so there is nobody to recommend. Research the account first.`;

// Opens a re-evaluation for a saved account and hands its request to the account's session. The decision
// is made under the account's lock, on the record as it is at that moment.
export async function startReevaluation(domain: string, deliver: ReevaluationDelivery): Promise<ReevaluationStart> {
  const choice = modelChoice();
  if (choice.mode !== 'agent') return { ok: false, domain, status: 503, error: NO_MODEL };
  if (!(await readAccount(domain))) return { ok: false, domain, status: 404, error: NOT_SAVED(domain) };
  // Set afresh each time the change is applied, as any change that reports to its caller must be.
  const out: { refused?: string; joined?: string; opened?: Reevaluation } = {};
  await updateAccount(domain, (account) => {
    out.refused = undefined;
    out.joined = undefined;
    out.opened = undefined;
    if (researching(account)) {
      out.refused = RESEARCH_OPEN(domain);
      return false;
    }
    if (!published(account).length) {
      out.refused = NOBODY(domain);
      return false;
    }
    if (account.reevaluation && reevaluating(account)) {
      out.joined = account.reevaluation.id;
      return false;
    }
    const lead = namedLead(account) ?? account.signals?.top;
    const person = firstContact(account)?.person;
    out.opened = { id: randomUUID(), startedAt: now(), model: choice.label, before: { ...(person ? { person } : {}), ...(lead ? { lead } : {}), ...(account.outreach ? { findings: account.outreach.findings } : {}) } };
    account.reevaluation = out.opened;
  });
  if (out.refused) return { ok: false, domain, status: 409, error: out.refused };
  if (out.joined) return { ok: true, started: false, domain, id: out.joined };
  const opened = out.opened!;
  try {
    const delivery = await deliver(reevaluationRequest(domain), opened.id);
    await updateAccount(domain, (account) => {
      const asked = account.reevaluation;
      if (!asked || asked.id !== opened.id) return false;
      account.reevaluation = { ...asked, sessionId: delivery.sessionId };
    });
    return { ok: true, started: true, domain, id: opened.id, sessionId: delivery.sessionId, model: choice.label };
  } catch (error) {
    const detail = 'The agent session could not start: ' + String((error as Error)?.message ?? error).slice(0, 300);
    await settleReevaluation(domain, opened.id, 'failed', { error: detail });
    return { ok: false, domain, status: 502, error: detail };
  }
}

// Closes the re-evaluation a turn was for, however the turn ended. One that already closed, and any other
// id, is left alone: a research turn names its run here too, and its run is no re-evaluation. A
// recommendation recorded before the turn ended is what the outcome says, whatever happened after it.
export async function settleReevaluation(domain: string, id: string | undefined, ended: 'completed' | 'failed' | 'cancelled', details: { error?: string; summary?: string } = {}) {
  if (!id) return null;
  const held = await readAccount(domain);
  if (!held || held.reevaluation?.id !== id || held.reevaluation.closedAt) return null;
  return updateAccount(domain, (account) => {
    const asked = account.reevaluation;
    if (!asked || asked.id !== id || asked.closedAt) return false;
    account.reevaluation = {
      ...asked,
      closedAt: now(),
      outcome: asked.recordedAt ? 'recorded' : ended === 'completed' ? 'unchanged' : ended,
      ...(details.error ? { error: details.error.slice(0, 400) } : {}),
      ...(details.summary ? { summary: details.summary.slice(0, 2000) } : {}),
    };
  });
}

// What each place a rep reads the account shows today, from the one saved record: the list of signals with
// the one that leads, the recommended outreach, who the people list marks as the first contact, the words
// of the Slack card, and whether a draft may be shown for the person recommended. It asks no provider and
// changes nothing, and carries no contact detail. It is what a re-evaluation is checked by, before and after.
export async function rankingOf(domain: string, nowMs = Date.now()) {
  const account = await readAccount(domain);
  if (!account) return null;
  const named = namedLead(account, nowMs);
  const signals = standingSignals(account);
  const listed = orderedFindings(signals, nowMs, named);
  const ranking = rankingReadback(account, nowMs);
  const advice = standingOutreach(account, nowMs);
  const shown = advice && typeof advice.message === 'string' && account.people[advice.person]?.publishedAt ? advice : undefined;
  const first = firstContact(account, nowMs);
  const draft = shown ? await latestDraft(domain, shown.person) : undefined;
  return {
    domain,
    readAt: new Date(nowMs).toISOString(),
    run: { id: account.run.id, kind: account.run.kind, status: account.run.status, finishedAt: account.run.finishedAt },
    ...ranking,
    surfaces: {
      // The Signals tab and the overview's signals block: the lead first, when one leads, then the rest.
      signals: listed.map((finding) => ({ id: finding.id, title: finding.title, leads: finding.id === ranking.lead?.finding || undefined })),
      // The overview's Recommended outreach. Absent when none is shown: none saved, or the saved one withheld.
      ...(shown ? { overview: { person: shown.person, name: account.people[shown.person]?.name, message: shown.message, ...(shown.whyNow ? { whyNow: shown.whyNow } : {}), findings: shown.findings } } : advice ? { overviewWithheld: advice.messageWithheld ?? 'The person it names is no longer published.' } : {}),
      // The person the people list marks as the first contact.
      ...(first ? { people: { firstContact: first.person, name: account.people[first.person]?.name } } : {}),
      // What a notification of the Slack card reads: the account and how it stands, the finding, who to start with, the page.
      slack: report(account, { nowMs }).text.split('\n'),
      // The draft the popup and a Slack review would use for the recommended person. One written for an
      // earlier recommendation is not this one's, and is neither shown nor sent.
      ...(draft ? { draft: draft.ready ? { ready: true as const, id: draft.draft.id } : { ready: false as const, note: draft.note } } : {}),
    },
  };
}
