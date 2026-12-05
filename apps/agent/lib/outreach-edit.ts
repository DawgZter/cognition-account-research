// A rep's own edit of the words in their review, from the editor opening to the checked text.
//
// A review shows one rep the saved copy that would go (lib/outreach-delivery.ts). They can change those
// words themselves, in an editor Slack opens over the thread (lib/slack-outreach.ts): the email of an
// email's review, and the LinkedIn text of a note's or a message's. One edit changes that one part of
// the version, and the other part goes on as they were shown it. What they type is the rep's own words,
// and it stays that: nobody rewords it. Prose writes what the agent is asked for, and a rep's edit is
// not that, so it is not sent to Prose, no model reads it and no turn is started for it. It is still
// not the copy for having been typed:
//
//   It is held to the review.  The editor carries the review's id and nothing else that matters. Who may
//     edit, in which workspace and conversation, to whom, from which mailbox and from which version are
//     all read from the review's own record, as they were when it was made for that rep.
//
//   It is checked, and saved as the next version.  saveRevision (lib/outreach.ts) holds the text to what
//     the server checks of any email or LinkedIn text: its length, no placeholder, no em dash, no figure
//     that neither the version it was made from nor anything that version cites states, and no day a
//     cited source was published. A text that passes is saved word for word. A text that is refused is
//     kept with the reason, so the rep opens the editor on their own words and not on the copy they
//     started from, and changes them themselves: nothing is ever changed for them.
//
//   Then the review shows it.  The review's record is rewritten to that version in one step: its text,
//     its subject and the version it names. From there it is a review like any other, and the rep's
//     press on it is still the only thing that saves or sends. An edit writes to no provider: not to
//     Gmail, and not to LinkedIn, which is read by nothing here.
//
// While an edit is being checked, and when one was saved and the review could not be moved on to it, the
// review's earlier text is no longer the latest version. No press writes it (actOnOffer answers
// `editing`), and the review says how the edit stands instead.
//
// Slack is not known here beyond three ids kept for whoever draws the outcome: the editor's, and the
// review message's own two.
import { createHash, randomBytes } from 'node:crypto';
import { latestDraft, problemsIn, saveRevision, tidyEdit, type EditPart, type EditProblem, type EmailEdit, type Revised } from './outreach.ts';
import { OFFER_TTL_MS, UNFINISHED, asRead, changeOffer, editAsRead, readOffer, type Offer } from './outreach-delivery.ts';
import { now } from './store.ts';

// A stand-in for the clock, for tests. `allowed` says whether the app answers in a conversation. Nothing
// here, and nothing it calls, reaches Prose or a model: there is no stand-in for either to hand in.
export type EditDeps = { now?: () => number; allowed?: (channelId: string) => boolean };
export type Who = { userId: string; teamId?: string };
// Where an edit's outcome is drawn: the editor, and the review's message by Slack's two ways of reaching it.
export type Drawn = { view?: string; hook?: string; message?: string };

const GONE = 'This review can no longer be used. Nothing was changed. Ask for it again.';
const EXPIRED = 'This review is more than a day old, so nothing was changed. Ask for it again.';
const NEWER = 'A newer draft was saved while your edit was being checked, so this review no longer shows the latest one. Nothing was sent. Ask for the review again.';
const NOT_SAVED = 'Your edit could not be saved just now, so nothing was changed. Submit it again in a moment.';
const said = (error: unknown) => String((error as Error)?.message ?? error).replace(/\s+/g, ' ').slice(0, 200);
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const set = <T extends Record<string, unknown>>(values: T) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined && value !== '')) as Partial<T>;

type Refusal =
  // Someone other than the review's rep.
  | { kind: 'not_yours' }
  // The review cannot be edited from. `why` is for the rep.
  | { kind: 'closed'; why: string }
  // The review was already acted on. `offer` is how it stands.
  | { kind: 'state'; offer: Offer };
