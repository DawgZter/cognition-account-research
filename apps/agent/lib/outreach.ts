// Outreach drafts and the feedback on them. The outreach specialist calls these through its tools, and
// only when a rep asked for drafts: nothing in a research run reaches this module unless the rep asked.
//
// Eight rules hold in code, whatever a model writes:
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
//     cites, in the company's own facts, or in the one proof quoted, and that proof has to be in
//     Cognition's knowledge word for word.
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
//   Prose processes every draft, and changes wording only.  The order is fixed: the model writes the
//     draft, the server checks it, Prose is asked to reword it, and the outreach agent compares the
//     rewrite with the draft and its evidence before a rep is shown anything. Prose is asked inside the
//     save itself (saveDraft), with the checked copy and nothing else (lib/prose.ts), so no version is
//     saved that it was not asked about. What it returns is a candidate: kept only when every name,
//     number and link is still there and none was added, and made the copy only when the agent has
//     compared its meaning and accepted it. A version is read back as copy only once that has run its
//     course (processingOf). One whose rewrite still waits for the review, one Prose did not answer for
//     and one Prose was never asked about are each saved, named for which they are, and shown to nobody.
//     A version saved before this rule is under it too: it is shown and sent only where its own record
//     shows the review of every part, and otherwise once it has been brought through like any other.
//
//   No message goes out with an em dash.  Prose is told so with every request (lib/prose.ts), and being
//     told is not the rule: the text is read at each place words can come in or go out (emDashIn). A
//     draft that holds one is not saved, a rewrite from Prose that holds one is refused like one that
//     changed a figure, a corrected rewrite that holds one is not kept, and the copy of a version that
//     holds one, as a version saved before this rule may, is not put in a review to send. That is the
//     subject, the email body, which a reply is sent as too, and the LinkedIn text in each of its uses.
//     A link and an email address are not read for it, and nothing is ever replaced in a text: copy
//     that breaks the rule is written again, by the specialist or not at all.
//
// Nothing here sends a message, and nothing here writes to the account record. Drafts and notes are their
// own documents beside the accounts: outreach/<domain>.json, which also holds the requests, and
// outreach/feedback.json. The web draft dialog reads the first. Slack delivery reads the saved draft
// when a rep opens their private review in lib/outreach-delivery.ts.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { normalizeDomain, releaseId } from './domain.ts';
import { MONTHS } from './finding-end.ts';
import { currentKnowledge, quotableUpdates, type CurrentKnowledge, type PublishedUpdate } from './knowledge.ts';
import { PROSE, emDashIn, proseRewrite, proseStatus, unsendable, type CopyKind, type ProseDeps } from './prose.ts';
import { signalScope } from './signal-draft.ts';
import { findingTiming, latestDate, leadFinding, namedLead, orderedFindings, recommendationKey, retiredIds, savedOutreach, standingOutreach, standingSignalDraft, standingSignals, standsToday, withheldSignals } from './signals.ts';
import { blobClient, blobPrefix, now, readAccount, storeDir, storeKind, type Account, type Finding, type Person } from './store.ts';

// The lengths the messaging guide sets (agent/skills/cognition-messaging, section 3). A test holds the two in step.
export const LIMITS = { subjectWords: 6, emailWords: 120, linkedinChars: 300 } as const;
const DRAFTS_KEPT = 30;
const REQUESTS_KEPT = 30;
const NOTES_KEPT = 200;
const NOTES_SHOWN = 12;

