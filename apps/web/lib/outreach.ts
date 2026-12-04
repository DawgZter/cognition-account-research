// The draft behind “Draft outreach” on an account researched from a domain. Server only: the route under
// an account imports this, client components never do.
//
// The agent’s outreach specialist writes the draft (apps/agent/agent/subagents/outreach): one email and one
// LinkedIn note to one published person, checked against the record and saved beside the account. Nothing
// is written here. This side does two things for the popup on the overview:
//   - it reads the saved drafts and says what the popup shows of them (draftView);
//   - it asks the agent for a draft to the person the page recommends, through the agent’s own route.
// Nothing here sends a message or connects to a mailbox. The rep copies the text.
//
// What a request may do:
//   - It names an account by its address. The person is one the page recommends, read here from the
//     record: the recommended one, or the second suggestion when the page shows one. A request that names
//     anyone else is refused.
//   - A draft is asked for only by a page of this app, and one at a time for a person: a request that
//     arrives while a draft is being written joins it and starts nothing.
//   - A read-only copy has no agent. It shows a draft saved with it and starts none.
import { fromLive } from './live-model.ts';
import { agentProblem, askAgent, hosted, readLive, readOutreachText, type Outreach } from './live.ts';
import { createModel, has } from './model.ts';

// ---------------------------------------------------------------- The saved document
// What this side reads of outreach/<domain>.json. The shapes are defined in apps/agent/lib/outreach.ts.
export type SavedDraft = {
  id: string;
  person: string;
  recommendationKey?: string;
  version: number;
  at: string;
  // Who it is to, from the account record: a work address at the account's own domain, or none.
  to?: { email?: string; linkedinUrl?: string };
  email?: { subject?: string; body?: string };
  linkedin?: string;
  // Ids of the published findings it rests on.
  findings?: string[];
  // A reviewed rewrite of a part. Where one was accepted, it is the copy.
  polish?: { email?: string; linkedin?: string };
};
// `status` is open, drafted, no_draft, failed or cancelled.
export type SavedRequest = { id: string; at: string; person?: string; recommendationKey?: string; status: string; reply?: string; error?: string };
export type OutreachDoc = { drafts?: SavedDraft[]; requests?: SavedRequest[] };
// Null when nothing is saved. Text that is not the document throws, like a store that cannot be read.
export function parseOutreach(text: string | null): OutreachDoc | null {
  if (!text) return null;
  const doc = JSON.parse(text);
  return doc && typeof doc === 'object' ? (doc as OutreachDoc) : null;
}

// ---------------------------------------------------------------- What the popup shows
export type ShownDraft = { id: string; at: string; subject: string; body: string; linkedin: string; to: { email?: string; linkedin?: string; linkedinHref?: string }; findings: string[] };
// `writing` is a request still being answered. `last` is the latest request when it ended with no new
// version. A fresh recommendation has neither usable copy nor a request for this version of the advice.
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

// Same wire format as Eve's admission and save paths. Republishing unchanged advice keeps the key.
function recommendationKey(r: Outreach) {
  return JSON.stringify([r.person, r.message, r.findings, r.whyNow ?? '', r.whyNowBasis?.until ?? '']);
}

type Selected = { key: string; findings: string[] };

// Scope first so a late write for older advice cannot displace a valid version for this advice.
// Calls without a recommendation retain the legacy person-only view of unscoped records.
export function draftView(doc: OutreachDoc | null, person: string, onPage: (finding: string) => boolean, nowMs = Date.now(), selected?: Selected): DraftView {
  const mine = (doc?.drafts ?? []).filter((draft) => draft?.person === person && draft.recommendationKey === selected?.key);
  const latest = [...mine].sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];
  const cited = Array.isArray(latest?.findings) ? latest.findings : [];
  const copy = latest ? { subject: said(latest.email?.subject), body: said(latest.polish?.email) || said(latest.email?.body), linkedin: said(latest.polish?.linkedin) || said(latest.linkedin) } : null;
  const matchesEvidence = !selected?.findings.length || selected.findings.includes(cited[0]);
  const stands = Boolean(copy?.subject && copy.body && copy.linkedin && matchesEvidence && cited.length && cited.every((id) => typeof id === 'string' && onPage(id)));
  const draft: ShownDraft | undefined =
    latest && copy && stands ? { id: latest.id, at: latest.at, ...copy, to: { ...(said(latest.to?.email) ? { email: said(latest.to?.email) } : {}), ...profile(latest.to?.linkedinUrl) }, findings: cited } : undefined;

  // Personless requests only applied to the legacy, unscoped workflow.
  const asked = (doc?.requests ?? []).filter((request) => request && request.recommendationKey === selected?.key && (request.person === person || (!selected && !request.person)));
  const stale = (request: SavedRequest) => request.status === 'open' && nowMs - Date.parse(request.at) > OPEN_MS;
  const writing = asked.some((request) => request.status === 'open' && !stale(request));
  // Requests are kept in the order they were made. A version saved since the latest one stands in its place.
  const ended = asked.at(-1);
  const superseded = Boolean(draft && ended && draft.at >= ended.at);
  let last: DraftView['last'];
  if (ended && !superseded && !writing) {
    if (ended.status === 'no_draft') last = { status: 'declined', reason: plain(ended.reply, 1200) || 'No draft was written.' };
    else if (ended.status === 'cancelled') last = { status: 'stopped', reason: 'Drafting was stopped.' };
    else if (stale(ended)) last = { status: 'failed', reason: 'The draft did not finish.' };
    else if (ended.status === 'failed') last = { status: 'failed', reason: plain(ended.error, 400) || 'The draft could not be written.' };
  }
  // A successful request can outlive its evidence. Give that copy one replacement attempt.
  // An open, expired, failed or declined replacement is itself the outcome for this recommendation.
  const fresh = selected
    ? !draft && !writing && (!ended || (Boolean(latest) && ended.status === 'drafted'))
    : !mine.length && !asked.length;
  return { ...(draft ? { draft } : {}), writing, fresh, ...(last ? { last } : {}) };
}