// Which part of the version a review's words are, and so which part an edit from it changes.
export const partOf = (offer: Pick<Offer, 'channel'>): EditPart => (offer.channel === 'linkedin' ? 'linkedin' : 'email');
// Whether a review's words are its rep's to edit: an email, and on LinkedIn a note or a message. An
// invitation with no note has no words, and a comment has no editor.
export const editable = (offer: Pick<Offer, 'channel' | 'kind' | 'draft'>) => Boolean(offer.draft) && (offer.channel === 'email' || (offer.kind ?? 'note') === 'note' || offer.kind === 'message');
// A new email's subject is its rep's to change. A reply keeps its conversation's, and the LinkedIn text
// has none.
export const hasSubject = (offer: Pick<Offer, 'channel' | 'thread'>) => offer.channel === 'email' && !offer.thread;
// Whether this person may edit from this review now.
function refusal(offer: Offer | null, who: Who, nowMs: number, deps: EditDeps): Refusal | null {
  if (!offer || !editable(offer) || (deps.allowed && !deps.allowed(offer.place.channelId))) return { kind: 'closed', why: GONE };
  if (offer.actor.userId !== who.userId || (who.teamId && who.teamId !== offer.actor.teamId)) return { kind: 'not_yours' };
  if (offer.state !== 'offered') return { kind: 'state', offer: asRead(offer, nowMs) };
  if (nowMs - Date.parse(offer.createdAt) > OFFER_TTL_MS) return { kind: 'closed', why: EXPIRED };
  return null;
}

// ---------------------------------------------------------------- Opening the editor
export type Opened =
  | Refusal
  // What the editor opens on: the review's own text, or the rep's last text where it was not taken, with
  // why. `edit` is this opening's id, for the editor to carry.
  | { kind: 'edit'; offer: Offer; edit: string; text: EmailEdit; why?: string }
  // The rep's earlier text is still being checked, and the editor says so.
  | { kind: 'checking'; offer: Offer; edit: string };
// One read of the review's record and nothing else, so the editor can open within the moment Slack
// allows a press. It writes nothing: an editor that never opens leaves no trace.
export async function openEdit(id: string, who: Who & { channelId: string }, deps: EditDeps = {}): Promise<Opened> {
  const nowMs = deps.now?.() ?? Date.now();
  const offer = await readOffer(id);
  if (offer && offer.place.channelId !== who.channelId) return { kind: 'closed', why: GONE };
  const refused = refusal(offer, who, nowMs, deps);
  if (refused || !offer) return refused ?? { kind: 'closed', why: GONE };
  const edit = editAsRead(offer.edit, nowMs);
  if (edit?.state === 'checking') return { kind: 'checking', offer, edit: edit.id };
  const kept = edit?.state === 'problem' && edit.body !== undefined ? edit : undefined;
  // A reply keeps its conversation's subject, so only its text is the rep's to change. So with the
  // LinkedIn text, which is all there is of a note or a message.
  const text: EmailEdit = { ...(hasSubject(offer) ? { subject: kept?.subject ?? offer.subject ?? '' } : {}), body: kept?.body ?? offer.text };
  return { kind: 'edit', offer, edit: randomBytes(8).toString('hex'), text, ...(kept?.why ? { why: kept.why } : {}) };
}
// Records that the editor did open, and where the outcome of what is typed in it is to be drawn. From
// here this opening is the one whose text is taken, and an editor opened earlier is not.
export const noteOpened = (id: string, edit: string, drawn: Drawn) =>
  changeOffer(id, (offer) => {
    if (offer.state !== 'offered') return false;
    const before = editAsRead(offer.edit);
    const where = set(drawn);
    if (before?.state === 'checking') return void (offer.edit = { ...before, ...where });
    const kept = before?.state === 'problem' ? set({ subject: before.subject, body: before.body, why: before.why, draft: before.draft, stuck: before.stuck, own: before.own }) : {};
    offer.edit = { ...kept, id: edit, state: before?.state === 'problem' ? 'problem' : 'open', ...where, at: now() };
  });

