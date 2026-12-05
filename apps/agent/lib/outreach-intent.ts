// A rep asked for research and outreach drafts in one go, and is owed the review of what came out.
//
// The ask is made once: a press on “Research and draft outreach” on the Slack card, or the same button
// beside the domain on the entry page. Research then runs for minutes in a session of its own, and by the
// time the drafts are saved the request that asked has long ended. What is kept here is who asked and
// where, under the run they asked it with, so that when the run closes the review is put in front of that
// rep, in that place, without their asking a second time:
//
//   slack  the rep is the one whose signed click started the run, and the place is the card's thread. A
//          durable step shows them the review there when the run has closed (lib/slack-review.ts).
//   web    the rep is the one the browser's session is (lib/rep-session.ts), and the place is the web
//          app. Their account page asks how the ask stands and opens the review (lib/web-review.ts).
//
// An intent sends nothing and approves nothing. It decides only that a review is shown, to whom and
// where. The review is made from the saved records, and only that rep's own press on it acts
// (lib/outreach-delivery.ts).
//
// It is a shared document beside the accounts, outreach-intents/<hash of the domain>, so every server
// instance reads the same one. It holds the rep's Slack ids and no word of any draft.
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Rep } from './rep-session.ts';
import { now, readAccount, readDocument, updateDocument } from './store.ts';

export type Origin = 'slack' | 'web';
export type Intent = {
  // The research run the drafts were asked with. A run carries one ask, the first one made of it.
  id: string;
  domain: string;
  origin: Origin;
  rep: Rep;
  // Where the review is shown: the Slack conversation and thread of the card, or the web app.
  place: { channelId: string; threadTs?: string };
  // The one thing the rep asked to be drafted, where their own words named only one. The review is then
  // of that. Absent, it is of the email where one can go, and otherwise of the LinkedIn note.
  channel?: 'email' | 'linkedin';
  // Which of the two the rep asked for on LinkedIn, where their own words said: a connection note or a
  // message. A LinkedIn review shown for this ask is then of that one, and is never made the other. Absent,
  // they named neither, and it is the one that can go as they stand to the person.
  kind?: 'note' | 'message';
  at: string;
  //   waiting  the run is open, or it has closed and nothing has been shown yet
  //   showing  a step holds it and is showing the review. One left here was never confirmed shown
  //   shown    the review was put in front of the rep. `offer` is the review
  //   none     the run closed and there was no review to show: no draft, no address, no account to send from
  //   ended    the run failed, was stopped or was replaced, or the ask grew too old
  state: 'waiting' | 'showing' | 'shown' | 'none' | 'ended';
  offer?: string;
  updatedAt: string;
};
type Intents = { v: 1; domain: string; intents: Intent[] };
const KEPT = 12;
// An ask nobody has shown a review for after this long is over: its run stopped reporting long ago.
export const INTENT_TTL_MS = 2 * 60 * 60_000;
const documentOf = (domain: string) => 'outreach-intents/' + createHash('sha256').update(domain).digest('hex').slice(0, 40);
const held = async (domain: string) => (await readDocument<Intents>(documentOf(domain)))?.intents ?? [];

// Keeps the ask under its run. A run that already carries one keeps the one it has.
export async function recordIntent(domain: string, ask: Pick<Intent, 'id' | 'origin' | 'rep' | 'place' | 'channel' | 'kind'>): Promise<Intent> {
  const out: { intent?: Intent } = {};
  await updateDocument<Intents>(documentOf(domain), (current) => {
    const intents = current?.intents ?? [];
    const before = intents.find((intent) => intent.id === ask.id);
    if (before) {
      out.intent = before;
      return false;
    }
    const at = now();
    const place = { channelId: ask.place.channelId, ...(ask.place.threadTs ? { threadTs: ask.place.threadTs } : {}) };
    out.intent = { id: ask.id, domain, origin: ask.origin, rep: { teamId: ask.rep.teamId, userId: ask.rep.userId }, place, ...(ask.channel === 'email' || ask.channel === 'linkedin' ? { channel: ask.channel } : {}), ...(ask.kind === 'note' || ask.kind === 'message' ? { kind: ask.kind } : {}), at, state: 'waiting', updatedAt: at };
    return { v: 1, domain, intents: [...intents, out.intent].slice(-KEPT) };
  });
  return out.intent!;
}
export const intentOf = async (domain: string, runId: string): Promise<Intent | null> => (await held(domain)).find((intent) => intent.id === runId) ?? null;
// The latest ask of one rep, from one way in, that still waits for its review.
export async function waitingFor(domain: string, rep: Rep, origin: Origin): Promise<Intent | null> {
  return (await held(domain)).findLast((intent) => intent.origin === origin && intent.state === 'waiting' && intent.rep.userId === rep.userId && intent.rep.teamId === rep.teamId) ?? null;
}
// Looks at the account every few seconds, for a bounded while, until the run an ask was made with is no
// longer open: it closed, or another run has taken its place. It reads the record and nothing else. The
// durable step that shows a Slack review runs one of these as each of its slices (lib/slack-review.ts).
export async function runClosed(domain: string, runId: string, budgetMs: number, everyMs = 3000): Promise<boolean> {
  const until = Date.now() + budgetMs;
  for (;;) {
    const run = (await readAccount(domain).catch(() => null))?.run;
    if (run && (run.id !== runId || (run.status !== 'running' && run.status !== 'queued'))) return true;
    if (Date.now() + everyMs >= until) return false;
    await sleep(everyMs);
  }
}
// Moves an ask from one of `from` to `to`, as one step. It returns the ask only when this call moved it,
// so of two callers that both found it waiting, one shows the review and the other shows nothing. The
// change can be applied more than once (see updateDocument), so each attempt decides afresh.
export async function moveIntent(domain: string, runId: string, from: Intent['state'][], to: Intent['state'], offer?: string): Promise<Intent | null> {
  const out: { intent: Intent | null } = { intent: null };
  await updateDocument<Intents>(documentOf(domain), (current) => {
    out.intent = null;
    const at = current?.intents.findIndex((intent) => intent.id === runId) ?? -1;
    if (!current || at < 0 || !from.includes(current.intents[at].state)) return false;
    const { offer: before, ...rest } = current.intents[at];
    out.intent = { ...rest, state: to, ...((offer ?? before) ? { offer: offer ?? before } : {}), updatedAt: now() };
    return { ...current, intents: current.intents.map((intent, index) => (index === at ? out.intent! : intent)) };
  });
  return out.intent;
}