export type Proof = { quote: string; source: string; snapshot?: string };
// How Prose answered for one part of a draft, the email body or the LinkedIn note.
//   candidate  a rewrite passed the mechanical check. It is the agent's to review, and is not the copy
//   unchanged  Prose returned the part as it was written
//   refused    Prose answered, and the mechanical check refused the rewrite. `reason` says what it changed
//   failed     Prose was asked and gave no rewrite: an error, a redirect, a timeout. `reason` says which
//   skipped    Prose was not asked: it is not set up, or the copy holds what is not sent. `reason` says which
// The last two are a part Prose has not processed. Neither is a review, and neither is read as one.
export type PartResult = { result: 'candidate' | 'unchanged' | 'refused' | 'failed' | 'skipped'; reason?: string };
// What Prose did with a draft and what the agent's review made of it, beside the draft and never instead
// of it. `status` sums up the parts:
//   candidate    a rewrite waits for the agent's review. Not the copy
//   accepted     the agent compared every rewrite with the draft and its evidence and kept one, as it was or corrected
//   declined     the agent compared every rewrite and kept the draft as written
//   kept         Prose answered for every part and left nothing to review: unchanged, or refused by the mechanical check
//   unavailable  a part has not been processed: Prose was not set up, did not answer, or was not sent the copy
// `parts` is each part's own answer, and is what tells a failed or skipped part from a reviewed one. A
// record without it was written when polishing was optional. `asks` counts the times Prose was asked about
// this version. `candidate` is what Prose returned. `email` and `linkedin` are set only by a review, and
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
  email: { subject: string; body: string };
  linkedin: string;
  // Ids of the published findings it rests on, and the one Cognition claim it makes.
  findings: string[];
  proof?: Proof;
  // The Cognition knowledge it was checked against: the skills' date, and how recently Cognition's own
  // pages had been compared with them. A rep reads this to know how far to trust a claim about Cognition.
  knowledge?: { snapshot: string; freshness: CurrentKnowledge['freshness']; checkedAt?: string };
  // Ids of the feedback notes it followed.
  feedback: string[];
  // Why this copy gives the day a cited source was published, in the specialist's words: the rep asked
  // for the date, or the reader needs it. Only on a version whose copy does give such a day.
  sourceDates?: string;
  // What Prose did with it and how the review settled that, written with the version. See processingOf
  // for whether a rep is shown this version at all, and copyOfDraft for which text they are then shown.
  polish?: Polish;
  // The research run whose own turn saved this version: there only when the save was made in the session
  // of the account's open run (saveDraft). It is how a rep who asked for research and drafts together is
  // shown the draft that run wrote, and no other (draftOfRun in lib/outreach-delivery.ts). A version
  // drafted from a Slack thread, the account page or an edit has none.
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
//   drafted    the turn ended having saved at least one version, or asked Prose again about one saved
//              earlier. Each is listed in `drafts`, and each says for itself whether it has copy to show
//   no_draft   the turn ended and saved none. `reply` is the agent's closing answer, which says why
//   failed     the turn failed, or never reported how it ended. `error` says which
//   cancelled  the turn was stopped
export type OutreachRequest = {
  recommendationKey?: string;
  // This selected request was admitted by the mandatory-Prose workflow.
  proseRequired?: true;
  id: string;
  at: string;
  // Which field the caller used: `note` asks something of one draft, `feedback` is kept for later ones.
  // It is never worked out from the words. `revision` is neither: the rep edited the email themselves in
  // Slack, the edit is already saved as a version (saveRevision), and the turn only brings it through.
  kind: 'draft' | 'feedback' | 'revision';
  // A revision only: the review the rep edited from (outreach-offers/<id>), which is redrawn when the
  // turn ends. Never a person, an address or a word of the copy.
  offer?: string;
  // A revision only, and only where the part the rep edited is the LinkedIn text and not the email.
  part?: 'linkedin';
  person?: string;
  // The rep's words as posted: the direction for this draft, or the feedback.
  words?: string;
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
// Capitalised words that are not simply the first word of a sentence: people, companies, products, months.
const namesIn = (text: string) => [...new Set(capitalised(text).filter((entry) => !entry.opens).map((entry) => entry.word))];
// Words a sentence can open with that name nothing. Any other new word that opens a sentence in a rewrite
// cannot be told from a name, so it is read as one.
const OPENERS = new Set(
  'a after all also an and any are as at before but by can could did do does each every for from glad happy has have here how if in is it its just let may more most my no not now of on one open or our perhaps since so still such thanks that the their then there these they this those to was we were what when where whether which while who why will with worth would yes yet you your'.split(' '),
);
// A greeting names nobody: “Hi Andrew,” and “Hey Andrew,” are to the same person. It is one of these as
// the first word of the copy and nowhere else, and the name after it is held like any other name.
const GREETINGS = new Set(['dear', 'hello', 'hey', 'hi']);
const longWords = (text: string) => wordsIn(text).split(' ').filter((word) => word.length > 3);
const negations = (text: string) => (wordsIn(text).match(/\b(?:not|no|never|none|nothing|without|cannot|(?:isn|aren|wasn|weren|don|doesn|didn|won|can|couldn|wouldn|shouldn|hasn|haven) t)\b/g) ?? []).length;
// Why a rewrite cannot stand in for the copy it was made from, or null when it can. `protect` names what
// must survive even where it opens a sentence: the contact and the company.
export function keepsFacts(original: string, rewrite: string, protect: string[] = []): string | null {
  if (!rewrite.trim()) return 'it came back empty';
  const [had, has] = [numbers(original), numbers(rewrite)];
  const figures = [...had.filter((figure) => !has.includes(figure)).map((figure) => 'dropped ' + figure), ...has.filter((figure) => !had.includes(figure)).map((figure) => 'added ' + figure)];
  if (figures.length) return 'it changed the numbers (' + figures.join(', ') + ')';
  if (linksIn(original).join(' ') !== linksIn(rewrite).join(' ')) return 'it changed a link';
  const dropped = [...new Set([...namesIn(original), ...protect.filter((name) => name && original.includes(name))])].filter((name) => !rewrite.includes(name));
  if (dropped.length) return 'it dropped ' + dropped.join(', ');
  const before = new Set(wordsIn(original).split(' '));
  const plain = (word: string, leads: boolean) => before.has(word) || OPENERS.has(word) || (leads && GREETINGS.has(word));
  const added = [...new Set(capitalised(rewrite).filter(({ word, opens, leads }) => (opens ? !plain(wordsIn(word), leads) : !original.includes(word))).map((entry) => entry.word))];
  if (added.length) return 'it added ' + added.join(', ');
  if (negations(original) !== negations(rewrite)) return 'it turned a statement around';
  // A rewording keeps most of the words. One that mostly does not is saying something else.
  const [base, after] = [new Set(longWords(original)), longWords(rewrite)];
  if (after.length && after.filter((word) => !base.has(word)).length / after.length > 0.4) return 'it says something else';
  return null;
}
// Why a text cannot go out as it is punctuated, or null when it can (emDashIn in lib/prose.ts).
const EM_DASH = 'it uses an em dash (—), and no message goes out with one';
const dashed = (text: string) => (emDashIn(text) ? EM_DASH : null);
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
// and not how a person writes to someone about what they said, so a draft is not saved with one unless
// the specialist says why it is there (saveDraft).
//
// Only a source dated to the day is read, and only for that day. Three kinds of day are not such a day
// and are never returned, because they are what the reader acts on:
//   a day still ahead on the day asked, which no post was published on
//   a deadline's own day, where the finding is one and that day is its date
//   a day a cited passage itself names, which is then what the source says and not when it said it
// A month or a year alone, a weekday and “last week” are left to the writer.
export function sourceDaysIn(copy: string, findings: Pick<Finding, 'kind' | 'date' | 'sources'>[], nowMs = Date.now()): string[] {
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
const SOURCE_DAY = (days: string[]) =>
  `The copy gives the day a source was published: ${days.map((day) => `“${day}”`).join(', ')}. A person does not date someone’s own post or page back to them. Say what it says and leave the day out: “your post on the build queue”, not “your post on November 2”. Two sources from one day are two things they said, never two dates. The date stays with the source in the references, where the rep checks it. A deadline, or a day still ahead, is not this and stays. If the rep asked for the date in so many words, or the reader needs the day to tell which thing is meant, save again with \`sourceDates\` and say which.`;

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
  'The rep asked for a draft from this one signal. It is the finding marked `selected`, and the message opens on it: what its own sources say, in the account’s terms, to this person. Cite it first in save_draft and pass `findingVersion`. Another finding may be cited beside it only where it bears on the same work. Do not draft the account’s recommendation, the strongest finding or a general pitch in its place. When its sources do not carry a message to this person, do not draft: say what is missing in one sentence.';
// A rep can choose who a signal's draft is to when the record names nobody on the account for it. The
// record then shows no tie between that person and the finding, and the draft is not to invent one.
const REP_CHOSE =
  'The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it. Write to them about it as something at their company, and say whose words a source is. Do not write that they said it, own it, lead it or work on it, and ask no question that assumes they do. If nothing connects it to what the brief says of them, say so to the rep and do not draft.';
// Whether the record ties a person to a finding: it names them, or one of its sources is theirs.
const tiedTo = (finding: Finding, person: Person) => {
  const same = (entry?: { name?: string; key?: string }) => Boolean(entry) && (entry!.key === person.key || (!entry!.key && wordsIn(entry!.name ?? '') === wordsIn(person.name)));
  return finding.people.some(same) || finding.sources.some((source) => same(source.author));
};
// A brief is read, and a draft written, on any day after the research. How each finding stands on that
// day comes with it (findingTiming in lib/signals.ts), and these say what that means for the copy. They
// advise and refuse nothing: whether a rep still wants a message about work that has aged is the rep's
// call, made knowing that it has.
const TIMING_GUIDE =
  'Each finding’s `timing.stands` says how it stands today. `current`: a rep can raise it as it is, until `until`. `due`: it falls due on a date still ahead, and is current until then. `aged`: the days it was judged worth raising have run out, or the date it fell due on has passed, and no later source says where it stands. `resolved`: a source says the work is finished or decided. `undated`: no source states a month or a day. For a recommendation, lead with one of its cited findings. A dated passage can support a past observation and a discovery question. Open the message on a finding that is `current` or `due` for general prospecting. Never write of an `aged`, `resolved` or `undated` finding as work going on now: at most ask whether it still stands, and say so to the rep.';
// The dates in a brief are there to be judged by and checked against. This says what they are not.
const DATE_GUIDE =
  'Every finding and source here carries its date so that you can judge how it stands today and the rep can check it. That date is a receipt, not copy. Refer to what the person said or the team did by what it says, as someone who read it would: “your post on the build queue”, never “your post on November 2”. Two sources from one day are two things they said, not two dated events. Put a date in the copy only when the reader acts on it, such as a deadline or a day still ahead, or when the rep asked for it. save_draft refuses copy that gives the day a cited source was published, unless you tell it why with `sourceDates`.';
const NOTHING_CURRENT =
  'No finding on this account is current today: each has aged past the days it was judged worth raising, is resolved, or is undated. Nothing here shows what the team is carrying now. Tell the rep the research needs a refresh before outreach. If the rep still wants a draft, write of nothing as present work, ask whether it still stands, and say in your reply which findings have aged.';
const NOT_CURRENT = (ids: string[]) =>
  `No finding this draft cites is current today (${ids.join(', ')}): each has aged past the days it was judged worth raising, is resolved, or is undated. Tell the rep, and say that a refresh would show where the work stands now.`;
// Every draft goes through Prose before a rep is shown it, so a server without Prose has nothing to show
// for a draft. The brief says so before one is written. `via` names the setting and never its value.
const NO_PROSE = (via: string) =>
  `Prose is not set up on this server (${via}). Every draft goes through Prose before a rep is shown it, so a version saved now would be shown to nobody. Do not draft. Keep the rep’s feedback if they gave some, then tell the rep in one sentence that drafting needs Prose set up on this server.`;
// What to do about a latest version no rep has seen.
const UNSHOWN =
  'Unless the rep now asks for something different, do not write it again: call polish_draft for it and go on from its answer. If the reason is something in the copy, write a new version without it.';
// How the specialist is to read what the rep posted. The kind was decided by the field the caller used.
const ASKED = {
  direction:
    'The rep’s direction for this one draft, in their words. Follow it in this draft as far as the findings and Cognition’s knowledge support it. It is not feedback: do not call record_feedback with it.',
  plain: 'The rep asked for a draft and added nothing. No feedback was given: do not call record_feedback.',
  feedback: 'The rep gave this as feedback on a draft. Keep it with record_feedback in exactly these words, then redraft. Nothing else the rep said is feedback.',
  revision:
    'The rep edited the email themselves, and their edit is saved as the latest version, which is `lastDraft`. The words are the rep’s own. Write no draft and call save_draft for nothing. Call polish_draft for that version and settle what it returns with review_polish, comparing the rewrite with the rep’s text and the cited evidence. Nothing here is feedback: do not call record_feedback.',
  revisionLinkedin:
    'The rep edited the LinkedIn text themselves, and their edit is saved as the latest version, which is `lastDraft`. The words are the rep’s own. Write no draft and call save_draft for nothing. Call polish_draft for that version and settle what it returns with review_polish, comparing the rewrite with the rep’s text and the cited evidence. Nothing here is feedback: do not call record_feedback.',
} as const;
const NOT_FEEDBACK =
  'Not kept. The rep asked for a draft here and gave no feedback, so nothing in this request is feedback. What the rep added is a direction for this one draft: follow it in the copy as far as the findings and Cognition’s knowledge support it, keep nothing, and go on to read the brief and draft.';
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
type Ask = { recommendationKey?: string; kind: OutreachRequest['kind']; person?: string; words?: string; release?: string; offer?: string; part?: EditPart };
// Adds a request to the document it is handed, under the next id.
function addRequest(doc: DraftsDoc, ask: Ask): OutreachRequest {
  const held = doc.requests ?? [];
  const release = ask.release ?? releaseId();
  const number = Math.max(0, ...held.map((entry) => Number(entry.id.replace(/^request-/, '')) || 0)) + 1;
  const words = line(ask.words).slice(0, 400);
  const request: OutreachRequest = { id: 'request-' + number, at: now(), kind: ask.kind, ...(ask.offer ? { offer: ask.offer } : {}), ...(ask.kind === 'revision' && ask.part === 'linkedin' ? { part: 'linkedin' as const } : {}), ...(ask.recommendationKey ? { recommendationKey: ask.recommendationKey, proseRequired: true } : {}), ...(ask.person ? { person: ask.person } : {}), ...(words ? { words } : {}), ...(release ? { release } : {}), status: 'open', drafts: [] };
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
      request.status = end.outcome === 'completed' ? (request.drafts.length ? 'drafted' : 'no_draft') : end.outcome;
      request.endedAt = now();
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
    // Said before anything is written: a version saved while Prose is not set up is shown to nobody.
    ...(proseStatus().ready ? {} : { noProse: NO_PROSE(proseStatus().via) }),
    // What the rep posted to the outreach route, when that is how this turn began: their words as the
    // server took them, and whether they ask something of this one draft or are feedback to keep.
    ...(asked.length ? { asked: asked.map((request) => ({ kind: request.kind, person: request.person, words: request.words, read: request.kind === 'feedback' ? ASKED.feedback : request.kind === 'revision' ? (request.part === 'linkedin' ? ASKED.revisionLinkedin : ASKED.revision) : request.words ? ASKED.direction : ASKED.plain })) } : {}),
    company: { name: account.identity.name, industry: account.identity.industry, headcount: account.identity.headcount, does: account.identity.summary ?? account.identity.description },
    contact: { key: person.key, firstName: person.firstName, ...contactOf(person, domain), role: person.buyingRole?.label, roleBasis: person.buyingRole?.basis, context: person.relevance, team: person.team },
    // The account agent's note to the rep on who to write to and what to raise. A brief is read on any
    // later day, so a saved reason to write now comes with it only while it still rests on current
    // evidence. Otherwise the brief says it is withheld, and a draft gives no reason of that kind.
    // The posts this person's recommendation links come with it, as `recommended.posts`: what they wrote
    // themselves, saved from the record's verified copy, each with its address, day and words. They are
    // the note's own supporting sources, so the draft reads the person's words and not only the note's
    // account of them. Nothing else about a draft changes: it still cites a published finding, and every
    // check on saving one is as it was.
    //
    // A draft asked for from one signal is handed neither the note nor its posts: both are the
    // recommendation's, about another angle. That draft reads the selected finding's own sources, which
    // are where a post it rests on is quoted.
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
    // The latest version, as it was written. `shown` is the copy the rep was given of it, which is what
    // their feedback is about. `notShown` means the rep has seen none of it, and says why: it has not
    // been through Prose and the review.
    lastDraft:
      last && lastStands
        ? { id: last.id, email: last.email, linkedin: last.linkedin, findings: last.findings, proof: last.proof?.quote, feedback: last.feedback, processing: lastStands.state, ...(lastStands.ready ? { shown: copyOfDraft(last) } : { notShown: lastStands.note + ' ' + UNSHOWN }) }
        : undefined,
    limits: LIMITS,
  };
}

// ---------------------------------------------------------------- Saving a draft
// `findingVersion` is given for a draft asked for from one signal: the version its brief gave. The finding
// is the one the draft cites first.
export type DraftInput = { recommendationVersion?: string; findingVersion?: string; person: string; email: { subject: string; body: string }; linkedin: string; findings: string[]; proof?: { quote: string }; feedback?: string[]; sourceDates?: string };
const PLACEHOLDER = /\{[^{}\n]{1,40}\}|\[[A-Z][^\]\n]{0,40}\]|<[a-z][a-z _-]{1,30}>/;

