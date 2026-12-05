// Puts an account researched from a domain into the shape the account pages draw (lib/model.ts), so a live
// account and the sample are rendered by the same components. Everything here comes from the saved record.
// What no provider collects stays empty and is named in `unsupported`: nothing is filled in from elsewhere.
import {
  BUNDLED_NOTE,
  HOSTED_NOTE,
  buyingGroup,
  contactOutcomes,
  day,
  departments,
  displayName,
  employmentOf,
  evidencePair,
  fieldState,
  hosted,
  initials,
  isActive,
  isContract,
  isPeopleList,
  isStalled,
  liveBase,
  liveSearchIndex,
  liveState,
  lookingUp,
  money,
  photoSrc,
  portraitOf,
  reportingTree,
  roleName,
  rowTitleGroups,
  runLabel,
  savedOptions,
  seniorityRank,
  sentenceCase,
  standingOf,
  tierLabel,
  tierOf,
  time,
  titleGroups,
  words,
  type Field,
  type LiveAccount,
  type LivePerson,
  type OrgRow,
  type OrgTreeNode,
  type Finding,
  type Outreach,
  type SignalSource,
  type Signals,
} from './live.ts';
// When a finding stops standing, which one leads, and whether a saved reason to write now is still
// carried by what it was recorded on: the agent's own rule, word for word.
import { leadOf, ranked, rankedLead, reasonStands, retiredSupport } from './finding-end.ts';
import { holderKey, independent, outreachPostWithheld, outreachWithheld, readableSignals, unconfirmedPost, withheldRecords } from './x-authorship.ts';
// The job posts and the LinkedIn posts and comments a search of the provider's index returned, for account search.
import { sourceReceipts, type CapturedSource } from './source-receipts.ts';
// How a saved run's failures read to a rep: what was unavailable in that run, never the setting to change.
import { plainOutcome, withoutSetup } from './run-copy.ts';
import { domainLogo, logoClient } from './domain.ts';
import { LOOKING_UP, PENDING, type Dataset, type ReportingTree, type TierBand, type TierCard, type TierChart, type TierGroup, type TreeCard } from './model.ts';

// The logo is decided from the domain alone (lib/domain.ts), so the entry form can show the same one while
// the domain is still being typed.
export function markOf(account: LiveAccount): { logo: string } | { letter: string } {
  const logo = domainLogo(account.domain, logoClient());
  return logo ? { logo } : { letter: initials(displayName(account)).slice(0, 1) };
}

// A contact field with no value reads as how its lookup stands. These are the words lib/model.ts knows as
// lookup states. `Looking up` is the only one drawn as busy, and only a lookup in flight gets it.
const fieldWords: Record<string, string> = { pending: PENDING, missing: 'Not found', skipped: 'Not looked up', error: 'Lookup failed' };
const clock = (iso?: string) => time(iso).replace(' UTC', '');
const runName = (kind: string) => (kind === 'refresh' ? 'Refresh' : 'First pass');
const researcher = (run: { mode: string; model: string }) => (run.mode === 'scripted' ? 'Scripted pass, no model' : run.model);
const runStatus: Record<string, { label: string; dot: string }> = {
  queued: { label: 'Starting', dot: 'blue pulse' },
  running: { label: 'Running', dot: 'blue pulse' },
  completed: { label: 'Completed', dot: 'ok' },
  failed: { label: 'Failed', dot: 'amber' },
  cancelled: { label: 'Stopped', dot: 'hollow' },
};
const unfinished = (status: string) => status === 'running' || status === 'queued';
const notFinished = { label: 'Not finished', dot: 'hollow' };
const coverageLabel: Record<string, string> = { covered: 'Supported', searched: 'Searched', waiting: 'Needs other research', limited: 'Lookup limited' };
// How many people an overview band shows before it offers the rest, and how many bands the overview shows.
const PER_BAND = 4;
const PREVIEW_BANDS = 4;
// A reporting tree opens whole up to this many positions: fewer on the overview, where it is one block
// among several, than on its own tab. A larger one opens to its top levels and the rest is a click away.
const TREE_OPEN = { overview: 40, full: 150 };
// A top with more branches than this, or a tree deeper than this many levels, is drawn as an indented
// list. Side by side, the columns would be too narrow to read.
const TREE_BRANCHES = 6;
const TREE_LEVELS = 5;
const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const standingWords: Record<string, string> = {
  corroborated: 'On the staff, corroborated',
  listed: 'Listed by the people index, not corroborated',
  affiliated: 'Affiliated, not on the staff',
  unconfirmed: 'Index match, not confirmed',
};

// ---------------------------------------------------------------- Signals
// The kinds of agentic tool the Agentic tools tab groups by. The agent publishes a tool under one of them
// (apps/agent/lib/signals.ts holds the same list).
export const TOOL_CATEGORIES = ['Cloud agent', 'Coding agent', 'Code review', 'Workflow automation'];
// How a source stands to the company, as the pill on its record.
const relationWords: Record<string, string> = {
  employee_statement: 'Employee statement',
  company_engineering: 'Engineering page',
  own_repository: 'Repository',
  job_posting: 'Job post',
  vendor_claim: 'Vendor claim',
  press: 'Press',
  product_integration: 'Product integration',
  marketing: 'Marketing',
};
// How far a tool's sources go. Use, a pilot and an evaluation come first, since those are what a rep asks about.
const adoptionWords: Record<string, string> = { in_use: 'In use', pilot: 'Pilot', evaluating: 'Evaluating', declined: 'Declined', mentioned: 'Mentioned', reported: 'Reported' };
// One person's own use of a tool is never labelled as a team's. What they say they work with is their
// personal use, and what they say they are trying is them experimenting. A tool they only name or say
// they dropped reads as it does for a team, and the record says whose it is.
const personalWords: Record<string, string> = { in_use: 'Personal use', evaluating: 'Experimenting' };
// Where a person's own words are read as a post of theirs: the networks a post has an author on.
const POST_PUBLISHERS = ['X', 'LinkedIn'];
const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// A date a source states, in the forms the pages read. A day is "5 Jun 2026" and a month "Jun 2026". A
// year alone is shown as the year. A source that states none says so and is never given the day it was
// read: that day only places it for anything that needs a point in time, and is not shown as its date.
function stated(date: string | undefined, readAt: string, fallback: string): { date: string; when?: string; text: string; undated?: true } {
  const match = date?.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/);
  const month = match?.[2] ? monthNames[Number(match[2]) - 1] : undefined;
  if (match && month) {
    const text = (match[3] ? Number(match[3]) + ' ' : '') + month + ' ' + match[1];
    return { date: text, text };
  }
  if (match) return { date: 'Jan ' + match[1], when: match[1], text: match[1] };
  return { date: day(readAt) || fallback, when: 'Undated', text: 'Not stated', undated: true };
}
const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');
const hash = (text: string) => {
  let value = 5381;
  for (let i = 0; i < text.length; i++) value = ((value << 5) + value + text.charCodeAt(i)) >>> 0;
  return value.toString(36);
};
const findingDate = (finding: Finding) => finding.date ?? finding.sources.map((source) => source.date).filter(Boolean).sort().at(-1) ?? '';
// Which finding leads the Signals list on the day the page is read, or none. The rule is not written
// here: it is lib/finding-end.ts, the same file the agent reads a finding by, so the page and the agent
// name the same one from the same record.
//
// The research names the strongest when it finishes, and that one leads for as long as it stands. A
// finding stands until the moment the agent saved with it (`currentUntil`). A record saved before that
// moment was kept is read by the same rule from what it does hold: the dates its own sources state, at the
// precision they state them, and the short default number of days, or a day one of its passages says it
// falls due. Never the day it was read or refreshed. So an account saved long ago does not go on leading
// with what it found then. Once the named finding no longer stands, the best of those that do leads in
// its place, with no new research. When nothing stands, nothing leads. A finding no source dates to a
// month or a day stands at no time: it is listed, and it does not lead.
//
// One finding is asked before the one the research named: the finding the recommended outreach was
// recorded to lead with (`named`, from namedLeadOf below). The account agent decides the lead and the
// first contact together when it records the recommendation, so the Signals list and the Recommended
// outreach beside it are read from that one decision, as the agent and the Slack card read them
// (namedLead in apps/agent/lib/signals.ts). A record with no such decision is read as it always was.
const isResolved = (finding: Finding) => finding.state === 'resolved';
const leadIn = (signals: Signals | undefined, nowMs: number, named?: string): Finding | undefined => leadOf(signals?.findings ?? [], [named, signals?.top], nowMs);
// The finding that leads first, when one does, then the rest by date, the latest first. The page lists
// everything after the lead by date itself (lib/model.ts), so only the lead is decided here, and a finding
// that no longer stands keeps its place by date among the rest: it is still there to open.
export function orderFindings(signals: Signals | undefined, nowMs: number, named?: string): Finding[] {
  const lead = leadIn(signals, nowMs, named);
  const rest = (signals?.findings ?? []).filter((finding) => finding !== lead);
  return [...(lead ? [lead] : []), ...rest.sort((a, b) => findingDate(b).localeCompare(findingDate(a)) || a.title.localeCompare(b.title))];
}

