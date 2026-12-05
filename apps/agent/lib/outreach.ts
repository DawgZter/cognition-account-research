// Outreach drafts and the feedback on them. The outreach specialist calls these through its tools, and
// only when a rep asked for drafts: nothing in a research run reaches this module unless the rep asked.
//
// Ten rules hold in code, whatever a model writes:
//
//   A direction is not feedback.  What a rep asks of one draft and what a rep wants held for later drafts
//     arrive in different fields, and the route keeps which it was (openRequest). While a request is open
//     in a session, the only thing kept as feedback is what the rep posted as feedback, in those words and
//     for the person they were posted about. A direction, or a model's own reading of the rep's wishes,
//     is refused, also when feedback was posted beside it. The same record says how the request's turn
//     ended, so a caller can tell a turn that finished without a new version from one still at work.
//
//   A draft is to a person on the page, about something the page holds.  The contact is a published
//     person and every draft cites at least one published finding. An account with no finding gets no
//     draft. The address on a draft is a work address at the account's own domain or none.
//
//   A number is one a cited source states.  Every figure in the copy has to be in a finding the draft
//     cites, in the company's own facts, in a tool the account is recorded with, in a passage of
//     Cognition's knowledge that was offered word for word, or in the earlier messages the rep gave.
//
//   The day a source was published is a receipt, not copy.  A person writing to someone does not date
//     their own post back to them. Copy that gives the day a cited source was published is refused, and
//     told what was found (sourceDaysIn). A day that matters to the reader is not one of those: a day
//     still ahead, a deadline's own day, and a day the source's passage itself names all pass. The rep
//     asking for the date, or the reader needing it to tell which thing is meant, is said in so many
//     words with the draft (`sourceDates`) and kept on the version. Every source keeps its date where a
//     rep checks it: in the brief, in the references a save answers with, and on the account page.
//
//   The knowledge is the current one.  Cognition's knowledge is the skills and what Cognition's own pages
//     have changed since (lib/knowledge.ts). A proof can be quoted from either. A proof that an update
//     has changed or retired is refused, and the caller is told what replaced it. Each draft records the
//     skills' date and how recently those pages were checked.
//
//   Feedback shapes the copy and supplies no fact.  A note is the rep's words about wording, length, angle
//     or what to leave out. It is never read when a draft is checked, so nothing in it can make a claim pass.
//
//   Prose writes every draft, and the outreach agent checks it.  No model writes a first draft for Prose
//     to reword. The order is fixed: the server puts together a brief from the saved records
//     (lib/prose-brief.ts), Prose writes the email and the LinkedIn text from it with the angle, the ask
//     and the wording its own (lib/prose.ts), the server holds what it wrote to the brief, and the
//     outreach agent checks every statement and whose words it is against the sources before a rep is
//     shown anything (reviewDraft). The agent passes no copy in: what it supplies is which passages of
//     Cognition's knowledge to offer, and the rep's own words. A text is saved as a version only when
//     Prose wrote both parts and both passed the server's checks. That version waits, with no copy,
//     until the review has approved it, corrected it or rejected it (processingOf). A correction is the
//     agent's only way to change a word, and it is held close to what Prose wrote.
//
//   A rep's own edit is the rep's words.  A rep can change the email of a version they were shown, or
//     its LinkedIn text, in their Slack review (lib/outreach-edit.ts): one part to an edit, and the
//     other goes on as they were shown it. That text is the one thing Prose does not write and no model
//     touches: it is held to the server's checks and saved word for word as the next version
//     (saveRevision), under what the version it was made from was written for. When the rep asks the
//     agent to change it after that, the change is a new version, and Prose writes it.
//
//   A version written the earlier way is read as it was.  Before this, a model wrote the draft and Prose
//     reworded it. Such a version has a `polish` record and no `written` one. It is shown and sent where
//     that record shows it came through the check required then, and is never brought through now: the
//     rewrite path is gone, so one that did not come through has no copy, and a new version takes its
//     place. Nothing is migrated.
//
//   No message goes out with an em dash.  Prose is told so with every request (lib/prose.ts), and being
//     told is not the rule: the text is read at each place words can come in or go out (emDashIn). A
//     text Prose wrote that holds one is handed back to it once, like one that states a figure no source
//     does, and is not kept if it still holds one. A correction that holds one is not kept, a rep's own
//     edit that holds one is not saved, and the copy of a version that holds one, as a version saved
//     before this rule may, is not put in a review to send. That is the subject, the email body, which a
//     reply is sent as too, and the LinkedIn text in each of its uses. A link and an email address are
//     not read for it, and nothing is ever replaced in a text: copy that breaks the rule is written
//     again, by Prose or by the rep, or not at all.
//
// Nothing here sends a message, and nothing here writes to the account record. Drafts and notes are their
// own documents beside the accounts: outreach/<domain>.json, which also holds the requests, and
// outreach/feedback.json. The web draft dialog reads the first. Slack delivery reads the saved draft
// when a rep opens their private review in lib/outreach-delivery.ts. Both read the same versions, written
// the same way: no caller has a second way to a text.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { normalizeDomain, releaseId } from './domain.ts';
import { MONTHS } from './finding-end.ts';
import { currentKnowledge, quotableUpdates, type CurrentKnowledge, type PublishedUpdate } from './knowledge.ts';
import { MAX_BRIEF, PROSE, emDashIn, proseEmail, proseStatus, proseWrite, unsendable, type CopyKind, type EmailForm, type Forms, type LinkedinForm, type ProseDeps } from './prose.ts';
import { briefBlock, proseBrief, type BriefInput, type BriefSource, type BriefText } from './prose-brief.ts';
import { signalScope } from './signal-draft.ts';
import { findingTiming, latestDate, leadFinding, namedLead, orderedFindings, recommendationKey, retiredIds, savedOutreach, standingOutreach, standingSignalDraft, standingSignals, standsToday, withheldSignals } from './signals.ts';
import { blobClient, blobPrefix, now, readAccount, storeDir, storeKind, type Account, type AgenticTool, type Finding, type Person, type SignalSource } from './store.ts';

// The lengths the messaging guide sets (agent/skills/cognition-messaging, section 3). A test holds the two in step.
export const LIMITS = { subjectWords: 6, emailWords: 120, linkedinChars: 300 } as const;
const DRAFTS_KEPT = 30;
const REQUESTS_KEPT = 30;
const NOTES_KEPT = 200;
const NOTES_SHOWN = 12;

export type Proof = { quote: string; source: string; snapshot?: string };
// How Prose answered for one part of a version written the earlier way, the email body or the LinkedIn
// note, when a model wrote the draft and Prose reworded it. Nothing writes one any more.
//   candidate  a rewrite passed the mechanical check. It was the agent's to review, and is not the copy
//   unchanged  Prose returned the part as it was written
//   refused    Prose answered, and the mechanical check refused the rewrite. `reason` says what it changed
//   failed     Prose was asked and gave no rewrite: an error, a redirect, a timeout. `reason` says which
//   skipped    Prose was not asked: it was not set up, or the copy held what is not sent. `reason` says which
// The last two are a part Prose never processed. Neither is a review, and neither is read as one.
export type PartResult = { result: 'candidate' | 'unchanged' | 'refused' | 'failed' | 'skipped'; reason?: string };
// How one part stood when Prose was asked to write it, in the answer of a write that saved nothing.
//   written  Prose wrote it and it passed every check
//   refused  Prose wrote it, also when told what was wrong, and the server could not keep it. `reason` says why
//   failed   Prose was asked and wrote nothing: an error, a redirect, a timeout
//   skipped  Prose was not asked: it is not set up, or the brief held what is not sent
export type PartWritten = { result: 'written' | 'refused' | 'failed' | 'skipped'; reason?: string };
// One decision of the outreach agent's review on one part of what Prose wrote.
//   approve  every statement is one a cited source or an offered passage states, attributed as its source has it
//   correct  the same text with a statement, a hedge or an attribution put right. The corrected text is the copy
//   reject   it says what the sources do not, and no small correction mends it. The version has no copy
export type Decision = 'approve' | 'correct' | 'reject';
// The record of a version Prose wrote. `given` is the receipt of what was in its brief: which findings,
// which passages of Cognition's knowledge, which feedback notes, and whether a recommendation, the posts
// of the person's own that it links, the rep's words, earlier messages or the copy the rep had were in
// it. `unused` is the latest version the review rejected just before this one. Where it is set the brief
// was the evidence alone: the passages of those findings and posts, with the recommendation's note and
// every other reading of the research left out, and with none of that version's text and none of the
// review's reasons for rejecting it (`recommended` then says which recommendation's findings and posts
// they were, and not that its note was shown). None of those
// texts is kept here but the passages, which are Cognition's own words. `grounds` holds the figures the
// earlier messages stated, so the review can hold a correction to them without keeping the messages.
// `review` is the agent's decision on each part. `subject`, `email` and `linkedin` are set only by a
// correction, and are then the copy.
export type Written = {
  by: string;
  at: string;
  // The requests made to Prose for this version, a second ask of a part included.
  asks: number;
  forms: Forms;
  given: { findings: string[]; capabilities: Proof[]; notes: string[]; sender?: true; recommended?: true; posts?: true; asked?: true; correspondence?: true; previous?: string; unused?: string };
  grounds?: string[];
  review?: { at: string; email?: { decision: Decision; reason: string }; linkedin?: { decision: Decision; reason: string } };
  subject?: string;
  email?: string;
  linkedin?: string;
};
// What Prose did with a draft a model wrote, and what the agent's review made of the rewrite. This is the
// record of a version written the earlier way and is only read now. `status` sums up the parts:
//   candidate    a rewrite waited for the agent's review. Not the copy
//   accepted     the agent compared every rewrite with the draft and its evidence and kept one, as it was or corrected
//   declined     the agent compared every rewrite and kept the draft as written
//   kept         Prose answered for every part and left nothing to review: unchanged, or refused by the mechanical check
//   unavailable  a part was not processed: Prose was not set up, did not answer, or was not sent the copy
// `parts` is each part's own answer, and is what tells a failed or skipped part from a reviewed one. A
// record without it was written when polishing was optional. `asks` counts the times Prose was asked about
// the version. `candidate` is what Prose returned. `email` and `linkedin` were set only by a review, and
// are the copy.
export type Polish = {
  status: 'candidate' | 'accepted' | 'declined' | 'kept' | 'unavailable';
  provider: string;
  at: string;
  detail?: string;
  parts?: Partial<Record<CopyKind, PartResult>>;
  asks?: number;
  candidate?: { email?: string; linkedin?: string };
  email?: string;
  linkedin?: string;
  review?: { at: string; email?: { decision: 'accept' | 'refine' | 'decline'; reason: string }; linkedin?: { decision: 'accept' | 'refine' | 'decline'; reason: string } };
};
// The record of a version that is a rep's own edit (saveRevision): when it was saved, the version the
// rep was shown and edited from, and which part they edited. That part is the rep's text, word for word:
// the email unless `part` says the LinkedIn text, and one saved before the LinkedIn text could be edited
// names none. Everything else on the version is that earlier one's, as the rep was shown it.
export type Edited = { at: string; from: string; part?: CopyKind };
export type Draft = {
  // What the version was written for, when the rep selected something: a saved recommendation
  // (recommendationKey in lib/signals.ts), or one signal and the person its draft is to
  // (lib/signal-draft.ts). The two keys never read as each other. Absent on a version written for the
  // person in general.
  recommendationKey?: string;
  id: string;
  person: string;
  version: number;
  at: string;
  // Who it is to, from the account record and never from a model.
  to: { name: string; title: string; email?: string; linkedinUrl?: string };
  // The text as it was written: by Prose on a version with `written`, by the rep on one with `edited`,
  // by a model on an earlier one. What a rep is shown of it is copyOfDraft, and only where processingOf
  // says it is ready.
  email: { subject: string; body: string };
  linkedin: string;
  // Ids of the published findings it rests on, the one it opens with first, and the one Cognition claim
  // it makes. While a version Prose wrote waits for its review, `findings` is every finding its brief
  // held. The review names the ones the copy rests on, and from then on it is those.
  findings: string[];
  proof?: Proof;
  // The Cognition knowledge it was checked against: the skills' date, and how recently Cognition's own
  // pages had been compared with them. A rep reads this to know how far to trust a claim about Cognition.
  knowledge?: { snapshot: string; freshness: CurrentKnowledge['freshness']; checkedAt?: string };
  // Ids of the feedback notes it followed: on a version Prose wrote, the notes its brief held.
  feedback: string[];
  // Why this copy gives the day a cited source was published, in the specialist's words: the rep asked
  // for the date, or the reader needs it. Only on a version whose copy does give such a day.
  sourceDates?: string;
  // Set on every version Prose wrote, with what its brief held and how the review settled it. See
  // processingOf for whether a rep is shown this version at all, and copyOfDraft for which text.
  written?: Written;
  // Set on a version that is a rep's own edit of the email or the LinkedIn text they were shown, and on
  // no other. Such a version has neither `written` nor `polish`: nobody wrote it for the rep and nothing
  // reworded it.
  edited?: Edited;
  // Only on a version written the earlier way: what Prose did with the model's draft, and how the review
  // settled that. Never on a version with `written`.
  polish?: Polish;
  // The research run whose own turn had this version written: there only when Prose was asked in the
  // session of the account's open run (writeDraft). It is how a rep who asked for research and drafts
  // together is shown the draft that run wrote, and no other (draftOfRun in lib/outreach-delivery.ts). A
  // version written from a Slack thread or the account page has none, and neither has a rep's own edit.
  run?: string;
};
export type Note = {
  id: string;
  at: string;
  text: string;
  // Where it applies, and the account it was given on.
  scope: 'account' | 'everywhere';
  domain: string;
  // The draft it was about, and every draft that has followed it since.
  about?: string;
  used: { domain: string; draft: string }[];
};
// What a rep asked for through the outreach route (agent/channels/outreach.ts), and how its turn ended.
//   open       the turn it started has not ended. `drafts` already lists a version saved so far
//   drafted    the turn ended having saved at least one version, or settled the review of one saved
//              earlier, and the review did not reject every one of them. Each is listed in `drafts`, and
//              each says for itself whether it has copy to show
//   no_draft   the turn ended with no draft: it saved none, or the review rejected every version it
//              saved, which `drafts` still lists. `reply` is the agent's closing answer, which says why
//   failed     the turn failed, or never reported how it ended. `error` says which
//   cancelled  the turn was stopped
export type OutreachRequest = {
  recommendationKey?: string;
  // This selected request was admitted once every draft had to come through Prose. The account page
  // reads it to give a draft from before that one automatic replacement (apps/web/lib/outreach.ts).
  proseRequired?: true;
  id: string;
  at: string;
  // Which field the caller used: `note` asks something of one draft, `feedback` is kept for later ones.
  // It is never worked out from the words. A rep's own edit of an email or of a LinkedIn text opens no
  // request: it is saved as they wrote it, with no turn (saveRevision).
  kind: 'draft' | 'feedback';
  person?: string;
  // The rep's words as posted: the direction for this draft, or the feedback.
  words?: string;
  // Earlier messages between the rep and the person, as the rep posted them with the request. The server
  // hands them to Prose itself, so they do not depend on a model passing them on. They are held only
  // while the request is open: its end takes them off the record, and no readback returns them.
  correspondence?: string;
  // The release whose session was sent it, on a deployed server. An account has one drafting session a
  // release (sessionAddress in lib/domain.ts), so this and the domain name the session.
  release?: string;
  status: 'open' | 'drafted' | 'no_draft' | 'failed' | 'cancelled';
  endedAt?: string;
  // Ids of the versions saved in its session while it was open, for the person it named if it named one.
  drafts: string[];
  reply?: string;
  error?: string;
};
type DraftsDoc = { domain: string; drafts: Draft[]; requests?: OutreachRequest[] };
type FeedbackDoc = { notes: Note[] };
// Text a proof may be quoted from: Cognition's knowledge as this server holds it. The mounted skills are
// handed in by the tool. The passages of the updates published since are added here (quotableUpdates).
export type Knowledge = { source: string; snapshot?: string; text: string };
// What drafting reads of the current knowledge: all three topics.
const TOPICS = ['product', 'positioning', 'use_case'] as const;