// Checks a draft against the records, asks Prose to reword it, and saves it as the next version for that
// person with what Prose answered. It sends nothing to the contact. A draft whose cited findings have all
// aged, been resolved or carry no date is still saved, since the rep may have asked for it knowing that.
// The answer says so in `timingNote`, for the rep to be told.
//
// Prose is asked here and nowhere before: only copy that has passed every check is sent, and the version
// is written once, with its answer. So there is no saved version Prose was not asked about, and no caller
// saves one and skips it. The answer says where the version stands (standingOf): `copy` is in it only
// when there is something a rep may be shown. `prose` is how Prose is reached, which a test replaces.
//
// `session` is the session the save is made in, as the tool reads it from its own turn and never from
// anything a model wrote: the top session of the turn, also when the specialist saves as a subagent. Where
// that is the session of the account's open research run, the version is marked with that run. Nothing
// else is decided by it.
export async function saveDraft(domain: string, input: DraftInput, deps: { knowledge: Knowledge[]; current?: CurrentKnowledge; nowMs?: number; prose?: ProseDeps; session?: string }) {
  const account = await readAccount(domain);
  if (!researched(account)) throw new Error(NOT_RESEARCHED(domain));
  const ownRun = deps.session && account.run.sessionId === deps.session && (account.run.status === 'running' || account.run.status === 'queued') ? account.run.id : undefined;
  const person = account.people[input.person];
  if (!person?.publishedAt) throw new Error(`“${input.person}” is not a published person. Write to someone read_brief lists, by their key.`);

  const email = { subject: line(input.email?.subject), body: copyOf(input.email?.body) };
  const linkedin = copyOf(input.linkedin);
  if (!email.subject || !email.body || !linkedin) throw new Error('A draft is an email, with a subject and a body, and a LinkedIn note. Give all three.');
  const copy = [email.subject, email.body, linkedin].join('\n');
  if (PLACEHOLDER.test(copy)) throw new Error('The copy still has a placeholder in it. Fill it from the brief or take the sentence out.');
  // The subject, the body and the note alike. Said here, before anything is saved or sent to Prose.
  if (emDashIn(copy)) throw new Error('The copy uses an em dash (—), and no message goes out with one. Write a comma, a full stop or the words the sentence needs in its place, in the subject, the email and the LinkedIn note, and save again.');
  if (words(email.subject) > LIMITS.subjectWords) throw new Error(`The subject is ${words(email.subject)} words and the limit is ${LIMITS.subjectWords}.`);
  const long = overLimit('email', email.body) ?? overLimit('linkedin', linkedin);
  if (long) throw new Error(long[0].toUpperCase() + long.slice(1) + '.');

  // A withheld finding is not one a draft can rest on, so it is not among these.
  const signals = standingSignals(account);
  const held = signals?.findings ?? [];
  const cited = [...new Set(input.findings ?? [])];
  if (!cited.length) throw new Error('A draft rests on at least one published finding. Cite the finding the message opens with, by the id read_brief gives. If the account holds none, do not draft.');
  const unknown = cited.filter((id) => !held.some((finding) => finding.id === id));
  if (unknown.length) throw new Error(`Not published findings: ${unknown.join(', ')}. Cite findings by the id read_brief gives.`);

  const selected = input.recommendationVersion ? standingOutreach(account, deps.nowMs, person.key) : undefined;
  if (input.recommendationVersion && selected?.version !== input.recommendationVersion) throw new Error('That recommendation changed or was withdrawn. Read the selected recommendation again.');
  if (selected?.findings.length && !selected.findings.includes(cited[0])) throw new Error('The opening finding must be one cited by the selected recommendation.');
  // For a requested comparison, both sendable parts must actually mention the named account tool.
  // Only use tool names the account has evidence for. The specialist judges the proposed product fit.
  if (selected?.message && /\bcompar(?:e|ing|ison)\b/i.test(selected.message)) {
    const mentions = (copy: string, name: string) => (' ' + wordsIn(copy) + ' ').includes(' ' + wordsIn(name) + ' ');
    for (const tool of signals?.tools ?? []) {
      if (mentions(selected.message, tool.name) && (!mentions(email.subject + ' ' + email.body, tool.name) || !mentions(linkedin, tool.name)))
        throw new Error(`Keep the selected comparison with ${tool.name} in both the email and the LinkedIn note.`);
    }
  }
  // A draft asked for from one signal opens on that signal, as it reads today, to this person. The
  // version says which signal the brief was read for, and the finding cited first has to be it: a draft
  // that opens on anything else is not that signal's draft, and one written from a signal that has
  // changed since is written from what the account no longer says.
  const fromSignal = input.findingVersion ? standingSignalDraft(account, cited[0], person.key) : undefined;
  if (input.findingVersion && (input.recommendationVersion || fromSignal?.version !== input.findingVersion))
    throw new Error('The draft was asked for from one signal, and it has to open on that signal as it reads now: cite the selected finding first, with the `findingVersion` its brief gave and no `recommendationVersion`. If the signal changed or was withdrawn, read its brief again.');
  const key = fromSignal?.key ?? (selected ? recommendationKey(savedOutreach(account, person.key)!) : undefined);

  // The knowledge as it stands now. It is read from a saved record and never fails: when the updates
  // cannot be read the skills stand alone, and the draft says so.
  const current = deps.current ?? (await currentKnowledge({ topics: TOPICS }));
  let proof: Proof | undefined;
  const quote = line(input.proof?.quote);
  if (quote) {
    // An update's own passage first, so a proof it states is saved with the page and date it came from.
    const source = [...quotableUpdates(current), ...deps.knowledge].find((entry) => states(entry.text, quote));
    if (!source) throw new Error('That proof is not in Cognition’s knowledge as quoted. Copy the words exactly, from the skill or from an update’s passage in the brief, or leave the proof out.');
    proof = { quote, source: source.source, ...(source.snapshot ? { snapshot: source.snapshot } : {}) };
  }
  const replaced = supersededBy(quote, current.updates);
  if (replaced) throw new Error(replacedBy(replaced));
  // Feedback is not among the grounds: a note can ask for a number and still cannot supply one.
  const grounds = groundsOf(account, person, held.filter((finding) => cited.includes(finding.id)), proof?.quote);
  const loose = numbersIn(copy).filter((figure) => !grounds.includes(figure));
  if (loose.length) throw new Error(`These figures are in the copy and in nothing it cites: ${loose.join(', ')}. Cite the finding or quote the proof that states each one, or leave it out.`);
  // The day a cited source was published stays out of the copy, unless the specialist says why this
  // copy has to give it. The reason is kept with the version and is never read as a fact.
  const cites = held.filter((finding) => cited.includes(finding.id));
  const datedWhy = line(input.sourceDates).slice(0, 200);
  if (input.sourceDates !== undefined && datedWhy.length < 12) throw new Error('Say in one plain sentence why the copy has to give the day a source was published, or leave `sourceDates` out and the day with it.');
  const sourceDays = sourceDaysIn(copy, cites, deps.nowMs ?? Date.now());
  if (sourceDays.length && !datedWhy) throw new Error(SOURCE_DAY(sourceDays));

  const notes = (await notesOf()).filter((note) => applies(note, domain));
  const followed = [...new Set(input.feedback ?? [])];
  const stray = followed.filter((id) => !notes.some((note) => note.id === id));
  if (stray.length) throw new Error(`Not feedback that applies to this account: ${stray.join(', ')}. Cite notes by the id read_brief gives.`);

  // Every check has passed, so this is the copy the version will hold, and Prose is asked about it now.
  // A turn cancelled while Prose is asked stops here and saves nothing.
  const polish = recordOf(await askProse({ email: email.body, linkedin }, KINDS, [person.name.split(' ')[0], account.identity.name ?? ''], deps.prose), 1);

  const out: { saved?: Draft } = {};
  const savedAt = deps.nowMs ?? Date.now();
  await update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    const requests = (doc.requests ?? []).filter((request) => asRead(request, savedAt).status === 'open' && here(request) && concerns(request, person.key));
    if (!key && requests.length && requests.every((request) => request.recommendationKey))
      throw new Error('This request selects a recommendation or one signal. Save with the version from its brief.');
    const version = Math.max(0, ...doc.drafts.filter((draft) => draft.person === person.key).map((draft) => draft.version)) + 1;
    const basis = { snapshot: current.baseline.snapshot, freshness: current.freshness, ...(current.checked ? { checkedAt: current.checked.at } : {}) };
    const made: Draft = { id: `${person.key}-v${version}`, person: person.key, version, ...(key ? { recommendationKey: key } : {}), at: now(), to: contactOf(person, domain), email, linkedin, findings: cited, ...(proof ? { proof } : {}), knowledge: basis, feedback: followed, ...(sourceDays.length && datedWhy ? { sourceDates: datedWhy } : {}), ...(ownRun ? { run: ownRun } : {}) };
    out.saved = made;
    // Written once, with what Prose answered: the version never exists without it.
    doc.drafts = [...doc.drafts, { ...made, polish }].slice(-DRAFTS_KEPT);
    // A request this session is answering counts the version as saved for it, unless it named someone
    // else. Written with the draft, so a caller never reads a new version beside a request that does not
    // list it.
    for (const request of requests) if (request.recommendationKey === key) request.drafts = [...request.drafts, made.id];
  });
  const saved = out.saved!;
  // Each note keeps the drafts that followed it, on any account, so its reuse can be read in one place.
  if (followed.length)
    await update<FeedbackDoc>(FEEDBACK, () => ({ notes: [] }), (doc) => {
      for (const note of doc.notes) if (followed.includes(note.id) && !note.used.some((use) => use.draft === saved.id && use.domain === domain)) note.used = [...note.used, { domain, draft: saved.id }].slice(-50);
    });
  // `saved` is the version as it was written. What Prose returned is in the answer only as `candidate`,
  // for the review.
  const stands = standingOf({ ...saved, polish }, cites);
  // The persisted cache key can contain an expired why-now. Only the opaque version goes to the model.
  // Nor does the run's id: it is the server's own mark on the version, and no part of an answer.
  const { recommendationKey: _key, run: _run, ...visibleDraft } = saved;
  return {
    saved: true,
    ...visibleDraft,
    // What a rep opens to check the message before using it.
    references: cites.map((finding) => ({ finding: finding.id, title: finding.title, url: finding.sources[0]?.url, date: findingDate(finding) })),
    feedbackFollowed: notes.filter((note) => followed.includes(note.id)).map((note) => ({ id: note.id, text: note.text })),
    // Said to the rep with the draft when the claims about Cognition could not be checked against its pages.
    ...(current.freshness === 'current' ? {} : { knowledgeNote: UNCHECKED[current.freshness] }),
    // And when nothing the draft cites about the account is current on the day it is saved.
    ...(cites.some((finding) => standsToday(findingTiming(finding, deps.nowMs))) ? {} : { timingNote: NOT_CURRENT(cited) }),
    // Where the version stands with Prose and the review, and with it the only text a rep is shown.
    ...stands,
    note: `Saved as version ${saved.version}. Nothing was sent. ${stands.note}`,
  };
}

