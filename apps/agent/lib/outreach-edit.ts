// A rep's own edit of the words in their review, from the editor opening to the checked text.
//
// A review shows one rep the saved copy that would go (lib/outreach-delivery.ts). They can change those
// words themselves, in an editor Slack opens over the thread (lib/slack-outreach.ts): the email of an
// email's review, and the LinkedIn text of a note's or a message's. One edit changes that one part of
// the version, and the other part goes on as they were shown it. What they type is not the copy for
// having been typed by them. It takes the road every wording takes:
//
//   It is held to the review.  The editor carries the review's id and nothing else that matters. Who may
//     edit, in which workspace and conversation, to whom, from which mailbox and from which version are
//     all read from the review's own record, as they were when it was made for that rep.
//
//   It is saved as the next version.  saveRevision (lib/outreach.ts) puts the text through the save every
//     draft goes through: the same checks against the cited findings and the proof, and the same ask of
//     Prose. A text that is refused is kept with the reason, so the rep opens the editor on their own
//     words and not on the copy they started from.
//
//   It is reviewed like any rewrite.  Where Prose reworded it, the outreach agent compares the rewrite
//     with the rep's text and the evidence in a turn of its own (revisionRequest in
//     lib/outreach-tools.ts), which this starts and whose end settles the edit (finishEdit).
//
//   Only then does the review show it.  The review's record is rewritten to that version in one step:
//     its text, its subject and the version it names. From there it is a review like any other, and the
//     rep's press on it is still the only thing that saves or sends. An edit writes to no provider: not
//     to Gmail, and not to LinkedIn, which is read by nothing here.
//
// While an edit is being checked, and when one was saved and never came through, the review's earlier
// text is no longer the latest version. No press writes it (actOnOffer answers `editing`), and the review
// says how the edit stands instead.
//
// Slack is not known here beyond three ids kept for whoever draws the outcome: the editor's, and the
// review message's own two.
import { createHash, randomBytes } from 'node:crypto';
import { closeRequests, latestDraft, openRequest, problemsIn, saveRevision, tidyEdit, type EditPart, type EditProblem, type EmailEdit, type Revised } from './outreach.ts';
import { OFFER_TTL_MS, UNFINISHED, asRead, changeOffer, editAsRead, readOffer, type Offer } from './outreach-delivery.ts';
import { revisionRequest } from './outreach-tools.ts';
import { now } from './store.ts';

// Stand-ins for the clock and for how Prose is reached, for tests. `allowed` says whether the app answers
// in a conversation. Prose itself is asked in one place, the save (lib/outreach.ts), and not from here.
export type EditDeps = { now?: () => number; allowed?: (channelId: string) => boolean; prose?: NonNullable<Parameters<typeof saveRevision>[3]>['prose'] };
export type Who = { userId: string; teamId?: string };
// Where an edit's outcome is drawn: the editor, and the review's message by Slack's two ways of reaching it.
export type Drawn = { view?: string; hook?: string; message?: string };

const GONE = 'This review can no longer be used. Nothing was changed. Ask for it again.';
const EXPIRED = 'This review is more than a day old, so nothing was changed. Ask for it again.';
const NEWER = 'A newer draft was saved while your edit was being checked, so this review no longer shows the latest one. Nothing was sent. Ask for the review again.';
const NOT_STARTED = 'Your edit is saved, and its check could not be started just now. Press Edit draft and submit it again.';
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
  // The review now shows the checked text.
  | { kind: 'reviewed'; offer: Offer }
  // The text was not taken, or its check did not finish. `offer.edit` holds the text and why.
  | { kind: 'problem'; offer: Offer }
  // The text is saved and waits for the outreach agent's review. `ask` is the turn to start for it.
  | { kind: 'review'; offer: Offer; ask: { domain: string; request: string; message: string } }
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