// ---------------------------------------------------------------- Documents
const FEEDBACK = 'feedback';
const safeName = (name: string) => {
  if (!/^[a-z0-9.-]+$/.test(name) || name.includes('..')) throw new Error('Not an outreach document: ' + name);
  return name;
};
const fileFor = (name: string) => join(storeDir(), 'outreach', safeName(name) + '.json');
const blobFor = (name: string) => `${blobPrefix()}/outreach/${safeName(name)}.json`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function load<T>(name: string): Promise<{ doc: T | null; version: string | null }> {
  if (storeKind() === 'blob') {
    const found = await (await blobClient()).read(blobFor(name));
    return found ? { doc: JSON.parse(found.text) as T, version: found.version } : { doc: null, version: null };
  }
  try {
    return { doc: JSON.parse(await readFile(fileFor(name), 'utf8')) as T, version: null };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { doc: null, version: null };
    throw error;
  }
}
// One writer at a time in this server. In the hosted store a write names the version it read, and a
// change is applied again to the newer copy when another server wrote first, so a change is always a
// function of the document it is handed.
const chains = new Map<string, Promise<unknown>>();
function update<T>(name: string, make: () => T, change: (doc: T) => void): Promise<T> {
  const next = (chains.get(name) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      for (let attempt = 0; ; attempt++) {
        const { doc: found, version } = await load<T>(name);
        const doc = found ?? make();
        change(doc);
        const text = JSON.stringify(doc, null, 2);
        if (storeKind() === 'blob') {
          if (await (await blobClient()).write(blobFor(name), text, version)) return doc;
          if (attempt >= 20) throw new Error('The outreach record kept changing and could not be saved.');
          await sleep(20 + Math.random() * 40 * (attempt + 1));
          continue;
        }
        const file = fileFor(name);
        await mkdir(dirname(file), { recursive: true });
        const temporary = file + '.' + randomUUID() + '.tmp';
        await writeFile(temporary, text);
        await rename(temporary, file);
        return doc;
      }
    });
  chains.set(name, next);
  return next;
}
// The drafts saved for an account, as they may be read. A draft that cites a withheld finding was written
// from a post attributed to somebody on a provider’s word alone (withheldSignals in lib/signals.ts), so
// it is withheld whole, with any rewrite of it, whatever else it cites. It is not read back to a rep, not
// handed to the next draft as the last one, and not sent to Prose.
//
// A draft that cites a finding the research has since retired is withheld the same way (retiredIds in
// lib/signals.ts). Its copy was written from a claim the account no longer publishes, and the account
// page already shows no draft that cites a finding it does not hold, so a rep is not handed in Slack what
// the page would not show them. Those two are all a draft is judged by here: one whose findings have aged
// or been resolved is read as it was.
// Nothing is deleted or rewritten for this. The document keeps every draft as saved, a version number is
// never reused, and a withheld draft is read again as soon as the handle is confirmed or the finding is
// published again.
const readable = (drafts: Draft[], account: Account | null) => {
  const off = account ? [...withheldSignals(account).findings, ...retiredIds(account)] : [];
  return off.length ? drafts.filter((draft) => !draft.findings.some((id) => off.includes(id))) : drafts;
};
// Whether a version written for one saved recommendation may still be read as that recommendation's: the
// account still holds that very recommendation for the person, and it is one a rep may be shown. A version
// saved for no recommendation in particular is not held to one. The account page reads a draft by the
// same key and shows none for a recommendation it does not draw.
const STALE_ADVICE = 'It was written for a recommendation that has since changed or been withdrawn.';
const STALE_SIGNAL = 'It was written from a signal that has since changed or been withdrawn.';
// A version written from one signal is held to that signal the same way: the account still publishes the
// finding, it reads as it did when the version was written, sources and all, and the person is still
// published (standingSignalDraft in lib/signals.ts). Otherwise it is nobody's draft any more.
const forStandingAdvice = (draft: Draft, account: Account | null) => {
  if (!draft.recommendationKey) return true;
  const signal = signalScope(draft.recommendationKey);
  if (signal) return Boolean(account && signal.person === draft.person && standingSignalDraft(account, signal.signal, draft.person)?.key === draft.recommendationKey);
  const current = account ? savedOutreach(account, draft.person) : undefined;
  return Boolean(account && current && recommendationKey(current) === draft.recommendationKey && standingOutreach(account, undefined, draft.person)?.version);
};
// Every reader of saved drafts reads through this. `account` is handed in by a caller that already holds it.
const draftsOf = async (domain: string, account?: Account | null) => readable((await load<DraftsDoc>(domain)).doc?.drafts ?? [], account === undefined ? await readAccount(domain) : account);
const notesOf = async () => (await load<FeedbackDoc>(FEEDBACK)).doc?.notes ?? [];
const applies = (note: Note, domain: string) => note.scope === 'everywhere' || note.domain === domain;
const latestFor = (drafts: Draft[], person: string) => drafts.filter((draft) => draft.person === person).sort((a, b) => b.version - a.version)[0];
// A turn that drafts is over in minutes. A request still open after this long is read as one whose turn
// never reported its end, so no caller waits on it and it holds no feedback back. The record is not
// rewritten on read, and an end that arrives late is still recorded.
export const REQUEST_OPEN_MS = 15 * 60_000;
const NO_END = 'The turn did not report how it ended. Ask again.';
const asRead = (request: OutreachRequest, nowMs: number): OutreachRequest => (request.status === 'open' && nowMs - Date.parse(request.at) > REQUEST_OPEN_MS ? { ...request, status: 'failed', error: NO_END } : request);
const requestsOf = async (domain: string, nowMs: number) => ((await load<DraftsDoc>(domain)).doc?.requests ?? []).map((request) => asRead(request, nowMs));
// Whether a request was sent to the session this code is running in. After a deploy an account can have
// a session on each of two releases, and each answers only what it was sent: a request of the other one
// is not handed to this one's brief, holds none of its feedback back, and counts none of its drafts.
const here = (request: OutreachRequest) => (request.release ?? '') === releaseId();
// The requests this session is answering now.
const openOf = async (domain: string, nowMs: number) => (await requestsOf(domain, nowMs)).filter((request) => request.status === 'open' && here(request));
// Whether a request bears on a draft to this person: it named them, or it named nobody.
const concerns = (request: OutreachRequest, person: string) => !request.person || request.person === person;