// ---------------------------------------------------------------- The route
export const READ_ONLY = 'This copy is read-only, so no draft can be written here.';
const CHANGED = 'The recommendation has changed. Reload the page.';
const UNREADABLE = 'The saved drafts could not be read.';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// A browser says where a request came from, and a page on another site cannot say otherwise. A request
// with neither header is not from a page at all. The same rule guards account search (lib/semantic.ts).
function fromAnotherSite(request: Request) {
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
// `person` is who the page that asked was showing: the recommended one or the second suggestion, each
// with a draft of their own. With nobody named it is the recommended one. When the record has moved on
// and the page no longer shows that person, the page is told so instead of being handed another's draft.
async function recommended(named: string, person: string | null, nowMs?: number) {
  let domain: string;
  try {
    domain = decodeURIComponent(named);
  } catch {
    return { refused: reply({ error: 'not_found' }, 404) };
  }
  const account = await readLive(domain);
  if (!account) return { refused: reply({ error: 'not_found' }, 404) };
  const m = createModel(fromLive(account, nowMs));
  const shown = m.outreaches();
  if (!shown.length) return { refused: reply({ error: 'No recommendation yet.' }, 409) };
  const o = person ? shown.find((entry) => entry.person === person) : shown[0];
  if (!o) return { refused: reply({ error: CHANGED }, 409) };
  // Match the raw recommendation because the model can omit an expired why-now or filter findings.
  // Eve selects the primary for its person, otherwise the first additional recommendation for theirs.
  const saved = account.outreach?.person === o.person ? account.outreach : account.additionalOutreach?.find((r) => r?.person === o.person);
  if (!saved || saved.message !== o.text) return { refused: reply({ error: CHANGED }, 409) };
  const selected = { key: recommendationKey(saved), findings: saved.findings };
  return { domain, m, person: o.person, selected, bundled: Boolean(account.bundled), readOnly: hosted() || Boolean(account.bundled) };
}

// GET <account>/outreach: the draft saved for the person named, whether one is being written, and
// how the last request ended. `basedOn` names the signals the draft cites, each with the address that
// opens it on the overview.
export async function readDraft(request: Request, named: string, deps: DraftDeps = {}): Promise<Response> {
  try {
    const found = await recommended(named, new URL(request.url).searchParams.get('person'), deps.nowMs);
    if ('refused' in found) return found.refused;
    const { domain, m, person, selected, bundled, readOnly } = found;
    const view = draftView(parseOutreach(await readOutreachText(domain, bundled)), person, (id) => has(m.signals, id), deps.nowMs, selected);
    const { findings = [], ...copy } = view.draft ?? ({} as Partial<ShownDraft>);
    return reply({
      person,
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
// request and answers at once. The draft is read back with GET once its turn has ended.
export async function startDraft(request: Request, named: string, deps: DraftDeps = {}): Promise<Response> {
  if (fromAnotherSite(request)) return reply({ error: 'forbidden' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply({ error: 'bad_request' }, 400);
  const body = (await request.json().catch(() => null)) as { person?: unknown } | null;
  try {
    const found = await recommended(named, typeof body?.person === 'string' ? body.person : null, deps.nowMs);
    if ('refused' in found) return found.refused;
    const { domain, m, person, selected, readOnly } = found;
    if (readOnly) return reply({ error: READ_ONLY }, 409);
    const view = draftView(parseOutreach(await readOutreachText(domain)), person, (id) => has(m.signals, id), deps.nowMs, selected);
    if (view.writing) return reply({ ok: true, joined: true });
    const answer = await (deps.ask ?? askAgent)('/eve/v1/outreach', { method: 'POST', body: { domain, person, recommendationKey: selected.key }, timeoutMs: 25_000 });
    if (answer?.status === 409) return reply({ error: agentProblem(answer) }, 409);
    if (!answer || answer.status >= 300 || !answer.body?.ok) return reply({ error: agentProblem(answer) }, 502);
    return reply({ ok: true, request: answer.body.request }, 202);
  } catch {
    console.error('Outreach draft: the request could not be started');
    return reply({ error: UNREADABLE }, 502);
  }
}