// ---------------------------------------------------------------- What the rep submitted
export type Submitted =
  | Refusal
  // The text was taken, and its check is this caller's to run (checkEdit).
  | { kind: 'taken'; offer: Offer }
  // The same text is already being checked: one submission, delivered twice.
  | { kind: 'checking'; offer: Offer }
  // The text is the review's own, so there is nothing to check and nothing was saved.
  | { kind: 'unchanged'; offer: Offer }
  // Nothing was taken. Each problem names its field, and the text is kept for the next opening.
  | { kind: 'problems'; offer: Offer; problems: EditProblem[] }
  // Another text from this review is being checked.
  | { kind: 'busy'; offer: Offer }
  // A later editor was opened from this review, and that one is the one in use.
  | { kind: 'stale'; offer: Offer };
// Decides what becomes of one submission, quickly: one read, and at most one write. Nothing here asks a
// provider or a model, so Slack can be answered in time. A text with nothing wrong on its face is taken
// in one step with the check that no other text from this review is being checked.
export async function submitEdit(id: string, edit: string, who: Who, given: EmailEdit, drawn: Drawn = {}, deps: EditDeps = {}): Promise<Submitted> {
  const nowMs = deps.now?.() ?? Date.now();
  const offer = await readOffer(id);
  const refused = refusal(offer, who, nowMs, deps);
  if (refused || !offer) return refused ?? { kind: 'closed', why: GONE };
  const text = tidyEdit({ ...(hasSubject(offer) ? { subject: given.subject ?? '' } : {}), body: given.body });
  const problems = problemsIn(text, partOf(offer));
  const same = text.body === offer.text && (text.subject === undefined || text.subject === offer.subject);
  const hash = sha(JSON.stringify([text.subject ?? null, text.body]));
  const out: { verdict: Exclude<Submitted['kind'], 'not_yours' | 'closed'> } = { verdict: 'state' };
  const leave = (verdict: typeof out.verdict): false => {
    out.verdict = verdict;
    return false;
  };
  const saved = await changeOffer(id, (held) => {
    if (held.state !== 'offered') return leave('state');
    const before = editAsRead(held.edit, nowMs);
    if (before?.state === 'checking') return leave(before.hash === hash ? 'checking' : 'busy');
    if (before && before.id !== edit) return leave('stale');
    // The review's own text, where that text can still go, is no edit.
    if (same && !problems.length && !before?.stuck) return leave('unchanged');
    const where = set({ view: drawn.view ?? before?.view, hook: drawn.hook ?? before?.hook, message: drawn.message ?? before?.message });
    // An earlier edit from this review that was saved and never came through stays what stands in the
    // way, until a text of the rep's has come through.
    const earlier = before?.stuck && before.draft ? before.draft : before?.own;
    const kept = set({ subject: text.subject, body: text.body });
    if (problems.length) {
      out.verdict = 'problems';
      held.edit = { ...kept, ...where, id: edit, state: 'problem', why: problems[0].text, ...(before?.stuck && before.draft ? { draft: before.draft, stuck: true } : {}), ...(before?.own ? { own: before.own } : {}), at: now() };
      return undefined;
    }
    out.verdict = 'taken';
    held.edit = { ...kept, ...where, id: edit, state: 'checking', hash, ...(earlier ? { own: earlier } : {}), at: now() };
    return undefined;
  });
  const stands = saved ?? offer;
  if (out.verdict === 'state') return { kind: 'state', offer: asRead(stands, nowMs) };
  if (out.verdict === 'problems') return { kind: 'problems', offer: stands, problems };
  return { kind: out.verdict, offer: stands };
}

// ---------------------------------------------------------------- The check
export type Checked =
  // The review now shows the checked text, which is the rep's own, word for word.
  | { kind: 'reviewed'; offer: Offer }
  // The text was not taken, or its check did not finish. `offer.edit` holds the text and why.
  | { kind: 'problem'; offer: Offer }
  // The review was closed while its edit was being checked. Nothing more is done with it.
  | { kind: 'closed'; offer: Offer }
  // No edit of this review is being checked, so there is nothing to say.
  | { kind: 'gone' };