// Runs the check of a text that was taken: the save, with every check a draft passes and the ask of
// Prose. It may take as long as Prose does, so it runs after Slack has been answered. Where Prose left
// nothing to review, the edit is finished here. Where a rewrite waits, or Prose gave no answer, the
// version is the outreach agent's to bring through, and the request for that turn is opened here and
// handed back for the caller to send.
export async function checkEdit(id: string, deps: EditDeps = {}): Promise<Checked> {
  const offer = await readOffer(id);
  const edit = offer?.edit;
  if (!offer || offer.state !== 'offered' || edit?.state !== 'checking' || !offer.draft || edit.body === undefined || edit.draft) return { kind: 'gone' };
  const part = partOf(offer);
  let revised: Revised;
  try {
    revised = await saveRevision(offer.domain, { draft: offer.draft, ...(edit.own ? { own: edit.own } : {}), part }, { ...(hasSubject(offer) ? { subject: edit.subject ?? '' } : {}), body: edit.body }, { ...(deps.now ? { nowMs: deps.now() } : {}), ...(deps.prose ? { prose: deps.prose } : {}) });
  } catch (error) {
    console.error('A rep’s edit could not be saved: ' + said(error));
    revised = { ok: false, reason: 'refused', why: NOT_SAVED };
  }
  if (!revised.ok) return problem(id, edit.id, revised.why);
  const version = revised.draft;
  // Prose was not asked about it, which the checks before the save are there to prevent. The version is
  // saved all the same, and it has no copy.
  if (!revised.ready && revised.processing !== 'waiting' && revised.processing !== 'failed') return problem(id, edit.id, 'Your edit is saved, and it could not be passed on to be checked, so it has no text to save or send. Press Edit draft and change it, or ask for a new draft.', version);
  const request = revised.ready
    ? undefined
    : await openRequest(offer.domain, { kind: 'revision', person: revised.person, ...(revised.recommendationKey ? { recommendationKey: revised.recommendationKey } : {}), offer: id, part }).catch((error): undefined => {
        console.error('The request for an edit’s review could not be recorded: ' + said(error));
        return undefined;
      });
  const noted = await changeOffer(id, (held) => {
    if (held.state !== 'offered' || held.edit?.id !== edit.id || held.edit.state !== 'checking') return false;
    held.edit = { ...held.edit, draft: version, ...(request ? { request: request.id } : {}) };
    return undefined;
  });
  if (revised.ready) return finishEdit(id, deps);
  if (!request) return problem(id, edit.id, NOT_STARTED, version);
  return {
    kind: 'review',
    offer: noted ?? offer,
    ask: {
      domain: offer.domain,
      request: request.id,
      message: revisionRequest(offer.domain, {
        person: revised.person,
        draft: version,
        ...(revised.recommendationVersion ? { recommendationVersion: revised.recommendationVersion } : {}),
        ...(revised.finding && revised.findingVersion ? { finding: revised.finding, findingVersion: revised.findingVersion } : {}),
        ...(part === 'linkedin' ? { part } : {}),
      }),
    },
  };
}
// The turn that would review a saved edit could not be started. Its request is closed, so nobody waits
// on it, and the edit is said to be saved and unchecked.
export async function reviewNotStarted(id: string, ask: { domain: string; request: string }): Promise<Checked> {
  await closeRequests(ask.domain, [ask.request], { outcome: 'failed', error: 'The turn that reviews the rep’s edit could not be started.' }).catch(() => undefined);
  const offer = await readOffer(id);
  return offer?.edit?.state === 'checking' ? problem(id, offer.edit.id, NOT_STARTED, offer.edit.draft) : { kind: 'gone' };
}

// Settles an edit once its version has been through Prose and the review, or has stopped short of it.
// It reads the version as a send would read it (latestDraft): only a version with copy a rep may be
// shown becomes the review's text. The review is then of that version, in one step: the text, the
// subject of a new email, and the version it names. The text is the part the review is of: the email,
// or the LinkedIn copy of a note or a message. Called where a check ended with nothing to review, and
// where the turn that reviewed a rewrite ended (agent/channels/outreach.ts).
export async function finishEdit(id: string, deps: EditDeps = {}): Promise<Checked> {
  const nowMs = deps.now?.() ?? Date.now();
  const offer = await readOffer(id);
  const edit = offer?.edit;
  if (!offer || edit?.state !== 'checking' || !edit.draft) return { kind: 'gone' };
  if (offer.state !== 'offered') return { kind: 'closed', offer: asRead(offer, nowMs) };
  const found = await latestDraft(offer.domain, offer.person);
  if (!found.ready || found.draft.id !== edit.draft) return problem(id, edit.id, found.ready ? NEWER : UNFINISHED, edit.draft);
  const out = { done: false };
  // The checked text of the part this review is of, beside that part as the rep typed it.
  const linkedin = partOf(offer) === 'linkedin';
  const checked = linkedin ? found.copy.linkedin : found.copy.body;
  const typed = linkedin ? found.draft.linkedin : found.draft.email.body;
  const saved = await changeOffer(id, (held) => {
    if (held.state !== 'offered' || held.edit?.id !== edit.id || held.edit.state !== 'checking') return false;
    held.draft = found.draft.id;
    held.text = checked;
    if (hasSubject(held)) held.subject = found.copy.subject;
    const { subject: _subject, body: _body, hash: _hash, why: _why, stuck: _stuck, own: _own, ...kept } = held.edit;
    // Whether the checked text is the rep's word for word, which the review tells them.
    held.edit = { ...kept, state: 'reviewed', ...(checked !== typed ? { reworded: true } : {}), at: now() };
    out.done = true;
  });
  return out.done && saved ? { kind: 'reviewed', offer: saved } : { kind: 'gone' };
}