// ---------------------------------------------------------------- A rep's own edit
// A rep can edit the email themselves, in the review Slack shows them (lib/outreach-edit.ts). Their text
// is a new wording like any other, and the rule that every version goes through the server's checks, Prose
// and the review covers it too: it is saved here by saveDraft itself, as the next version, so nothing a rep
// types is ever the copy for having been typed by a rep.
//
// Only the email is theirs to change. Everything else is the version they edited from, read from the
// record: the person, the findings it cites, the one proof it quotes, the feedback it followed, and the
// LinkedIn copy they were shown. The proof was held against Cognition's knowledge when that version was
// saved, and its record says where it was found, so it is the one text a proof may be quoted from here. An
// update that has changed or retired it since still refuses it.
//
// The LinkedIn text is edited the same way, from the review of a note or a message (`part`). Then it is
// the one part that is theirs to change, and the email they were shown goes into the next version as it
// is. One edit changes one part, and never both.
//
// `problemsIn` is what can be said of an edit with no record read, so a rep is told in the editor at once.
// The rest needs the account: a figure nothing cited states, and the day a cited source was published.
// Each is said in the rep's terms and names the field it is in.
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
              ? `The text ${held.replace(/^the copy /, '')}, and such text is not passed on to be checked. Take it out.`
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
    // What is never sent anywhere to be reworded (lib/prose.ts): an address, a number to call, a key, notes.
    const held = unsendable(body);
    if (held) problems.push({ field: 'body', text: `The email ${held.replace(/^the copy /, '')}, and such text is not passed on to be checked. Take it out.` });
  }
  return problems;
}