// Ends an edit that is being checked as one that was not taken. `draft` is the version it was saved as,
// where it was: that version is now the latest and has no copy, so the review's own text cannot go.
async function problem(id: string, edit: string, why: string, draft?: string): Promise<Checked> {
  const out = { done: false };
  const saved = await changeOffer(id, (held) => {
    if (held.state !== 'offered' || held.edit?.id !== edit || held.edit.state !== 'checking') return false;
    const { hash: _hash, request: _request, reworded: _reworded, ...kept } = held.edit;
    const standing = draft ?? kept.own;
    held.edit = { ...kept, state: 'problem', why, ...(standing ? { draft: standing, stuck: true } : {}), at: now() };
    out.done = true;
  });
  return out.done && saved ? { kind: 'problem', offer: saved } : { kind: 'gone' };
}

// Runs the check of a text that was taken: the checks that need the account, and the save. It reads the
// records and writes one, and runs after Slack has been answered. It asks Prose nothing and starts no
// turn. A text that is refused is kept with the reason. A text that is saved is the latest version, word
// for word, and the review is moved on to it here (finishEdit).
export async function checkEdit(id: string, deps: EditDeps = {}): Promise<Checked> {
  const offer = await readOffer(id);
  const edit = offer?.edit;
  if (!offer || offer.state !== 'offered' || edit?.state !== 'checking' || !offer.draft || edit.body === undefined || edit.draft) return { kind: 'gone' };
  const part = partOf(offer);
  let revised: Revised;
  try {
    revised = await saveRevision(offer.domain, { draft: offer.draft, ...(edit.own ? { own: edit.own } : {}), part }, { ...(hasSubject(offer) ? { subject: edit.subject ?? '' } : {}), body: edit.body }, deps.now ? { nowMs: deps.now() } : {});
  } catch (error) {
    console.error('A rep’s edit could not be saved: ' + said(error));
    revised = { ok: false, reason: 'refused', why: NOT_SAVED };
  }
  if (!revised.ok) return problem(id, edit.id, revised.why);
  const version = revised.draft;
  // The version it was saved as is noted on the edit first, so that an edit whose review could not then
  // be moved on is known to be saved: the text the review showed is no longer the latest.
  await changeOffer(id, (held) => {
    if (held.state !== 'offered' || held.edit?.id !== edit.id || held.edit.state !== 'checking') return false;
    held.edit = { ...held.edit, draft: version };
    return undefined;
  });
  return finishEdit(id, deps);
}

// Settles an edit once it is saved. It reads the version as a send would read it (latestDraft): only a
// version with copy a rep may be shown becomes the review's text, and the rep's saved edit is one. The
// review is then of that version, in one step: the text, the subject of a new email, and the version it
// names. The text is the part the review is of: the email, or the LinkedIn copy of a note or a message.
// Where a newer version was saved in between, the review is not moved and the rep is told.
export async function finishEdit(id: string, deps: EditDeps = {}): Promise<Checked> {
  const nowMs = deps.now?.() ?? Date.now();
  const offer = await readOffer(id);
  const edit = offer?.edit;
  if (!offer || edit?.state !== 'checking' || !edit.draft) return { kind: 'gone' };
  if (offer.state !== 'offered') return { kind: 'closed', offer: asRead(offer, nowMs) };
  const found = await latestDraft(offer.domain, offer.person);
  if (!found.ready || found.draft.id !== edit.draft) return problem(id, edit.id, found.ready ? NEWER : UNFINISHED, edit.draft);
  const out = { done: false };
  // The saved text of the part this review is of: the rep's own, word for word.
  const checked = partOf(offer) === 'linkedin' ? found.copy.linkedin : found.copy.body;
  const saved = await changeOffer(id, (held) => {
    if (held.state !== 'offered' || held.edit?.id !== edit.id || held.edit.state !== 'checking') return false;
    held.draft = found.draft.id;
    held.text = checked;
    if (hasSubject(held)) held.subject = found.copy.subject;
    const { subject: _subject, body: _body, hash: _hash, why: _why, stuck: _stuck, own: _own, reworded: _reworded, request: _request, ...kept } = held.edit;
    // The text is the rep's word for word: a saved edit is never reworded, so nothing says it was.
    held.edit = { ...kept, state: 'reviewed', at: now() };
    out.done = true;
  });
  return out.done && saved ? { kind: 'reviewed', offer: saved } : { kind: 'gone' };
}