// Whether a saved recommendation is one the page draws at all, before its reason to write now is read:
// its person is published, no finding it rests on is withheld, every post it links stands as that
// person's, and no finding it was written from has been retired. They are the checks the Recommended
// outreach block is drawn by (shownOutreach, below).
const adviceDrawn = (account: LiveAccount, saved: Outreach | undefined | null): saved is Outreach =>
  Boolean(
    saved &&
      account.people[saved.person]?.publishedAt &&
      !outreachWithheld(saved, withheldRecords(account.signals, account.x?.handles, account.people)) &&
      !outreachPostWithheld(saved, account.x?.handles, account.people) &&
      !retiredSupport(saved, account.signals?.findings, account.signals?.retired).length,
  );
// Who the record says to start with. A recommendation recorded with its comparison is the account's one
// answer while it is drawn, so the person the overview recommends is the person the people list marks.
// Otherwise the first contact the buying-group pass named stands, as on every record saved before the two
// were one decision. The agent reads the same (firstContact in apps/agent/lib/signals.ts).
export const firstContactOf = (account: LiveAccount): string | undefined => (adviceDrawn(account, account.outreach) && ranked(account.outreach) ? account.outreach.person : account.recommendation?.person);
// The finding that recommendation was recorded to lead with, while it is drawn. None otherwise.
export const namedLeadOf = (account: LiveAccount): string | undefined => (adviceDrawn(account, account.outreach) ? rankedLead(account.outreach) : undefined);

