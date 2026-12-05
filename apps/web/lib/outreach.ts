// The draft behind “Draft outreach” on an account researched from a domain. Server only: the route under
// an account imports this, client components never do.
//
// Prose writes the draft, for the agent’s outreach specialist (apps/agent/agent/subagents/outreach): one
// email and one LinkedIn note to one published person, from a brief of the record, checked against its
// sources by the specialist and saved beside the account. Nothing is written here. This side does two
// things for the popup on the overview:
//   - it reads the saved drafts and says what the popup shows of them (draftView). A version is shown only
//     once the agent has checked what Prose wrote and approved it (standing), so the popup is never handed
//     a text nobody reviewed, nor one the review rejected. A version saved the earlier way, when a model
//     wrote the draft and Prose reworded it, is shown where its own record shows it came through then;
//   - it asks the agent for a draft to the person the page recommends, through the agent’s own route.
// Nothing here sends a message or connects to a mailbox. The rep copies the text.
//
// The page has a second “Draft outreach”, on each signal. A draft asked for there is that signal's own:
// written from that finding, to the person the page says its draft is for, and scoped by the finding as it
// reads now (lib/signal-draft.ts, which the agent holds word for word). A draft saved for a recommendation,
// for another signal, for an earlier wording of this one or for somebody else is never shown in its
// place, and it is never shown in theirs.
//
// What a request may do:
//   - It names an account by its address. The person is one the page recommends, read here from the
//     record: the recommended one, or one of the others the page shows beside it, up to five in all. A
//     request that names anyone else is refused.
//   - Or it names a signal the page lists. The person is then the one the record ties to that signal
//     (signalRecipient in lib/model.ts), read here from the record. Where it ties nobody, the request
//     names the person the rep chose, who has to be one the page offers for it (signalChoices). A signal
//     the page does not hold, or a person who is neither, is refused.
//   - A draft is asked for only by a page of this app, and one at a time for a person: a request that
//     arrives while a draft is being written joins it and starts nothing.
//   - A read-only copy has no agent. It shows a draft saved with it and starts none.
import { fromLive } from './live-model.ts';
import { agentProblem, askAgent, hosted, readLive, readOutreachText, savedOptions, type LiveAccount, type Outreach } from './live.ts';
import { createModel, has } from './model.ts';
import { signalDraftKey } from './signal-draft.ts';

// ---------------------------------------------------------------- The saved document
// What this side reads of outreach/<domain>.json. The shapes are defined in apps/agent/lib/outreach.ts.
export type SavedDraft = {
  id: string;
  person: string;
  // What the version was written for: a saved recommendation, or one signal and the person its draft is
  // to (lib/signal-draft.ts). Absent on a version written for the person in general.
  recommendationKey?: string;
  version: number;
  at: string;
  // Who it is to, from the account record: a work address at the account's own domain, or none.
  to?: { email?: string; linkedinUrl?: string };
  email?: { subject?: string; body?: string };
  linkedin?: string;
  // Ids of the published findings it rests on.
  findings?: string[];
  // On every version Prose wrote. `email` and `linkedin` above are then what Prose wrote, and `review`
  // holds the agent's decision on each: approve, correct or reject. `subject`, `email` and `linkedin` here
  // are set only by a correction, and are then the copy. See `standing`.
  written?: {
    at?: string;
    review?: Partial<Record<Part, { decision?: string }>>;
    subject?: string;
    email?: string;
    linkedin?: string;
  };
  // On a version that is a rep's own edit of the copy they were shown in Slack, and on no other: when it
  // was saved, the version they edited from, and which part they edited. That part above is then the
  // rep's text, word for word: `email` unless `part` says the LinkedIn text. The other part is the copy
  // they were shown. It has neither `written` nor `polish`. See `standing`.
  edited?: { at?: string; from?: string; part?: Part };
  // Only on a version saved the earlier way, when a model wrote the draft and Prose reworded it: what
  // Prose did with it and how the agent's review settled that. `email` and `linkedin` are a reviewed
  // rewrite of that part, and where one was accepted it is the copy. `parts` is how Prose answered for
  // each part, and `review` holds a decision for each part the agent compared. `status`, `detail` and
  // `candidate` are read only of a record with no `parts`, saved before Prose processed every draft: the
  // one word that summed it up, what was noted against a part, and a rewrite Prose returned. See `standing`.
  polish?: {
    at?: string;
    status?: string;
    detail?: string;
    candidate?: Partial<Record<Part, string>>;
    email?: string;
    linkedin?: string;
    parts?: Partial<Record<Part, { result?: string }>>;
    review?: Partial<Record<Part, unknown>>;
  };
};
type Part = 'email' | 'linkedin';
// `status` is open, drafted, no_draft, failed or cancelled. `drafts` are the versions its turn saved or
// brought through Prose.
export type SavedRequest = { id: string; at: string; person?: string; recommendationKey?: string; proseRequired?: true; status: string; drafts?: string[]; reply?: string; error?: string };
export type OutreachDoc = { drafts?: SavedDraft[]; requests?: SavedRequest[] };
// Null when nothing is saved. Text that is not the document throws, like a store that cannot be read.
export function parseOutreach(text: string | null): OutreachDoc | null {
  if (!text) return null;
  const doc = JSON.parse(text);
  return doc && typeof doc === 'object' ? (doc as OutreachDoc) : null;
}

