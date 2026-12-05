// Whose words a post on X may be read as: the one rule a saved X handle and a saved source are read by.
//
// This file is kept word for word in apps/agent/lib and apps/web/lib, and a test in apps/agent holds the
// two copies identical (test/x-authorship.test.mjs). The two apps are deployed apart and share no package,
// and the page has to read a saved record exactly as the agent does. So the rule lives here, imports
// nothing, and asks for nothing but the record. Change it in one copy and the other with it.
//
// A handle the account holds is somebody's only on evidence this server read for itself:
//
//   a page of the company's own site   which links the handle as the company's, or under one person's name
//   an independent public page         which ties the handle to one person: their employer-anchored GitHub
//                                      profile, the site that profile links, or their own X bio matched
//                                      to both (lib/x-identity.ts in apps/agent says how each is held)
//   a profile lookup tied by address   which answers with one handle and no other, from a record it
//                                      matched to the very LinkedIn address and the full name the account
//                                      holds for that person, with no caution of its own
//                                      (lib/x-discovery.ts in apps/agent asks it, once for each person)
//
// What a data provider's profile of a person states is neither. It is an index's record, two indexes can
// carry the same upstream record, and so one that agrees with another confirms nothing. A handle held on
// that alone is a candidate: it is kept with where it came from, it can be checked against public pages
// at any time, and until a check confirms it nobody's posts are searched or read as theirs on its word.
//
// The lookup is a different thing, and not a second index agreeing with the first. It is asked for one
// named person, by the LinkedIn address the account already holds for them. Its answer is the tie only
// when all of this is so: it found exactly one X account, it says its record was matched by that
// LinkedIn address and by the person's full name, and it states a list of cautions that is empty. An
// answer with two accounts, a partial name, a caution, no list of cautions at all, or anything this
// rule does not know, is a suggestion like a provider's profile, and goes to the public check.
//
// What a handle held that way is saved with is what the tie was, and nothing private: the person's key,
// the LinkedIn address and the name they were asked about by, the handle, and the answer reduced to the
// few words above. Both readers hold the saved record to the account as it stands when it is read
// (tiedByLookup): the person is still on the account under that name, the account still holds that
// LinkedIn address for them, the handle is the one the answer was for, and the answer is the one that
// ties. A record that says only that a lookup was made, one saved before this was kept, one whose
// person has since changed name or address, and one a later answer withdrew, do not pass. Each is read
// as a candidate, and the public check is what can still confirm it. A public page outranks a lookup:
// the page stands when both tie the handle, and a lookup is never what a page is replaced by.
//
// The same rule reads what was saved before it was held. A finding or a tool that cites a post on X in
// the company's or an employee's own voice, on a handle the account holds only as a candidate, was
// attributed on a provider's word. It is withheld from everything a rep reads or drafts from. Nothing is
// deleted and nothing is rewritten: the record stays as it was saved, and is read again as soon as the
// handle is confirmed. A handle whose lookup no longer ties it is such a candidate, so what was read as
// a person's own words on it is withheld from that moment, by the page and by the agent alike.
// `name`, `handle` and `match` are what a lookup's tie is saved with, and `withdrawn` is set when a later
// answer no longer makes it. Everything is read as it comes: a saved record can be older than any of them.
export type HeldEvidence = { kind?: string; anchor?: string; person?: string; linkedinUrl?: string; name?: string; handle?: string; match?: unknown; withdrawn?: unknown };
export type HeldHandle = { handle?: string; owner?: string; person?: string; evidence?: HeldEvidence };
export type HeldPeople = Record<string, { name?: string; linkedinUrl?: string } | undefined>;
export type CitedSource = { canonical?: string; publisher?: string; relation?: string; author?: { name?: string; key?: string } };
export type CitedRecord = { id: string; sources: CitedSource[] };
export type SavedSignals = { findings: CitedRecord[]; tools: CitedRecord[] };
// `posts` are the posts of the recommended person's own that a recommendation links, each saved with the
// address sources are compared by and the person it was confirmed as the words of. Absent on a
// recommendation that links none, as every one saved before did.
export type LinkedPost = { canonical?: string; author?: { key?: string } | null };
export type SavedOutreach = { person?: string; findings?: string[]; whyNowBasis?: { finding?: string }; posts?: (LinkedPost | null | undefined)[] };

// An anchor of this kind was a provider's profile handed back as if it were a page of its own.
const NOT_INDEPENDENT = ['provider profile'];