// ---------------------------------------------------------------- Posts a search of X returned
// The posts the latest research run's searches of X returned, as the record keeps them: X's own words
// for each post, saved as a receipt under the address X returned it for (saveReceipts in
// apps/agent/lib/signals.ts). Account search finds these by their words, cited or not. Nothing here
// publishes a post, lists it on a page or makes a signal of it.
//
// Whose words a post is, is read from the record as it stands on the day, the way the agent reads it
// when it offers a person's own posts (ownPosts and postsLedger in apps/agent/lib/signals.ts):
//   - the receipt is the search of X's own, and its address names the account the post is on
//   - the link a rep is sent to is that same post: an address on X that names the same account and the
//     same post as the address the receipt is held under. The two are saved side by side and nothing
//     else ties them, so a link to another account's post, or to another post, is never shown under
//     this one's author. X's other names for itself (twitter.com, www., mobile., m.) are the same
//     site, as the agent reads them (hostOf in apps/agent/lib/signals.ts), and what follows the `?` is
//     left as it was saved
//   - that handle stands on evidence this server read for itself (lib/x-authorship.ts). A post on a
//     handle that is only a candidate, or that the record does not hold, is nobody's here
//   - a person's handle is a published person's, and the search saved the post under their name
//   - a post on the company's own handle is the company's, and is named as that
// Everything else is left out on purpose. A receipt of another provider (a LinkedIn post, comment or
// job post) carries a name and nothing that ties it to a person on the account, and the agent reads none
// of those back as anybody's either. The searches saved under `x` are not read: a post X later showed
// on another account is taken out of the receipts and stays in the saved search. The search model's
// own sentence about a post, and the research's note on a post it left out, are not a post's words.
export type XPost = { url: string; canonical: string; text: string; date?: string; reply: boolean; person?: string };
// The name the agent's search of X saves its receipts under (X_POST_SOURCE in apps/agent/lib/signals.ts).
const X_RECEIPT = 'X';
// The account and the post an address names: in the address a receipt is held under, and in the path of
// the link saved beside it. The post's number ends where the address does, or at what follows it.
const X_STATUS = /^x\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?=[/?]|$)/i;
const X_LINK = /^\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?:\/|$)/;
export function xPosts(account: LiveAccount): XPost[] {
  const handles = account.x?.handles ?? [];
  const found = new Map<string, XPost>();
  for (const receipt of account.signals?.receipts ?? []) {
    if (receipt?.provider !== X_RECEIPT || typeof receipt.canonical !== 'string' || typeof receipt.text !== 'string' || !receipt.text.trim()) continue;
    // Only an https address is ever made a link, and a post is held once, by its address.
    if (typeof receipt.url !== 'string' || !/^https:\/\/\S+$/.test(receipt.url) || found.has(receipt.canonical)) continue;
    const held = X_STATUS.exec(receipt.canonical);
    const named = held?.[1].toLowerCase();
    // The link opens the post the receipt is held under, on the account it is held under, and on X.
    let link: URL;
    try {
      link = new URL(receipt.url);
    } catch {
      continue;
    }
    const host = link.hostname.toLowerCase().replace(/^(www|mobile|m)\./, '').replace(/^twitter\.com$/, 'x.com');
    const opened = X_LINK.exec(link.pathname);
    if (!held || !opened || host !== 'x.com' || link.username || link.password || link.port) continue;
    if (opened[1].toLowerCase() !== named || opened[2] !== held[2]) continue;
    const record = named && named !== 'i' ? handles.find((entry) => (entry.handle ?? '').toLowerCase() === named) : undefined;
    if (!record || !independent(record, account.people)) continue;
    let person: string | undefined;
    if (record.owner !== 'account') {
      person = holderKey(record, account.people);
      const holder = person ? account.people[person] : undefined;
      if (!holder?.publishedAt || !sameName(receipt.author?.name ?? '', holder.name)) continue;
    }
    found.set(receipt.canonical, { url: receipt.url, canonical: receipt.canonical, text: receipt.text.trim(), date: receipt.date, reply: receipt.kind === 'reply', ...(person ? { person } : {}) });
  }
  // The latest first. A post is dated by X, so one with no day is not expected, and would come last.
  return [...found.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

// `nowMs` is the moment the page is read. Two things depend on it, and neither is decided by anything
// written in this file. Which finding leads the Signals list (lib/finding-end.ts, above). And whether a
// saved reason to write now is shown: only until the moment its recorded basis runs to. That moment
// differs from one reason to the next: the agent judges how long each stays useful, works the moment out
// when it records the reason (presentBasis in apps/agent/lib/signals.ts) and saves it as `until`, and
// brings it forward if the finding is later confirmed for fewer days. A reason is also left out once the
// finding it rests on is recorded as resolved, however far off that moment still is, and so is a reason
// with no basis, as records saved before that check have. One recorded on an event is shown only while
// the passage saved with it states that event, by the same rule the agent records it with (reasonStands
// in lib/finding-end.ts), so a reason saved on words that state no such date is left out as well.
export function fromLive(account: LiveAccount, nowMs = Date.now()): Dataset {
  const id = account.identity;
  const name = displayName(account);
  const active = isActive(account);
  const stalled = isStalled(account);
  const run = account.run;
  const firstKey = firstContactOf(account);
  const group = buyingGroup(account, firstKey);
  const published = new Map(group.map((person) => [person.key, person]));
  const rowOf = new Map(account.orgChart.rows.filter((row) => row.personKey).map((row) => [row.personKey!, row]));
  const listed = isPeopleList(account);
  // The reporting tree a provider states, when one is saved, and the position on it of each published
  // person the agent joined to one by name. Nobody else has a reporting line, and none is worked out here.
  const shape = reportingTree(account);
  const positionOf = new Map<string, OrgTreeNode>();
  if (shape) for (const node of shape.byId.values()) if (node.personKey && published.has(node.personKey) && !positionOf.has(node.personKey)) positionOf.set(node.personKey, node);
  const positionName = (node: OrgTreeNode) => node.name ?? (node.title ? `${node.title} (nobody named)` : 'A position with nobody named');

  // ---------------------------------------------------------------- People
  // A value that was found is shown, also while a refresh checks it again. Otherwise the field says how its
  // lookup stands: running now, waiting its turn in an open run, or how it ended.
  const fieldText = (key: string, name: 'email' | 'phone') => {
    const field: Field = account.people[key][name];
    const state = fieldState(account, field);
    if (state === 'found' && field.value) return field.value;
    return lookingUp(account, key, name) ? LOOKING_UP : (fieldWords[state] ?? 'Not found');
  };
  // Whether a found value was validated by the provider. Only that one is called verified, and one that was
  // not is shown as the value alone. Nothing is written under a field: what a lookup said about a value,
  // and why one found nothing, stay in the record and in the run's lookups on Activity.
  const fieldNote = (key: string, name: 'email' | 'phone') => {
    const field: Field = account.people[key][name];
    return { verified: fieldState(account, field) === 'found' && Boolean(field.value) && Boolean(field.validated) };
  };
  // Only ZoomInfo places a person in a department and tier. A row from a people list places no one.
  const placementOf = (person: LivePerson, row?: OrgRow) =>
    person.org ?? (row && !listed ? { department: row.department, tier: row.tier, subTier: row.subTier, lastUpdated: row.lastUpdated, source: 'ZoomInfo org chart' } : undefined);
  const lines = (list: string[]) => list.map((line) => evidencePair(line) ?? [null, line]);
  // The X handle held for a published person, when it stands on something this server asked for itself
  // (lib/x-authorship.ts). One a provider's profile states is a candidate and is shown to nobody, and so
  // is one a profile lookup tied to them once whose tie does not hold for the person as the record has
  // them now: the rule reads it against their name and LinkedIn address each time.
  const heldFor = new Map<string, string>();
  for (const record of account.x?.handles ?? []) {
    const handle = (record.handle ?? '').replace(/^@/, '');
    if (!handle || !independent(record, account.people)) continue;
    const key = holderKey(record, account.people);
    if (key && !heldFor.has(key)) heldFor.set(key, handle);
  }
  const people: Dataset['people'] = {};
  for (const person of group) {
    const row = rowOf.get(person.key);
    const placement = placementOf(person, row);
    const photo = portraitOf(person, row);
    const role = person.buyingRole;
    // On a people list, what the index confirms about this person working here.
    const employment = listed && row ? employmentOf(account, row) : undefined;
    // Their position on the reporting tree, the position it reports to and the ones that report to it.
    const position = positionOf.get(person.key);
    const manager = position && shape!.managerOf(position.id);
    const reports = position ? shape!.reportsOf(position.id) : [];
    people[person.key] = {
      name: person.name,
      title: person.title || 'Title not listed',
      team: person.team ?? '',
      // The role by its name alone. The record keeps the label and the basis the research gave it.
      role: roleName(role?.label),
      // A role read from a title stays grey. A role the agent cites a source for gets the dark pill.
      roleTone: role?.basis === 'evidence' ? 'dark' : '',
      short: person.relevance ?? '',
      context: person.relevance ?? '',
      photoSrc: photoSrc(account, photo) ?? undefined,
      email: fieldText(person.key, 'email'),
      phone: fieldText(person.key, 'phone'),
      contact: { email: fieldNote(person.key, 'email'), phone: fieldNote(person.key, 'phone') },
      // No source is saved as a snapshot here, so a profile is the live page it names.
      profiles: [],
      // Their X profile, beside their LinkedIn one, when the account holds a verified handle for them.
      handle: heldFor.get(person.key) ? '@' + heldFor.get(person.key) : undefined,
      links: [
        ...(person.linkedinUrl ? [{ kind: 'linkedin', label: 'LinkedIn', url: person.linkedinUrl }] : []),
        ...(heldFor.get(person.key) ? [{ kind: 'x', label: 'X', url: 'https://x.com/' + heldFor.get(person.key) }] : []),
      ],
      evidence: [],
      // On the chart: the department the Org chart tab opens for them.
      department: row ? placement?.department || undefined : undefined,
      onChart: Boolean(row) || Boolean(position),
      // Who this person reports to, when the provider's chart says: the manager's name and title as the
      // chart gives them, and their own record when they are in the buying group too. Where the chart
      // says nothing for this person, a few words say which kind of nothing: the chart does not name
      // them, it names a manager it did not return, or it gives the position none.
      reportsTo: manager ? { name: positionName(manager), title: manager.name ? manager.title || undefined : undefined, person: manager.personKey && published.has(manager.personKey) ? manager.personKey : undefined } : undefined,
      reportingNote: !shape ? undefined : !position ? 'Not on the org chart' : manager ? undefined : position.managerId ? 'Manager not on the chart' : 'No manager stated',
      // Each row is a label and a short value. None carries a line of explanation under it: the reasoning
      // the research wrote for a role or a suggestion stays in the record, and the sources it rests on are
      // the person's own evidence below.
      rows: [
        // The person the research suggested writing to first (firstContactOf, above).
        firstKey === person.key && { label: 'First contact', value: 'Suggested' },
        role && { label: 'Buying role', value: roleName(role.label) },
        // Where the person stands at the company, in a few words. A position the index types as contract
        // or freelance is an engagement, not a place on the staff.
        employment && { label: 'Employment', value: isContract(account, row!) ? 'Contract or freelance, not on the staff' : standingWords[standingOf(account, row!)] },
        // A people list places no one in a department. It gives the function and seniority of the position instead, when the index states them.
        listed
          ? { label: 'Function', value: [employment?.function, employment?.seniority].filter(Boolean).join(' · ') || person.team, unknown: 'Not stated' }
          : { label: 'Department', value: placement?.department ?? person.team, unknown: 'Unknown' },
        !listed && {
          label: 'Tier',
          value: placement && tierOf(placement) != null ? `${tierLabel(placement)} in the department` : undefined,
          unknown: account.orgChart.status === 'available' ? 'Not placed on the org chart' : 'Unknown',
        },
        // The positions the provider's chart puts under this person, named as the chart names them.
        reports.length > 0 && {
          label: 'Direct reports',
          value: reports.slice(0, 6).map(positionName).join(', ') + (reports.length > 6 ? ` and ${reports.length - 6} more` : ''),
        },
        person.location && { label: 'Location', value: person.location },
        person.needsReview && { label: 'Match', value: 'Needs review', tone: 'amber' },
      ].filter(Boolean),
      sections: [
        { title: 'Role evidence', lines: lines(person.evidence.role) },
        { title: 'Current employment', lines: lines([...person.evidence.company, ...person.evidence.identity]) },
      ].filter((part) => part.lines.length),
    };
  }

  // ---------------------------------------------------------------- Signals and agentic tools
  // What the signals research published, in the shapes the Signals and Agentic tools tabs draw. A finding
  // is a signal, a tool at a team is a tool, and every source either rests on is a record of its own that
  // opens beside it: the page, its date, the passage and what the passage supports. A record with no
  // signals research keeps all of this empty and says it is not collected.
  //
  // A finding or a tool that cites a post on X as somebody's own words, on a handle only a provider's
  // profile ties to them, is withheld: it is not drawn, and neither is a recommendation that rests on it.
  // That is the agent's rule, kept word for word in lib/x-authorship.ts, so the page and the agent leave
  // out the same records. The saved record is untouched, and it is drawn again once the handle is confirmed.
  const withheld = withheldRecords(account.signals, account.x?.handles, account.people);
  const held = readableSignals(account.signals, account.x?.handles, account.people);
  const evidence: Dataset['evidence'] = {};
  // The person on the account a source or a finding names, when they are one of the people published.
  const personKeyOf = (person?: { name: string; key?: string }) => {
    if (!person) return undefined;
    if (person.key && published.has(person.key)) return person.key;
    const named = group.filter((entry) => sameName(entry.name, person.name));
    return named.length === 1 ? named[0].key : undefined;
  };
  const readDay = day(run.finishedAt ?? account.updatedAt);
  // One record per page and passage, so a source two findings share is the same record under both.
  // `citedAt` is the first record made for each address.
  const citedAt = new Map<string, string>();
  const cite = (source: SignalSource): string => {
    const key = 'src-' + hash(source.canonical + '|' + source.passage);
    if (evidence[key]) return key;
    if (!citedAt.has(source.canonical)) citedAt.set(source.canonical, key);
    const when = stated(source.date, source.readAt, readDay);
    const author = personKeyOf(source.author);
    evidence[key] = {
      source: source.publisher,
      label: source.title || (source.author ? `${source.author.name} on ${source.publisher}` : source.publisher),
      path: source.canonical,
      // A real page, opened in a new tab. Only an https address is ever made a link.
      url: /^https:\/\/[^\s]+$/.test(source.url) ? source.url : undefined,
      date: when.date,
      when: when.when,
      dateText: when.text,
      // The author opens their record when they are on the account. Anyone else is named as the source names them.
      author,
      byline: author || !source.author ? undefined : [source.author.name, source.author.role].filter(Boolean).join(', '),
      type: relationWords[source.relation] ?? 'Source',
      quote: source.passage,
      context: source.supports,
    };
    return key;
  };
  const signalRecords: Dataset['signals'] = {};
  // Whether any finding leads today. When every one has lapsed or been resolved none does: the list is
  // by date alone and no row is marked as the top signal, since none of them is.
  const namedLead = namedLeadOf(account);
  const noTopSignal = Boolean(held?.findings.length) && !leadIn(held, nowMs, namedLead);
  for (const finding of orderFindings(held, nowMs, namedLead)) {
    const when = stated(findingDate(finding) || undefined, finding.confirmedAt, readDay);
    const linked = [...new Set(finding.people.map(personKeyOf).filter((key): key is string => Boolean(key)))];
    const others = finding.people.filter((person) => !personKeyOf(person)).map((person) => person.name);
    signalRecords[finding.id] = {
      title: finding.title,
      kind: finding.kind,
      date: when.date,
      when: when.when,
      undated: when.undated,
      // A deadline with no date of its own is listed by its source's date, which is not when it falls due.
      due: finding.kind === 'Deadline' && !finding.date ? false : undefined,
      evidence: finding.sources.map(cite),
      // Who it is about: the first of them on the account, and everyone else by name or team.
      person: linked[0],
      people: linked,
      about: [...others, finding.team].filter(Boolean).join(' · ') || undefined,
      team: finding.team,
      reading: finding.summary,
      gap: finding.unknown,
    };
  }
  const toolRecords: Dataset['toolsUsed'] = {};
  const adoptionOrder = Object.keys(adoptionWords);
  // One person's own use of a tool is a record of its own, and is drawn as that person's and never as a
  // team's: its own label, the person where a team would be named, and no team.
  const isPersonal = (tool: { scope?: string }) => tool.scope === 'personal';
  // By how far the sources go, a team's record before one person's at the same level, then by name.
  for (const tool of [...(held?.tools ?? [])].sort(
    (a, b) => adoptionOrder.indexOf(a.adoption) - adoptionOrder.indexOf(b.adoption) || Number(isPersonal(a)) - Number(isPersonal(b)) || a.name.localeCompare(b.name) || a.team.localeCompare(b.team),
  )) {
    const personal = isPersonal(tool);
    const label = (personal ? personalWords[tool.adoption] : undefined) ?? adoptionWords[tool.adoption] ?? 'Mentioned';
    const scoped = !personal && Boolean(tool.team) && tool.team !== 'Not stated';
    const linked = [...new Set(tool.people.map(personKeyOf).filter((key): key is string => Boolean(key)))];
    // Whose own use it is, by the name the record gives them.
    const owner = personal ? tool.people[0]?.name : undefined;
    toolRecords[tool.id] = {
      name: tool.name,
      // Who makes it, when the record says. It helps name the product for its logo and is shown under Vendor.
      vendor: tool.vendor,
      productDomain: tool.productSite?.domain,
      category: tool.category,
      signal: label,
      status: label,
      // The team leads the line, since the same tool at another team is another record. For one person's
      // own use that person leads it.
      summary: [personal ? owner : scoped ? tool.team : '', tool.use].filter(Boolean).join(' · '),
      // What tells one observation of a tool from another: the team, or the person whose use it is.
      // `personal` says which of the two it is, so a product's tile counts teams and people apart.
      location: personal ? (owner ?? 'Not stated') : tool.team,
      ...(personal ? { personal: true } : {}),
      team: tool.team,
      mode: '',
      details: [
        personal ? ['Scope', 'One person’s own use'] : ['Team', scoped ? tool.team : null],
        ['Adoption', label],
        ['Used for', tool.use],
        ...(tool.vendor ? [['Vendor', tool.vendor]] : []),
        ...(tool.people.length ? [['Named', linked.length === 1 && tool.people.length === 1 ? { person: linked[0] } : tool.people.map((person) => person.name).join(', ')]] : []),
      ],
      questions: tool.questions ?? [],
      evidence: tool.sources.map(cite),
    };
  }
  // What published people posted in their own words, as the account holds it: each post a finding or a
  // tool cites, and each an earlier run kept for its author's page. A post is here only as its author's
  // own statement, by a person who is published, on a network a post has an author on, with the day it
  // was written. Each is held once, whatever cites it, the latest first.
  //
  // Holding a post lists it nowhere. The page has one list of signals and no list of posts: a post is
  // read as a source of the signal or the tool that cites it, and one nothing cites is on no page
  // (createModel in lib/model.ts draws that line, for this account and the sample alike). So a post an
  // earlier run kept is not made a signal here for having been kept. It becomes one when a refresh
  // publishes it as a finding, and until then it stays a source with its own address, so a link to it
  // still lands. A kept post is held to the same rule as a finding: it is left out while the handle it is
  // on is only a candidate, and the saved record is untouched.
  const postDates = new Map<string, { key: string; date: string }>();
  const ownPost = (source: SignalSource) => {
    if (source.relation !== 'employee_statement' || !POST_PUBLISHERS.includes(source.publisher) || !source.date || postDates.has(source.canonical)) return;
    if (!personKeyOf(source.author)) return;
    postDates.set(source.canonical, { key: cite(source), date: source.date });
  };
  for (const record of [...(held?.findings ?? []), ...(held?.tools ?? [])]) record.sources.forEach(ownPost);
  for (const post of held?.posts ?? []) if (published.has(post.person.key) && !unconfirmedPost(post.source, account.x?.handles ?? [], account.people)) ownPost(post.source);
  const postKeys = [...postDates.values()].sort((a, b) => b.date.localeCompare(a.date)).map((post) => post.key);

  // What a search of X returned under a handle that stands as its author's (xPosts, above), for account
  // search. A post the account already holds as a source keeps that one record, and gains the rest of
  // its words for search to find it by: the record's excerpt stays the passage it is cited for. A post
  // nothing cites becomes a source of its own, in its author's words, with the address it opens. Such a
  // source is part of nothing else: it is not among the posts above, which are what a page counts and
  // filters by, and no signal or tool rests on it. It is there to be found and opened.
  const corpus: string[] = [];
  for (const post of xPosts(account)) {
    const known = postDates.get(post.canonical)?.key ?? citedAt.get(post.canonical);
    if (known) {
      Object.assign(evidence[known], { whole: post.text }, post.reply ? { reply: true } : {});
      continue;
    }
    // A person's post names them only while they are one of the people published.
    if (post.person && !people[post.person]) continue;
    const when = stated(post.date, '', readDay);
    const key = 'src-' + hash(post.canonical + '|' + post.text);
    evidence[key] = {
      source: 'X',
      label: `${post.person ? people[post.person].name : name} on X`,
      path: post.canonical,
      url: post.url,
      date: when.date,
      when: when.when,
      dateText: when.text,
      author: post.person,
      // The company's own account has no person behind it, and is named as the company.
      byline: post.person ? undefined : name,
      type: post.person ? relationWords.employee_statement : 'Company post',
      quote: post.text,
      context: '',
      ...(post.reply ? { reply: true } : {}),
    };
    corpus.push(key);
  }

  // What the latest run recorded here, for its record on Activity.
  const signalOutputs: [string, string][] = [
    ...(held?.findings ?? []).filter((finding) => finding.runId === run.id && signalRecords[finding.id]).map((finding): [string, string] => ['intent', finding.id]),
    ...(held?.tools ?? []).filter((tool) => tool.runId === run.id).map((tool): [string, string] => ['tools', tool.id]),
  ];
  // A section with nothing in it says why, in a few words: research is reading now, it stopped, or it found none.
  const readingSignals = held?.status === 'pending' && active;
  // A saved suggestion as the page draws it, or null when it is not drawn. Each one is read on its own:
  // its person has to be published, it is withheld when a finding it rests on is, and its reason to write
  // now is shown only while its own basis stands. The recommended one and any beside it go through here,
  // so a second suggestion is held to everything the first is.
  //
  // One written from a finding the research has since retired is not drawn either, whatever else it
  // cites: its note and its reason were written from a claim the account no longer publishes. That is the
  // agent's rule too (retiredSupport in lib/finding-end.ts). The saved record is untouched, so it is drawn
  // again if the finding is published again, and replaced when the agent records one. A suggestion that
  // cites no finding was written without one and is drawn as it always was. With no suggestion drawn for a
  // person, the page offers no draft to them.
  //
  // A suggestion can link posts its person wrote, which explain it. Each was saved whole with the
  // suggestion, from the agent's verified copy, so it is drawn from the suggestion itself and needs no
  // list of posts: where it was posted, the day, its own words, and the address it opens. One that links a
  // post which does not stand as that person's today is not drawn at all, since its note was written from
  // that post as their own words: the handle is a candidate, is held for somebody else or is not held.
  // That is the agent's rule again (outreachPostWithheld in lib/x-authorship.ts), and the saved record is
  // untouched. Only an https address is made a link. `posts` is set only when there is one to draw, so a
  // suggestion that links none is what it always was.
  const linkedPost = (post: NonNullable<Outreach['posts']>[number]) => {
    const when = stated(post.date, '', readDay);
    const named = /^x\.com\/([A-Za-z0-9_]{1,15})\/status\/\d+/i.exec(post.canonical)?.[1];
    const on = named ? 'x' : /(^|\.)linkedin\.com\//i.test(post.canonical) ? 'linkedin' : '';
    return { url: post.url, on, handle: named && named.toLowerCase() !== 'i' ? '@' + named : undefined, date: when.date, when: when.when, quote: post.passage };
  };
  const shownOutreach = (saved: Outreach | undefined | null) => {
    if (!saved || !published.has(saved.person) || outreachWithheld(saved, withheld)) return null;
    if (outreachPostWithheld(saved, account.x?.handles, account.people)) return null;
    if (retiredSupport(saved, account.signals?.findings, account.signals?.retired).length) return null;
    const basis = saved.whyNowBasis;
    const closed = Boolean(basis && held?.findings.some((finding) => finding.id === basis.finding && isResolved(finding)));
    const whyNow = !closed && reasonStands(basis, nowMs) ? saved.whyNow : undefined;
    const posts = (Array.isArray(saved.posts) ? saved.posts : []).filter((post) => typeof post.passage === 'string' && post.passage && typeof post.url === 'string' && /^https:\/\/\S+$/.test(post.url)).map(linkedPost);
    return { person: saved.person, text: saved.message, whyNow, signals: (saved.findings ?? []).filter((key) => signalRecords[key]), ...(posts.length ? { posts } : {}) };
  };
  const outreach = shownOutreach(account.outreach);
  // The suggestions kept beside it, in the order saved, which is the order they were ranked in. How many
  // of them the page shows is decided where the sample's are (outreaches in lib/model.ts).
  //
  // One person has one recommendation, and which saved entry that is, is settled on the record before
  // anything is withheld: the recommended one for its person, and otherwise the first kept for theirs.
  // That is the entry the agent drafts from (savedOutreach in apps/agent/lib/signals.ts) and the one the
  // draft route matches (lib/outreach.ts). So a later entry for the same person never stands in for one
  // that is withheld, and a block never offers a draft the agent would write from different advice.
  const taken = new Set<string>(account.outreach?.person ? [account.outreach.person] : []);
  const additionalOutreach = savedOptions(account)
    .filter((saved) => {
      if (!saved?.person || taken.has(saved.person)) return false;
      taken.add(saved.person);
      return true;
    })
    .map(shownOutreach)
    .filter((entry): entry is NonNullable<ReturnType<typeof shownOutreach>> => entry !== null);

  // ---------------------------------------------------------------- Other sources a search returned
  // What the run's searches of the provider's index returned (sourceReceipts in lib/source-receipts.ts),
  // for account search: a job post of the company's, and a LinkedIn post or comment. They are read after
  // everything above, and change none of it.
  //
  // One the account already holds as a source keeps that one record: its excerpt stays the passage it is
  // cited for, and its name and its author stay what the citation gave it. It gains the words the provider
  // captured (`whole`), which search finds it by, and `receipt` says what kind of item they are of. A
  // comment answers somebody else, whose words the account does not hold, and is marked as a reply is.
  //
  // One nothing cites becomes a source of its own: the captured words, the address they open and the day,
  // named for what it is. It has no author. The name a receipt carries is not read, since nothing on the
  // record ties it to a person here, so a post is nobody's and a job post is the page it is on. The same
  // words captured at a second address, as a listing posted twice is, are one source: the first of them,
  // and a cited one before any other. Such a source is part of nothing else. No signal or tool rests on
  // it, it is not among the posts, and it is on no page or list. It is there to be found and opened.
  const captured = sourceReceipts(account);
  const capturedNames: Record<CapturedSource['kind'], { label: string; type: string }> = {
    job: { label: 'Job post', type: relationWords.job_posting },
    post: { label: 'LinkedIn post', type: 'Post' },
    comment: { label: 'LinkedIn comment', type: 'Comment' },
  };
  const citedAs = (item: CapturedSource) => postDates.get(item.canonical)?.key ?? citedAt.get(item.canonical);
  const wordsOf = (item: CapturedSource) => item.kind + '|' + item.text.replace(/\s+/g, ' ').toLowerCase();
  const wordsHeld = new Set<string>();
  for (const item of captured) {
    const known = citedAs(item);
    if (!known) continue;
    wordsHeld.add(wordsOf(item));
    if (evidence[known].whole === undefined) Object.assign(evidence[known], { whole: item.text, receipt: item.kind }, item.kind === 'comment' ? { reply: true } : {});
  }
  for (const item of captured) {
    const key = 'src-' + hash(item.canonical + '|' + item.text);
    if (citedAs(item) || wordsHeld.has(wordsOf(item)) || evidence[key]) continue;
    wordsHeld.add(wordsOf(item));
    const when = stated(item.date, '', readDay);
    evidence[key] = {
      source: item.publisher,
      label: capturedNames[item.kind].label,
      path: item.canonical,
      url: item.url,
      date: when.date,
      when: when.when,
      dateText: when.text,
      type: capturedNames[item.kind].type,
      quote: item.text,
      context: '',
      receipt: item.kind,
      ...(item.kind === 'comment' ? { reply: true } : {}),
    };
  }

  // ---------------------------------------------------------------- Org chart
  const card = (row: OrgRow, tag?: string): TierCard => {
    const person = row.personKey ? published.get(row.personKey) : undefined;
    return { id: row.id, name: row.name, title: row.title || 'Title not listed', photo: photoSrc(account, portraitOf(person, row)) ?? undefined, tag: tag ?? (tierLabel(row) || undefined), person: person?.key };
  };
  const personCard = (person: LivePerson): TierCard => ({ id: person.key, name: person.name, title: person.title || 'Title not listed', photo: people[person.key].photoSrc, person: person.key });
  const chart = account.orgChart;
  const reading = chart.status === 'pending' || (chart.status === 'not_run' && active);
  // Said beside the roster only when it is not the whole list: how many are shown of how many the provider
  // counts, or that the provider had more than it was asked for. A whole list needs no line.
  const counted = listed ? chart.totalReported : (chart.fetched?.reported ?? chart.totalReported);
  const partial = counted && counted > chart.rows.length ? `${chart.rows.length} of ${counted} people` : chart.truncated ? 'First ' + plural(chart.rows.length, 'person', 'people') : undefined;
  const placed = new Set(chart.rows.map((row) => row.personKey).filter(Boolean));
  const unplaced = group.filter((person) => !placed.has(person.key)).map(personCard);
  const groups = departments(account);
  // The head of a band for the overview: the buying group first, then the order the band already has.
  const head = (cards: TierCard[]) => [...cards].sort((a, b) => Number(Boolean(b.person)) - Number(Boolean(a.person))).slice(0, PER_BAND);
  const previewOf = (bands: TierBand[], groupName: string): TierChart['preview'] =>
    [...bands]
      // Bands with someone from the buying group lead, since those are the people the page is about.
      .sort((a, b) => Number(b.cards.some((entry) => entry.person)) - Number(a.cards.some((entry) => entry.person)))
      .slice(0, PREVIEW_BANDS)
      .map((band) => ({ label: band.label, cards: head(band.cards), more: band.cards.length > PER_BAND ? { count: band.cards.length - PER_BAND, group: groupName } : undefined }));
  const byTitle = (list: LivePerson[]): TierBand[] => titleGroups(list).map((band) => ({ label: band.label, cards: band.people.map(personCard) }));

  // ---------------------------------------------------------------- Reporting tree
  // The provider's chart as cards: every position it returned, under the position it says it reports to.
  // A card carries the provider's own name and title for the position. Where the agent joined the position
  // to someone on the account, the card shows their portrait, and opens their record if they are in the
  // buying group. Nobody is put on the tree who is not on the provider's chart, and the buying group's
  // people it does not name are listed apart as what they are: people with no reporting line stated.
  let tree: ReportingTree | undefined;
  if (shape) {
    const rowById = new Map(chart.rows.map((row) => [row.id, row]));
    const treeCard = (node: OrgTreeNode): TreeCard => {
      const person = node.personKey ? published.get(node.personKey) : undefined;
      return {
        id: node.id,
        name: node.name ?? 'Nobody named',
        title: node.title || 'Title not listed',
        photo: photoSrc(account, portraitOf(person, node.rowId ? rowById.get(node.rowId) : undefined)) ?? undefined,
        // The provider names a manager for this position and did not return that position.
        tag: node.managerId && !shape.managerOf(node.id) ? 'Manager not on the chart' : undefined,
        person: person?.key,
        vacant: node.name ? undefined : true,
        kids: shape.reportsOf(node.id).map((report) => report.id),
      };
    };
    const nodes: Record<string, TreeCard> = {};
    const level = new Map<string, number>();
    const place = (node: OrgTreeNode, depth: number) => {
      nodes[node.id] = treeCard(node);
      level.set(node.id, depth);
      for (const report of shape.reportsOf(node.id)) place(report, depth + 1);
    };
    for (const root of shape.roots) place(root, 0);
    const drawn = Object.keys(nodes);
    const count = drawn.length + shape.loose.length;
    // Closed to begin with: every position with reports from this level down.
    const closedFrom = (depth: number) => drawn.filter((id) => nodes[id].kids.length > 0 && level.get(id)! >= depth);
    // The tree carries no line about whose chart it is or when it was read. How each read of it went is in
    // the run's lookups on Activity.
    tree = {
      nodes,
      roots: shape.roots.map((root) => ({ id: root.id, outline: shape.reportsOf(root.id).length > TREE_BRANCHES || shape.depth(root.id) > TREE_LEVELS })),
      loose: shape.loose.map((node) => {
        const { kids, vacant, ...card } = treeCard(node);
        return card;
      }),
      count,
      inGroup: positionOf.size,
      unplaced: group.filter((person) => !positionOf.has(person.key)).map(personCard),
      closed: { overview: count > TREE_OPEN.overview ? closedFrom(1) : [], full: count > TREE_OPEN.full ? closedFrom(2) : [] },
    };
  }
  let org: TierChart;
  if (chart.status !== 'available')
    org = {
      kind: 'tiers',
      available: false,
      blank: reading ? 'Reading the people at the company.' : plainOutcome(chart.detail, 'People list', 'in the latest run') || 'No department or tier data for this account.',
      grouped: false,
      // With no chart, the buying group can only be grouped by what the titles say.
      title: 'Buying group',
      meta: 'By job title',
      groups: group.length ? [{ name: '', count: group.length, bands: byTitle(group) }] : [],
      unplaced: { title: '', cards: [] },
      preview: previewOf(byTitle(group), ''),
    };
  else if (listed) {
    // A people list is everyone the index matches to the domain. A match is not an employee, and one
    // provider's record of a position can be wrong. So the chart leads with the people a role search also
    // returned as working here. Everyone else stays on the page as what they are: listed by the index
    // only, affiliated, or merely matched. Nobody is moved between those by the wording of a title.
    const employment = new Map(chart.rows.map((row) => [row.id, employmentOf(account, row)]));
    const standing = new Map(chart.rows.map((row) => [row.id, standingOf(account, row)]));
    const withStanding = (kind: string) => chart.rows.filter((row) => standing.get(row.id) === kind);
    const staff = withStanding('corroborated'),
      indexOnly = withStanding('listed'),
      affiliated = withStanding('affiliated'),
      unconfirmed = withStanding('unconfirmed');
    // People are banded by the function the index gives each position, in order of seniority inside a
    // band. Both are the index's own reading of the position. Where it gave none, the title words band them.
    const banded = (rows: OrgRow[], tag?: string): { bands: TierBand[]; stated: boolean } => {
      const stated = rows.some((row) => employment.get(row.id)!.function);
      if (!stated) return { stated, bands: rowTitleGroups(rows).map((band) => ({ label: band.label, cards: band.rows.map((row) => card(row, tag)) })) };
      const bands = new Map<string, OrgRow[]>();
      for (const row of rows) {
        const name = employment.get(row.id)!.function ?? 'Function not stated';
        bands.set(name, [...(bands.get(name) ?? []), row]);
      }
      const inGroup = (list: OrgRow[]) => list.filter((row) => row.personKey && published.has(row.personKey)).length;
      const senior = (row: OrgRow) => seniorityRank(employment.get(row.id)!.seniority);
      return {
        stated,
        bands: [...bands.entries()]
          .sort((a, b) => Number(a[0] === 'Function not stated') - Number(b[0] === 'Function not stated') || inGroup(b[1]) - inGroup(a[1]) || b[1].length - a[1].length || a[0].localeCompare(b[0]))
          .map(([label, list]) => ({ label, cards: [...list].sort((a, b) => senior(a) - senior(b) || a.name.localeCompare(b.name)).map((row) => card(row, tag ?? employment.get(row.id)!.seniority)) })),
      };
    };
    const staffBands = banded(staff);
    const indexBands = banded(indexOnly);
    const listGroups: TierGroup[] = [];
    // Each group's name says what puts people in it. Nothing more is said beside it.
    if (staff.length) listGroups.push({ name: 'Staff', count: staff.length, bands: staffBands.bands });
    if (indexOnly.length) listGroups.push({ name: 'Listed by the index', count: indexOnly.length, bands: indexBands.bands });
    // Two kinds of affiliation, kept apart. Someone whose main position is elsewhere shows the position
    // held here, since that is what ties them to the company. Someone engaged on a contract shows their
    // role, tagged with the employment type exactly as the index gives it.
    const contract = affiliated.filter((row) => isContract(account, row)),
      elsewhere = affiliated.filter((row) => !isContract(account, row));
    if (affiliated.length)
      listGroups.push({
        name: 'Other affiliations',
        count: affiliated.length,
        bands: [
          { label: 'Main position elsewhere', cards: elsewhere.map((row) => ({ ...card(row, 'Affiliated'), title: employment.get(row.id)!.positionTitle ? `${employment.get(row.id)!.positionTitle} here · ${row.title || 'main title not listed'}` : row.title || 'Title not listed' })) },
          { label: 'Contract or freelance', cards: contract.map((row) => card(row, employment.get(row.id)!.employmentType)) },
        ].filter((band) => band.cards.length),
      });
    if (unconfirmed.length) listGroups.push({ name: 'Unconfirmed matches', count: unconfirmed.length, bands: [{ label: 'Index match only', cards: unconfirmed.map((row) => card(row, 'Unconfirmed')) }] });
    // With nobody corroborated, the preview is the buying group by title: people the research published.
    const linked = group.filter((person) => placed.has(person.key));
    org = {
      kind: 'tiers',
      available: true,
      blank: '',
      note: partial,
      grouped: true,
      title: 'People at the company',
      groups: listGroups,
      unplaced: { title: 'Not in the people list', cards: unplaced },
      preview: staff.length ? previewOf(staffBands.bands, 'Staff') : previewOf(byTitle(linked.length ? linked : group), ''),
    };
  } else {
    // The overview's slice: the top of the leading department, then the tiers where the buying group sits.
    const inGroup = (row: OrgRow) => Boolean(row.personKey && published.has(row.personKey));
    const preview: TierChart['preview'] = [];
    groups.forEach((department, index) => {
      const wanted = department.tiers.filter((band, at) => band.tier != null && ((index === 0 && at < 2) || band.rows.some(inGroup)));
      for (const band of wanted.slice(0, 3)) {
        if (preview.length >= 5) return;
        const rows = [...band.rows].sort((a, b) => Number(inGroup(b)) - Number(inGroup(a))).slice(0, PER_BAND);
        preview.push({ label: `${department.name} · Tier ${band.tier}`, cards: rows.map((row) => card(row)), more: band.rows.length > rows.length ? { count: band.rows.length - rows.length, group: department.name } : undefined });
      }
    });
    org = {
      kind: 'tiers',
      available: true,
      blank: '',
      note: partial,
      grouped: true,
      title: 'Org chart',
      groups: groups.map((department) => ({
        name: department.name,
        count: department.rows.length,
        bands: department.tiers.map((band): TierBand => ({ label: band.tier == null ? 'No tier' : 'Tier ' + band.tier, cards: band.rows.map((row) => card(row)) })),
      })),
      unplaced: { title: 'Not in the org chart', cards: unplaced },
      preview,
    };
  }
  // The tree is drawn above whichever roster the account has, and with no roster at all. It replaces no row.
  if (tree) org.tree = tree;

  // ---------------------------------------------------------------- Research runs
  // A person is a run's record when they were published while it ran.
  const publishedIn = (from: string, until?: string) => group.filter((person) => person.publishedAt! >= from && (!until || person.publishedAt! <= until)).map((person): [string, string] => ['people', person.key]);
  const runs: Dataset['runs'] = {};
  const earlier = account.history.filter((entry) => entry.id !== run.id);
  // What a step of the run came to, in words for a rep. A step that went through says its result as
  // saved. One that failed or was skipped says what was unavailable in that run, not what the record
  // tells an operator to set (lib/run-copy.ts). The record itself is not changed.
  const stepResult = (step: { status: string; detail?: string }) => (step.status === 'done' ? words(step.detail) : words(plainOutcome(step.detail)));
  const runError = (error?: string) => plainOutcome(error, 'Research');
  runs[run.id] = {
    name: runName(run.kind),
    date: day(run.startedAt),
    time: clock(run.startedAt),
    finished: run.finishedAt ? `${day(run.finishedAt)}, ${clock(run.finishedAt)}` : undefined,
    summary: run.status === 'failed' ? runError(run.error) || 'The run ended without a result.' : withoutSetup(run.summary),
    sub: researcher(run),
    type: researcher(run),
    // A read-only copy saved mid-run has nothing running, so its open run reads as unfinished.
    status: stalled ? { label: 'Stopped responding', dot: 'hollow' } : unfinished(run.status) && !active ? notFinished : (runStatus[run.status] ?? notFinished),
    outputs: [...publishedIn(run.startedAt), ...signalOutputs],
    evidence: [],
    steps: run.steps.map((step) => step.label + (step.status === 'running' ? '' : step.detail ? ': ' + stepResult(step) : '')),
  };
  for (const entry of earlier)
    runs[entry.id] = {
      name: runName(entry.kind),
      date: day(entry.startedAt),
      time: clock(entry.startedAt),
      finished: entry.finishedAt ? `${day(entry.finishedAt)}, ${clock(entry.finishedAt)}` : undefined,
      summary: runError(entry.error),
      sub: researcher(entry),
      type: researcher(entry),
      status: unfinished(entry.status) ? notFinished : (runStatus[entry.status] ?? notFinished),
      outputs: entry.finishedAt ? publishedIn(entry.startedAt, entry.finishedAt) : [],
      evidence: [],
      // Only the latest run's lookups are kept on the record.
      steps: [],
    };
  const first = firstKey ? published.get(firstKey) : undefined;
  const searches = account.searches.filter((search) => search.at >= run.startedAt);
  const named = (key: string) => (published.has(key) ? { key, name: published.get(key)!.name } : account.people[key] ? { name: account.people[key].name } : null);
  const notice =
    run.status === 'failed'
      ? { warn: true, title: 'Research failed.', text: runError(run.error) || 'The run ended without a result.' }
      : run.status === 'cancelled'
        ? { warn: false, title: 'Research stopped early.', text: 'Refresh to run it again.' }
        : id.status === 'unresolved' || id.status === 'error'
          ? { warn: true, title: id.status === 'unresolved' ? 'No company matched this domain.' : 'The company lookup failed.', text: plainOutcome(id.detail, 'Company lookup') }
          : run.mode === 'scripted'
            ? { warn: false, title: 'Scripted pass.', text: 'No model is configured.' }
            : null;
  const runLog = {
    notice,
    lookups: run.steps.map((step) => ({
      key: step.at + step.label,
      label: step.label,
      status: step.status,
      source: step.source,
      result: step.status === 'running' ? 'In progress' : sentenceCase(stepResult(step) || (step.status === 'done' ? 'Done' : step.status)),
      at: step.at,
      clock: clock(step.at),
    })),
    lookupsBlank: active ? 'Starting the first lookup.' : 'No lookups ran.',
    searches: searches.map((search) => {
      // A search of profiles by responsibility asks for no roles. What it searched for is the sentence,
      // shown in quotation marks so it reads as that. It adds no one, so its result counts the profiles
      // the account's own lookups confirmed out of those it returned.
      const profiles = search.semantic?.leads?.length ?? 0;
      return {
        key: search.at + search.question + (search.semantic?.query ?? ''),
        question: search.question,
        roles: search.semantic ? `“${search.semantic.query}”` : search.roles.join(' · '),
        result: search.error
          ? 'Failed: ' + plainOutcome(search.error, 'Search')
          : search.found
            ? search.semantic
              ? `${search.found} of ${profiles} ${profiles === 1 ? 'profile' : 'profiles'} confirmed at the company`
              : `${search.found} matched, ${search.newPeople} new`
            : 'No current match' + (search.missReason ? ` (${words(search.missReason)})` : ''),
      };
    }),
    // What the run concluded, as entries: who it suggested first, how each role stands and who holds it,
    // the questions it left open, and why it stopped. The paragraphs the research wrote beside them (why
    // that person, what each search came to, why a question is open) stay in the record and are not drawn.
    notes:
      first || account.coverage.length || account.gaps.length || account.stopReason
        ? {
            first: first ? { key: first.key, name: first.name } : null,
            coverage: account.coverage.map((entry) => ({ role: roleName(entry.role), label: coverageLabel[entry.status] ?? entry.status, tone: entry.status === 'limited' ? 'amber' : '', people: entry.people.map(named).filter(Boolean) })),
            gaps: account.gaps.map((gap) => ({ question: gap.question })),
            stop: withoutSetup(account.stopReason) || undefined,
          }
        : null,
  };

  // ---------------------------------------------------------------- Header
  const line =
    id.status === 'resolved'
      ? [id.industry, id.hq].filter(Boolean).join(' · ') || 'Company resolved'
      : id.status === 'pending'
        ? 'Resolving the company for this domain'
        : id.status === 'unresolved'
          ? 'No company matched this domain'
          : 'The company lookup failed';
  const facts: [string, string, string?][] = [];
  if (id.hq) facts.push(['Headquarters', id.hq]);
  if (id.headcount) facts.push(['Employees', id.headcount.toLocaleString('en-US')]);
  if (id.industry) facts.push(['Industry', id.industry]);
  if (id.foundedYear) facts.push(['Founded', String(id.foundedYear)]);
  if (id.totalFundingUsd) facts.push(['Funding', [money(id.totalFundingUsd), id.fundingStage && words(id.fundingStage).replace(/\b[a-z]/g, (letter) => letter.toUpperCase())].filter(Boolean).join(' · ')]);
  if (id.linkedinUrl) facts.push(['LinkedIn', id.linkedinUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), id.linkedinUrl]);
  const snapshot = day(run.finishedAt ?? account.updatedAt);
  const state = liveState(account);
  // The same few words for each section nothing collects. The block's or tab's own heading names the section.
  const notCollected = 'Not collected yet.';
  const unavailable = hosted() ? HOSTED_NOTE : account.bundled ? BUNDLED_NOTE : undefined;

  // ---------------------------------------------------------------- Enrichment
  // The overview is the same for every account and carries no summary of its own. What a researched
  // account knows beyond its rows is kept with the record it belongs to: the suggested first contact and
  // the reasoning on that person, roles on the people list, open questions in the run's notes on Activity.
  //
  // This is the Activity tab's enrichment list: how the buying group's lookups ended, field by field. Work
  // emails and phones are counted apart, since they are different lookups with different outcomes. Where
  // the company's description came from sits here too, with the run that read it.
  const contacts = contactOutcomes(account);
  const enrichment: [string, string][] = [];
  for (const [name, field] of [['Work emails', contacts.email], ['Phones', contacts.phone]] as const) {
    if (field.total) enrichment.push([`${name} found`, `${field.found} of ${field.total}`]);
    if (field.notLookedUp) enrichment.push([`${name} not looked up`, String(field.notLookedUp)]);
    if (field.missing) enrichment.push([`${name} not found by the provider`, String(field.missing)]);
    if (field.failed) enrichment.push([`${name} lookups that failed`, String(field.failed)]);
  }
  if (id.description) enrichment.push(['Company description', [id.descriptionSource, day(id.describedAt)].filter(Boolean).join(' · ')]);
  // A recheck that did not confirm the company, or a provider that lists another domain for it.
  if (id.status === 'resolved' && id.detail) enrichment.push(['Company check', plainOutcome(id.detail, 'Company lookup', 'in the latest run')]);

  return {
    account: {
      name,
      short: name,
      base: liveBase(account.domain),
      domain: account.domain,
      website: 'https://' + account.domain,
      // Under the name: the provider's short statement of what the company does, or its industry and place.
      description: id.summary ?? line,
      enrichment,
      snapshot,
      timezone: 'UTC',
      mark: markOf(account),
      // No footnote: the header already names the domain and carries the run's status.
      about: `Account research for ${name}, from ${account.domain}.`,
      facts,
      summary: { tools: [] },
      openSeat: null,
      org,
      // What a person's record says under "Reports to" when the account holds no line for them. Reporting
      // lines come only from the tree a provider states, never from a tier, a title or anything a model
      // writes. With a tree saved, each person's own record says where they stand on it instead.
      reportingNote: 'Not known',
      emptyPeople: active ? 'Finding people.' : 'No people found.',
      // Signals and Agentic tools keep their tab and their block on the overview, and say this there in
      // place of rows, on a record no run researched them for. Posts have no tab, no block and no list of
      // their own: what a published person wrote is read on the signal or the tool it supports. This
      // only says whether the account holds any, which is what the count of X profiles on Activity and
      // the People filter for posts on X go by.
      unsupported: { ...(held ? {} : { intent: notCollected, tools: notCollected }), ...(postKeys.length ? {} : { posts: notCollected }) },
      // Researched and empty: reading now, stopped before it recorded anything, or nothing found.
      emptySignals: !held ? undefined : readingSignals ? 'Reading public sources.' : held.status === 'error' && held.detail ? plainOutcome(held.detail, 'Signals research', 'in the latest run') : 'No signals found in public sources.',
      emptyTools: !held ? undefined : readingSignals ? 'Reading public sources.' : 'No agentic tool found in public sources.',
      // Set only when the account holds signals and none of them still stands, so none is the top signal.
      ...(noTopSignal ? { noTopSignal: true } : {}),
      // Who to write to and what about, as the account agent put it together, with the signals it rests on.
      outreach,
      // Set only when the record keeps a suggestion beside it that stands.
      ...(additionalOutreach.length ? { additionalOutreach } : {}),
      emptyOutreach: active ? 'Research is still running.' : 'No recommendation yet.',
      runLog,
      live: {
        domain: account.domain,
        active,
        run: { busy: active, failed: run.status === 'failed', label: run.status === 'completed' ? 'Snapshot ' + snapshot : stalled ? 'Research stopped responding' : (runLabel[run.status] ?? run.status) },
        // On a read-only copy there is no agent to run a refresh, so the button says why instead of acting.
        unavailable,
        version: state.version,
        reading: state.active,
        stateHref: liveBase(account.domain) + '/state',
      },
    },
    people,
    // The buying group is everyone the research published, the recommended first contact leading.
    buyingGroup: group.map((person) => person.key),
    evidence,
    signals: signalRecords,
    toolsUsed: toolRecords,
    workflows: {},
    vendorComparisons: {},
    // The categories head the Agentic tools tab once tools are researched, also the ones nothing was found in.
    agenticCategories: held ? TOOL_CATEGORIES.map((name) => ({ name })) : [],
    posts: postKeys,
    // Set only when a search of X returned a post nothing cites.
    ...(corpus.length ? { corpus } : {}),
    runs,
    // Everyone else on the org chart is found by search too, and opens where the chart shows them.
    search: { scopes: [['org', 'Org chart']], entries: liveSearchIndex(account).filter((entry) => entry.scope === 'org') },
  };
}