// ---------------------------------------------------------------- Words
const line = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
// Copy keeps its paragraphs and loses stray spacing.
const copyOf = (value: unknown) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : '');
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const numbers = (text: string) => [...new Set((text.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((figure) => String(Number(figure.replace(/,/g, '')))))];
// The figures a piece of copy states. A length of time in minutes is the ask (“a 20-minute look”), not a claim.
export const numbersIn = (text: string) => numbers(text.replace(/\b\d+[-\s]?min(?:ute)?s?\b/gi, ' '));
const linksIn = (text: string) => (text.match(/https?:\/\/[^\s)>\]]+/g) ?? []).map((link) => link.replace(/[.,;:!?]+$/, '')).sort();
// Letters and digits only, in order, so two texts that differ in quotes, dashes or emphasis still match.
const wordsIn = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Whether a text states a quotation: the same words in the same order, and enough of them to be one.
// The knowledge is markdown, so it is compared as written and never read as a web page.
export const states = (text: string, quote: string) => {
  const wanted = wordsIn(quote);
  return wanted.split(' ').length >= 4 && (' ' + wordsIn(text) + ' ').includes(' ' + wanted + ' ');
};
// Every capitalised word, whether it only opens a sentence, and whether it is the first word of the copy.
function capitalised(text: string) {
  const found: { word: string; opens: boolean; leads: boolean }[] = [];
  for (const match of text.matchAll(/\p{Lu}[\p{L}\p{N}'’&.-]*/gu)) {
    const word = match[0].replace(/[.'’&-]+$/, '').replace(/['’]s$/, '');
    const ahead = text.slice(0, match.index);
    if (word.length > 1) found.push({ word, opens: /(?:^|[.!?:]|\n)\s*$/.test(ahead), leads: !ahead.trim() });
  }
  return found;
}
// Words a message can hold with a capital that name nobody: the days of the week, the months, and the
// short forms an engineer writes. Any other word with a capital inside a sentence is read as a name. A
// month or a weekday is no name, and what it says about when is held elsewhere: the number beside it has
// to be one a source states, the day a source was published is refused (sourceDaysIn), and the review
// reads what it is attached to.
const NAMELESS = new Set([...MONTHS, ...MONTHS.map((month) => month.slice(0, 3)), 'sept', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'ai', 'pr', 'prs', 'ci', 'api', 'apis', 'ok', 'linkedin']);
// The words of a text, as a set to look a name up in.
export const knownWords = (text: string) => new Set(wordsIn(text).split(' ').filter(Boolean));
// The names a text holds that the brief it was written from does not: a person, a company, a product or a
// customer brought in from nowhere. `known` is the words of that brief. Only a capitalised word inside a
// sentence is read. The first word of a sentence has its capital whatever it is, so it cannot be told
// from a name by its letters, and a sentence that opens on a name nobody gave is the review's to catch:
// it checks every statement against its source (reviewDraft). “I’m” and “I’d” name nobody.
export function unknownNames(text: string, known: Set<string>): string[] {
  const strange = ({ word }: { word: string }) => wordsIn(word).split(' ').some((part) => part.length > 1 && !known.has(part) && !NAMELESS.has(part));
  return [...new Set(capitalised(text).filter((entry) => !entry.opens && !/^I['’]/.test(entry.word)).filter(strange).map((entry) => entry.word))];
}
const longWords = (text: string) => wordsIn(text).split(' ').filter((word) => word.length > 3);
// Why a corrected text is not a correction of what Prose wrote, or null when it is one. A correction puts
// a statement, a hedge or an attribution right. A text that is mostly other words, or that leaves most of
// the message out, is a new message, and no model writes one.
export function notACorrection(written: string, corrected: string): string | null {
  const [base, after] = [longWords(written), longWords(corrected)];
  const kept = new Set(base);
  if (after.length && after.filter((word) => !kept.has(word)).length / after.length > 0.3) return 'Too much of it is new wording: that is a rewrite and not a correction.';
  if (base.length >= 8 && after.length * 2 < base.length) return 'It leaves out most of what Prose wrote.';
  return null;
}
// Said of a text that cannot go out as it is punctuated (emDashIn in lib/prose.ts): to Prose when it is
// asked again, and to the specialist of a correction.
const EM_DASH = 'It uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.';
const overLimit = (kind: CopyKind, text: string) =>
  kind === 'email'
    ? words(text) > LIMITS.emailWords
      ? `the email body is ${words(text)} words and the limit is ${LIMITS.emailWords}`
      : null
    : text.length > LIMITS.linkedinChars
      ? `the LinkedIn note is ${text.length} characters and the limit is ${LIMITS.linkedinChars}`
      : null;

// ---------------------------------------------------------------- Dates in the copy
// Every way copy writes one calendar day: “November 2”, “Nov. 2nd”, “2 November”, “the 2nd of Nov”, and
// the whole day as 2026-11-02. A month's name beside some other number is not that day: “November 20”
// and “November 2026” are not November 2. “May” is a month only with its capital.
function dayWritten(text: string, date: string): string[] {
  const [year, month, dayOfMonth] = date.split('-');
  const name = MONTHS[Number(month) - 1];
  if (!name || !Number(dayOfMonth)) return [];
  const [left, right] = ['(?<![\\p{L}\\p{N}])', '(?![\\p{L}\\p{N}])'];
  const named = name === 'may' ? 'M(?:ay|AY)' : `(?:${name}|${name.slice(0, 3)}${name === 'september' ? 't?' : ''}\\.?)`;
  const numbered = `0?${Number(dayOfMonth)}(?:st|nd|rd|th)?`;
  const shapes = [`${named}\\s+(?:the\\s+)?${numbered}`, `${numbered}\\s+(?:of\\s+)?${named}`, `${year}-${month}-${dayOfMonth}`];
  const read = text.normalize('NFKC');
  return shapes.flatMap((shape) => [...read.matchAll(new RegExp(left + shape + right, name === 'may' ? 'gu' : 'giu'))].map((match) => match[0]));
}
const FULL_DAY = /^\d{4}-\d{2}-\d{2}$/;
// The days a piece of copy gives that are only the day a cited source was published, each as the copy
// writes it. “On November 2 you posted … and in a separate post on November 2 …” is how a record reads
// and not how a person writes to someone about what they said, so a text is not kept with one unless
// the specialist says why it is there (writeDraft).
//
// Only a source dated to the day is read, and only for that day. Three kinds of day are not such a day
// and are never returned, because they are what the reader acts on:
//   a day still ahead on the day asked, which no post was published on
//   a deadline's own day, where the finding is one and that day is its date
//   a day a cited passage itself names, which is then what the source says and not when it said it
// A month or a year alone, a weekday and “last week” are left to the writer.
//
// What is read of each: a finding with its sources, or the posts a recommendation links, which are
// sources with a day of their own and are no finding.
export type Dated = { kind?: string; date?: string; sources: { date?: string; passage?: string }[] };
export function sourceDaysIn(copy: string, findings: Dated[], nowMs = Date.now()): string[] {
  const published = [...new Set(findings.flatMap((finding) => finding.sources.map((source) => source.date)).filter((date): date is string => typeof date === 'string' && FULL_DAY.test(date)))];
  const found: string[] = [];
  for (const day of published) {
    if (Date.parse(day + 'T00:00:00.000Z') > nowMs) continue;
    if (findings.some((finding) => (finding.kind === 'Deadline' && finding.date === day) || finding.sources.some((source) => dayWritten(source.passage ?? '', day).length > 0))) continue;
    found.push(...dayWritten(copy, day));
  }
  // Each wording once, however often the copy repeats it.
  const seen = new Set<string>();
  return found.filter((text) => {
    const key = text.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
// Said to Prose when it is asked again, and to the specialist when the text still could not be kept.
const SOURCE_DAY = (days: string[]) =>
  `It gives the day a source was published: ${days.map((day) => `“${day}”`).join(', ')}. A person does not date someone’s own post or page back to them. Say what it says and leave the day out: “your post on the build queue”, not “your post on November 2”. Two sources from one day are two things they said, never two dates. A deadline, or a day still ahead, is not this and stays.`;
// Added for the specialist alone, who can say that the rep asked for the date.
const SOURCE_DAY_WHY = 'If the rep asked for the date in so many words, or the reader needs the day to tell which thing is meant, call write_draft again with `sourceDates` and say which.';

// ---------------------------------------------------------------- The account, as a draft may use it
const published = (account: Account) => Object.values(account.people).filter((person) => person.publishedAt);
// A work address at the account's own domain. Any other address a lookup returned may be a personal one,
// and a draft does not carry it.
const workEmail = (person: Person, domain: string) => {
  if (person.email.status !== 'found' || !person.email.value) return undefined;
  const host = normalizeDomain(person.email.value);
  return host.ok && (host.domain === domain || host.domain.endsWith('.' + domain)) ? person.email.value : undefined;
};
const contactOf = (person: Person, domain: string) => {
  const email = workEmail(person, domain);
  return { name: person.name, title: person.title, ...(email ? { email } : {}), ...(person.linkedinUrl ? { linkedinUrl: person.linkedinUrl } : {}) };
};

// ---------------------------------------------------------------- The current Cognition knowledge
const GENERIC = new Set(['devin', 'cognition', 'with', 'from', 'that', 'this', 'were', 'been', 'have', 'will', 'only', 'than', 'they', 'their', 'your', 'into', 'also', 'each', 'more', 'most', 'over', 'when', 'which', 'what', 'about', 'after', 'before', 'through', 'every']);
const distinct = (text: string) => [...new Set(longWords(text))].filter((word) => !GENERIC.has(word));
// The update that has changed or retired what a proof still says, if there is one. Every figure about
// Cognition reaches the copy through the proof (the grounding rule), so the proof is what is compared.
//   The proof is about the same thing: it shares words with what the update says came before.
//   And it is the earlier fact: it states a figure only the earlier fact has (“$80” once the price is
//     $100). Where the earlier fact has no figure of its own, the shared words decide.
// A proof quoted from the update's own passage is the current fact and is never refused by that update.
export function supersededBy(quote: string, updates: PublishedUpdate[]): PublishedUpdate | undefined {
  if (!quote) return undefined;
  const [figures, quoted] = [numbers(quote), new Set(longWords(quote))];
  return updates.find((update) => {
    if (update.change === 'new' || update.sources.some((source) => states(source.passage, quote))) return false;
    const retired = update.change === 'retired';
    const earlier = [update.supersedes, ...(retired ? [update.title, update.statement] : [])].filter(Boolean).join(' ');
    if (!earlier) return false;
    const stands = retired ? [] : numbers([update.statement, ...update.sources.map((source) => source.passage)].join(' '));
    const gone = numbers(earlier).filter((figure) => !stands.includes(figure));
    const shared = distinct(earlier + ' ' + update.title).filter((word) => quoted.has(word)).length;
    if (gone.length) return shared >= 2 && gone.some((figure) => figures.includes(figure));
    return shared >= (retired ? 2 : 3);
  });
}
const UNCHECKED = {
  stale: 'Cognition’s own pages have not been checked in the last three days, so a recent change to a product, a price or a customer story may be missing from this draft. Tell the rep.',
  never_checked: 'Cognition’s own pages have not been checked on this server, so the draft rests on the skills as written. Tell the rep.',
  unavailable: 'The changes published since the skills were written could not be read, so the draft rests on the skills as written. Tell the rep.',
} as const;
const replacedBy = (update: PublishedUpdate) =>
  `Cognition’s own pages have changed this since the skill was written: “${update.title}”${update.date ? ` (${update.date})` : ''}. ${update.statement} ` +
  (update.change === 'retired' ? 'It is retired, so leave the claim out.' : 'Use the update instead, quoting its passage as the proof, or leave the claim out.');
const findingDate = (finding: Finding) => finding.date ?? latestDate(finding.sources);
// Everything a cited finding says, for checking the copy's figures against.
const findingText = (finding: Finding) => [finding.title, finding.summary, finding.unknown, finding.date, finding.team, ...finding.sources.flatMap((source) => [source.passage, source.date, source.title])].filter(Boolean).join(' ');
const companyText = (account: Account) => [account.identity.name, account.identity.headcount, account.identity.foundedYear, account.identity.summary, account.identity.description].filter(Boolean).join(' ');
// Every figure a piece of copy may state: the company's own facts, the contact's title, the findings the
// copy cites and the one proof quoted. A draft and a rep's own edit of one are held to the same set.
const groundsOf = (account: Account, person: Person, cites: Finding[], quote?: string) => numbers([companyText(account), person.title, ...cites.map(findingText), quote ?? ''].join(' '));
const researched = (account: Account | null): account is Account => account?.identity.status === 'resolved';
const NOT_RESEARCHED = (domain: string) => `No research is saved for ${domain}. Drafts are written from a researched account, so research it first.`;
// A draft asked for from one signal is that signal's, as it read when the rep asked, to the person named.
const SIGNAL_CHANGED = 'That signal changed or was withdrawn, or no person is named for its draft. Reopen the account before drafting.';
const FROM_SIGNAL =
  'The rep asked for a draft from this one signal. It is the finding marked `selected`, and the message opens on it: what its own sources say, in the account’s terms, to this person. Pass `finding` and `findingVersion` to write_draft, with no `recommendationVersion` and no `findings`: Prose’s brief then holds this finding with its own sources and no other finding, and nothing of the account’s recommendation. Cite it in review_draft. Have nothing written from the account’s recommendation, the strongest finding or a general pitch in its place, and reject a text that opens on anything else. When its sources do not carry a message to this person, have no draft written: say what is missing in one sentence.';
// A rep can choose who a signal's draft is to when the record names nobody on the account for it. The
// record then shows no tie between that person and the finding, and the draft is not to invent one.
// Prose is told so in its brief (lib/prose-brief.ts), and the review is told what to hold its text to.
const REP_CHOSE =
  'The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it. Prose is told so, and to write to them about it as something at their company, saying whose words a source is. In your review, a text that says they said it, own it, lead it or work on it, or that asks a question which assumes they do, is one to correct or reject. If nothing connects it to what the brief says of them, say so to the rep and have no draft written.';
// What a write for one signal is told when the signal it names is not the one the account holds now.
const SIGNAL_MOVED =
  'The draft was asked for from one signal, and it is written from that signal as it reads now: pass the selected `finding` with the `findingVersion` its brief gave, and no `recommendationVersion`. If the signal changed or was withdrawn, read its brief again.';
// Whether the record ties a person to a finding: it names them, or one of its sources is theirs. The
// first is the research's reading and the second is whose words a source is. Neither says the work is
// theirs, and Prose's brief says which of the two holds for each finding (lib/prose-brief.ts).
const isPerson = (person: Person) => (entry?: { name?: string; key?: string }) => Boolean(entry) && (entry!.key === person.key || (!entry!.key && wordsIn(entry!.name ?? '') === wordsIn(person.name)));
const namedIn = (finding: Finding, person: Person) => finding.people.some((entry) => isPerson(person)(entry));
const tiedTo = (finding: Finding, person: Person) => namedIn(finding, person) || finding.sources.some((source) => isPerson(person)(source.author));
// A brief is read, and a draft written, on any day after the research. How each finding stands on that
// day comes with it (findingTiming in lib/signals.ts), and these say what that means for the copy. They
// advise and refuse nothing: whether a rep still wants a message about work that has aged is the rep's
// call, made knowing that it has.
const TIMING_GUIDE =
  'Each finding’s `timing.stands` says how it stands today. `current`: a rep can raise it as it is, until `until`. `due`: it falls due on a date still ahead, and is current until then. `aged`: the days it was judged worth raising have run out, or the date it fell due on has passed, and no later source says where it stands. `resolved`: a source says the work is finished or decided. `undated`: no source states a month or a day. Prose is told the same of each finding in its brief, and is told to open the message on a finding that is `current` or `due` where the brief holds one. For a recommendation the rep chose, the brief holds the findings it cites and one of those leads, also where it has aged. A dated passage can support a past observation and a discovery question. In your review, a text that writes of an `aged`, `resolved` or `undated` finding as work going on now is one to correct or reject: at most it asks whether the work still stands. Say so to the rep.';
// The dates in a brief are there to be judged by and checked against. This says what they are not.
const DATE_GUIDE =
  'Every finding and source here carries its date so that you can judge how it stands today and the rep can check it. That date is a receipt, not copy. Prose is told to refer to what the person said or the team did by what it says, as someone who read it would: “your post on the build queue”, never “your post on November 2”. Two sources from one day are two things they said, not two dated events. A date belongs in the copy only when the reader acts on it, such as a deadline or a day still ahead, or when the rep asked for it. A text that gives the day a cited source was published is not kept, unless you tell write_draft why with `sourceDates`.';
const NOTHING_CURRENT =
  'No finding on this account is current today: each has aged past the days it was judged worth raising, is resolved, or is undated. Nothing here shows what the team is carrying now. Tell the rep the research needs a refresh before outreach. If the rep still wants a draft, have it written: Prose is told how each finding stands. In your review, hold the text to it: nothing as present work, at most a question whether it still stands. Say in your reply which findings have aged.';
const NOT_CURRENT = (ids: string[]) =>
  `No finding this draft cites is current today (${ids.join(', ')}): each has aged past the days it was judged worth raising, is resolved, or is undated. Tell the rep, and say that a refresh would show where the work stands now.`;
// Prose writes every draft, so a server without Prose has nothing to write one with. The brief says so
// before anything is asked. `via` names the setting and never its value.
const NO_PROSE = (via: string) =>
  `Prose is not set up on this server (${via}). Prose writes every draft, so there is nothing to write one with: write_draft would save no version. Do not call it, and write no draft yourself. Keep the rep’s feedback if they gave some, then tell the rep in one sentence that drafting needs Prose set up on this server.`;
// What to do about a latest version no rep has seen.
const UNREVIEWED =
  'It is the latest version and its review never ran. Unless the rep now asks for something different, do not have it written again: check `awaitingReview` against its evidence and settle it with review_draft.';
const NOT_THROUGH = 'Nothing brings it through now. Have a new version written with write_draft.';
// How the specialist is to read what the rep posted. The kind was decided by the field the caller used.
const ASKED = {
  direction:
    'The rep’s direction for this one draft, in their words. The server hands it to Prose as posted, and Prose follows it as far as the findings and Cognition’s knowledge support it. It is not feedback: do not call record_feedback with it.',
  plain: 'The rep asked for a draft and added nothing. No feedback was given: do not call record_feedback.',
  feedback: 'The rep gave this as feedback on a draft. Keep it with record_feedback in exactly these words, then have the draft written again with `revise`. Nothing else the rep said is feedback.',
  correspondence:
    'Earlier messages between the rep and this person, as the rep posted them. The server puts them in Prose’s brief itself, whole: do not pass them again as `correspondence`, and do not summarise them. Have the email written as a `reply` when the rep asked for an answer to them, and check what the text says of them against these words.',
} as const;
const NOT_FEEDBACK =
  'Not kept. The rep asked for a draft here and gave no feedback, so nothing in this request is feedback. What the rep added is a direction for this one draft: the server hands it to Prose as posted, so keep nothing, and go on to read the brief and have the draft written.';
const NOT_POSTED = (posted: OutreachRequest[]) =>
  `Not kept. Those are not the words the rep posted as feedback. The feedback in this request is ${posted.map((request) => `“${request.words}”${request.person ? ` (on the draft for ${request.person})` : ''}`).join(' and ')}. Keep that, in those words, and nothing else: a direction for a draft, and your own reading of what the rep wants, are not feedback.`;
// Two wordings of the same words: the letters and digits in order, whatever the quotes, case or stops.
const sameWords = (a: string, b: string) => (wordsIn(a) || line(a)) === (wordsIn(b) || line(b));
// Which of the requests this session is answering the words are the feedback of. It refuses anything
// else, and it never chooses for the model: words that are not a posted feedback are not kept, and
// feedback posted about one person's draft is not kept for another's.
function postedAs(asked: OutreachRequest[], text: string, person?: string) {
  const posted = asked.filter((request) => request.kind === 'feedback' && request.words);
  if (!posted.length) throw new Error(NOT_FEEDBACK);
  const same = posted.filter((request) => sameWords(request.words!, text));
  if (!same.length) throw new Error(NOT_POSTED(posted));
  const match = person ? (same.find((request) => request.person === person) ?? same.find((request) => !request.person)) : same[0];
  if (!match) throw new Error(`Not kept. The rep gave that feedback on the draft for “${same[0].person}”, not for “${person}”. Keep it for that person, or leave the person out.`);
  return match;
}

// ---------------------------------------------------------------- Requests
// The route records what the rep asked for before it starts the turn, and how the turn ended after it.
// Which kind a request is comes from the field the caller used and is never worked out from the words:
// a rep who writes “draft a short email about the strongest finding” beside a saved draft has asked for
// a draft, and a model that reads it as a comment on the saved one cannot keep it (recordFeedback).
//
// A request belongs to the session it is sent to, which is the account's session on the release that
// took the post. `release` is that release, and is given only where a test stands in for another one.
type Ask = { recommendationKey?: string; kind: OutreachRequest['kind']; person?: string; words?: string; correspondence?: string; release?: string };
// How much of what a rep posts is kept. Feedback is a note, and a note is short. A direction can carry
// what the rep knows that no record holds, such as how they met the person, so it is given more room.
export const WORDS_KEPT = { draft: 1_500, feedback: 400 } as const;
export const CORRESPONDENCE_KEPT = 4_000;
// Adds a request to the document it is handed, under the next id.
function addRequest(doc: DraftsDoc, ask: Ask): OutreachRequest {
  const held = doc.requests ?? [];
  const release = ask.release ?? releaseId();
  const number = Math.max(0, ...held.map((entry) => Number(entry.id.replace(/^request-/, '')) || 0)) + 1;
  const words = line(ask.words).slice(0, WORDS_KEPT[ask.kind]);
  // Kept with its paragraphs, and with every address and number to call taken out, as in any brief.
  const correspondence = briefBlock(ask.correspondence, CORRESPONDENCE_KEPT);
  const request: OutreachRequest = { id: 'request-' + number, at: now(), kind: ask.kind, ...(ask.recommendationKey ? { recommendationKey: ask.recommendationKey, proseRequired: true } : {}), ...(ask.person ? { person: ask.person } : {}), ...(words ? { words } : {}), ...(correspondence ? { correspondence } : {}), ...(release ? { release } : {}), status: 'open', drafts: [] };
  doc.requests = [...held, request].slice(-REQUESTS_KEPT);
  return request;
}
export async function openRequest(domain: string, ask: Ask) {
  const out: { request?: OutreachRequest } = {};
  await update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    out.request = addRequest(doc, ask);
  });
  return out.request!;
}

// A request for one person's draft with nothing added is the same request whoever posts it, and two
// callers can post it at the same moment: each read the record, saw nobody asking, and asked. Reading
// and then opening is two steps, so both would open one and two turns would draft. This is the one step.
// In a single write of the record it looks for a request this session is still answering for that person,
// a draft with no words, and hands it back as `joined`. Only when there is none does it open one. The
// write names the version it read (update), so of two servers that both found none, one writes, and the
// other reads again, finds that request and joins it.
//
// Whoever is told `joined` starts no turn and closes nothing: the request is the caller's who opened it,
// its turn's end closes it by id, and everybody who joined reads that end from the same record. A request
// that carries a direction or feedback is somebody's own words and is never joined or handed out here
// (openRequest). Neither is one that has ended, one read as failed for never reporting its end, or one a
// session on another release is answering.
export async function claimDraftRequest(domain: string, person: string, nowMs = Date.now(), key?: string) {
  const out: { request?: OutreachRequest; joined?: boolean } = {};
  await update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    const outstanding = (doc.requests ?? []).find((request) => request.kind === 'draft' && request.person === person && request.recommendationKey === key && !request.words && here(request) && asRead(request, nowMs).status === 'open');
    out.joined = Boolean(outstanding);
    out.request = outstanding ?? addRequest(doc, { kind: 'draft', person, recommendationKey: key });
  });
  return { request: out.request!, joined: out.joined! };
}

export type RequestEnd = { outcome: 'completed' | 'failed' | 'cancelled'; reply?: string; error?: string };
// Records how the turn that answered these requests ended, and returns the ones it closed. Only a request
// still open is closed, so an end reported twice changes nothing. A turn that completed with no version
// saved keeps the agent's closing answer, which is where it says why it did not draft.
//
// A turn whose every version the review rejected has drafted nothing a rep can be shown. It ends as
// `no_draft` like one that saved none, with the versions still listed and the agent's answer kept, since
// that answer is where it says what the text said that no source does. Reported as `drafted`, a caller
// was told a draft had been written when none could be read. A version still waiting for its review is
// not a rejection: the next turn settles it, so a request that lists one is `drafted` as before, and so
// is one whose version is no longer among those kept.
//
// The ids are the ones the ending turn's own session was sent (agent/channels/outreach.ts). An id is
// given to one session and is never reused on the account, so a turn that ends on one release closes
// nothing that a session on another release is still answering.
export async function closeRequests(domain: string, ids: string[], end: RequestEnd) {
  const closed: OutreachRequest[] = [];
  if (!ids.length) return closed;
  await update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    closed.length = 0;
    for (const request of doc.requests ?? []) {
      if (!ids.includes(request.id) || request.status !== 'open') continue;
      const drafted = request.drafts.some((id) => {
        const version = doc.drafts.find((draft) => draft.id === id);
        return !version || processingOf(version).state !== 'rejected';
      });
      request.status = end.outcome === 'completed' ? (drafted ? 'drafted' : 'no_draft') : end.outcome;
      request.endedAt = now();
      // The earlier messages were held for this turn's brief and for nothing after it.
      delete request.correspondence;
      const reply = copyOf(end.reply).slice(0, 2000);
      if (request.status === 'no_draft' && reply) request.reply = reply;
      if (request.status === 'failed') request.error = line(end.error).slice(0, 400) || 'The turn failed.';
      closed.push(request);
    }
  });
  return closed;
}

// What a draft is written from, read from the saved records. It asks no provider and needs no open run.
// `nowMs` is the day it is read on, which decides how each finding stands and whether a saved reason to
// write now is still handed on.
//
// `from` is the one signal the rep asked for a draft from, with the version the request was admitted
// with (standingSignalDraft in lib/signals.ts). The brief is then that signal's: it leads the findings and
// is marked `selected`, the last draft handed on is the last one written from it to this person, and the
// account's recommendation is not in the brief at all, so nothing in it pulls the draft toward another
// angle. A signal that has changed since, or names no person, ends the request.
export async function outreachBrief(domain: string, personKey?: string, nowMs = Date.now(), version?: string, from?: { finding: string; version: string }) {
  const account = await readAccount(domain);
  if (!researched(account)) return { ready: false as const, note: NOT_RESEARCHED(domain) };
  const group = published(account);
  if (!group.length) return { ready: false as const, note: `The account at ${domain} has no published person to write to.` };
  if (personKey && !account.people[personKey]?.publishedAt) return { ready: false as const, note: `“${personKey}” is not a published person at ${domain}.`, contacts: group.map((person) => ({ key: person.key, name: person.name, title: person.title })) };
  const signal = from && personKey ? standingSignalDraft(account, from.finding, personKey) : undefined;
  if (from && (version || signal?.version !== from.version)) return { ready: false as const, note: SIGNAL_CHANGED };
  const chosen = personKey ?? account.outreach?.person ?? account.recommendation?.person;
  const person = chosen ? account.people[chosen] : undefined;
  if (!person?.publishedAt) return { ready: false as const, note: 'No contact is recommended for this account. Name the person to write to by key.', contacts: group.map((entry) => ({ key: entry.key, name: entry.name, title: entry.title })) };
  // In the order the page lists them on the day the brief is read, with the same finding leading. A
  // finding or a tool that is withheld is not in a brief: it rests on a post attributed to somebody on a
  // provider’s word alone (standingSignals in lib/signals.ts), and a draft is never written from one.
  const recommended = standingOutreach(account, nowMs, person.key);
  if (version && version !== recommended?.version) return { ready: false as const, note: 'That recommendation changed or was withdrawn. Reopen the account before drafting.' };
  const signals = standingSignals(account);
  // The finding the recommended outreach was recorded to lead with leads here too, as on the page.
  const named = namedLead(account, nowMs);
  const findings = orderedFindings(signals, nowMs, named);
  const linked = new Set(signal ? [signal.finding.id] : version ? recommended?.findings : []);
  if (linked.size) findings.sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)));
  const lead = leadFinding(signals, nowMs, named);
  const timings = findings.map((finding) => findingTiming(finding, nowMs));
  const [drafts, notes, open] = [await draftsOf(domain, account), await notesOf(), await openOf(domain, nowMs)];
  const current = await currentKnowledge({ topics: TOPICS });
  // The latest version that may be read. A later one that cites a withheld finding is not handed on, so
  // none of its copy reaches the next draft.
  const selectedKey = signal?.key ?? (version ? recommendationKey(savedOutreach(account, person.key)!) : undefined);
  // A version written for a recommendation that has since changed or is withheld is not handed on as the
  // last one either: its copy is not what a rep is shown, here or on the page.
  const latest = latestFor(selectedKey ? drafts.filter((draft) => draft.recommendationKey === selectedKey) : drafts, person.key);
  const last = latest && forStandingAdvice(latest, account) ? latest : undefined;
  const lastStands = last ? processingOf(last) : undefined;
  // A request that names somebody else is about their draft, and is in the brief for them.
  const asked = open.filter((request) => concerns(request, person.key) && (selectedKey ? request.recommendationKey === selectedKey : !request.recommendationKey));
  return {
    ready: true as const,
    // Said before anything is asked: with Prose not set up there is nobody to write a draft.
    ...(proseStatus().ready ? {} : { noProse: NO_PROSE(proseStatus().via) }),
    // What the rep posted to the outreach route, when that is how this turn began: their words as the
    // server took them, and whether they ask something of this one draft or are feedback to keep.
    // Earlier messages the rep posted with the request come with it, for the review of what Prose makes
    // of them. They are already on their way to Prose: the server places them in its brief itself.
    ...(asked.length ? { asked: asked.map((request) => ({ kind: request.kind, person: request.person, words: request.words, read: request.kind === 'feedback' ? ASKED.feedback : request.words ? ASKED.direction : ASKED.plain, ...(request.correspondence ? { correspondence: request.correspondence, correspondenceRead: ASKED.correspondence } : {}) })) } : {}),
    company: { name: account.identity.name, industry: account.identity.industry, headcount: account.identity.headcount, does: account.identity.summary ?? account.identity.description },
    contact: { key: person.key, firstName: person.firstName, ...contactOf(person, domain), role: person.buyingRole?.label, roleBasis: person.buyingRole?.basis, context: person.relevance, team: person.team },
    // The account agent's note to the rep on who to write to and what to raise. A brief is read on any
    // later day, so a saved reason to write now comes with it only while it still rests on current
    // evidence. Otherwise the brief says it is withheld, and a draft gives no reason of that kind.
    // The posts this person's recommendation links come with it, as `recommended.posts`: what they wrote
    // themselves, saved from the record's verified copy, each with its address, day and words. They are
    // the note's own supporting sources, and the server places the same posts in Prose's brief beside the
    // note (writeDraft), so the draft is written from the person's words and not only the note's account
    // of them, and the review reads them here. Nothing else about a draft changes: it still cites a
    // published finding.
    //
    // A draft asked for from one signal is handed neither the note nor its posts: both are the
    // recommendation's, about another angle. That draft is written from the selected finding's own
    // sources, which are where a post it rests on is quoted.
    recommended: signal ? undefined : recommended,
    // The one signal the rep asked for a draft from, and what that asks of the draft.
    // Where the record does not tie this person to the finding, the rep chose them, and the brief says
    // so: nothing is to be written as if they said it, own it or work on it.
    ...(signal ? { signal: { finding: signal.finding.id, version: signal.version, read: FROM_SIGNAL + (tiedTo(signal.finding, person) ? '' : ' ' + REP_CHOSE) } } : {}),
    findings: findings.map((finding, index) => ({
      id: finding.id,
      title: finding.title,
      summary: finding.summary,
      unknown: finding.unknown,
      kind: finding.kind,
      strength: finding.strength,
      date: findingDate(finding),
      // How it stands on the day the brief is read, which may be long after the research.
      timing: timings[index],
      team: finding.team,
      people: finding.people.map((entry) => entry.name),
      selected: linked.has(finding.id) || undefined,
      strongest: finding === lead || undefined,
      sources: finding.sources.map((source) => ({ url: source.url, date: source.date, publisher: source.publisher, author: source.author?.name, passage: source.passage })),
    })),
    tools: (signals?.tools ?? []).map(({ id, name, category, scope, team, adoption, use, people, sources }) => ({
      id, name, category,
      // Present on one person's own use of a tool, which says nothing about their team or the company.
      ...(scope ? { scope } : {}),
      team, adoption, use,
      people: people?.map((entry) => entry.key ?? entry.name) ?? [],
      sources: sources.map(({ url, relation, date, passage }) => ({ url, relation, date, passage })),
    })),
    ...(linked.size && !findings.some((finding) => linked.has(finding.id)) ? { noEvidence: 'The finding cited by this recommendation is no longer available. Ask for refreshed research.' } : findings.length ? {} : { noEvidence: 'The account holds no published finding, so there is nothing to open a message with. Do not draft. Tell the rep that no evidence supports outreach yet.' }),
    // How to read each finding's `timing`, and what to tell the rep when none of them is current.
    // And what the dates in it are for: judging and checking, not the copy.
    ...(findings.length ? { timingGuide: TIMING_GUIDE, dateGuide: DATE_GUIDE } : {}),
    ...(findings.length && !timings.some(standsToday) ? { nothingCurrent: version || signal
      ? 'The selected evidence can support a dated observation and a discovery question. Give no current urgency without a current source.'
      : NOTHING_CURRENT } : {}),
    // What Cognition's own pages have changed since the skills were written. Each update replaces what
    // the skill in `amends` says on the same point, and `retired` means the claim is no longer made.
    knowledge: {
      snapshot: current.baseline.snapshot,
      freshness: current.freshness,
      checkedAt: current.checked?.at,
      note: current.note,
      updates: current.updates.map((update) => ({ id: update.id, change: update.change, amends: update.amends, title: update.title, statement: update.statement, supersedes: update.supersedes, date: update.date, sources: update.sources.map((source) => ({ url: source.url, date: source.date, passage: source.passage })) })),
    },
    // The rep's notes that apply here, the latest first. Each shapes the copy and supplies no fact.
    feedback: notes.filter((note) => applies(note, domain)).slice(-NOTES_SHOWN).reverse().map((note) => ({ id: note.id, text: note.text, from: note.scope === 'everywhere' ? `every account (given on ${note.domain})` : 'this account', about: note.about })),
    // The latest version. `shown` is the copy the rep was given of it, which is what their feedback is
    // about, and what Prose is handed to revise. Where the rep edited the email or the LinkedIn text
    // themselves, that part is their text. `notShown` means the rep has seen none of it, and says
    // why. One Prose wrote that nobody has reviewed comes with `awaitingReview`: its text and the
    // evidence to check it against, so a turn can settle a review that an earlier turn left undone. Any
    // other version that did not come through gives none of its text: a new one takes its place.
    lastDraft:
      last && lastStands
        ? {
            id: last.id,
            writtenBy: last.written ? PROSE : last.edited ? `the rep, who edited the ${last.edited.part === 'linkedin' ? 'LinkedIn text' : 'email'} themselves` : 'a model, before Prose wrote the copy',
            findings: last.findings,
            proof: last.proof?.quote,
            feedback: last.feedback,
            processing: lastStands.state,
            ...(lastStands.ready
              ? { shown: copyOfDraft(last) }
              : last.written && lastStands.state === 'waiting'
                ? { notShown: lastStands.note + ' ' + UNREVIEWED, awaitingReview: awaiting(last, account, nowMs) }
                : { notShown: lastStands.note + ' ' + NOT_THROUGH }),
          }
        : undefined,
    limits: LIMITS,
  };
}