// ---------------------------------------------------------------- What the popup shows
export type ShownDraft = { id: string; at: string; subject: string; body: string; linkedin: string; to: { email?: string; linkedin?: string; linkedinHref?: string }; findings: string[] };
// `writing` is a request still being answered, or a version whose rewrite the agent is still checking.
// `last` is why there is no new copy: how the latest request ended when it saved no version, where
// declined is the agent's own reason for not drafting, or that the latest version has not been through
// Prose and its review. A fresh recommendation is eligible for one automatic draft request.
export type DraftView = { draft?: ShownDraft; writing: boolean; fresh: boolean; last?: { status: 'declined' | 'failed' | 'stopped'; reason: string } };

// The agent reads a request still open after this long as one whose turn never reported its end
// (REQUEST_OPEN_MS in apps/agent/lib/outreach.ts). The page stops waiting at the same moment.
export const OPEN_MS = 15 * 60_000;
const said = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
// The agent's closing answer is written for a chat thread. Shown as plain text, without its emphasis marks.
const plain = (value: unknown, max: number) => said(value).replace(/\*\*|`/g, '').slice(0, max).trim();
const profile = (url: unknown) => {
  const href = said(url);
  return /^https:\/\/([a-z0-9-]+\.)?linkedin\.com\//i.test(href) ? { linkedin: href.replace(/^https:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, ''), linkedinHref: href } : {};
};

// Where a saved version stands. Prose writes a draft from a brief the agent's server makes, and the agent
// checks every statement of it against its sources before a rep is shown anything. This is the same
// reading the agent makes of the record (processingOf in apps/agent/lib/outreach.ts), held here because
// the page reads the document itself.
//
// Of a version Prose wrote, which has a `written` record:
//   ready     the agent's review approved both parts, as written or corrected
//   waiting   the agent has not reviewed it
//   rejected  the review found that a part says what the sources do not
// A decision this side does not know is read as none, so the version waits.
//
// Of a version that is a rep's own edit of the email they were shown, which has an `edited` record and
// neither of the other two:
//   ready    the rep wrote it, the agent's server held it to its checks, and it is saved word for word
//
// Of a version saved the earlier way, when a model wrote the draft and Prose reworded it:
//   ready    it came through then: Prose answered for every part, and every rewrite was reviewed
//   waiting  a rewrite was never reviewed
//   failed   Prose was asked about a part and did not answer
//   skipped  Prose was not asked about a part
// An answer this side does not know is read as not processed. A version with no `parts` was saved before
// Prose processed every draft: one with no record of Prose at all, or with only a status, is `skipped`,
// and a rewrite nobody reviewed is `waiting`. It is `ready` only where its own record shows the review of
// every part (settledThen).
//
// Only a version that is `ready` has copy. Nothing is migrated: each saved version is as it was, and an
// earlier one that never came through is replaced by a new version, which Prose writes.
export type DraftStanding = 'ready' | 'waiting' | 'failed' | 'skipped' | 'rejected';
const PARTS = ['email', 'linkedin'] as const;
type SavedPolish = NonNullable<SavedDraft['polish']>;
// Whether a record with no `parts` shows for itself that one part came through Prose and the review. The
// agent's decision on that part's rewrite is on the record. Or the same record holds a decision on the
// other part, Prose returned no rewrite for this one, and nothing is noted against it: a `detail` names no
// part, so a record with one settles nothing it holds no decision on. A status alone is never enough.
const settledThen = (polish: SavedPolish, part: Part) =>
  Boolean(polish.review?.[part]) || (!polish.candidate?.[part] && !polish.detail && (polish.status === 'accepted' || polish.status === 'declined') && PARTS.some((other) => Boolean(polish.review?.[other])));
export function standing(draft: SavedDraft): DraftStanding {
  const written = draft.written;
  // A rep's own edit: the agent saves one only from a version that was ready, with this record alone.
  if (draft.edited && typeof draft.edited === 'object' && !written && !draft.polish) return 'ready';
  if (written && typeof written === 'object') {
    const decisions = PARTS.map((part) => written.review?.[part]?.decision);
    if (decisions.includes('reject')) return 'rejected';
    return decisions.every((decision) => decision === 'approve' || decision === 'correct') ? 'ready' : 'waiting';
  }
  const polish = draft.polish;
  const parts = polish?.parts;
  if (!parts || typeof parts !== 'object') {
    if (!polish || typeof polish !== 'object') return 'skipped';
    if (polish.status === 'candidate' && PARTS.some((part) => Boolean(polish.candidate?.[part]) && !polish.review?.[part])) return 'waiting';
    return PARTS.every((part) => settledThen(polish, part)) ? 'ready' : 'skipped';
  }
  const results = PARTS.map((part) => parts[part]?.result);
  if (PARTS.some((part) => parts[part]?.result === 'candidate' && !polish?.review?.[part])) return 'waiting';
  if (results.some((result) => !['candidate', 'unchanged', 'refused', 'skipped'].includes(result ?? ''))) return 'failed';
  return results.includes('skipped') ? 'skipped' : 'ready';
}
// What the popup says of a latest version that has no copy. The draft's own text is not part of it.
const HELD: Record<Exclude<DraftStanding, 'ready'>, string> = {
  waiting: 'The draft was written, but its check did not finish.',
  rejected: 'The draft was written, but its check found a claim the sources do not support, so it is not ready to use.',
  failed: 'The draft was written, but Prose did not answer, so it is not ready to use.',
  skipped: 'The draft was written, but it has not been through Prose, so it is not ready to use.',
};
// What Prose wrote is reviewed in the turn that saved it, within moments. For this long after it was
// written, a version still waiting is read as one being checked now, as it is when the draft was asked
// for somewhere that records no request, such as a Slack thread.
export const CHECK_MS = 3 * 60_000;

// Same wire format as Eve's admission and save paths. Republishing unchanged advice keeps the key.
// The posts it links are part of it, as they are of Eve's (recommendationKey in apps/agent/lib/signals.ts):
// their compared addresses, sorted, as one more entry at the end, so the order they were linked in changes
// nothing and a different set is different advice. Advice that links none has the key it always had.
function recommendationKey(r: Outreach) {
  const posts = (Array.isArray(r.posts) ? r.posts : []).map((post) => post.canonical).sort();
  return JSON.stringify([r.person, r.message, r.findings, r.whyNow ?? '', r.whyNowBasis?.until ?? '', ...(posts.length ? [posts] : [])]);
}

type Selected = { key: string; findings: string[] };

// Scope first so a late write for older advice cannot displace a valid version for this advice.
// Calls without a recommendation retain the legacy person-only view of unscoped records.
export function draftView(doc: OutreachDoc | null, person: string, onPage: (finding: string) => boolean, nowMs = Date.now(), selected?: Selected): DraftView {
  const mine = (doc?.drafts ?? []).filter((draft) => draft?.person === person && draft.recommendationKey === selected?.key);
  const latest = [...mine].sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];
  const cited = Array.isArray(latest?.findings) ? latest.findings : [];
  const held = latest ? standing(latest) : 'ready';
  // A correction of what Prose wrote, or a reviewed rewrite on an earlier version, stands in for the part.
  const settled = latest?.written ?? latest?.polish;
  const copy = latest && held === 'ready' ? { subject: said(latest.written?.subject) || said(latest.email?.subject), body: said(settled?.email) || said(latest.email?.body), linkedin: said(settled?.linkedin) || said(latest.linkedin) } : null;
  const matchesEvidence = !selected?.findings.length || selected.findings.includes(cited[0]);
  const stands = Boolean(copy?.subject && copy.body && copy.linkedin && matchesEvidence && cited.length && cited.every((id) => typeof id === 'string' && onPage(id)));
  const draft: ShownDraft | undefined =
    latest && copy && stands ? { id: latest.id, at: latest.at, ...copy, to: { ...(said(latest.to?.email) ? { email: said(latest.to?.email) } : {}), ...profile(latest.to?.linkedinUrl) }, findings: cited } : undefined;

  // Personless requests only applied to the legacy, unscoped workflow.
  const asked = (doc?.requests ?? []).filter((request) => request && request.recommendationKey === selected?.key && (request.person === person || (!selected && !request.person)));
  const stale = (request: SavedRequest) => request.status === 'open' && nowMs - Date.parse(request.at) > OPEN_MS;
  // A version still waiting is being checked while the turn that saved it has not ended and Prose wrote
  // it moments ago. Once a request that lists the version has ended, its turn is over.
  const over = Boolean(latest && asked.some((request) => request.status !== 'open' && Array.isArray(request.drafts) && request.drafts.includes(latest.id)));
  const checking = Boolean(latest && held === 'waiting' && !over && nowMs - Date.parse(latest.written?.at ?? latest.polish?.at ?? latest.at) < CHECK_MS);
  const writing = asked.some((request) => request.status === 'open' && !stale(request)) || checking;
  // Requests are kept in the order they were made. A version saved since the latest one stands in its
  // place: as the copy, or as the reason there is none.
  const ended = asked.at(-1);
  const superseded = Boolean(latest && ended && latest.at >= ended.at && (draft || held !== 'ready'));
  let last: DraftView['last'];
  if (ended && !superseded && !writing) {
    if (ended.status === 'no_draft') last = { status: 'declined', reason: plain(ended.reply, 1200) || 'No draft was written.' };
    else if (ended.status === 'cancelled') last = { status: 'stopped', reason: 'Drafting was stopped.' };
    else if (stale(ended)) last = { status: 'failed', reason: 'The draft did not finish.' };
    else if (ended.status === 'failed') last = { status: 'failed', reason: plain(ended.error, 400) || 'The draft could not be written.' };
  }
  // A latest version that has not come through is why there is no copy, unless a later request says more.
  if (!last && !writing && held !== 'ready') last = { status: 'failed', reason: HELD[held] };
  // A successful request can outlive its evidence. Give that copy one replacement attempt.
  // An open, expired, failed or declined replacement is itself the outcome for this recommendation.
  // Selected drafts predate the mandatory Prose gate. A completed request then could save
  // unreviewed copy without any part results. The first request admitted under the gate
  // consumes this automatic retry, even when it finishes without bringing the version through.
  // A version Prose wrote is never one of those: one that waits or was rejected says so, and the rep asks again.
  const needsProse = latest && held !== 'ready' && !latest.written && !latest.polish?.parts && !asked.some((request) => request.proseRequired);
  const fresh = selected
    ? (held === 'ready' || needsProse) && !draft && !writing && (!ended || (Boolean(latest) && ended.status === 'drafted'))
    : !mine.length && !asked.length;
  return { ...(draft ? { draft } : {}), writing, fresh, ...(last && !fresh ? { last } : {}) };
}

// ---------------------------------------------------------------- The route
export const READ_ONLY = 'This copy is read-only, so no draft can be written here.';
const CHANGED = 'The recommendation has changed. Reload the page.';
const SIGNAL_CHANGED = 'The signal has changed. Reload the page.';
const CHOOSE = 'Choose who this draft is to.';
const NO_ONE = 'The account holds no one yet to address a draft to.';
const UNREADABLE = 'The saved drafts could not be read.';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// A browser says where a request came from, and a page on another site cannot say otherwise. A request
// with neither header is not from a page at all. The same rule guards account search (lib/semantic.ts)
// and the send review (lib/review.ts).
export function fromAnotherSite(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const from = new URL(origin).host;
    return ![request.headers.get('x-forwarded-host'), request.headers.get('host'), new URL(request.url).host].includes(from);
  } catch {
    return true;
  }
}

export type DraftDeps = { ask?: typeof askAgent; nowMs?: number };
// The account an address names and the person its page recommends, or the answer that says why not.
// `person` is who the page that asked was showing: the recommended one or one of the others beside it,
// each with a draft of their own. With nobody named it is the recommended one. When the record has moved on
// and the page no longer shows that person, the page is told so instead of being handed another's draft.
//
// `signal` is the signal the page that asked was drafting from, when it was one. The draft is then that
// signal's and no recommendation is read for it (signalled, below).
async function recommended(named: string, person: string | null, nowMs?: number, signal?: string | null) {
  let domain: string;
  try {
    domain = decodeURIComponent(named);
  } catch {
    return { refused: reply({ error: 'not_found' }, 404) };
  }
  const account = await readLive(domain);
  if (!account) return { refused: reply({ error: 'not_found' }, 404) };
  const m = createModel(fromLive(account, nowMs));
  if (signal) return signalled(domain, account, m, signal, person);
  const shown = m.outreaches();
  if (!shown.length) return { refused: reply({ error: 'No recommendation yet.' }, 409) };
  const o = person ? shown.find((entry) => entry.person === person) : shown[0];
  if (!o) return { refused: reply({ error: CHANGED }, 409) };
  // Match the raw recommendation because the model can omit an expired why-now or filter findings.
  // Eve selects the primary for its person, otherwise the first additional recommendation for theirs.
  const saved = account.outreach?.person === o.person ? account.outreach : savedOptions(account).find((r) => r.person === o.person);
  if (!saved || saved.message !== o.text) return { refused: reply({ error: CHANGED }, 409) };
  const selected = { key: recommendationKey(saved), findings: saved.findings ?? [] };
  return { domain, m, person: o.person, signal: undefined as string | undefined, selected, bundled: Boolean(account.bundled), readOnly: hosted() || Boolean(account.bundled) };
}
// The signal a page asked for a draft from, and the person that draft is to, or the answer that says why
// not. The signal is read here from the record and has to be one the page lists today, which leaves out a
// finding that is withheld, retired or gone.
//
// Who the draft is to is the person the record ties to the signal, where it ties one. A page that shows
// somebody else for it is told the record has moved on. Where the record names nobody on the account for
// the signal, nobody is stood in: the request has to say who the rep chose, and that has to be one of
// the people the page offers for it. With nobody named the answer asks for the choice, and with nobody to
// choose it says so.
//
// The key is worked out from the finding as saved and that person, so a version written from an earlier
// wording of it, from other sources or to somebody else is not this draft, and the version shown has to
// open on this finding (`findings`, which draftView holds the first cited finding to).
function signalled(domain: string, account: LiveAccount, m: ReturnType<typeof createModel>, signal: string, person: string | null) {
  const finding = has(m.signals, signal) ? account.signals?.findings.find((entry) => entry.id === signal) : undefined;
  if (!finding) return { refused: reply({ error: SIGNAL_CHANGED }, 409) };
  const tied = m.signalRecipient(signal);
  if (tied && person && person !== tied) return { refused: reply({ error: SIGNAL_CHANGED }, 409) };
  const offered = m.signalChoices(signal);
  const to = tied ?? (person && offered.includes(person) ? person : undefined);
  if (!to) return { refused: reply({ error: offered.length ? (person ? SIGNAL_CHANGED : CHOOSE) : NO_ONE }, 409) };
  const selected = { key: signalDraftKey(finding, to), findings: [signal] };
  return { domain, m, person: to, signal: signal as string | undefined, selected, bundled: Boolean(account.bundled), readOnly: hosted() || Boolean(account.bundled) };
}

// GET <account>/outreach: the draft saved for the person named, whether one is being written, and
// how the last request ended. `basedOn` names the signals the draft cites, each with the address that
// opens it on the overview. With `signal` it is the draft written from that signal, to the person its
// draft is to, and no other: the answer names the signal it is for.
export async function readDraft(request: Request, named: string, deps: DraftDeps = {}): Promise<Response> {
  try {
    const asked = new URL(request.url).searchParams;
    const found = await recommended(named, asked.get('person'), deps.nowMs, asked.get('signal'));
    if ('refused' in found) return found.refused;
    const { domain, m, person, signal, selected, bundled, readOnly } = found;
    const view = draftView(parseOutreach(await readOutreachText(domain, bundled)), person, (id) => has(m.signals, id), deps.nowMs, selected);
    const { findings = [], ...copy } = view.draft ?? ({} as Partial<ShownDraft>);
    return reply({
      person,
      ...(signal ? { signal } : {}),
      ...(view.draft ? { draft: { ...copy, basedOn: findings.map((id) => ({ title: m.signals[id].title as string, href: m.sheetHref({ signal: id }) })) } } : {}),
      // Nothing is being written on a read-only copy, whatever state its snapshot was taken in.
      writing: view.writing && !readOnly,
      fresh: view.fresh,
      ...(view.last ? { last: view.last } : {}),
      ...(readOnly ? { unavailable: READ_ONLY } : {}),
    });
  } catch {
    // What failed is all that is logged: never the record or the copy.
    console.error('Outreach draft: the saved drafts could not be read');
    return reply({ error: UNREADABLE }, 502);
  }
}

// POST <account>/outreach: asks the agent for a draft to the person named. The agent admits the
// request and answers at once. The draft is read back with GET once its turn has ended. With `signal`
// the agent is asked for that signal's draft, by the finding's id and the key worked out here, and it
// refuses when its own read of the finding gives another key.
export async function startDraft(request: Request, named: string, deps: DraftDeps = {}): Promise<Response> {
  if (fromAnotherSite(request)) return reply({ error: 'forbidden' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply({ error: 'bad_request' }, 400);
  const body = (await request.json().catch(() => null)) as { person?: unknown; signal?: unknown } | null;
  try {
    const found = await recommended(named, typeof body?.person === 'string' ? body.person : null, deps.nowMs, typeof body?.signal === 'string' ? body.signal : null);
    if ('refused' in found) return found.refused;
    const { domain, m, person, signal, selected, readOnly } = found;
    if (readOnly) return reply({ error: READ_ONLY }, 409);
    const view = draftView(parseOutreach(await readOutreachText(domain)), person, (id) => has(m.signals, id), deps.nowMs, selected);
    if (view.writing) return reply({ ok: true, joined: true });
    const scope = signal ? { finding: signal, findingKey: selected.key } : { recommendationKey: selected.key };
    const answer = await (deps.ask ?? askAgent)('/eve/v1/outreach', { method: 'POST', body: { domain, person, ...scope }, timeoutMs: 25_000 });
    if (answer?.status === 409) return reply({ error: agentProblem(answer) }, 409);
    if (!answer || answer.status >= 300 || !answer.body?.ok) return reply({ error: agentProblem(answer) }, 502);
    return reply({ ok: true, request: answer.body.request }, 202);
  } catch {
    console.error('Outreach draft: the request could not be started');
    return reply({ error: UNREADABLE }, 502);
  }
}