// The answer a lookup has to have given for a handle to stand on it, as it is saved with the handle
// beside `flags`, the list of its cautions, which has to be there and empty.
export const LOOKUP_MATCH = { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full' } as const;
const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const plain = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
// A name as two names are compared: letter for letter, whatever the case and the spacing.
const nameOf = (value: unknown): string => (typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase() : '');
// The part of a LinkedIn profile address that names the profile. Only an address that is a profile's own
// is read: one that merely contains such an address somewhere is not.
export function linkedinProfile(value: unknown): string | undefined {
  const named = typeof value === 'string' ? /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*linkedin\.com\/in\/([^/?#\s]+)\/?(?:[?#]\S*)?$/i.exec(value.trim()) : null;
  if (!named) return undefined;
  try {
    return decodeURIComponent(named[1]).toLowerCase();
  } catch {
    return named[1].toLowerCase();
  }
}
// Whether a handle saved on a lookup is tied by it to a person the account holds today. Every part has to
// be on the record and agree with the account as it is read: nothing is assumed of a part that is absent.
export function tiedByLookup(record: HeldHandle | undefined | null, people: HeldPeople | undefined | null): boolean {
  const evidence = record ? record.evidence : undefined;
  if (!record || !evidence || evidence.kind !== 'lookup' || record.owner !== 'person' || evidence.withdrawn !== undefined) return false;
  if (!people || typeof people !== 'object') return false;
  const key = evidence.person;
  const person = typeof key === 'string' && Object.prototype.hasOwnProperty.call(people, key) ? people[key] : undefined;
  if (!person) return false;
  // The handle the answer was for is the handle the record holds.
  const handle = typeof record.handle === 'string' ? record.handle : '';
  if (!HANDLE.test(handle) || typeof evidence.handle !== 'string' || evidence.handle.toLowerCase() !== handle.toLowerCase()) return false;
  // The full name they were asked about by is the name the account holds for them, and the one saved.
  const name = nameOf(evidence.name);
  if (!/\S \S/.test(name) || name !== nameOf(person.name) || name !== nameOf(record.person)) return false;
  // The LinkedIn address they were asked about by is the one the account holds for them.
  const profile = linkedinProfile(evidence.linkedinUrl);
  if (!profile || profile !== linkedinProfile(person.linkedinUrl)) return false;
  const match = evidence.match;
  if (!plain(match) || !Array.isArray(match.flags) || match.flags.length !== 0) return false;
  return match.status === LOOKUP_MATCH.status && match.candidates === LOOKUP_MATCH.candidates && match.anchor === LOOKUP_MATCH.anchor && match.linkedin === LOOKUP_MATCH.linkedin && match.name === LOOKUP_MATCH.name;
}
// How a held handle stands: on a public page this server read, on a lookup's tie, or as a candidate.
// `people` are the people of the account the handle is held for, which a lookup's tie is read against.
export type Standing = 'page' | 'lookup' | 'candidate';
export function standingOf(record: HeldHandle | undefined | null, people: HeldPeople | undefined | null): Standing {
  const evidence = record ? record.evidence : undefined;
  if (!evidence) return 'candidate';
  if (evidence.kind === 'page') return 'page';
  if (evidence.kind === 'anchor') return typeof evidence.anchor === 'string' && !NOT_INDEPENDENT.includes(evidence.anchor) ? 'page' : 'candidate';
  return tiedByLookup(record, people) ? 'lookup' : 'candidate';
}
// Whether the evidence saved with a handle ties it to the account by something this server asked for
// itself: a page it read, or a lookup whose tie still holds for the person the account holds.
export const independent = (record: HeldHandle | undefined | null, people: HeldPeople | undefined | null): boolean => standingOf(record, people) !== 'candidate';

const slug = (value: unknown): string => (typeof value === 'string' ? value : '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// The person on the account a held handle is for, by their key: the one its evidence names, or the one
// person who carries the name it was saved under.
export function holderKey(record: HeldHandle, people: HeldPeople): string | undefined {
  if (record.owner !== 'person') return undefined;
  const named = record.evidence ? record.evidence.person : undefined;
  if (named && people[named]) return named;
  const wanted = slug(record.person);
  if (!wanted) return undefined;
  const matches = Object.keys(people).filter((key) => slug(people[key] ? people[key]!.name : '') === wanted);
  return matches.length === 1 ? matches[0] : undefined;
}

// The relations that speak in the company's or an employee's own voice.
const OWN_VOICE = ['employee_statement', 'company_engineering', 'own_repository', 'job_posting'];
const POST = /^x\.com\/([A-Za-z0-9_]{1,15})\/status\/\d+/i;
// Whether a saved source is a post on X read as the company's or an employee's own words on a handle the
// account holds only as a candidate. A post cited by an address that names no account (x.com/i/status/…)
// is judged by its author: it is such a post when every handle held for that person is a candidate.
export function unconfirmedPost(source: CitedSource, handles: HeldHandle[], people: HeldPeople): boolean {
  if (!source || !OWN_VOICE.includes(source.relation ?? '')) return false;
  const match = POST.exec(source.canonical ?? '');
  if (!match) return false;
  const named = match[1].toLowerCase();
  if (named !== 'i') {
    const record = handles.find((entry) => (entry.handle ?? '').toLowerCase() === named);
    return Boolean(record) && !independent(record, people);
  }
  const key = source.author ? source.author.key : undefined;
  if (!key) return false;
  const theirs = handles.filter((entry) => holderKey(entry, people) === key);
  return theirs.length > 0 && !theirs.some((entry) => independent(entry, people));
}
// The findings and the tools that are withheld, by id: each cites at least one such post. What a record
// says was written from all of its sources together, so it is withheld whole and not source by source.
export function withheldRecords(signals: SavedSignals | undefined | null, handles: HeldHandle[] | undefined | null, people: HeldPeople | undefined | null): { findings: string[]; tools: string[] } {
  const held = Array.isArray(handles) ? handles : [];
  const known = people ?? {};
  if (!signals || !held.some((entry) => !independent(entry, known))) return { findings: [], tools: [] };
  const cites = (record: CitedRecord) => (Array.isArray(record.sources) ? record.sources : []).some((source) => unconfirmedPost(source, held, known));
  return { findings: (signals.findings ?? []).filter(cites).map((record) => record.id), tools: (signals.tools ?? []).filter(cites).map((record) => record.id) };
}
// The saved signals as they may be read: the same record without what is withheld. A record with nothing
// withheld is handed back as it is.
export function readableSignals<T extends SavedSignals>(signals: T | undefined, handles: HeldHandle[] | undefined | null, people: HeldPeople | undefined | null): T | undefined {
  if (!signals) return signals;
  const withheld = withheldRecords(signals, handles, people);
  if (!withheld.findings.length && !withheld.tools.length) return signals;
  return { ...signals, findings: signals.findings.filter((record) => !withheld.findings.includes(record.id)), tools: signals.tools.filter((record) => !withheld.tools.includes(record.id)) };
}
// Whether a saved recommendation rests on a withheld finding. Its sentences were written from the findings
// it cites, so it is then withheld as well, and so is its reason to write now.
export const outreachWithheld = (outreach: SavedOutreach | undefined | null, withheld: { findings: string[] }): boolean => {
  if (!outreach) return false;
  const basis = outreach.whyNowBasis ? outreach.whyNowBasis.finding : undefined;
  return (outreach.findings ?? []).some((id) => withheld.findings.includes(id)) || (basis !== undefined && withheld.findings.includes(basis));
};
// Whether a post a recommendation links stands today as the words of the person recommended. It was saved
// as theirs, and for a post on X the account it is on has to be one the record holds for that person on
// evidence that stands: the handle its address names, or, for an address that names none
// (x.com/i/status/…), any handle held for them. A handle that is only a candidate, one held for somebody
// else and one the record no longer holds do not carry it, so nothing is anybody's for want of a record
// that says otherwise. A post on another network has no handle to stand on, and is read by who it was
// confirmed as the words of when it was saved.
export function linkedPostStands(post: LinkedPost | undefined | null, person: string | undefined, handles: HeldHandle[], people: HeldPeople): boolean {
  if (!post || !person || !post.author || post.author.key !== person) return false;
  if (typeof post.canonical !== 'string' || !post.canonical) return false;
  const match = POST.exec(post.canonical);
  if (!match) return true;
  const named = match[1].toLowerCase();
  const theirs = handles.filter((entry) => independent(entry, people) && holderKey(entry, people) === person);
  return named === 'i' ? theirs.length > 0 : theirs.some((entry) => (entry.handle ?? '').toLowerCase() === named);
}
// Whether a saved recommendation links a post that does not stand as the recommended person's own words.
// A linked post is one the note was written from, so the recommendation is then withheld whole, exactly as
// one that cites a withheld finding is, and is read again as it was saved once the handle stands again.
export const outreachPostWithheld = (outreach: SavedOutreach | undefined | null, handles: HeldHandle[] | undefined | null, people: HeldPeople | undefined | null): boolean => {
  const linked = outreach && Array.isArray(outreach.posts) ? outreach.posts : [];
  if (!outreach || !linked.length) return false;
  const held = Array.isArray(handles) ? handles : [];
  const known = people ?? {};
  return linked.some((post) => !linkedPostStands(post, outreach.person, held, known));
};