// ---------------------------------------------------------------- Writing a draft
// What the outreach agent hands over when it has Prose write: who it is to, and the few things that are
// not in the records. It passes no copy, and there is no field to pass any in.
export type WriteInput = {
  recommendationVersion?: string;
  // For a draft asked for from one signal: the finding, and the version its brief gave. Always together,
  // and never with `recommendationVersion`. The brief is then that finding's and no other's.
  finding?: string;
  findingVersion?: string;
  person: string;
  // Passages of Cognition's knowledge to offer Prose, each copied exactly. Prose chooses among them.
  capabilities: string[];
  // Ids of the findings the brief holds, when the rep's words narrow it. Left out, the server chooses.
  findings?: string[];
  // The rep's own words for this draft, when they reached the agent with no request on record.
  direction?: string;
  // Earlier messages between the rep and the person, as the rep gave them.
  correspondence?: string;
  // What each part is for. A first email and a connection note unless said otherwise.
  email?: EmailForm;
  linkedin?: LinkedinForm;
  // The rep has read the latest copy and asked for it to be changed.
  revise?: boolean;
  sourceDates?: string;
};
const PLACEHOLDER = /\{[^{}\n]{1,40}\}|\[[A-Z][^\]\n]{0,40}\]|<[a-z][a-z _-]{1,30}>/;
const KINDS = ['email', 'linkedin'] as const;
const PART = { email: 'The email', linkedin: 'The LinkedIn text' } as const;
// How much of an account a brief holds.
const FINDINGS_GIVEN = 6;
const TOOLS_GIVEN = 6;
const GROUP_GIVEN = 8;
// Prose is asked for one part at most twice in a write: once, and once more with what was wrong.
const ASKS = 2;
// Versions for one person that did not come through are followed by another only so many times in a row.
const ATTEMPTS = 3;

// What a text is held to, whoever wrote it: Prose's as it comes back, and the agent's correction of one.
type Gate = {
  // The figures a source in the brief states.
  grounds: string[];
  // The words of what the text was written from, to look a name up in.
  known: Set<string>;
  // The findings, and the linked posts, whose sources' days are not copy, and the reason they may be
  // given all the same.
  findings: Dated[];
  datedWhy: string;
  nowMs: number;
  // The links the rep's own words gave, and the tools a selected comparison names, which each part keeps.
  links: string[];
  compared: string[];
};
// Why a text cannot be kept, in a sentence, or null when it can. `subject` is given for an email.
function problemIn(kind: CopyKind, text: string, gate: Gate, subject?: string): string | null {
  const whole = subject === undefined ? text : subject + '\n' + text;
  const held = unsendable(whole);
  if (held) return `It is not a message to a prospect: ${held}.`;
  if (PLACEHOLDER.test(whole)) return 'It still has a placeholder in it.';
  // Prose was told to use no em dash. Whether it did is read here, on what it returned, and a
  // correction is read the same way. The subject, the body and the LinkedIn text alike.
  if (emDashIn(whole)) return EM_DASH;
  if (subject !== undefined && words(subject) > LIMITS.subjectWords) return `The subject is ${words(subject)} words and the limit is ${LIMITS.subjectWords}.`;
  const long = overLimit(kind, text);
  if (long) return long[0].toUpperCase() + long.slice(1) + '.';
  const loose = numbersIn(whole).filter((figure) => !gate.grounds.includes(figure));
  if (loose.length) return `These figures are in it and in nothing it rests on: ${loose.join(', ')}.`;
  const strange = unknownNames(whole, gate.known);
  if (strange.length) return `It names what nothing it rests on names: ${strange.join(', ')}.`;
  if (linksIn(whole).some((link) => !gate.links.includes(link))) return 'It holds a link, and the rep gave none to use.';
  const days = gate.datedWhy ? [] : sourceDaysIn(whole, gate.findings, gate.nowMs);
  if (days.length) return SOURCE_DAY(days);
  const left = gate.compared.filter((name) => !(' ' + wordsIn(whole) + ' ').includes(' ' + wordsIn(name) + ' '));
  if (left.length) return `It leaves out ${left.join(' and ')}, which the selected recommendation asks to compare with.`;
  return null;
}
// What a brief says of a source: where it was published, what kind of source it is, whose words they are
// and whether that is the person written to, its date and its passage. Never its address.
const briefSource = (source: SignalSource, person: Person): BriefSource => ({
  where: [source.publisher, source.title].filter(Boolean).join(', '),
  relation: source.relation,
  ...(source.author?.name ? { author: source.author.name, authorIs: source.author.key === person.key || folded(source.author.name) === folded(person.name) ? ('recipient' as const) : ('other' as const) } : {}),
  ...(source.date ? { date: source.date } : {}),
  passage: source.passage,
});
// Everything a tool record says, for checking a text's figures against.
const toolText = (tool: AgenticTool) => [tool.name, tool.use, tool.team, ...tool.sources.flatMap((source) => [source.passage, source.date, source.title])].filter(Boolean).join(' ');
const mentions = (text: string, name: string) => (' ' + wordsIn(text) + ' ').includes(' ' + wordsIn(name) + ' ');
// A post a recommendation links, as the standing recommendation gives it (standingOutreach in
// lib/signals.ts): the person's own words, from the record's verified copy. What it says is something a
// text may rest on, and the day it was published is no more copy than a finding's source's is.
type LinkedPost = { date: string; passage: string; author: string };
const postText = (post: LinkedPost) => [post.passage, post.date].filter(Boolean).join(' ');
const postsDated = (posts: LinkedPost[]): Dated[] => (posts.length ? [{ sources: posts.map((post) => ({ date: post.date, passage: post.passage })) }] : []);
// The tools a brief to one person holds, and so the ones a text to them may rest on. What one person does
// with a tool by themselves (`scope: "personal"`) is theirs: it is written of only to them, so it is in
// the brief of nobody else, and a message to a colleague cannot hold it. A team's record is in every
// brief. The tools a recommendation names come first, so that a comparison it asks for is among them.
// The write, the evidence handed to the review and the review's own check all read this one list.
function toolsFor(account: Account, person: Person, nowMs: number): AgenticTool[] {
  const message = standingOutreach(account, nowMs, person.key)?.message ?? '';
  const theirs = (tool: AgenticTool) => tool.scope !== 'personal' || tool.people.some((entry) => entry.key === person.key || (!entry.key && folded(entry.name) === folded(person.name)));
  return [...(standingSignals(account)?.tools ?? [])].filter(theirs).sort((a, b) => Number(mentions(message, b.name)) - Number(mentions(message, a.name))).slice(0, TOOLS_GIVEN);
}

// Asks Prose for one part and holds what it wrote to the brief. A text that cannot be kept is handed
// back to Prose once with what was wrong, and what it then writes is held the same way. Nothing here
// mends a text: it is kept as Prose wrote it or not at all.
type Wrote = { asks: number; result: PartWritten; subject?: string; text?: string };
async function writePart(kind: CopyKind, brief: string, forms: Forms, gate: Gate, deps: ProseDeps = {}): Promise<Wrote> {
  let again: { text: string; problem: string } | undefined;
  for (let asks = 1; ; asks++) {
    const answer = await proseWrite(brief, { kind, forms, lengths: LIMITS, ...(again ? { again } : {}) }, deps);
    if (!answer.ok) return { asks, result: { result: answer.cause === 'no_answer' ? 'failed' : 'skipped', reason: answer.reason } };
    const email = kind === 'email' ? proseEmail(answer.text) : undefined;
    const subject = email ? line(email.subject) : undefined;
    const text = copyOf(email ? email.body : answer.text);
    const problem = kind === 'email' && !email ? 'It is not an email as asked for: the subject on the first line, an empty line, then the body.' : problemIn(kind, text, gate, subject);
    if (!problem) return { asks, result: { result: 'written' }, text, ...(subject !== undefined ? { subject } : {}) };
    if (asks >= ASKS) return { asks, result: { result: 'refused', reason: `${PART[kind]} could not be kept. ${problem}` } };
    // What goes back to Prose is its own text, with anything shaped like an address taken out as in any brief.
    again = { text: briefBlock(answer.text, 2_000), problem };
  }
}
// What a write that saved nothing tells the specialist to do.
const UNWRITTEN = {
  failed: 'Prose did not answer. Call write_draft once more. If it still does not answer, tell the rep that no draft could be written, and why.',
  skipped: 'Prose was not asked, and `detail` says why. Tell the rep that no draft could be written, and why.',
  refused:
    'Prose wrote a text that could not be kept, also after it was told what was wrong. `detail` says what was wrong. Call write_draft once more only if something you pass can mend it, such as a passage of Cognition’s knowledge that states the figure. Otherwise tell the rep that no draft could be written, and why.',
} as const;

