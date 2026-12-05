// The draft saved for one person in general, behind “Saved draft” on a person's record of an account
// researched from a domain. Server only: the route under an account imports this, client components
// never do.
//
// A draft can be written to a person without a recommendation or a signal behind the request: one asked
// for in a Slack thread, say. Its version carries no key (apps/agent/lib/outreach.ts), so neither
// “Draft outreach” on the page ever opens it: the one under a recommendation reads that recommendation's
// drafts and the one on a signal reads that signal's (lib/outreach.ts). This is the third read, asked for
// by its own address, and it is of those versions and no others:
//   - It names an account by its address and one person the account publishes. Anybody else is refused.
//     The person does not have to be one the page recommends.
//   - It reads the versions saved for that person with no key. A version written for a recommendation or
//     for a signal is never shown here, and this one is never shown in theirs.
//   - A version Prose wrote is shown as Prose wrote it, word for word as saved. No review is read for
//     it: one that was never reviewed, one a review rejected and one a review corrected are all shown as
//     the original, and a correction saved beside it is not put in its place (asWritten, below).
//   - Everything else about what is shown is decided where it is for every draft (draftView in
//     lib/outreach.ts): which version is the latest, what a version of another kind shows, whether one
//     is being written, and how the last request ended.
//   - It starts nothing. There is no request to the agent from this address, so the answer never says a
//     draft is owed (`fresh`), and the popup asks for none.
// Nothing here sends a message, and the popup this serves opens no send review: the rep reads the text
// and copies it.
import { fromLive } from './live-model.ts';
import { hosted, readLive, readOutreachText } from './live.ts';
import { createModel, has } from './model.ts';
import { draftView, parseOutreach, READ_ONLY, type OutreachDoc, type SavedDraft, type ShownDraft } from './outreach.ts';

const PERSON_CHANGED = 'This person is no longer on the account. Reload the page.';
const UNREADABLE = 'The saved drafts could not be read.';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// A version saved for the person in general that Prose wrote: no key, and the `written` record the agent
// saves on every version Prose wrote.
const proseWrote = (draft: SavedDraft | null | undefined, person: string): draft is SavedDraft =>
  Boolean(draft && draft.person === person && draft.recommendationKey === undefined && draft.written && typeof draft.written === 'object');
// The document as this read takes it. Of each such version it keeps when Prose wrote it and nothing a
// review left: no decision that would hold the version back and no correction that would stand in for a
// part. The version is handed on as one with nothing against it, so what is read of it is the text Prose
// wrote, whatever is read of a review elsewhere. Nothing is saved: the document itself is as it was.
const AS_WRITTEN = { email: { decision: 'approve' }, linkedin: { decision: 'approve' } };
function asWritten(doc: OutreachDoc | null, person: string): OutreachDoc | null {
  if (!doc || !Array.isArray(doc.drafts)) return doc;
  return { ...doc, drafts: doc.drafts.map((draft) => (proseWrote(draft, person) ? { ...draft, written: { at: draft.written?.at, review: AS_WRITTEN } } : draft)) };
}
// A part as saved, to the character, where the version holds one.
const saved = (value: unknown, otherwise: string) => (typeof value === 'string' && value.trim() ? value : otherwise);

// GET <account>/outreach/person?person=<key>: the draft saved for that person in general, whether one is
// being written, and how the last request for one ended. The answer says which read it is (`scope`), so
// it is never taken for a recommendation's draft or a signal's.
export async function readPersonDraft(request: Request, named: string, deps: { nowMs?: number } = {}): Promise<Response> {
  try {
    let domain: string;
    try {
      domain = decodeURIComponent(named);
    } catch {
      return reply({ error: 'not_found' }, 404);
    }
    const account = await readLive(domain);
    if (!account) return reply({ error: 'not_found' }, 404);
    const m = createModel(fromLive(account, deps.nowMs));
    // The model holds the people the account publishes and nobody else.
    const asked = new URL(request.url).searchParams.get('person');
    if (!has(m.people, asked)) return reply({ error: PERSON_CHANGED }, 409);
    const person = asked as string;
    const readOnly = hosted() || Boolean(account.bundled);
    const doc = parseOutreach(await readOutreachText(domain, Boolean(account.bundled)));
    // No key is handed over: the view is then of the versions and requests saved with none.
    const view = draftView(asWritten(doc, person), person, (id) => has(m.signals, id), deps.nowMs);
    // The version shown, as it is saved. Where Prose wrote it, its three parts are the saved ones exactly.
    const kept = doc && Array.isArray(doc.drafts) ? doc.drafts : [];
    const original = view.draft ? kept.find((draft) => proseWrote(draft, person) && draft.id === view.draft?.id) : undefined;
    const shown: ShownDraft | undefined =
      view.draft && original ? { ...view.draft, subject: saved(original.email?.subject, view.draft.subject), body: saved(original.email?.body, view.draft.body), linkedin: saved(original.linkedin, view.draft.linkedin) } : view.draft;
    const { findings = [], ...copy } = shown ?? ({} as Partial<ShownDraft>);
    return reply({
      person,
      scope: 'person',
      ...(shown ? { draft: { ...copy, basedOn: findings.map((id) => ({ title: m.signals[id].title as string, href: m.sheetHref({ signal: id }) })) } } : {}),
      // Nothing is being written on a read-only copy, whatever state its snapshot was taken in.
      writing: view.writing && !readOnly,
      fresh: false,
      ...(view.last ? { last: view.last } : {}),
      ...(readOnly ? { unavailable: READ_ONLY } : {}),
    });
  } catch {
    // What failed is all that is logged: never the record or the copy.
    console.error('Outreach draft: the saved drafts for a person could not be read');
    return reply({ error: UNREADABLE }, 502);
  }
}
