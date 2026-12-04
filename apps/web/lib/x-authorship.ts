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
//   a profile lookup tied by address   which answers with a handle from a record carrying the very
//                                      LinkedIn address the account holds for that person
//                                      (lib/x-discovery.ts in apps/agent asks it, once for each person)
//
// What a data provider's profile of a person states is neither. It is an index's record, two indexes can
// carry the same upstream record, and so one that agrees with another confirms nothing. A handle held on
// that alone is a candidate: it is kept with where it came from, it can be checked against public pages
// at any time, and until a check confirms it nobody's posts are searched or read as theirs on its word.
//
// The lookup is a different thing, and not a second index agreeing with the first. It is asked for one
// named person, by the LinkedIn address the account already holds for them, and it answers with a handle
// only from a record that carries that same address. An address that matches exactly ties the record to
// the person the account holds, which a record that merely states a handle beside a name does not. So a
// handle held on that stands and is searched, and the lookup's own cautions about the record it used
// are kept beside it. Nothing private is kept with it: the address is the one already on the person.
//
// The same rule reads what was saved before it was held. A finding or a tool that cites a post on X in
// the company's or an employee's own voice, on a handle the account holds only as a candidate, was
// attributed on a provider's word. It is withheld from everything a rep reads or drafts from. Nothing is
// deleted and nothing is rewritten: the record stays as it was saved, and is read again as soon as the
// handle is confirmed.
export type HeldHandle = { handle?: string; owner?: string; person?: string; evidence?: { kind?: string; anchor?: string; person?: string; linkedinUrl?: string } };
export type HeldPeople = Record<string, { name?: string } | undefined>;
export type CitedSource = { canonical?: string; publisher?: string; relation?: string; author?: { name?: string; key?: string } };
export type CitedRecord = { id: string; sources: CitedSource[] };
export type SavedSignals = { findings: CitedRecord[]; tools: CitedRecord[] };
export type SavedOutreach = { findings?: string[]; whyNowBasis?: { finding?: string } };

// An anchor of this kind was a provider's profile handed back as if it were a page of its own.
const NOT_INDEPENDENT = ['provider profile'];
// Whether the evidence saved with a handle ties it to the account by something this server asked for
// itself: a page it read, or a lookup it made by the address the account holds for the person.
export const independent = (record: HeldHandle | undefined | null): boolean => {
  const evidence = record ? record.evidence : undefined;
  if (!evidence) return false;
  if (evidence.kind === 'page' || evidence.kind === 'lookup') return true;
  return evidence.kind === 'anchor' && typeof evidence.anchor === 'string' && !NOT_INDEPENDENT.includes(evidence.anchor);
};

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
    return Boolean(record) && !independent(record);
  }
  const key = source.author ? source.author.key : undefined;
  if (!key) return false;
  const theirs = handles.filter((entry) => holderKey(entry, people) === key);
  return theirs.length > 0 && !theirs.some(independent);
}
// The findings and the tools that are withheld, by id: each cites at least one such post. What a record
// says was written from all of its sources together, so it is withheld whole and not source by source.
export function withheldRecords(signals: SavedSignals | undefined | null, handles: HeldHandle[] | undefined | null, people: HeldPeople | undefined | null): { findings: string[]; tools: string[] } {
  const held = Array.isArray(handles) ? handles : [];
  const known = people ?? {};
  if (!signals || !held.some((entry) => !independent(entry))) return { findings: [], tools: [] };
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