// Has Prose write an email and a LinkedIn text to one published person, and saves them as the next
// version for that person, waiting for the review. It sends nothing to the contact.
//
// The brief is made here, from the records as they stand (lib/prose-brief.ts): the person, their team and
// the buying group, the company, the account agent's recommendation where one stands, each finding with
// how it stands today and every source with its author, its kind and its passage, the tools the account
// is recorded with, the rep's feedback that applies, and the copy the rep had when this is a revision.
// The caller adds four things and no more: the passages of Cognition's knowledge to offer, each found
// word for word in that knowledge before it is used; the rep's own words; the earlier messages the rep
// gave; and what each part is for. With a selected recommendation the findings are the ones it cites, and
// the posts of the person's own that it links are placed beside its note, as the record's verified copy
// holds them (standingOutreach in lib/signals.ts).
//
// A draft asked for from one signal names the finding and the version its brief gave. It is written from
// that finding as the account holds it now, whether or not it leads and whatever the account recommends:
// the brief holds that one finding with its own sources, and neither the recommendation nor any other
// finding. The version is saved under the signal's own key, so the copy the rep had and the rejection a
// version was rejected for are only ever that signal's to that person: nothing written for the person in
// general, for a recommendation or for another signal is handed on to it. Where the record ties the
// person to none of the finding, the rep chose them, and the brief says so.
//
// A recommendation the rep chose settles who the message is to, which work it is about and what is
// asked. Its own account of the person and the work is the research's reading, and the brief says so:
// Prose keeps the choice and leaves out whatever the note names that no passage states. Each finding
// says, too, how the record ties it to the person written to, since who wrote a source is not who did
// the work it describes.
//
// What Prose writes is held to the brief before it is kept (problemIn): a message and nothing else,
// within the lengths, with no em dash, no figure the brief does not state, no name it does not hold, no
// link the rep did not give and no day a source was published. A version is saved only when both parts came back and
// passed. Otherwise nothing is saved and the answer says which part failed and how: the version a rep had
// before stands as it was.
//
// A saved version has no copy yet. Its answer hands back the text and the evidence for the review, and
// only reviewDraft makes it something a rep is shown. `prose` is how Prose is reached, which a test replaces.
//
// `sender` is the rep who asked, by the name the surface they asked from verified (repName in
// lib/outreach-tools.ts). It is handed in by the tool from the turn's own signed identity and never by a
// model, and is left out where nothing verified it: the account page has no rep to name.
//
// `session` is the session the write is made in, as the tool reads it from its own turn and never from
// anything a model wrote: the top session of the turn, also when the specialist has Prose write as a
// subagent. Where that is the session of the account's open research run, the version is marked with that
// run. Nothing else is decided by it.
export async function writeDraft(domain: string, input: WriteInput, deps: { knowledge: Knowledge[]; current?: CurrentKnowledge; nowMs?: number; prose?: ProseDeps; sender?: { name: string }; session?: string }) {
  const account = await readAccount(domain);
  if (!researched(account)) throw new Error(NOT_RESEARCHED(domain));
  const ownRun = deps.session && account.run.sessionId === deps.session && (account.run.status === 'running' || account.run.status === 'queued') ? account.run.id : undefined;
  const person = account.people[input.person];
  if (!person?.publishedAt) throw new Error(`“${input.person}” is not a published person. Write to someone read_brief lists, by their key.`);
  const nowMs = deps.nowMs ?? Date.now();

  // A withheld finding is not one a draft can rest on, so it is not among these.
  const signals = standingSignals(account);
  const held = signals?.findings ?? [];
  if (!held.length) throw new Error('A draft rests on at least one published finding, and the account holds none. Do not draft. Tell the rep that no evidence supports outreach yet.');
  const wanted = [...new Set(input.findings ?? [])];
  const unknown = wanted.filter((id) => !held.some((finding) => finding.id === id));
  if (unknown.length) throw new Error(`Not published findings: ${unknown.join(', ')}. Name findings by the id read_brief gives, or leave \`findings\` out.`);

  // A draft asked for from one signal is written from that signal, as it reads today, to this person.
  // The finding and its version say which signal the brief was read for. Both are needed, and a
  // recommendation is not named beside them. A signal that has changed since, that is withheld or
  // retired, or that was read for somebody else is not the one asked for: a draft written from it would
  // be written from what the account no longer says.
  const named = Boolean(input.finding || input.findingVersion);
  const fromSignal = named && input.finding ? standingSignalDraft(account, input.finding, person.key) : undefined;
  if (named && (input.recommendationVersion || !fromSignal || fromSignal.version !== input.findingVersion)) throw new Error(SIGNAL_MOVED);

  const recommended = standingOutreach(account, nowMs, person.key);
  const selected = input.recommendationVersion ? recommended : undefined;
  if (input.recommendationVersion && selected?.version !== input.recommendationVersion) throw new Error('That recommendation changed or was withdrawn. Read the selected recommendation again.');
  const key = fromSignal?.key ?? (selected ? recommendationKey(savedOutreach(account, person.key)!) : undefined);
  // A selected signal is written from its own finding and from no other, as the account holds it now. A
  // selected recommendation is written from the findings it cites, in its order, and from no other.
  const linked = fromSignal ? [fromSignal.finding] : (selected?.findings ?? []).map((id) => held.find((finding) => finding.id === id)).filter((finding): finding is Finding => Boolean(finding));
  if (selected?.findings.length && !linked.length) throw new Error('The finding cited by this recommendation is no longer available. Ask for refreshed research.');
  const outside = linked.length ? wanted.filter((id) => !linked.some((finding) => finding.id === id)) : [];
  if (outside.length)
    throw new Error(
      fromSignal
        ? `The rep asked for a draft from one signal, ${fromSignal.finding.id}, and it is written from that finding and its own sources alone. Leave \`findings\` out.`
        : `The selected recommendation cites ${linked.map((finding) => finding.id).join(', ')}, and its draft is written from those. Leave \`findings\` out, or name only those.`,
    );
  // Otherwise every finding the page lists, in its order, so that the choice of what to open on is Prose's.
  const pool = linked.length ? linked : orderedFindings(signals, nowMs, namedLead(account, nowMs));
  const offered = (wanted.length ? wanted.map((id) => pool.find((finding) => finding.id === id)).filter((finding): finding is Finding => Boolean(finding)) : pool).slice(0, FINDINGS_GIVEN);

  // A request this session is answering for this person, as the route recorded it. While every one of
  // them selects something, a write that selects nothing is not theirs: said here, before Prose is asked.
  const open = (await openOf(domain, nowMs)).filter((request) => concerns(request, person.key));
  if (!key && open.length && open.every((request) => request.recommendationKey)) throw new Error('This request selects a recommendation or one signal. Have it written with the version from its brief.');

  // The knowledge as it stands now. It is read from a saved record and never fails: when the updates
  // cannot be read the skills stand alone, and the answer says so. An update's own passage is looked in
  // first, so a passage it states is kept with the page and date it came from.
  const current = deps.current ?? (await currentKnowledge({ topics: TOPICS }));
  const quotable = [...quotableUpdates(current), ...deps.knowledge];
  const capabilities: Proof[] = [];
  for (const given of input.capabilities ?? []) {
    const quote = line(given);
    if (!quote || capabilities.some((entry) => entry.quote === quote)) continue;
    const source = quotable.find((entry) => states(entry.text, quote));
    if (!source) throw new Error(`This passage is not in Cognition’s knowledge as quoted: “${quote.slice(0, 80)}”. Copy the words exactly, from the skill or from an update’s passage in the brief, or leave it out.`);
    const replaced = supersededBy(quote, current.updates);
    if (replaced) throw new Error(replacedBy(replaced));
    capabilities.push({ quote, source: source.source, ...(source.snapshot ? { snapshot: source.snapshot } : {}) });
  }
  if (!capabilities.length) throw new Error('Offer at least one passage of Cognition’s knowledge, copied exactly. It is the only thing Prose is told about Devin, so without one it has nothing true to say of it.');

  const datedWhy = line(input.sourceDates).slice(0, 200);
  if (input.sourceDates !== undefined && datedWhy.length < 12) throw new Error('Say in one plain sentence why the copy has to give the day a source was published, or leave `sourceDates` out.');

  // The rep's words: what the route recorded for this request, and what the agent was handed where there
  // is no request on record, as in a Slack thread. They are what the rep asked of the draft and what the
  // rep said that no record holds, such as how they know the person. The same words twice are said once,
  // and a note that is those words is not listed again as a standing preference.
  const answering = open.filter((request) => request.recommendationKey === key);
  const said = [...answering.map((request) => request.words ?? ''), line(input.direction).slice(0, WORDS_KEPT.draft)].filter(Boolean);
  const asked = said.filter((words, index) => said.findIndex((other) => sameWords(other, words)) === index);
  const notes = (await notesOf()).filter((note) => applies(note, domain)).slice(-NOTES_SHOWN);
  // Earlier messages with the person: the ones the route recorded with the request, which reach the brief
  // from the record whatever a model passes, and the ones the agent was handed. Each is placed whole and
  // once. No mailbox and no LinkedIn conversation is read for a brief: only what the rep gave is in it.
  const given = [...answering.map((request) => request.correspondence ?? ''), briefBlock(input.correspondence, CORRESPONDENCE_KEPT)].filter(Boolean);
  const correspondence = given.filter((text, index) => given.findIndex((other) => sameWords(other, text)) === index).join('\n\n').slice(0, CORRESPONDENCE_KEPT);
  const sender = line(deps.sender?.name).slice(0, 80);

  // The versions this one follows: the copy the rep has, when they asked for it to be changed, and the
  // versions the review rejected just before this one. For a selected signal or recommendation they are
  // the versions saved under its own key and no others, so a draft from one signal never starts from
  // copy written for the person in general, for a recommendation, for another signal or from an earlier
  // wording of this one. The copy the rep has may be their own edit of the email or the LinkedIn text
  // (saveRevision): Prose is handed it as it reads, like any other.
  //
  // Of a rejected version Prose is handed nothing: not the text, and not the review's reasons. A text
  // that failed its check is no evidence and no draft to mend, and a reason names the claim it found no
  // source for, so either one handed on is written again. Seen live on six accounts: every rejected claim
  // came from the recommendation's note, a finding's title or its summary, and the version that followed
  // was shown the same readings with the claim named beside them, and stated it again. So the brief after
  // a rejection is the evidence alone (`afterRejection` in lib/prose-brief.ts): the passages of the same
  // findings, whose words each is, Cognition's passages and what the rep gave, with none of the
  // research's readings. What the rep asked for, their feedback, the earlier messages and the copy a
  // revision starts from are in it as before. The reasons stay on the rejected version's own record,
  // where the specialist and the rep read them.
  const drafts = await draftsOf(domain, account);
  const mine = (key ? drafts.filter((draft) => draft.recommendationKey === key) : drafts).filter((draft) => draft.person === person.key).sort((a, b) => b.version - a.version);
  let unshown = 0;
  for (const draft of mine) {
    if (!draft.written || processingOf(draft).ready || nowMs - Date.parse(draft.at) > REQUEST_OPEN_MS) break;
    unshown++;
  }
  if (unshown >= ATTEMPTS) throw new Error(`Prose has written ${unshown} versions in a row for “${person.key}” that did not come through the review. Do not ask for another now. Tell the rep that no draft came through, and why.`);
  const had = input.revise ? mine.find((draft) => forStandingAdvice(draft, account) && processingOf(draft).ready) : undefined;
  const rejected: Draft[] = [];
  for (const draft of mine) {
    if (!draft.written || processingOf(draft).state !== 'rejected' || rejected.length >= ATTEMPTS) break;
    rejected.push(draft);
  }
  const textOf = (draft: Draft): BriefText => copyOfDraft(draft);

  // The tools this person's brief holds: every team's record, and their own use of a tool, never a colleague's.
  const message = recommended?.message ?? '';
  const tools = toolsFor(account, person, nowMs);
  const group = published(account).filter((entry) => entry.key !== person.key).slice(0, GROUP_GIVEN);
  // The account agent's note is in the brief where one stands, with the posts of this person's own that
  // it links: what they wrote themselves, as the record's verified copy holds it. A draft asked for from
  // one signal is handed neither. Both are the recommendation's, about another angle.
  const advice = fromSignal ? undefined : recommended?.message ? recommended : undefined;
  const posts = advice?.posts ?? [];
  // A comparison the selected recommendation asks for is kept in each part where a passage in the brief
  // names the tool: one of the findings it was written from, a post the note links, or the tool's own
  // record. Then the tool is something a source says, and a text that drops it has left the
  // recommendation. A tool that only the note names is the research's reading and nothing Prose can
  // state, so nothing holds it to that one: the brief tells it to leave out what no passage states.
  const comparedIn = (cited: Finding[]) => {
    if (!selected?.message || !/\bcompar(?:e|ing|ison)\b/i.test(selected.message)) return [];
    const passages = [...cited.flatMap((finding) => finding.sources.map((source) => source.passage)), ...posts.map((post) => post.passage)];
    return tools.filter((tool) => mentions(message, tool.name) && [...passages, ...tool.sources.map((source) => source.passage)].some((passage) => mentions(passage ?? '', tool.name))).map((tool) => tool.name);
  };
  const briefed: BriefInput = {
    today: new Date(nowMs).toISOString().slice(0, 10),
    ...(sender ? { sender: { name: sender } } : {}),
    recipient: { name: person.name, firstName: person.firstName, title: person.title, team: person.team, role: person.buyingRole?.label, roleBasis: person.buyingRole?.basis, roleWhy: person.buyingRole?.rationale, relevance: person.relevance },
    company: { name: account.identity.name, industry: account.identity.industry, headcount: account.identity.headcount, does: account.identity.summary ?? account.identity.description },
    group: group.map((entry) => ({ name: entry.name, title: entry.title, team: entry.team, role: entry.buyingRole?.label })),
    ...(advice?.message
      ? {
          recommended: {
            message: advice.message,
            ...(advice.whyNow ? { whyNow: advice.whyNow } : {}),
            ...(selected ? { selected: true } : {}),
            ...(posts.length ? { posts: posts.map((post) => ({ author: post.author, authorIs: folded(post.author) === folded(person.name) ? ('recipient' as const) : ('other' as const), date: post.date, passage: post.passage })) } : {}),
          },
        }
      : {}),
    // The one signal the rep asked from, and whether the record ties this person to it at all.
    ...(fromSignal ? { signal: { repChose: !tiedTo(fromSignal.finding, person) } } : {}),
    findings: offered.map((finding) => {
      const timing = findingTiming(finding, nowMs);
      return { title: finding.title, kind: finding.kind, strength: finding.strength, team: finding.team, people: finding.people.map((entry) => entry.name), named: namedIn(finding, person), stands: timing.stands, until: timing.until, summary: finding.summary, unknown: finding.unknown, sources: finding.sources.map((source) => briefSource(source, person)) };
    }),
    tools: tools.map((tool) => ({ name: tool.name, category: tool.category, personal: tool.scope === 'personal', team: tool.team, adoption: tool.adoption, use: tool.use, people: (tool.people ?? []).map((entry) => entry.name), sources: tool.sources.map((source) => briefSource(source, person)) })),
    capabilities: capabilities.map((entry) => ({ quote: entry.quote, source: /^https?:/.test(entry.source) ? 'Cognition’s own page' : 'Cognition’s ' + entry.source.replace(/^cognition-/, '') + ' guide', date: entry.snapshot })),
    ...(current.freshness === 'current' ? {} : { knowledgeNote: 'Cognition’s own pages were not checked recently, so say nothing of a recent launch, price or customer story beyond these passages.' }),
    asked,
    preferences: notes.filter((note) => !asked.some((words) => sameWords(words, note.text))).map((note) => note.text),
    ...(correspondence ? { correspondence } : {}),
    ...(had ? { previous: textOf(had) } : {}),
    // After a rejection the brief is the evidence alone. It still holds a tool the rep's choice asks to
    // compare with where a passage names it, since each part is held to that comparison below.
    ...(rejected.length ? { afterRejection: true, compare: comparedIn(offered) } : {}),
  };
  const brief = proseBrief(briefed, MAX_BRIEF);
  // Only what the brief held is evidence for what was written from it.
  const evidence = offered.slice(0, Math.max(1, brief.placed));
  const figures = numbers(correspondence);
  const compared = comparedIn(evidence);
  const gate: Gate = {
    grounds: numbers([companyText(account), person.title, ...evidence.map(findingText), ...posts.map(postText), ...tools.map(toolText), ...capabilities.map((entry) => entry.quote), correspondence].join(' ')),
    // A name is one the brief gave. After a rejection that is the evidence alone, so a name that only
    // the recommendation's note, a finding's title or its summary holds is no longer one a text may use.
    known: knownWords(brief.basis),
    findings: [...evidence, ...postsDated(posts)],
    datedWhy,
    nowMs,
    links: linksIn([...asked, correspondence].join(' ')),
    compared,
  };

  // Both parts at once. A turn cancelled while Prose is asked stops here and saves nothing.
  const forms: Forms = { email: input.email ?? 'first', linkedin: input.linkedin ?? 'note' };
  const [email, linkedin] = await Promise.all([writePart('email', brief.text, forms, gate, deps.prose), writePart('linkedin', brief.text, forms, gate, deps.prose)]);
  const parts = { email: email.result, linkedin: linkedin.result };
  if (email.text === undefined || email.subject === undefined || linkedin.text === undefined) {
    const results = KINDS.map((kind) => parts[kind].result);
    const outcome = results.includes('skipped') ? 'skipped' : results.includes('failed') ? 'failed' : 'refused';
    const detail = [...new Set(KINDS.map((kind) => parts[kind].reason).filter((reason): reason is string => Boolean(reason)))].join(' ');
    return {
      written: false as const,
      saved: false as const,
      processing: outcome,
      parts: { email: parts.email.result, linkedin: parts.linkedin.result },
      ...(detail ? { detail } : {}),
      note: `No version was saved and nothing was sent. ${UNWRITTEN[outcome]}${/day a source was published/.test(detail) ? ' ' + SOURCE_DAY_WHY : ''} Write no draft yourself. A version the rep had before stands as it was.`,
    };
  }
  const copy = { subject: email.subject, body: email.text, linkedin: linkedin.text };

  const out: { saved?: Draft } = {};
  await update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    const requests = (doc.requests ?? []).filter((request) => asRead(request, nowMs).status === 'open' && here(request) && concerns(request, person.key));
    const version = Math.max(0, ...doc.drafts.filter((draft) => draft.person === person.key).map((draft) => draft.version)) + 1;
    const basis = { snapshot: current.baseline.snapshot, freshness: current.freshness, ...(current.checked ? { checkedAt: current.checked.at } : {}) };
    const written: Written = {
      by: PROSE,
      at: now(),
      asks: email.asks + linkedin.asks,
      forms,
      given: { findings: evidence.map((finding) => finding.id), capabilities, notes: notes.map((note) => note.id), ...(sender ? { sender: true as const } : {}), ...(briefed.recommended ? { recommended: true as const } : {}), ...(posts.length ? { posts: true as const } : {}), ...(asked.length ? { asked: true as const } : {}), ...(correspondence ? { correspondence: true as const } : {}), ...(had ? { previous: had.id } : {}), ...(rejected.length ? { unused: rejected[0].id } : {}) },
      ...(figures.length ? { grounds: figures } : {}),
    };
    const dated = datedWhy && sourceDaysIn([copy.subject, copy.body, copy.linkedin].join('\n'), gate.findings, nowMs).length > 0;
    const made: Draft = { id: `${person.key}-v${version}`, person: person.key, version, ...(key ? { recommendationKey: key } : {}), at: now(), to: contactOf(person, domain), email: { subject: copy.subject, body: copy.body }, linkedin: copy.linkedin, findings: written.given.findings, knowledge: basis, feedback: written.given.notes, ...(dated ? { sourceDates: datedWhy } : {}), ...(ownRun ? { run: ownRun } : {}), written };
    out.saved = made;
    // Written once, with the record of what its brief held: a version Prose wrote never exists without it.
    doc.drafts = [...doc.drafts, made].slice(-DRAFTS_KEPT);
    // A request this session is answering counts the version as saved for it, unless it named someone
    // else. Written with the draft, so a caller never reads a new version beside a request that does not
    // list it.
    for (const request of requests) if (request.recommendationKey === key) request.drafts = [...request.drafts, made.id];
  });
  const saved = out.saved!;
  // Each note keeps the drafts that followed it, on any account, so its reuse can be read in one place.
  if (saved.feedback.length)
    await update<FeedbackDoc>(FEEDBACK, () => ({ notes: [] }), (doc) => {
      for (const note of doc.notes) if (saved.feedback.includes(note.id) && !note.used.some((use) => use.draft === saved.id && use.domain === domain)) note.used = [...note.used, { domain, draft: saved.id }].slice(-50);
    });
  // The persisted cache key can contain an expired why-now, and the record of the brief is not for the
  // model. Nor is the run's id: it is the server's own mark on the version, and no part of an answer.
  // `email` and `linkedin` are what Prose wrote, handed back for the review and for nothing else.
  const { recommendationKey: _key, written: _written, run: _run, ...visible } = saved;
  return {
    written: true as const,
    saved: true as const,
    ...visible,
    // What it was written from, to check each statement against, the earlier messages among it as Prose
    // was given them. `sender` is the name the brief gave for the rep, when it gave one.
    evidence: evidenceOf(saved, account, nowMs, correspondence),
    ...(sender ? { sender } : {}),
    feedbackGiven: notes.map((note) => ({ id: note.id, text: note.text })),
    // Said to the rep with the draft when the claims about Cognition could not be checked against its pages.
    ...(current.freshness === 'current' ? {} : { knowledgeNote: UNCHECKED[current.freshness] }),
    // Where the version stands. It has no copy until the review has approved it.
    ...standingOf(saved),
    note: `Saved as version ${saved.version}. Nothing was sent. ${NEXT.waiting}`,
  };
}