//   saved       the edit is the latest version. `ready` says whether it already has copy to show: Prose
//               answered and left nothing to review. Otherwise `processing` says what it waits for
//   refused     nothing was saved. `problems` name the fields, and `why` is the same in one sentence
//   superseded  nothing was saved: the version the rep edited from is no longer the latest one
//   unavailable nothing was saved: an edit cannot be checked on this server just now
export type Revised =
  | { ok: true; draft: string; person: string; recommendationVersion?: string; finding?: string; findingVersion?: string; recommendationKey?: string; processing: Processing['state']; ready: boolean; detail?: string }
  | { ok: false; reason: 'refused' | 'superseded' | 'unavailable'; why: string; problems?: EditProblem[] };
const NEWER = 'A newer draft was saved after this review was made, so your edit was not saved over it. Nothing was changed. Ask for the review again.';
const NOT_SAVED = 'Your edit could not be saved as a new version, so nothing was changed. Ask for a new draft.';
// `from.draft` is the version the rep was shown. `from.own` is a version an earlier edit of theirs from
// the same review was saved as, which may stand between that one and the next. `from.part` is the part
// they edited: the email unless it says the LinkedIn text.
export async function saveRevision(domain: string, from: { draft: string; own?: string; part?: EditPart }, edit: EmailEdit, deps: { nowMs?: number; prose?: ProseDeps } = {}): Promise<Revised> {
  const no = (reason: Extract<Revised, { ok: false }>['reason'], why: string, problems?: EditProblem[]): Revised => ({ ok: false, reason, why, ...(problems?.length ? { problems } : {}) });
  const part: EditPart = from.part ?? 'email';
  const early = problemsIn(edit, part);
  if (early.length) return no('refused', early[0].text, early);
  if (!proseStatus(deps.prose?.env).ready) return no('unavailable', 'Edits cannot be checked on this server just now, so nothing was changed.');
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
  const version = base.recommendationKey && !scope ? standingOutreach(account, deps.nowMs, person.key)?.version : undefined;
  if (base.recommendationKey && !scope && (!version || !forStandingAdvice(base, account))) return no('superseded', 'The recommendation this draft was written for has changed, so your edit was not saved. Ask for a new draft.');

  const shown = copyOfDraft(base);
  const typed = copyOf(edit.body);
  const asEmail = part === 'email';
  // The next version, with the rep's text in the one part they edited and the copy they were shown in
  // the other.
  const subject = asEmail && edit.subject !== undefined ? line(edit.subject) : base.email.subject;
  const body = asEmail ? typed : shown.body;
  const linkedin = asEmail ? shown.linkedin : typed;
  // The parts of the version the rep cannot change here go into the next one as they are: the LinkedIn
  // copy, and the draft's own subject where the email is a reply, or the whole email where the LinkedIn
  // text is what they edited. A version saved before the rule may hold an em dash in one of them. The
  // editor has no field to say that under and nothing is ever replaced in copy, so the edit is not saved
  // and the rep is told what stands in the way.
  const dashedIn = asEmail ? (emDashIn(linkedin) ? 'its LinkedIn copy' : edit.subject === undefined && emDashIn(subject) ? 'its subject' : null) : emDashIn(body) ? 'its email' : emDashIn(subject) ? 'its subject' : null;
  if (dashedIn) return no('superseded', `The draft this review was made from uses an em dash (—) in ${dashedIn}, which is not edited here, and no message goes out with one. Nothing was changed. Ask for a new draft.`);
  const cites = readableFindings(account).filter((finding) => base.findings.includes(finding.id));
  const grounds = groundsOf(account, person, cites, base.proof?.quote);
  const problems: EditProblem[] = [];
  // What the rep could have typed: the subject and the text of an email, or the LinkedIn text.
  const theirs: readonly (readonly [EditProblem['field'], string])[] = asEmail ? [['subject', subject], ['body', body]] : [['body', linkedin]];
  for (const [field, text] of theirs) {
    const loose = numbersIn(text).filter((figure) => !grounds.includes(figure));
    if (loose.length) problems.push({ field, text: figures(loose, asEmail ? 'email' : 'draft') });
  }
  const days = base.sourceDates ? [] : sourceDaysIn(theirs.map(([, text]) => text).join('\n'), cites, deps.nowMs ?? Date.now());
  if (days.length) problems.push({ field: asEmail && days.some((day) => subject.includes(day)) ? 'subject' : 'body', text: `The ${asEmail ? 'email' : 'text'} gives the day a source was published (${days.map((day) => `“${day}”`).join(', ')}). Say what the source says and leave the day out, or ask for a draft that gives the date.` });
  if (problems.length) return no('refused', problems[0].text, problems);

  const notes = (await notesOf()).filter((note) => applies(note, domain));
  try {
    const saved = await saveDraft(
      domain,
      {
        person: person.key,
        ...(signal ? { findingVersion: signal.version } : version ? { recommendationVersion: version } : {}),
        email: { subject, body },
        linkedin,
        findings: base.findings,
        ...(base.proof ? { proof: { quote: base.proof.quote } } : {}),
        feedback: base.feedback.filter((id) => notes.some((note) => note.id === id)),
        ...(base.sourceDates ? { sourceDates: base.sourceDates } : {}),
      },
      { knowledge: base.proof ? [{ source: base.proof.source, ...(base.proof.snapshot ? { snapshot: base.proof.snapshot } : {}), text: base.proof.quote }] : [], nowMs: deps.nowMs, prose: deps.prose },
    );
    return { ok: true, draft: saved.id, person: person.key, ...(version ? { recommendationVersion: version } : {}), ...(signal ? { finding: signal.finding.id, findingVersion: signal.version } : {}), ...(base.recommendationKey ? { recommendationKey: base.recommendationKey } : {}), processing: saved.processing, ready: Boolean(saved.copy), ...(saved.detail ? { detail: saved.detail } : {}) };
  } catch (error) {
    // A cancelled request stops like any other work. Any other refusal wrote nothing. What saveDraft says
    // of the copy itself is plain enough for a rep. What it says to the specialist, in tool names, is not.
    if (deps.prose?.signal?.aborted) throw error;
    const said = String((error as Error)?.message ?? error).replace(/\s+/g, ' ').trim();
    console.error('A rep’s edit was not saved: ' + said.slice(0, 200));
    return no('refused', /read_brief|save_draft|sourceDates|recommendation|by the id|by their key/i.test(said) || !said ? NOT_SAVED : said.slice(0, 300));
  }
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

// ---------------------------------------------------------------- Prose and the review
// The order every draft goes through, on every way a rep can be shown one:
//
//   1. The model writes the draft and the server checks it (saveDraft).
//   2. Prose is asked to reword it, inside that save. Nothing else saves a version, so none skips this.
//   3. A rewrite goes through two gates and replaces nothing until it has passed both.
//
//        The first is mechanical (keepsFacts): every name, figure and link still there, none added. It
//          catches a changed number. It cannot catch a changed meaning: “With regard to the Atlas
//          migration, are the 12 services on the agenda for Monday?” and “Are the 12 services part of the
//          Atlas migration on Monday?” hold the same names, figure and day, and the second moves Monday
//          from the agenda onto the migration.
//
//        The second is the outreach agent's own reading (reviewPolish). What survives the first gate is
//          saved as a candidate and nothing more. The agent compares it with the draft and the cited
//          evidence, statement by statement and qualifier by qualifier, and accepts it, corrects it or
//          declines it.
//
//   4. Only then is the version read back as copy (processingOf): by the readback, by the brief of the
//      next draft, by every tool's answer, and by the account page, which holds the same reading in
//      apps/web/lib/outreach.ts.
//
// A version that has not come through is kept, and is named for where it stopped. `waiting` has a rewrite
// the agent has not reviewed. `failed` has a part Prose was asked about and did not answer for. `skipped`
// has a part Prose was never asked about. None of the three is a review and none is read as one: such a
// version has no copy, so neither its rewrite nor the draft as written is shown to a rep. It is recovered
// by asking Prose again (polishDraft) or by saving a new version. No path makes a rewrite the copy without
// the review, and none waits on a person.
const PART = { email: 'The email body', linkedin: 'The LinkedIn note' } as const;
const KINDS = ['email', 'linkedin'] as const;
type Parts = Partial<Record<CopyKind, PartResult>>;
type Texts = Partial<Record<CopyKind, string>>;
// Prose is asked about one version at most this many times, so a turn cannot ask without end. A new
// version starts its own count.
const MAX_ASKS = 5;
const written = (draft: Draft, kind: CopyKind) => (kind === 'email' ? draft.email.body : draft.linkedin);
// A part Prose has not processed: asked and unanswered, never asked, or not on the record at all.
const unprocessed = (part?: PartResult) => !part || part.result === 'failed' || part.result === 'skipped';
// A part whose rewrite has not been reviewed. A record with no `parts` is from when polishing was optional.
const pending = (polish: Polish | undefined, kind: CopyKind) => Boolean(polish) && !polish!.review?.[kind] && (polish!.parts ? polish!.parts[kind]?.result === 'candidate' : polish!.status === 'candidate' && Boolean(polish!.candidate?.[kind]));
// Whether a record with no `parts`, from when polishing was optional, shows for itself that one part came
// through Prose and the review. It does in two cases and no other. The agent's decision on that part's
// rewrite is on the record. Or the same record holds a decision on the other part, Prose returned no
// rewrite for this one, and nothing is noted against it: a part Prose did not answer for, or whose
// rewrite the server refused, left a `detail`, and a `detail` names no part, so a record with one settles
// nothing it holds no decision on. A status alone is never enough.
const settledThen = (polish: Polish, kind: CopyKind) =>
  Boolean(polish.review?.[kind]) || (!polish.candidate?.[kind] && !polish.detail && (polish.status === 'accepted' || polish.status === 'declined') && KINDS.some((other) => Boolean(polish.review?.[other])));

// Where a version stands with Prose and the review, and whether a rep may be shown it. Every reader of a
// saved draft asks this, and `ready` is the only thing that lets copy out.
//   reviewed  Prose rewrote a part, and the agent compared every rewrite and accepted, corrected or declined it
//   kept      Prose answered for every part and left nothing to review
//   waiting   a rewrite has not been reviewed
//   failed    Prose was asked about a part and did not answer
//   skipped   Prose was not asked about a part
//   earlier   saved before Prose processed every draft, with no record that Prose and the review ran for
//             every part. It is under the rule like any other version: it has no copy until they have
// A version saved before the rule is not ready for having been readable then. One with no record of Prose
// at all, or with only a status, is `earlier`, and is brought through like a version saved today: Prose
// is asked about it as it was saved (polishDraft), or a new version is written. Only what its own record
// shows for each part is honoured (settledThen), and then it is `reviewed`. Nothing is migrated for this:
// the saved version is as it was, and what is read of it is what changed.
export type Processing = { state: 'reviewed' | 'kept' | 'waiting' | 'failed' | 'skipped' | 'earlier'; ready: boolean; note: string };
const STANDS = {
  reviewed: 'Prose rewrote it, and the outreach agent compared the rewrite with the draft and its evidence and settled it.',
  kept: 'Prose answered and no rewrite of it stood, so the draft as written is the copy.',
  waiting: 'A rewrite from Prose waits for the outreach agent’s review, so nothing of this version is shown to a rep yet.',
  failed: 'Prose was asked and did not answer, so this version has not been processed and is not shown to a rep.',
  skipped: 'Prose was not asked, so this version has not been processed and is not shown to a rep.',
  earlier: 'It was saved before Prose processed every draft, and its record does not show that Prose and the review ran for every part, so this version has not been processed and is not shown to a rep.',
} as const;
export function processingOf(draft: Pick<Draft, 'polish'>): Processing {
  const polish = draft.polish;
  const read = (state: Processing['state'], why?: string): Processing => ({ state, ready: state === 'reviewed' || state === 'kept', note: STANDS[state] + (why ? ' ' + why : '') });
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
// The copy of a version a rep may be shown (processingOf): the draft as written, with a reviewed rewrite
// in place of a part it was accepted for. A rewrite that was not reviewed is never in it.
export const copyOfDraft = (draft: Draft) => ({ subject: draft.email.subject, body: draft.polish?.email ?? draft.email.body, linkedin: draft.polish?.linkedin ?? draft.linkedin });
// What must survive a rewrite even where it opens a sentence: the contact and the company.
const protectedOf = (draft: Draft, account: Account | null) => [draft.to.name.split(' ')[0], account?.identity.name ?? ''];
// The findings a rewrite of a saved version is checked against. Only those that may be read: one a draft
// cited before it was withheld is not evidence for a rewrite.
const readableFindings = (account: Account | null) => (account ? standingSignals(account) : undefined)?.findings ?? [];
// The one word that sums up the parts, for a reader that looks no further.
const summed = (parts: Parts, review: Polish['review'], settled: Texts): Polish['status'] => {
  const state = processingOf({ polish: { status: 'kept', provider: PROSE, at: '', parts, review } }).state;
  if (state === 'waiting') return 'candidate';
  if (state === 'failed' || state === 'skipped') return 'unavailable';
  if (state === 'kept') return 'kept';
  return KINDS.some((kind) => settled[kind]) ? 'accepted' : 'declined';
};

async function draftForPolish(domain: string, account: Account | null, person: string, draftId?: string) {
  const drafts = await draftsOf(domain, account);
  const draft = draftId ? drafts.find((entry) => entry.id === draftId && entry.person === person) : latestFor(drafts, person);
  if (draft?.recommendationKey && signalScope(draft.recommendationKey)) {
    // Written from one signal: revised only while that signal reads as it did, to the same person.
    if (!forStandingAdvice(draft, account)) throw new Error('The signal this copy was written from changed or was withdrawn, so the copy is not revised. Read its brief before revising the copy.');
  } else if (draft?.recommendationKey) {
    const current = account && savedOutreach(account, person);
    if (!current || recommendationKey(current) !== draft.recommendationKey) throw new Error('The recommendation changed. Read its brief before revising the copy.');
    // The same recommendation, withheld since: a finding it was written from was retired or is withheld.
    if (!forStandingAdvice(draft, account)) throw new Error('The recommendation this copy was written for is withheld, so the copy is not revised. Read its brief, which says why.');
  }
  return draft;
}

// Asks Prose about the named parts of one version, both at once, and puts each answer through the
// mechanical gate. It decides nothing about what a rep is shown.
async function askProse(copy: Record<CopyKind, string>, kinds: readonly CopyKind[], protect: string[], deps: ProseDeps = {}) {
  const answers = await Promise.all(kinds.map((kind) => proseRewrite(copy[kind], kind, deps)));
  const parts: Parts = {};
  const candidate: Texts = {};
  kinds.forEach((kind, index) => {
    const answer = answers[index];
    if (!answer.ok) return void (parts[kind] = { result: answer.cause === 'no_answer' ? 'failed' : 'skipped', reason: answer.reason });
    const text = copyOf(answer.text);
    // Prose was told to use no em dash. Whether it did is read here, on what it returned.
    const problem = keepsFacts(copy[kind], text, protect) ?? overLimit(kind, text) ?? dashed(text);
    if (problem) parts[kind] = { result: 'refused', reason: `${PART[kind]} is kept as written, because in the rewrite ${problem}.` };
    else if (text === copy[kind]) parts[kind] = { result: 'unchanged' };
    else {
      parts[kind] = { result: 'candidate' };
      candidate[kind] = text;
    }
  });
  return { parts, candidate };
}
// The record of what Prose answered. `before` is the record of an earlier ask about the same version:
// the parts it had settled, and any review of them, are kept as they were.
function recordOf(asked: { parts: Parts; candidate: Texts }, asks: number, before?: Polish): Polish {
  const parts = { ...before?.parts, ...asked.parts };
  const candidate = { ...before?.candidate, ...asked.candidate };
  const settled: Texts = { ...(before?.email ? { email: before.email } : {}), ...(before?.linkedin ? { linkedin: before.linkedin } : {}) };
  const reasons = KINDS.map((kind) => parts[kind]?.reason).filter((reason): reason is string => Boolean(reason));
  return {
    status: summed(parts, before?.review, settled),
    provider: PROSE,
    at: now(),
    asks,
    parts,
    ...(reasons.length ? { detail: [...new Set(reasons)].join(' ') } : {}),
    ...(Object.keys(candidate).length ? { candidate } : {}),
    ...settled,
    ...(before?.review ? { review: before.review } : {}),
  };
}

// What a tool answers about a version, and so what the specialist goes on: where it stands, a rewrite
// that waits with the evidence to compare it against, and `copy` only when a rep may be shown it. The
// rule is here and not in a prompt. An answer without `copy` hands the model nothing to present.
const NEXT = {
  waiting:
    'Prose has rewritten it. Each text in `candidate` is a candidate, not the copy, and nothing of this version is shown to the rep yet. Compare each with the draft as you wrote it, in `email` and `linkedin`, and with `evidence`, then settle it with review_polish: the same names and figures can still say something else.',
  accepted: 'Settled. `copy` is what to show the rep, exactly as it reads. The draft as you wrote it is kept beside it.',
  declined: 'Settled. The draft stands as you wrote it, and `copy` is what to show the rep, exactly as it reads.',
  kept: 'Prose answered and no rewrite of it stood, so the draft stands as you wrote it. `copy` is what to show the rep, exactly as it reads.',
  failed:
    'Prose did not answer, so this version has not been processed and has no copy to show. Call polish_draft once to ask Prose again. If it still does not answer, tell the rep that a draft is saved and is not ready, and why. Show none of its text.',
  skipped:
    'Prose was not asked, so this version has not been processed and has no copy to show. If `detail` names something in the copy, write the copy without it and save a new version. Otherwise tell the rep that a draft is saved and is not ready, and why. Show none of its text.',
  earlier:
    'It was saved before Prose processed every draft, and its record does not show that Prose and your review ran for every part, so it has no copy to show. Call polish_draft once: Prose is asked about it as it was saved, and you settle what it returns with review_polish. If Prose does not answer, tell the rep that a draft is saved and is not ready, and why. Show none of its text.',
} as const;
const LEFT = '`parts` names a part Prose has not processed. After the review, call polish_draft for it.';
function standingOf(draft: Draft, findings: Finding[]) {
  const polish = draft.polish;
  const processing = processingOf(draft);
  const parts = polish?.parts;
  const waiting: Texts = {};
  for (const kind of KINDS) {
    const text = pending(polish, kind) ? polish?.candidate?.[kind] : undefined;
    if (text) waiting[kind] = text;
  }
  const left = parts ? KINDS.filter((kind) => unprocessed(parts[kind])) : [];
  const state = processing.state;
  const next = state === 'waiting' ? NEXT.waiting + (left.length ? ' ' + LEFT : '') : state === 'reviewed' ? (polish?.status === 'accepted' ? NEXT.accepted : NEXT.declined) : NEXT[state];
  return {
    status: polish?.status,
    processing: state,
    ...(parts ? { parts: Object.fromEntries(KINDS.map((kind) => [kind, parts[kind]?.result ?? 'failed'])) } : {}),
    ...(polish?.detail ? { detail: polish.detail } : {}),
    ...(Object.keys(waiting).length
      ? {
          candidate: waiting,
          // What the draft rests on, to check each statement of the rewrite against. Only findings that
          // may be read: one a draft cited before it was withheld is not evidence for a rewrite.
          evidence: {
            findings: findings.filter((finding) => draft.findings.includes(finding.id)).map((finding) => ({ id: finding.id, title: finding.title, summary: finding.summary, date: findingDate(finding), passages: finding.sources.map((source) => source.passage) })),
            proof: draft.proof?.quote,
          },
        }
      : {}),
    ...(processing.ready ? { copy: copyOfDraft(draft) } : {}),
    note: next,
  };
}
// `listed` names the person the version is for. A request this session is answering counts a version it
// asked Prose about again, or settled the review of, as its own, as it does one saved for it. So a turn
// that brought an earlier version through does not end as a turn that drafted nothing.
const savePolish = (domain: string, id: string, polish: Polish, listed: { person: string; nowMs: number }) =>
  update<DraftsDoc>(domain, () => ({ domain, drafts: [] }), (doc) => {
    const target = doc.drafts.find((entry) => entry.id === id);
    if (!target) return;
    target.polish = polish;
    for (const request of doc.requests ?? []) if (asRead(request, listed.nowMs).status === 'open' && here(request) && concerns(request, listed.person) && request.recommendationKey === target.recommendationKey && !request.drafts.includes(id)) request.drafts = [...request.drafts, id];
  });

// Asks Prose again about the latest saved version for a person: the way back for a version it has not
// processed. Only the parts with no answer are asked about, as saved, so a part Prose already answered
// for, and any review of it, stand as they were. The answer is the one saveDraft gives.
//
//   A version with a rewrite waiting is not asked about again: what waits is handed back, with its
//     evidence, for the review. This is how a turn picks up a review that an earlier turn left undone.
//   A version that has come through is refused. Its review is the agent's own and is not replaced by
//     asking again, so the copy changes only with a new version.
//   A version saved before Prose processed every draft has no part on record, so both are asked about, and
//     this is how such a version is brought through. One whose own record shows the review of every part
//     (processingOf) is refused like any other reviewed version. If Prose gives nothing for it, its record
//     is not touched: it is as unprocessed as it was, and still has no copy.
export async function polishDraft(domain: string, personKey: string, deps: ProseDeps = {}, nowMs = Date.now(), draftId?: string) {
  const account = await readAccount(domain);
  const draft = await draftForPolish(domain, account, personKey, draftId);
  if (!draft) throw new Error(`No draft is saved for “${personKey}” at ${domain}. Save one with save_draft first.`);
  const findings = readableFindings(account);
  const answer = (polish: Polish | undefined) => ({ id: draft.id, email: draft.email, linkedin: draft.linkedin, ...standingOf({ ...draft, polish }, findings) });
  const stands = processingOf(draft).state;
  if (stands === 'waiting') return answer(draft.polish);
  // A record from when polishing was optional is replaced whole, unless it shows the review of every part.
  const before = draft.polish?.parts ? draft.polish : undefined;
  const open = before?.parts ? KINDS.filter((kind) => unprocessed(before.parts?.[kind])) : stands === 'reviewed' ? [] : [...KINDS];
  if (!open.length) throw new Error(`The latest draft for “${personKey}” has been through Prose${stands === 'reviewed' ? ' and your review, and that review stands' : ' for every part'}, so there is nothing to ask again. To change the copy, save a new version with save_draft.`);
  const asks = (before?.asks ?? (before ? 1 : 0)) + 1;
  if (asks > MAX_ASKS) throw new Error(`Prose has been asked about this version ${MAX_ASKS} times and has not processed it. Do not ask again for it. Tell the rep that the draft is saved and is not ready, and why. A new version saved with save_draft is asked about afresh.`);
  const asked = await askProse({ email: written(draft, 'email'), linkedin: written(draft, 'linkedin') }, open, protectedOf(draft, account), deps);
  // A version from before the rule, for which Prose gave nothing this time, is left exactly as it was
  // saved. It had no copy before the ask and has none after it, and the answer says so.
  if (!before && KINDS.every((kind) => unprocessed(asked.parts[kind]))) {
    const why = [...new Set(KINDS.map((kind) => asked.parts[kind]?.reason).filter((reason): reason is string => Boolean(reason)))].join(' ');
    return { ...answer(draft.polish), ...(why ? { detail: why } : {}), note: 'Prose did not process it this time, so the version stands as it was: saved before Prose processed every draft, and with no copy to show. Tell the rep that a draft is saved and is not ready, and why, or write a new version with save_draft. Show none of its text.' };
  }
  const polish = recordOf(asked, asks, before);
  await savePolish(domain, draft.id, polish, { person: draft.person, nowMs });
  return answer(polish);
}

export type PartReview = { decision: 'accept' | 'refine' | 'decline'; text?: string; reason: string };
export type PolishReview = Partial<Record<CopyKind, PartReview>>;
// Settles the rewrite that waits on the latest version, a part at a time: accept it as it is, keep a
// corrected version of it, or decline it. A corrected version passes the same mechanical gate against the
// draft. Every part with a rewrite waiting needs a decision and what was compared, so nothing becomes the
// copy by default. A part settled earlier keeps its decision, and a part Prose has not processed is not
// settled here: the answer then still has no copy, and says to ask Prose again.
export async function reviewPolish(domain: string, personKey: string, review: PolishReview, nowMs = Date.now(), draftId?: string) {
  const account = await readAccount(domain);
  const draft = await draftForPolish(domain, account, personKey, draftId);
  const before = draft?.polish;
  const offer = (kind: CopyKind) => (pending(before, kind) ? before?.candidate?.[kind] : undefined);
  if (!draft || !before || !KINDS.some(offer)) throw new Error(`No rewrite is waiting for “${personKey}” at ${domain}, so there is nothing to settle.`);
  const protect = protectedOf(draft, account);
  const settled: Texts = {};
  const decisions: Partial<Record<CopyKind, { decision: PartReview['decision']; reason: string }>> = {};
  for (const kind of KINDS) {
    const [offered, part] = [offer(kind), review[kind]];
    if (!offered) {
      if (part) throw new Error(`${PART[kind]} has no rewrite waiting. Decide only on the parts that came back with a candidate.`);
      continue;
    }
    if (!part) throw new Error(`${PART[kind]} has a rewrite waiting. Accept it, refine it or decline it.`);
    const reason = line(part.reason);
    if (reason.length < 12) throw new Error('Say what you compared, or what the rewrite changed, in one plain sentence.');
    if (part.decision === 'refine') {
      const text = copyOf(part.text);
      if (!text) throw new Error('To refine, give the corrected text.');
      const problem = keepsFacts(written(draft, kind), text, protect) ?? overLimit(kind, text) ?? dashed(text);
      if (problem) throw new Error(`The corrected ${kind === 'email' ? 'email body' : 'LinkedIn note'} is not kept, because ${problem}. Correct it against the draft as written, or decline.`);
      settled[kind] = text;
    } else if (part.decision === 'accept') {
      // A rewrite that has waited since before the rule was read for an em dash by nobody.
      if (emDashIn(offered)) throw new Error(`The rewrite of the ${kind === 'email' ? 'email body' : 'LinkedIn note'} is not accepted as it is, because ${EM_DASH}. Refine it with the em dash written out, or decline.`);
      settled[kind] = offered;
    }
    decisions[kind] = { decision: part.decision, reason: reason.slice(0, 300) };
  }
  const texts: Texts = { ...(before.email ? { email: before.email } : {}), ...(before.linkedin ? { linkedin: before.linkedin } : {}), ...settled };
  const reviewed = { ...before.review, at: now(), ...decisions };
  const polish: Polish = { ...before, ...settled, review: reviewed, status: before.parts ? summed(before.parts, reviewed, texts) : Object.keys(texts).length ? 'accepted' : 'declined' };
  await savePolish(domain, draft.id, polish, { person: draft.person, nowMs });
  // `email` and `linkedin` are the draft as written, as in every tool's answer. `copy` is what to show.
  return { id: draft.id, email: draft.email, linkedin: draft.linkedin, ...standingOf({ ...draft, polish }, readableFindings(account)) };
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
// What may be sent is what may be shown, and no more. A version has copy only once Prose has answered for
// it and the agent has reviewed what Prose returned (processingOf). One that is waiting, failed or
// skipped is not ready here either, so it is never put in a review to send, and a review made earlier
// closes when the press finds the latest version is one of those. No earlier version stands in for it.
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
  if (!stands.ready) return { ready: false as const, note: `The latest draft to ${draft.to.name} has not been through Prose and its review, so it has no copy to send. ${stands.note} Have outreach bring it through first, which asks Prose again, and give the rep the draft it returns.` };
  // A version saved before the rule can hold an em dash, as written or in a rewrite reviewed then. It is
  // not sent, and nothing is replaced in it: the way on is a new version, which is saved without one.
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
// Each draft says where it stands with Prose and the review, in `processing`. `copy` is what a rep uses,
// and is there only for a version that has come through: the draft as written, or a rewrite the agent
// reviewed and kept. A version that is `waiting`, `failed` or `skipped` has no `copy`, so a caller that
// shows `copy` shows nothing of it. Its `email` and `linkedin` are the record of what was written and are
// not for a rep. A rewrite nobody has reviewed is not in the answer at all (unreviewedOut).
export async function outreachReadback(domain: string, nowMs = Date.now()) {
  const account = await readAccount(domain);
  const [drafts, notes, requests] = [await draftsOf(domain, account), await notesOf(), await requestsOf(domain, nowMs)];
  return {
    domain,
    requests: requests.reverse(),
    drafts: [...drafts].reverse().map((draft) => {
      const { state, ready, note } = processingOf(draft);
      const history = { ...unreviewedOut(draft), processing: { state, note } };
      if (!forStandingAdvice(draft, account)) return { ...history, replaced: signalScope(draft.recommendationKey) ? STALE_SIGNAL : STALE_ADVICE };
      return { ...history, ...(ready ? { copy: copyOfDraft(draft) } : {}) };
    }),
    feedback: notes.filter((note) => applies(note, domain)).reverse(),
  };
}
// A draft without what Prose returned for a part the agent has not reviewed. A rewrite it did review stays
// on the record beside its decision, also one it declined.
function unreviewedOut(draft: Draft): Draft {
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