// ---------------------------------------------------------------- A rep's own edit
// A rep can edit the email themselves, or the LinkedIn text, in the review Slack shows them
// (lib/outreach-edit.ts). That text is the rep's own words and stays so. It is not sent to Prose, no model rewords it and no turn of the
// agent is started for it: Prose writes what the agent is asked for, and a rep's edit is not that. It is
// held to what the server checks of any text, and then saved here as the next version, exactly as the
// rep wrote it (`edited` on the version). It has copy from that moment: what the rep typed is what the
// review shows and what a press sends.
//
// From an email's review only the email is theirs to change. Everything else is the version they edited
// from, read from the record: the person, what it was written for, the findings it cites, the one proof
// it quotes, the feedback it followed, and the LinkedIn copy they were shown. The proof was held against Cognition's
// knowledge when that version was written. An update that has changed or retired it since refuses the
// edit, as it would a new draft.
//
// The LinkedIn text is edited the same way, from the review of a note or a message (`part`). Then it is
// the one part that is theirs to change, and the email they were shown goes into the next version as it
// is. One edit changes one part, and never both.
//
// `problemsIn` is what can be said of an edit with no record read, so a rep is told in the editor at once.
// The rest needs the account: a figure that neither the version they were shown nor anything it cites
// states, the day a cited source was published, and a comparison the selected recommendation asks for.
// Each is said in the rep's terms and names the field it is in. A refusal saves nothing and changes
// nothing in the rep's text: they are told what stands in the way and write it themselves.
//
// When the rep then asks the agent to change the copy, that is a new version and Prose writes it, with
// the rep's text handed to it as the copy they have (writeDraft with `revise`).
export type EditProblem = { field: 'subject' | 'body'; text: string };
// One edit: the text in `body`, and for a new email its subject. For the LinkedIn text, `body` is all of it.
export type EmailEdit = { subject?: string; body: string };
// Which part of a version an edit changes.
export type EditPart = CopyKind;
// An edit as a version would hold it: the subject on one line, the body with its paragraphs and no stray
// spacing. What a rep typed is compared with the saved copy only after this.
export const tidyEdit = (edit: EmailEdit): EmailEdit => ({ ...(edit.subject === undefined ? {} : { subject: line(edit.subject) }), body: copyOf(edit.body) });
// What a rep is told of an em dash in a field they can change, after the field's name.
const NO_DASH = 'uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place.';
const figures = (found: string[], what: 'email' | 'draft' = 'email') => `${found.length === 1 ? 'This figure is' : 'These figures are'} not in anything this ${what} cites, so ${found.length === 1 ? 'it' : 'they'} cannot be checked: ${found.join(', ')}. Take ${found.length === 1 ? 'it' : 'them'} out, or ask for a new draft that cites the source.`;
export function problemsIn(edit: EmailEdit, part: EditPart = 'email'): EditProblem[] {
  const problems: EditProblem[] = [];
  const body = copyOf(edit.body);
  // The LinkedIn text is one field, held to its own length, which is counted in characters.
  if (part === 'linkedin') {
    const held = body ? unsendable(body) : null;
    const text = !body
      ? 'There is no text.'
      : body.length > LIMITS.linkedinChars
        ? `The text is ${body.length} characters. The limit here is ${LIMITS.linkedinChars}.`
        : PLACEHOLDER.test(body)
          ? 'A placeholder is still in the text. Fill it in or take it out.'
          : emDashIn(body)
            ? 'The text ' + NO_DASH
            : held
              ? `The text ${held.replace(/^the copy /, '')}, and no draft is saved with that in it. Take it out.`
              : null;
    return text ? [{ field: 'body', text }] : [];
  }
  if (edit.subject !== undefined) {
    const subject = line(edit.subject);
    if (!subject) problems.push({ field: 'subject', text: 'Give the email a subject.' });
    else if (words(subject) > LIMITS.subjectWords) problems.push({ field: 'subject', text: `The subject is ${words(subject)} words. The limit here is ${LIMITS.subjectWords}.` });
    else if (PLACEHOLDER.test(subject)) problems.push({ field: 'subject', text: 'A placeholder is still in the subject. Fill it in or take it out.' });
    // No message goes out with an em dash, the subject included. It is said under the field, for the rep
    // to write what the sentence needs. Nothing they typed is ever replaced for them.
    else if (emDashIn(subject)) problems.push({ field: 'subject', text: 'The subject ' + NO_DASH });
  }
  if (!body) problems.push({ field: 'body', text: 'The email has no text.' });
  else if (words(body) > LIMITS.emailWords) problems.push({ field: 'body', text: `The email is ${words(body)} words. The limit here is ${LIMITS.emailWords}.` });
  else if (PLACEHOLDER.test(body)) problems.push({ field: 'body', text: 'A placeholder is still in the text. Fill it in or take it out.' });
  else if (emDashIn(body)) problems.push({ field: 'body', text: 'The email ' + NO_DASH });
  else {
    // What no message to a prospect holds, whoever wrote it (unsendable in lib/prose.ts): an address, a
    // number to call, what looks like a key, working notes.
    const held = unsendable(body);
    if (held) problems.push({ field: 'body', text: `The email ${held.replace(/^the copy /, '')}, and no draft is saved with that in it. Take it out.` });
  }
  return problems;
}

//   saved       the edit is the latest version, word for word, and it has copy: the rep's own. What it
//               was saved for comes with it: the recommendation's key and version, or the signal's
//               finding and that finding's version, as the version it was made from had them
//   refused     nothing was saved. `problems` name the fields, and `why` is the same in one sentence
//   superseded  nothing was saved: the version the rep edited from is no longer the latest one, or what
//               it was written for has changed
export type Revised =
  | { ok: true; draft: string; person: string; recommendationVersion?: string; finding?: string; findingVersion?: string; recommendationKey?: string }
  | { ok: false; reason: 'refused' | 'superseded'; why: string; problems?: EditProblem[] };
const NEWER = 'A newer draft was saved after this review was made, so your edit was not saved over it. Nothing was changed. Ask for the review again.';
// `from.draft` is the version the rep was shown. `from.own` is a version an earlier edit of theirs from
// the same review was saved as, which may stand between that one and the next. `from.part` is the part
// they edited: the email unless it says the LinkedIn text. Nothing here asks Prose or any model: the
// text saved is the text given, after `tidyEdit`.
export async function saveRevision(domain: string, from: { draft: string; own?: string; part?: EditPart }, edit: EmailEdit, deps: { nowMs?: number; current?: CurrentKnowledge } = {}): Promise<Revised> {
  const no = (reason: Extract<Revised, { ok: false }>['reason'], why: string, problems?: EditProblem[]): Revised => ({ ok: false, reason, why, ...(problems?.length ? { problems } : {}) });
  const part: EditPart = from.part ?? 'email';
  const early = problemsIn(edit, part);
  if (early.length) return no('refused', early[0].text, early);
  const nowMs = deps.nowMs ?? Date.now();
  const account = await readAccount(domain);
  if (!researched(account)) return no('superseded', NEWER);
  const drafts = await draftsOf(domain, account);
  const base = drafts.find((draft) => draft.id === from.draft);
  const latest = base ? latestFor(drafts, base.person) : undefined;
  const person = base ? account.people[base.person] : undefined;
  // What the rep edited is what they were shown: a version that has come through, to a person still on
  // the page, with nothing saved over it but their own earlier edit.
  if (!base || !latest || !person?.publishedAt || !processingOf(base).ready || (latest.id !== from.draft && latest.id !== from.own)) return no('superseded', NEWER);
  // An edit stays what the version it was made from is. One written from one signal is saved as that
  // signal's next version, to the same person, while the signal still reads as it did: never as the
  // draft for the person's recommendation, which is another draft about another angle, and never
  // refused because the person has no recommendation. One written for a recommendation is saved for it.
  const scope = signalScope(base.recommendationKey);
  const signal = scope ? standingSignalDraft(account, scope.signal, person.key) : undefined;
  if (scope && (!signal || !forStandingAdvice(base, account))) return no('superseded', 'The signal this draft was written from has changed, so your edit was not saved. Ask for a new draft.');
  const advice = base.recommendationKey && !scope ? standingOutreach(account, nowMs, person.key) : undefined;
  const version = advice?.version;
  if (base.recommendationKey && !scope && (!version || !forStandingAdvice(base, account))) return no('superseded', 'The recommendation this draft was written for has changed, so your edit was not saved. Ask for a new draft.');

  const shown = copyOfDraft(base);
  const typed = copyOf(edit.body);
  const asEmail = part === 'email';
  // The next version, with the rep's text in the one part they edited and the copy they were shown in
  // the other. That copy is what a rep was shown of the version, a correction the review made included,
  // since the new version carries no review of its own.
  const subject = asEmail && edit.subject !== undefined ? line(edit.subject) : shown.subject;
  const body = asEmail ? typed : shown.body;
  const linkedin = asEmail ? shown.linkedin : typed;
  // The parts of the version the rep cannot change here go into the next one as they are: the LinkedIn
  // copy, and the draft's own subject where the email is a reply, or the whole email where the LinkedIn
  // text is what they edited. A version saved before the rule may hold an em dash in one of them. The
  // editor has no field to say that under and nothing is ever replaced in copy, so the edit is not saved
  // and the rep is told what stands in the way.
  const dashedIn = asEmail ? (emDashIn(linkedin) ? 'its LinkedIn copy' : edit.subject === undefined && emDashIn(subject) ? 'its subject' : null) : emDashIn(body) ? 'its email' : emDashIn(subject) ? 'its subject' : null;
  if (dashedIn) return no('superseded', `The draft this review was made from uses an em dash (—) in ${dashedIn}, which is not edited here, and no message goes out with one. Nothing was changed. Ask for a new draft.`);
  // The claim about Cognition the version makes was true when it was written. Where Cognition's own
  // pages have changed or retired it since, no new version is saved with it, a rep's edit included.
  const current = deps.current ?? (await currentKnowledge({ topics: TOPICS }));
  const replaced = base.proof ? supersededBy(base.proof.quote, current.updates) : undefined;
  if (replaced) return no('superseded', `Cognition’s own pages have changed what this draft says of Devin since it was written (“${line(replaced.title).slice(0, 120)}”), so your edit was not saved. Ask for a new draft.`);

  // A figure is one the copy the rep was shown already stated, which came through its review with it,
  // or one that a finding the version cites, the company's own facts or its one proof states. A note of
  // feedback is not among them: it can ask for a number and still cannot supply one.
  const cites = readableFindings(account).filter((finding) => base.findings.includes(finding.id));
  const grounds = [...groundsOf(account, person, cites, base.proof?.quote), ...numbers([shown.subject, shown.body, shown.linkedin].join(' '))];
  const problems: EditProblem[] = [];
  // What the rep could have typed: the subject and the text of an email, or the LinkedIn text.
  const theirs: readonly (readonly [EditProblem['field'], string])[] = asEmail ? [['subject', subject], ['body', body]] : [['body', linkedin]];
  for (const [field, text] of theirs) {
    const loose = numbersIn(text).filter((figure) => !grounds.includes(figure));
    if (loose.length) problems.push({ field, text: figures(loose, asEmail ? 'email' : 'draft') });
  }
  const days = base.sourceDates ? [] : sourceDaysIn(theirs.map(([, text]) => text).join('\n'), cites, nowMs);
  if (days.length) problems.push({ field: asEmail && days.some((day) => subject.includes(day)) ? 'subject' : 'body', text: `The ${asEmail ? 'email' : 'text'} gives the day a source was published (${days.map((day) => `“${day}”`).join(', ')}). Say what the source says and leave the day out, or ask for a draft that gives the date.` });
  // A version written for a recommendation that asks to compare with a tool the account is recorded with
  // keeps that tool in the part the rep edited, as the version it was made from did.
  if (advice?.message && /\bcompar(?:e|ing|ison)\b/i.test(advice.message)) {
    const [was, is] = asEmail ? [shown.subject + ' ' + shown.body, subject + ' ' + body] : [shown.linkedin, linkedin];
    for (const tool of toolsFor(account, person, nowMs))
      if (mentions(advice.message, tool.name) && mentions(was, tool.name) && !mentions(is, tool.name))
        problems.push({ field: 'body', text: `This draft was written for a recommendation to compare with ${tool.name}. Keep ${tool.name} in the ${asEmail ? 'email' : 'text'}, or ask for a new draft.` });
  }
  if (problems.length) return no('refused', problems[0].text, problems);

  // Saved in one write, which looks once more at what is latest: a version saved since the read above is
  // not written over, and nothing of the edit is kept. The text is the rep's, as given. No request counts
  // it: a request lists what its own turn wrote, and no turn wrote this.
  const notes = (await notesOf()).filter((note) => applies(note, domain));
  const out: { saved?: Draft } = {};
  await update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    out.saved = undefined;
    const newest = latestFor(readable(doc.drafts, account), person.key);
    if (!newest || (newest.id !== from.draft && newest.id !== from.own)) return;
    const next = Math.max(0, ...doc.drafts.filter((draft) => draft.person === person.key).map((draft) => draft.version)) + 1;
    const made: Draft = {
      id: `${person.key}-v${next}`,
      person: person.key,
      version: next,
      ...(base.recommendationKey ? { recommendationKey: base.recommendationKey } : {}),
      at: now(),
      to: contactOf(person, domain),
      email: { subject, body },
      linkedin,
      findings: base.findings,
      ...(base.proof ? { proof: base.proof } : {}),
      knowledge: { snapshot: current.baseline.snapshot, freshness: current.freshness, ...(current.checked ? { checkedAt: current.checked.at } : {}) },
      feedback: base.feedback.filter((id) => notes.some((note) => note.id === id)),
      ...(base.sourceDates ? { sourceDates: base.sourceDates } : {}),
      edited: { at: now(), from: base.id, part },
    };
    out.saved = made;
    doc.drafts = [...doc.drafts, made].slice(-DRAFTS_KEPT);
  });
  const saved = out.saved;
  if (!saved) return no('superseded', NEWER);
  // Each note keeps the drafts that followed it, the rep's own edit of one among them.
  if (saved.feedback.length)
    await update<FeedbackDoc>(FEEDBACK, () => ({ notes: [] }), (doc) => {
      for (const note of doc.notes) if (saved.feedback.includes(note.id) && !note.used.some((use) => use.draft === saved.id && use.domain === domain)) note.used = [...note.used, { domain, draft: saved.id }].slice(-50);
    });
  return { ok: true, draft: saved.id, person: person.key, ...(version ? { recommendationVersion: version } : {}), ...(signal ? { finding: signal.finding.id, findingVersion: signal.version } : {}), ...(base.recommendationKey ? { recommendationKey: base.recommendationKey } : {}) };
}

// ---------------------------------------------------------------- Feedback
export type FeedbackInput = { text: string; scope: 'account' | 'everywhere'; person?: string };
// Keeps the rep's words about a draft, for this account or for every account. It records and changes
// nothing else: no draft, no finding and no fact. The same words given twice are one note.
//
// A note steers every later draft, so what a rep asked of one draft must never become one. What the rep
// gave as feedback is known where the request came in, and is not judged here from the words. While this
// session is answering a request, the only note kept is one the rep posted as feedback: the same words,
// saved as posted, about the person they were posted about. A direction is refused, and so is anything a
// model adds, also when feedback was posted beside it (postedAs). With no request on record the rep
// reached the agent another way, and the call is taken as it was before.
export async function recordFeedback(domain: string, input: FeedbackInput, nowMs = Date.now()) {
  const given = line(input.text).slice(0, 400);
  if (given.length < 8) throw new Error('Give the feedback in the rep’s own words.');
  const asked = await openOf(domain, nowMs);
  const posted = asked.length ? postedAs(asked, given, input.person) : undefined;
  const text = posted?.words ?? given;
  const person = input.person ?? posted?.person;
  const about = person ? latestFor(await draftsOf(domain), person)?.id : undefined;
  const out: { note?: Note } = {};
  await update<FeedbackDoc>(FEEDBACK, () => ({ notes: [] }), (doc) => {
    const same = doc.notes.find((note) => note.text === text && note.scope === input.scope && note.domain === domain);
    if (same) return void (out.note = same);
    const number = Math.max(0, ...doc.notes.map((note) => Number(note.id.replace(/^note-/, '')) || 0)) + 1;
    out.note = { id: 'note-' + number, at: now(), text, scope: input.scope, domain, ...(about ? { about } : {}), used: [] };
    doc.notes = [...doc.notes, out.note].slice(-NOTES_KEPT);
  });
  const note = out.note!;
  return { recorded: true, id: note.id, appliesTo: note.scope === 'everywhere' ? 'every account' : 'this account', about: note.about };
}

// ---------------------------------------------------------------- The review, and where a version stands
// The order every draft goes through, on every way a rep can be shown one:
//
//   1. The server makes the brief and Prose writes from it (writeDraft). Nothing else saves a version
//      but a rep's own edit of an email or a LinkedIn text they were shown, which is the rep's words
//      and takes none of these steps (saveRevision).
//   2. What Prose wrote is held to the brief mechanically (problemIn): the figures, the names, the
//      lengths, the days. That catches an invented number. It cannot catch a changed meaning. “The Atlas
//      migration covers 12 services. We review progress at Monday planning.” can become “Are the 12
//      services part of the Atlas migration on Monday?”: the same names, figure and day, with Monday
//      moved from the planning meeting onto the migration, which no source says.
//   3. So the outreach agent reads it (reviewDraft): each statement against the passage it rests on, how
//      sure the source is, and whose words they are. It approves a part, corrects it, or rejects it, and
//      names the findings the copy rests on. A correction is held to the same checks and to what Prose
//      wrote (notACorrection), so the review can put a fact right and cannot write the message.
//   4. Only then is the version read back as copy (processingOf): by the readback, by the brief of the
//      next draft, by every tool's answer, by the review a rep sends from, and by the account page, which
//      holds the same reading in apps/web/lib/outreach.ts.
//
// A version that has not come through is kept, and is named for where it stopped: `waiting` has not been
// reviewed, and `rejected` was reviewed and found to say what the sources do not. Neither has copy, so
// none of its text is shown to a rep. A waiting version is settled by the review. A rejected one is
// followed by a new version, which Prose writes from the passages alone: its brief holds none of the
// rejected text, none of the review's reasons and none of the research's readings. No path makes a text
// the copy without the review, and none waits on a person.
type Texts = Partial<Record<CopyKind, string>>;
// A part of an earlier version whose rewrite was never reviewed. A record with no `parts` is from when polishing was optional.
const pending = (polish: Polish | undefined, kind: CopyKind) => Boolean(polish) && !polish!.review?.[kind] && (polish!.parts ? polish!.parts[kind]?.result === 'candidate' : polish!.status === 'candidate' && Boolean(polish!.candidate?.[kind]));
// Whether a record with no `parts`, from when polishing was optional, shows for itself that one part came
// through Prose and the review. It does in two cases and no other. The agent's decision on that part's
// rewrite is on the record. Or the same record holds a decision on the other part, Prose returned no
// rewrite for this one, and nothing is noted against it: a part Prose did not answer for, or whose
// rewrite the server refused, left a `detail`, and a `detail` names no part, so a record with one settles
// nothing it holds no decision on. A status alone is never enough.
const settledThen = (polish: Polish, kind: CopyKind) =>
  Boolean(polish.review?.[kind]) || (!polish.candidate?.[kind] && !polish.detail && (polish.status === 'accepted' || polish.status === 'declined') && KINDS.some((other) => Boolean(polish.review?.[other])));

// Where a version stands, and whether a rep may be shown it. Every reader of a saved draft asks this, and
// `ready` is the only thing that lets copy out.
//
// Of a version Prose wrote, which has a `written` record:
//   waiting   the outreach agent has not reviewed it
//   reviewed  the agent checked both parts against the sources and approved each, as written or corrected
//   rejected  the agent found that a part says what the sources do not. `note` carries its reasons
// Only what the review itself recorded is honoured: a decision for each part, and none of them a rejection.
//
// Of a version written the earlier way, which has a `polish` record or none, by what that record shows:
//   reviewed  Prose rewrote a part, and the agent compared every rewrite and accepted, corrected or declined it
//   kept      Prose answered for every part and left nothing to review
//   waiting   a rewrite was never reviewed
//   failed    Prose was asked about a part and did not answer
//   skipped   Prose was not asked about a part
//   earlier   saved before Prose processed every draft, with no record that Prose and the review ran for
//             every part
// The first two came through the check required when they were saved, and are read as the copy they
// were. The other four never did, and nothing brings them through now: asking Prose to reword a draft is
// gone, so such a version has no copy and a new version takes its place. Nothing is migrated for any of
// this. Each saved version is as it was, and what is read of it is what its own record shows.
//
// Of a version that is a rep's own edit of the email or the LinkedIn text they were shown, which has an
// `edited` record:
//   edited    the rep wrote it, the server held it to its checks, and it is saved word for word
// It is ready as it is. Nobody reworded it, so there is nothing of it to review.
export type Processing = { state: 'reviewed' | 'kept' | 'waiting' | 'failed' | 'skipped' | 'earlier' | 'rejected' | 'edited'; ready: boolean; note: string };
const EDITED = 'The rep edited one part of it themselves, the email or the LinkedIn text, and that part is saved as they wrote it. The other part and what it cites are the version’s they edited from.';
const STANDS = {
  reviewed: 'Prose rewrote it, and the outreach agent compared the rewrite with the draft and its evidence and settled it.',
  kept: 'Prose answered and no rewrite of it stood, so the draft as written is the copy.',
  waiting: 'A rewrite from Prose was never reviewed, so nothing of this version is shown to a rep.',
  failed: 'Prose was asked and did not answer, so this version was never processed and is not shown to a rep.',
  skipped: 'Prose was not asked, so this version was never processed and is not shown to a rep.',
  earlier: 'It was saved before Prose processed every draft, and its record does not show that Prose and the review ran for every part, so this version is not shown to a rep.',
} as const;
const WRITTEN = {
  waiting: 'Prose wrote it and the outreach agent has not reviewed it, so nothing of this version is shown to a rep yet.',
  reviewed: 'Prose wrote it, and the outreach agent checked each statement against its sources and approved it.',
  rejected: 'Prose wrote it, and the outreach agent’s review found that it says what the sources do not, so this version is not shown to a rep.',
} as const;
// Why the review rejected a version, in its own words, a part at a time.
const rejectionOf = (draft: Pick<Draft, 'written'>) =>
  KINDS.map((kind) => draft.written?.review?.[kind])
    .filter((part) => part?.decision === 'reject')
    .map((part) => part!.reason)
    .join(' ');
export function processingOf(draft: Pick<Draft, 'polish' | 'written' | 'edited'>): Processing {
  // Only saveRevision writes this record, and only onto a version it made from one that was ready.
  if (draft.edited && !draft.written && !draft.polish) return { state: 'edited', ready: true, note: EDITED };
  if (draft.written) {
    const review = draft.written.review;
    const decisions = KINDS.map((kind) => review?.[kind]?.decision);
    if (decisions.includes('reject')) return { state: 'rejected', ready: false, note: [WRITTEN.rejected, rejectionOf(draft)].filter(Boolean).join(' ') };
    const settled = decisions.every((decision) => decision === 'approve' || decision === 'correct');
    return settled ? { state: 'reviewed', ready: true, note: WRITTEN.reviewed } : { state: 'waiting', ready: false, note: WRITTEN.waiting };
  }
  const polish = draft.polish;
  const read = (state: keyof typeof STANDS, why?: string): Processing => ({ state, ready: state === 'reviewed' || state === 'kept', note: STANDS[state] + (why ? ' ' + why : '') });
  const parts = polish?.parts;
  if (!polish || !parts) {
    // A rewrite nobody reviewed waits as it would on a version saved today.
    if (polish && KINDS.some((kind) => pending(polish, kind))) return read('waiting');
    return read(polish && KINDS.every((kind) => settledThen(polish, kind)) ? 'reviewed' : 'earlier');
  }
  const results = KINDS.map((kind) => parts[kind]?.result);
  if (KINDS.some((kind) => pending(polish, kind))) return read('waiting');
  // A part with no answer on the record is read as one Prose did not answer for, never as processed.
  if (results.some((result) => !result || result === 'failed')) return read('failed', polish.detail);
  if (results.some((result) => result === 'skipped')) return read('skipped', polish.detail);
  return read(results.some((result) => result === 'candidate') ? 'reviewed' : 'kept');
}
// The copy of a version a rep may be shown (processingOf). Of a version Prose wrote it is what Prose
// wrote, with the review's correction in place of a part it corrected. Of a rep's own edit it is the
// version as saved: the part they edited, in their words, and the other part as they were shown it. Of
// an earlier version it is the draft as written then, with a reviewed rewrite in place of a part it was
// accepted for.
export const copyOfDraft = (draft: Draft) => ({
  subject: draft.written?.subject ?? draft.email.subject,
  body: draft.written?.email ?? draft.polish?.email ?? draft.email.body,
  linkedin: draft.written?.linkedin ?? draft.polish?.linkedin ?? draft.linkedin,
});
// The findings a text is checked against. Only those that may be read: one that was in a brief before it
// was withheld is not evidence for anything.
const readableFindings = (account: Account | null) => (account ? standingSignals(account) : undefined)?.findings ?? [];

async function draftForReview(domain: string, account: Account | null, person: string, draftId?: string) {
  const drafts = await draftsOf(domain, account);
  const draft = draftId ? drafts.find((entry) => entry.id === draftId && entry.person === person) : latestFor(drafts, person);
  if (draft?.recommendationKey && signalScope(draft.recommendationKey)) {
    // Written from one signal: reviewed only while that signal reads as it did, to the same person.
    if (!forStandingAdvice(draft, account)) throw new Error('The signal this copy was written from changed or was withdrawn, so the copy is not reviewed. Read its brief, and have a new version written from the signal as it reads now.');
  } else if (draft?.recommendationKey) {
    const current = account && savedOutreach(account, person);
    if (!current || recommendationKey(current) !== draft.recommendationKey) throw new Error('The recommendation changed. Read its brief before reviewing the copy.');
    // The same recommendation, withheld since: a finding it was written from was retired or is withheld.
    if (!forStandingAdvice(draft, account)) throw new Error('The recommendation this copy was written for is withheld, so the copy is not reviewed. Read its brief, which says why.');
  }
  return draft;
}
// What the review of a version written from one signal is told beside its evidence.
const SIGNAL_REVIEW = 'The rep asked for this draft from this one finding. The text opens on it, on what its own sources say. One that opens on anything else, or that reads as a general pitch, is one to reject.';
const CHOSEN_REVIEW =
  'The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it. A text that says they said it, own it, lead it or work on it, or that asks a question which assumes they do, is one to correct or reject.';
// Who is writing is given by the server, and is the one thing about a text that no source can state. A
// review that looked for it in the sources rejected a text for saying its sender works at Cognition. So
// the evidence says it, as what is given and as nothing to check. The rep's name is not part of it: that
// is the name the surface verified, or one the rep's own words gave, as before.
const WRITER_GIVEN =
  'A sales rep at Cognition, the company that makes Devin. The server gives Prose this in every brief, and no source states it or needs to: a text that says the rep is at Cognition, or that Cognition makes Devin, is not corrected or rejected for that. It says nothing more about Cognition or Devin, which is held to `capabilities`, and it gives no name for the rep.';
// What a version Prose wrote was written from, for the review to check each statement against: the
// findings its brief held that may still be read, each source with whose words it is, the tools, and the
// passages of Cognition's knowledge it was offered. After the review, the findings are the ones it cited.
// `correspondence` is the earlier messages as the brief held them, handed in by the write that placed
// them. They are kept nowhere, so a later turn is told they were there and is not handed them.
//
// Where the brief held the account agent's note, the note comes with it, and so do the posts of the
// person's own that it links where the brief held those: each is a source, read from the record's
// verified copy as it stands on the day of the review. A version written from one signal says so, with
// what that asks of the text.
function evidenceOf(draft: Draft, account: Account | null, nowMs: number, correspondence?: string) {
  const readable = readableFindings(account);
  const findings = draft.findings.map((id) => readable.find((finding) => finding.id === id)).filter((finding): finding is Finding => Boolean(finding));
  const to = account?.people[draft.person];
  const tools = account && to ? toolsFor(account, to, nowMs) : [];
  const advice = account && draft.written?.given.recommended ? standingOutreach(account, nowMs, draft.person) : undefined;
  const recommended = advice?.message;
  const posts = draft.written?.given.posts && recommended ? (advice?.posts ?? []) : [];
  const scope = signalScope(draft.recommendationKey);
  const selected = scope ? findings.find((finding) => finding.id === scope.signal) : undefined;
  return {
    // Who it is written to, as the record names them today, so the review can tell their words from
    // anyone else's. The version's own address stands in when the record no longer holds them.
    to: { name: to?.name ?? draft.to.name, title: to?.title ?? draft.to.title, ...(to?.team ? { team: to.team } : {}) },
    // Who is writing, which every brief gives Prose and no source states.
    from: WRITER_GIVEN,
    findings: findings.map((finding) => ({
      id: finding.id,
      title: finding.title,
      summary: finding.summary,
      unknown: finding.unknown,
      date: findingDate(finding),
      stands: findingTiming(finding, nowMs).stands,
      people: finding.people.map((entry) => entry.name),
      sources: finding.sources.map((source) => ({ publisher: source.publisher, relation: source.relation, author: source.author?.name, date: source.date, passage: source.passage })),
    })),
    tools: tools.map((tool) => ({ name: tool.name, ...(tool.scope ? { scope: tool.scope } : {}), team: tool.team, adoption: tool.adoption, use: tool.use, passages: tool.sources.map((source) => source.passage) })),
    capabilities: draft.written?.given.capabilities ?? [],
    // The account agent's note, which was in the brief. It is no source. The posts it links are: what
    // this person wrote themselves, each with its day and its words.
    ...(recommended ? { recommended } : {}),
    ...(posts.length ? { posts: posts.map((post) => ({ author: post.author, date: post.date, passage: post.passage })) } : {}),
    ...(scope ? { signal: { finding: scope.signal, read: SIGNAL_REVIEW + (selected && to && !tiedTo(selected, to) ? ' ' + CHOSEN_REVIEW : '') } } : {}),
    ...(correspondence
      ? { correspondence }
      : draft.written?.given.correspondence
        ? { correspondence: 'The earlier messages the rep gave were in the brief and are not kept on the server. Check what the text says of them against the messages as you were sent them. If you do not have them, reject.' }
        : {}),
  };
}
// What a turn is handed of a version Prose wrote that nobody has reviewed.
const awaiting = (draft: Draft, account: Account | null, nowMs: number) => ({ draftId: draft.id, email: draft.email, linkedin: draft.linkedin, evidence: evidenceOf(draft, account, nowMs) });

// What a tool answers about a version, and so what the specialist goes on: where it stands, and `copy`
// only when a rep may be shown it. The rule is here and not in a prompt. An answer without `copy` hands
// the model nothing to present.
const NEXT = {
  waiting:
    'Prose wrote it. It is not the copy yet, and nothing of it is shown to the rep. Check `email` and `linkedin` against `evidence`, one statement at a time, then settle it with review_draft: a text with the right names and figures can still say what no source says.',
  reviewed: 'Settled. `copy` is what to show the rep, exactly as it reads.',
  rejected:
    'Settled as rejected, so this version has no copy and none of its text is shown. Call write_draft once more: Prose is handed neither this text nor your reasons, and writes a new message from the passages alone, with the recommendation’s note and each finding’s title and summary left out of its brief. If that one cannot be approved either, tell the rep that no draft came through, and why.',
} as const;
function standingOf(draft: Draft) {
  const processing = processingOf(draft);
  const state = processing.state;
  return {
    processing: state,
    ...(processing.ready ? { copy: copyOfDraft(draft) } : {}),
    // A version written the earlier way is never settled here: it is read as it was, or replaced.
    note: draft.written && (state === 'waiting' || state === 'reviewed' || state === 'rejected') ? NEXT[state] : processing.note + (processing.ready ? '' : ' ' + NOT_THROUGH),
  };
}
// Records the review on the version it was made of. A request this session is answering counts a version
// whose review it settled as its own, as it does one written for it. So a turn that settled a review an
// earlier turn left undone does not end as a turn that drafted nothing.
const saveReview = (domain: string, id: string, settle: (draft: Draft) => void, listed: { person: string; nowMs: number }) =>
  update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    const target = doc.drafts.find((entry) => entry.id === id);
    if (!target) return;
    settle(target);
    for (const request of doc.requests ?? []) if (asRead(request, listed.nowMs).status === 'open' && here(request) && concerns(request, listed.person) && request.recommendationKey === target.recommendationKey && !request.drafts.includes(id)) request.drafts = [...request.drafts, id];
  });

export type PartReview = { decision: Decision; subject?: string; text?: string; reason: string };
export type DraftReview = { findings?: string[]; proof?: { quote: string }; email?: PartReview; linkedin?: PartReview };
// The outreach agent's review of a version Prose wrote, which is the only thing that makes it copy. Each
// part gets one decision and what was checked: approve it as written, keep a corrected text of it, or
// reject it. Both parts are decided in the one call, so nothing becomes the copy by default and a version
// is shown whole or not at all.
//
//   A rejection of either part settles the version as rejected. It has no copy, and the reasons are kept
//     on its record for the specialist and the rep. The next write for the person hands Prose neither
//     the reasons nor that text: its brief is the evidence alone.
//
//   Otherwise the review names the findings the copy rests on, the one it opens with first. They are
//     findings the brief held and that may still be read, and for a selected recommendation the first is
//     one the recommendation cites. From then on they are what the version cites, on the account page and
//     wherever a finding is later withheld or retired. `proof` is the one passage of Cognition's
//     knowledge the copy states, when it states one, from those the brief held.
//
//   The final text of each part is then held to what it cites (problemIn): every figure is one a cited
//     finding, the company's facts, a recorded tool, an offered passage or the rep's earlier messages
//     states. So an approval that leaves out the finding a figure comes from is refused, and names the
//     figure. A correction is held, too, to what Prose wrote (notACorrection): it mends a statement and
//     writes no message.
//
// A version that is not waiting is refused: a review stands, and the copy changes only with a new version.
export async function reviewDraft(domain: string, personKey: string, review: DraftReview, nowMs = Date.now(), draftId?: string) {
  const account = await readAccount(domain);
  const draft = await draftForReview(domain, account, personKey, draftId);
  const record = draft?.written;
  if (!draft || !record || processingOf(draft).state !== 'waiting') throw new Error(`No text is waiting for review for “${personKey}” at ${domain}, so there is nothing to settle. A review that was made stands: to change the copy, have a new version written with write_draft.`);
  const decisions: Partial<Record<CopyKind, { decision: Decision; reason: string }>> = {};
  for (const kind of KINDS) {
    const part = review[kind];
    if (!part) throw new Error(`${PART[kind]} waits for your review. Approve it, correct it or reject it.`);
    const reason = line(part.reason);
    if (reason.length < 12) throw new Error('Say what you checked it against, or what it says that no source does, in one plain sentence.');
    if (part.decision === 'correct' && !copyOf(part.text)) throw new Error('To correct, give the corrected text, whole.');
    decisions[kind] = { decision: part.decision, reason: reason.slice(0, 300) };
  }
  const reviewed = { at: now(), ...decisions };
  if (KINDS.some((kind) => decisions[kind]?.decision === 'reject')) {
    await saveReview(domain, draft.id, (target) => void (target.written = { ...record, review: reviewed }), { person: draft.person, nowMs });
    return { id: draft.id, ...standingOf({ ...draft, written: { ...record, review: reviewed } }) };
  }

  // What the copy rests on, as the review names it.
  const readable = readableFindings(account);
  const cited = [...new Set(review.findings ?? [])];
  if (!cited.length) throw new Error('Name the findings the copy rests on, by the ids in `evidence`, the one it opens with first. A text that rests on none of them is one to reject.');
  const stray = cited.filter((id) => !record.given.findings.includes(id) || !readable.some((finding) => finding.id === id));
  if (stray.length) throw new Error(`Not findings this text was written from: ${stray.join(', ')}. Cite findings by the ids in \`evidence\`.`);
  const cites = cited.map((id) => readable.find((finding) => finding.id === id)!);
  // What the version was written for decides what it may open on. One written from one signal opens on
  // that finding and no other. One written for a recommendation opens on a finding the recommendation cites.
  const scope = signalScope(draft.recommendationKey);
  const advice = account && (record.given.recommended || (draft.recommendationKey && !scope)) ? standingOutreach(account, nowMs, draft.person) : undefined;
  if (scope) {
    if (cited[0] !== scope.signal) throw new Error(`This text was asked for from one signal, ${scope.signal}, and the finding it opens with is that one. Cite it first. If the text opens on something else, reject it.`);
  } else if (draft.recommendationKey) {
    if (advice?.findings.length && !advice.findings.includes(cited[0])) throw new Error('The opening finding must be one cited by the selected recommendation. If the text opens on something else, reject it.');
  }
  // The posts the recommendation links, where the brief held them: sources like any other.
  const posts = record.given.posts && advice?.message ? (advice.posts ?? []) : [];
  const quote = line(review.proof?.quote);
  const proof = quote ? record.given.capabilities.find((entry) => entry.quote === quote || states(entry.quote, quote)) : undefined;
  if (quote && !proof) throw new Error('That proof is not one of the passages this text was written from. Give one from `evidence.capabilities`, exactly, or leave the proof out.');

  // The final text of each part, held to what the review cites.
  const person = account?.people[draft.person];
  const tools = account && person ? toolsFor(account, person, nowMs) : [];
  const texts = { subject: line(review.email?.decision === 'correct' ? (review.email.subject ?? draft.email.subject) : draft.email.subject), email: review.email?.decision === 'correct' ? copyOf(review.email.text) : draft.email.body, linkedin: review.linkedin?.decision === 'correct' ? copyOf(review.linkedin.text) : draft.linkedin };
  const rests = [account ? companyText(account) : '', person?.title ?? '', ...cites.map(findingText), ...posts.map(postText), ...tools.map(toolText), ...record.given.capabilities.map((entry) => entry.quote)].join(' ');
  const wrote = [draft.email.subject, draft.email.body, draft.linkedin].join('\n');
  const gate: Gate = {
    grounds: [...numbers(rests), ...(record.grounds ?? [])],
    // A correction may use a word the cited sources hold or Prose wrote, and the names on the record.
    known: knownWords([rests, wrote, draft.to.name, ...(account ? published(account).map((entry) => entry.name) : [])].join(' ')),
    findings: [...cites, ...postsDated(posts)],
    datedWhy: draft.sourceDates ?? '',
    nowMs,
    links: linksIn(wrote),
    compared: [],
  };
  for (const kind of KINDS) {
    const corrected = decisions[kind]?.decision === 'correct';
    const problem = problemIn(kind, texts[kind], gate, kind === 'email' ? texts.subject : undefined) ?? (corrected ? notACorrection(kind === 'email' ? draft.email.body : draft.linkedin, texts[kind]) : null);
    if (problem)
      throw new Error(
        corrected
          ? `The corrected ${kind === 'email' ? 'email' : 'LinkedIn text'} is not kept. ${problem} Correct it against what Prose wrote and what the cited findings say, or reject it.`
          : problem === EM_DASH
            ? // A text written before the rule can wait with one in it. It is read here like any other.
              `${PART[kind]} cannot be approved as it is. ${problem} Correct it with the em dash written out, or reject the text.`
            : `${PART[kind]} cannot be approved on those findings. ${problem} Cite the finding that states it, or reject the text.`,
      );
  }

  const settle = (target: Draft) => {
    target.written = {
      ...record,
      review: reviewed,
      ...(texts.subject !== draft.email.subject ? { subject: texts.subject } : {}),
      ...(decisions.email?.decision === 'correct' ? { email: texts.email } : {}),
      ...(decisions.linkedin?.decision === 'correct' ? { linkedin: texts.linkedin } : {}),
    };
    target.findings = cited;
    if (proof) target.proof = proof;
  };
  await saveReview(domain, draft.id, settle, { person: draft.person, nowMs });
  const settled: Draft = structuredClone(draft);
  settle(settled);
  const current = settled.knowledge?.freshness;
  return {
    id: draft.id,
    findings: cited,
    ...(proof ? { proof } : {}),
    // What a rep opens to check the message before using it.
    references: cites.map((finding) => ({ finding: finding.id, title: finding.title, url: finding.sources[0]?.url, date: findingDate(finding) })),
    // Said to the rep with the draft when the claims about Cognition could not be checked against its
    // pages, and when nothing the copy cites about the account is current on the day it is reviewed.
    ...(current && current !== 'current' ? { knowledgeNote: UNCHECKED[current] } : {}),
    ...(cites.some((finding) => standsToday(findingTiming(finding, nowMs))) ? {} : { timingNote: NOT_CURRENT(cited) }),
    ...standingOf(settled),
  };
}

// ---------------------------------------------------------------- The person a rep means
// One published person of an account, as a rep named them or as the account points to them, with the
// contact the record holds today. It is what an action that needs no saved copy reads, such as a LinkedIn
// invitation with no note, and how a name a rep used becomes a key (lib/outreach-delivery.ts).
//
// `wanted` is a key or a name, in whole or in part: “ada-lovelace”, “Ada Lovelace”, “Ada”, “lovelace”. It
// has to name exactly one published person. With nobody named it is whoever the account's most recent
// draft is to, then the first contact the record recommends, then the only published person. It never
// chooses between people: more than one match, or no pointer at all, hands back who it could be.
//
// A draft points at its person only while it is still that recommendation's (forStandingAdvice). One
// written for a recommendation that has since been recorded again, for somebody else or about something
// else, is not sent and so points at nobody: “connect with him” after the first contact has changed
// means the person the record recommends now, not whoever an earlier draft was to.
const folded = (value: string) => value.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export async function outreachContact(domain: string, wanted?: string) {
  const account = await readAccount(domain);
  if (!researched(account)) return { ready: false as const, note: NOT_RESEARCHED(domain) };
  const group = published(account);
  const listed = (people: Person[]) => people.map((entry) => ({ key: entry.key, name: entry.name, title: entry.title }));
  if (!group.length) return { ready: false as const, note: `The account at ${domain} has no published person.` };
  let person: Person | undefined;
  const asked = line(wanted);
  if (asked) {
    const words = folded(asked).split(' ').filter(Boolean);
    const exact = group.filter((entry) => entry.key === asked.toLowerCase() || folded(entry.name) === folded(asked));
    const matches = exact.length ? exact : words.length ? group.filter((entry) => words.every((word) => folded(entry.name).split(' ').includes(word))) : [];
    if (matches.length > 1) return { ready: false as const, note: `“${asked}” could be more than one person at ${domain}: ${matches.map((entry) => `${entry.name} (${entry.key})`).join(', ')}. Ask the rep which, and name them by key.`, contacts: listed(matches) };
    if (!matches.length) return { ready: false as const, note: `“${asked}” is not a published person at ${domain}. The published people are: ${group.map((entry) => `${entry.name} (${entry.key})`).join(', ')}.`, contacts: listed(group) };
    person = matches[0];
  } else {
    const current = (await draftsOf(domain, account)).filter((draft) => forStandingAdvice(draft, account));
    const pointed = [current.at(-1)?.person, account.outreach?.person, account.recommendation?.person].map((key) => (key ? account.people[key] : undefined)).find((entry) => entry?.publishedAt);
    person = pointed ?? (group.length === 1 ? group[0] : undefined);
    if (!person) return { ready: false as const, note: `Nothing on record says which person at ${domain} is meant. Ask the rep who, and name them by key: ${group.map((entry) => `${entry.name} (${entry.key})`).join(', ')}.`, contacts: listed(group) };
  }
  return { ready: true as const, person: person.key, to: contactOf(person, domain) };
}

// ---------------------------------------------------------------- The draft a rep may send
// The latest version saved for a person, or for whoever the account's most recent draft is to, with the
// copy a rep is shown and the contact as the account record holds them today. This is all that sending
// reads of a draft (lib/outreach-delivery.ts): the text is the saved copy and the recipient is the
// record's, so neither can come from a model. It reads the records and changes nothing.
//
// What may be sent is what may be shown, and no more. A version has copy only once the agent has reviewed
// what Prose wrote and approved it, where it is the rep's own edit of an email or a LinkedIn text they
// were shown, or, for a version written the earlier way, where its own record shows it came through
// then (processingOf). One that is waiting or rejected, or that never came through, is
// not ready here either, so it is never put in a review to send, and a review made earlier closes when
// the press finds the latest version is one of those. No earlier version stands in for it.
export async function latestDraft(domain: string, personKey?: string) {
  const account = await readAccount(domain);
  if (!researched(account)) return { ready: false as const, note: NOT_RESEARCHED(domain) };
  const drafts = await draftsOf(domain, account);
  const draft = latestFor(drafts, personKey ?? drafts.at(-1)?.person ?? '');
  if (!draft) return { ready: false as const, note: personKey ? `No draft is saved for “${personKey}” at ${domain}. Ask for one first.` : `No draft is saved for ${domain}. Ask for one first.` };
  const person = account.people[draft.person];
  if (!person?.publishedAt) return { ready: false as const, note: `${draft.to.name} is no longer a published person at ${domain}, so the draft to them is not sent.` };
  // What the page would not show is not sent from Slack either. No earlier version stands in for it.
  if (!forStandingAdvice(draft, account))
    return signalScope(draft.recommendationKey)
      ? { ready: false as const, note: `The latest draft to ${draft.to.name} is not sent. ${STALE_SIGNAL} Have outreach write one from what the account holds now, and give the rep the draft it returns.` }
      : { ready: false as const, note: `The latest draft to ${draft.to.name} is not sent. ${STALE_ADVICE} Have outreach write one from the recommendation as it stands now, and give the rep the draft it returns.` };
  const stands = processingOf(draft);
  if (!stands.ready) return { ready: false as const, note: `The latest draft to ${draft.to.name} has not come through its review, so it has no copy to send. ${stands.note} Go to outreach first, which settles the review or has a new version written, and give the rep the draft it returns.` };
  // A version saved before the rule can hold an em dash, as written or in a rewrite reviewed then. It is
  // not sent, and nothing is replaced in it: the way on is a new version, which Prose writes without one.
  const copy = copyOfDraft(draft);
  if (emDashIn([copy.subject, copy.body, copy.linkedin].join('\n'))) return { ready: false as const, note: `The latest draft to ${draft.to.name} uses an em dash (—), and no message goes out with one. Have outreach write a new version without it, and give the rep the draft it returns.` };
  return { ready: true as const, draft, copy, to: contactOf(person, domain) };
}

// ---------------------------------------------------------------- Readback
// The drafts saved for an account, the latest first, and the notes that apply to it with the drafts each
// has shaped. Read from the records, for a caller that has no account page to look at.
//
// The drafts are the ones that may be read (draftsOf): a version that cites a withheld finding is not
// among them, and its copy is nowhere in the answer. A request or a note can still name it by id, as
// either can name a version older than the ones kept.
//
// `requests` is what was posted to the route, the latest first, with how each stands. A caller that
// posted one waits while it is `open` and stops when it is not: `drafted` names the new versions, and
// `no_draft` carries the agent's reason, so a turn that declined is never mistaken for one still at work.
//
// Each draft says where it stands in `processing`. `copy` is what a rep uses, and is there only for a
// version that has come through its review. A version that has not has no `copy`, so a caller that shows
// `copy` shows nothing of it. A text nobody approved is not in the answer at all (unreviewedOut): what
// Prose wrote for a version that is waiting or was rejected, and a rewrite of an earlier version that was
// never reviewed. Of an earlier version, `email` and `linkedin` are the draft a model wrote then: a record
// of what was written, and not for a rep.
export async function outreachReadback(domain: string, nowMs = Date.now()) {
  const account = await readAccount(domain);
  const [drafts, notes, requests] = [await draftsOf(domain, account), await notesOf(), await requestsOf(domain, nowMs)];
  return {
    domain,
    // Earlier messages a rep posted with a request are for Prose's brief and are read back to nobody:
    // a request says that it carries some, and not what they say.
    requests: requests.reverse().map(({ correspondence, ...request }) => ({ ...request, ...(correspondence ? { correspondence: true as const } : {}) })),
    drafts: [...drafts].reverse().map((draft) => {
      const { state, ready, note } = processingOf(draft);
      const history = { ...unreviewedOut(draft), processing: { state, note } };
      if (!forStandingAdvice(draft, account)) return { ...history, replaced: signalScope(draft.recommendationKey) ? STALE_SIGNAL : STALE_ADVICE };
      return { ...history, ...(ready ? { copy: copyOfDraft(draft) } : {}) };
    }),
    feedback: notes.filter((note) => applies(note, domain)).reverse(),
  };
}
// A draft without the text nobody approved. Of a version Prose wrote that is waiting or was rejected, that
// is the text itself, so its subject, body and LinkedIn text are left empty: the review's reasons stay.
// Of an earlier version it is what Prose returned for a part the agent never reviewed. A rewrite it did
// review stays on the record beside its decision, also one it declined.
function unreviewedOut(draft: Draft): Draft {
  if (draft.written) return processingOf(draft).ready ? draft : { ...draft, email: { subject: '', body: '' }, linkedin: '' };
  const polish = draft.polish;
  if (!polish?.candidate) return draft;
  const { candidate, ...rest } = polish;
  const reviewed: Texts = {};
  for (const kind of KINDS) {
    const text = polish.review?.[kind] ? candidate[kind] : undefined;
    if (text) reviewed[kind] = text;
  }
  return { ...draft, polish: { ...rest, ...(Object.keys(reviewed).length ? { candidate: reviewed } : {}) } };
}
