// Puts an account researched from a domain into the shape the account pages draw (lib/model.ts), so a live
// account and the sample are rendered by the same components. Everything here comes from the saved record.
// What no provider collects stays empty and is named in `unsupported`: nothing is filled in from elsewhere.
import {
  BUNDLED_NOTE,
  HOSTED_NOTE,
  buyingGroup,
  chartScope,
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
  money,
  orgPhotos,
  photoSrc,
  portraitOf,
  reportingTree,
  rowTitleGroups,
  runLabel,
  seniorityRank,
  sentenceCase,
  standingOf,
  tierLabel,
  tierOf,
  time,
  titleGroups,
  treeSource,
  words,
  type Field,
  type LiveAccount,
  type LivePerson,
  type OrgRow,
  type OrgTreeNode,
} from './live.ts';
import type { Dataset, ReportingTree, TierBand, TierCard, TierChart, TierGroup, TreeCard } from './model.ts';

// The Logo Link service needs a public client id. Without one the account shows its monogram.
export function markOf(account: LiveAccount): { logo: string } | { letter: string } {
  const client = process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
  if (client) return { logo: `https://logos.context.dev/?${new URLSearchParams({ publicClientId: client, domain: account.domain, type: 'icon', theme: 'light' })}` };
  return { letter: initials(displayName(account)).slice(0, 1) };
}

const fieldWords: Record<string, string> = { pending: 'Pending lookup', missing: 'Not found', skipped: 'Not looked up', error: 'Lookup failed' };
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

export function fromLive(account: LiveAccount): Dataset {
  const id = account.identity;
  const name = displayName(account);
  const active = isActive(account);
  const stalled = isStalled(account);
  const run = account.run;
  const group = buyingGroup(account);
  const published = new Map(group.map((person) => [person.key, person]));
  const rowOf = new Map(account.orgChart.rows.filter((row) => row.personKey).map((row) => [row.personKey!, row]));
  const listed = isPeopleList(account);
  // The reporting tree a provider states, when one is saved, and the position on it of each published
  // person the agent joined to one by name. Nobody else has a reporting line, and none is worked out here.
  const shape = reportingTree(account);
  const lineSource = shape?.tree.source ?? '';
  const positionOf = new Map<string, OrgTreeNode>();
  if (shape) for (const node of shape.byId.values()) if (node.personKey && published.has(node.personKey) && !positionOf.has(node.personKey)) positionOf.set(node.personKey, node);
  const positionName = (node: OrgTreeNode) => node.name ?? (node.title ? `${node.title} (nobody named)` : 'A position with nobody named');

  // ---------------------------------------------------------------- People
  const fieldText = (field: Field) => {
    const state = fieldState(account, field);
    return state === 'found' && field.value ? field.value : (fieldWords[state] ?? 'Not found');
  };
  // How a value was found, or what the lookup said. A reason that only repeats the state adds nothing under it.
  const fieldNote = (field: Field) => {
    const state = fieldState(account, field);
    const reason = field.detail && !field.detail.toLowerCase().startsWith((fieldWords[state] ?? '').toLowerCase() || '\u0000') ? field.detail : undefined;
    const parts = state === 'found' ? [field.validated ? undefined : 'Not validated', field.source, field.lineType, field.detail] : state === 'pending' ? [] : [field.source, reason];
    return { verified: state === 'found' && Boolean(field.validated), note: words(parts.filter(Boolean).join(' · ')) || undefined };
  };
  // Only ZoomInfo places a person in a department and tier. A row from a people list places no one.
  const placementOf = (person: LivePerson, row?: OrgRow) =>
    person.org ?? (row && !listed ? { department: row.department, tier: row.tier, subTier: row.subTier, lastUpdated: row.lastUpdated, source: 'ZoomInfo org chart' } : undefined);
  const lines = (list: string[]) => list.map((line) => evidencePair(line) ?? [null, line]);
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
      role: role?.label ?? '',
      // A role read from a title stays grey. A role the agent cites a source for gets the dark pill.
      roleTone: role?.basis === 'evidence' ? 'dark' : '',
      short: person.relevance ?? '',
      context: person.relevance ?? '',
      photoSrc: photoSrc(account, photo) ?? undefined,
      email: fieldText(person.email),
      phone: fieldText(person.phone),
      contact: { email: fieldNote(person.email), phone: fieldNote(person.phone) },
      // No source is saved as a snapshot here, so a profile is the live page it names.
      profiles: [],
      links: person.linkedinUrl ? [{ kind: 'linkedin', label: 'LinkedIn', url: person.linkedinUrl }] : [],
      evidence: [],
      // On the chart: the department the Org chart tab opens for them.
      department: row ? placement?.department || undefined : undefined,
      onChart: Boolean(row) || Boolean(position),
      // Who this person reports to, when the provider's chart says: the manager's name and title as the
      // chart gives them, and their own record when they are in the buying group too. Where the chart
      // says nothing for this person, the note says which kind of nothing.
      reportsTo: manager ? { name: positionName(manager), title: manager.name ? manager.title || undefined : undefined, person: manager.personKey && published.has(manager.personKey) ? manager.personKey : undefined, source: treeSource(shape!.tree) } : undefined,
      reportingNote: !shape
        ? undefined
        : !position
          ? `Not stated. ${lineSource}’s chart lists no position under this exact name.`
          : manager
            ? undefined
            : position.managerId
              ? `Not shown. ${lineSource} gives this position a manager it did not return with the chart.`
              : `${lineSource}’s chart states no manager for this position.`,
      rows: [
        // Why this person was suggested as the first contact, in the words of whoever suggested them. It is
        // kept here, with the person, and the overview only names them.
        account.recommendation?.person === person.key && {
          label: 'First contact',
          value: account.recommendation.basis === 'scripted' ? 'Suggested by the scripted pass' : 'Suggested by the agent',
          note: account.recommendation.rationale,
        },
        role && { label: 'Buying role', value: `${role.label} · ${role.basis === 'evidence' ? 'source cited by the agent' : 'read from the job title'}`, note: role.rationale },
        // Both sources, when both speak: what the role search returned, then what the index lists.
        // A position the index types as contract or freelance says so, with the type as the index gives it.
        employment &&
          (isContract(account, row!)
            ? { label: 'Employment', value: 'Contract or freelance, not on the staff', note: `The people index gives this position the employment type “${employment.employmentType}”. ${employment.detail}` }
            : { label: 'Employment', value: standingWords[standingOf(account, row!)], note: [standingOf(account, row!) === 'corroborated' ? person.evidence.company[0] : '', employment.detail].filter(Boolean).join(' ') }),
        // A people list places no one in a department. It gives the function and seniority of the position instead, when the index states them.
        listed
          ? { label: 'Function', value: [employment?.function, employment?.seniority].filter(Boolean).join(' · ') || person.team, unknown: 'Not stated by the index' }
          : { label: 'Department', value: placement?.department ?? person.team, unknown: 'Unknown' },
        !listed && {
          label: 'Tier',
          value: placement && tierOf(placement) != null ? `${tierLabel(placement)} in the department` : undefined,
          note: placement ? placement.source + (placement.lastUpdated ? ', record updated ' + day(placement.lastUpdated) : '') : undefined,
          unknown: account.orgChart.status === 'available' ? 'Not placed on the org chart' : 'Unknown',
        },
        // The positions the provider's chart puts under this person, named as the chart names them.
        reports.length > 0 && {
          label: 'Direct reports',
          value: `${plural(reports.length, 'position')} on ${lineSource}’s chart`,
          note: reports.slice(0, 6).map(positionName).join(', ') + (reports.length > 6 ? ` and ${reports.length - 6} more` : ''),
        },
        person.location && { label: 'Location', value: person.location },
        person.needsReview && { label: 'Match', value: 'Needs review', tone: 'amber' },
      ].filter(Boolean),
      sections: [
        { title: 'Role evidence', lines: lines(person.evidence.role) },
        { title: 'Current employment', lines: lines([...person.evidence.company, ...person.evidence.identity]) },
      ].filter((part) => part.lines.length),
      note: `${person.source} · ${day(person.observedAt)}` + (photo?.status === 'found' && photo.source ? ' · Photo: ' + photo.source : ''),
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
  const photos = orgPhotos(account);
  const photoNote = `Photos ${photos.found} of ${photos.total}` + (photos.running ? ', finding more' : photos.waiting ? `, ${photos.waiting} not looked up yet` : '');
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
    const joined = [...shape.byId.values()].filter((node) => node.rowId || node.personKey).length;
    const unlinked = [...shape.byId.values()].filter((node) => node.managerId && !shape.managerOf(node.id)).length;
    const source = treeSource(shape.tree);
    tree = {
      source,
      note:
        [
          `Reporting lines from ${source}`,
          plural(count, 'position'),
          `${joined} matched by whole name to people on this account`,
          unlinked ? `${plural(unlinked, 'position')} with a manager ${lineSource} did not return` : '',
          // A refresh that could not read the chart again says so, with the date of the one shown.
          shape.tree.origin !== 'file' && shape.tree.detail ? shape.tree.detail : '',
        ]
          .filter(Boolean)
          .join(' · ') + ' · No line is inferred.',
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
  // What each kind of roster says about reporting lines: that it has none, or whose the ones above it are.
  const lineNote = tree ? `Reporting lines are ${lineSource}’s, drawn above for the positions its chart names.` : '';
  let org: TierChart;
  if (chart.status !== 'available')
    org = {
      kind: 'tiers',
      available: false,
      blank: reading ? 'Reading the people at the company.' : chart.detail || 'No department or tier data for this account.',
      grouped: false,
      // With no chart, the buying group can only be grouped by what the titles say.
      title: 'Buying group',
      meta: 'By job title',
      groups: group.length ? [{ name: '', count: group.length, bands: byTitle(group) }] : [],
      unplaced: { title: '', cards: [] },
      preview: previewOf(byTitle(group), ''),
      previewMeta: group.length ? 'The buying group by job title. No org chart has been read.' : undefined,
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
    if (staff.length) listGroups.push({ name: 'Staff', count: staff.length, bands: staffBands.bands, meta: 'A role search and the people index both place them here · ' + (staffBands.stated ? 'by function, most senior first' : 'by job title') });
    if (indexOnly.length) listGroups.push({ name: 'Listed by the index', count: indexOnly.length, bands: indexBands.bands, meta: 'One provider lists a main position here. No second lookup confirms it' });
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
        meta: 'A position here that is not a staff role, per the people index: investor, board member, adviser, or a contract engagement',
      });
    if (unconfirmed.length) listGroups.push({ name: 'Unconfirmed matches', count: unconfirmed.length, bands: [{ label: 'Index match only', cards: unconfirmed.map((row) => card(row, 'Unconfirmed')) }], meta: 'Matched by the index. No position confirms they work here' });
    const total = chart.totalReported && chart.totalReported > chart.rows.length ? `${chart.rows.length} of ${chart.totalReported} index matches` : plural(chart.rows.length, 'index match', 'index matches') + (chart.truncated ? ', and the index may hold more' : '');
    const counts = [staff.length && `${staff.length} corroborated staff`, indexOnly.length && `${indexOnly.length} listed by the index only`, affiliated.length && plural(affiliated.length, 'other affiliation'), unconfirmed.length && `${unconfirmed.length} unconfirmed`].filter(Boolean).join(', ');
    // More matches than the company has employees is itself a sign that not every match works there.
    const over = id.headcount && chart.rows.length > id.headcount ? ` · The company lookup reports ${plural(id.headcount, 'employee')}, fewer than the index matched` : '';
    const stated = chart.rows.some((row) => employment.get(row.id)!.function);
    // With nobody corroborated, the preview is the buying group by title: people the research published.
    const linked = group.filter((person) => placed.has(person.key));
    org = {
      kind: 'tiers',
      available: true,
      blank: '',
      note: `Deepline people index, ${total} · ${counts} · ${day(chart.checkedAt)} · ${photoNote}${over} · ${stated ? 'Function and seniority are the index’s reading of each position.' : 'Grouped by job title.'} ${tree ? 'No departments or tiers. ' + lineNote : 'No departments, tiers or reporting lines.'}`,
      grouped: true,
      title: 'People at the company',
      groups: listGroups,
      unplaced: { title: 'Not in the people list', cards: unplaced },
      preview: staff.length ? previewOf(staffBands.bands, 'Staff') : previewOf(byTitle(linked.length ? linked : group), ''),
      previewMeta: staff.length ? `${staff.length} corroborated staff ${staffBands.stated ? 'by function' : 'by job title'}. No reporting lines.` : group.length ? 'The buying group by job title. No one on the people list is corroborated yet.' : undefined,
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
      note: `ZoomInfo, ${chartScope(account)} · ${day(chart.checkedAt)} · ${photoNote} · Tiers rank within a department. ${tree ? 'They are not reporting lines. ' + lineNote : 'No reporting lines.'}`,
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
  runs[run.id] = {
    name: runName(run.kind),
    date: day(run.startedAt),
    time: clock(run.startedAt),
    finished: run.finishedAt ? `${day(run.finishedAt)}, ${clock(run.finishedAt)}` : undefined,
    summary: run.status === 'failed' ? run.error || 'The run ended without a result.' : run.summary || (active ? 'Findings appear as they are saved.' : ''),
    sub: researcher(run),
    type: researcher(run),
    // A read-only copy saved mid-run has nothing running, so its open run reads as unfinished.
    status: stalled ? { label: 'Stopped responding', dot: 'hollow' } : unfinished(run.status) && !active ? notFinished : (runStatus[run.status] ?? notFinished),
    outputs: publishedIn(run.startedAt),
    evidence: [],
    steps: run.steps.map((step) => step.label + (step.status === 'running' ? '' : step.detail ? ': ' + words(step.detail) : '')),
  };
  for (const entry of earlier)
    runs[entry.id] = {
      name: runName(entry.kind),
      date: day(entry.startedAt),
      time: clock(entry.startedAt),
      finished: entry.finishedAt ? `${day(entry.finishedAt)}, ${clock(entry.finishedAt)}` : undefined,
      summary: entry.error || '',
      sub: researcher(entry),
      type: researcher(entry),
      status: unfinished(entry.status) ? notFinished : (runStatus[entry.status] ?? notFinished),
      outputs: entry.finishedAt ? publishedIn(entry.startedAt, entry.finishedAt) : [],
      evidence: [],
      // Only the latest run's lookups are kept on the record.
      steps: [],
    };
  const first = account.recommendation && published.get(account.recommendation.person);
  const searches = account.searches.filter((search) => search.at >= run.startedAt);
  const named = (key: string) => (published.has(key) ? { key, name: published.get(key)!.name } : account.people[key] ? { name: account.people[key].name } : null);
  const notice =
    run.status === 'failed'
      ? { warn: true, title: 'Research failed.', text: run.error || 'The run ended without a result.' }
      : run.status === 'cancelled'
        ? { warn: false, title: 'Research stopped early.', text: 'Refresh to run it again.' }
        : id.status === 'unresolved' || id.status === 'error'
          ? { warn: true, title: id.status === 'unresolved' ? 'No company matched this domain.' : 'The company lookup failed.', text: id.detail ?? '' }
          : run.mode === 'scripted'
            ? { warn: false, title: 'Scripted pass.', text: 'No model is configured, so roles are read from job titles.' }
            : null;
  const runLog = {
    notice,
    lookups: run.steps.map((step) => ({
      key: step.at + step.label,
      label: step.label,
      status: step.status,
      source: step.source,
      result: step.status === 'running' ? 'In progress' : sentenceCase(words(step.detail) || (step.status === 'done' ? 'Done' : step.status)),
      at: step.at,
      clock: clock(step.at),
    })),
    lookupsBlank: active ? 'Starting the first lookup.' : 'No lookups ran.',
    searches: searches.map((search) => ({
      key: search.at + search.question,
      question: search.question,
      roles: search.roles.join(' · '),
      result: search.error ? 'Failed: ' + search.error : search.found ? `${search.found} matched, ${search.newPeople} new` : 'No current match' + (search.missReason ? ` (${words(search.missReason)})` : ''),
    })),
    notes:
      first || account.coverage.length || account.gaps.length || account.stopReason
        ? {
            by: account.recommendation ? (account.recommendation.basis === 'scripted' ? 'Written by the scripted pass' : 'Written by the agent') : undefined,
            first: first ? { key: first.key, name: first.name, rationale: account.recommendation!.rationale } : null,
            coverage: account.coverage.map((entry) => ({ role: entry.role, label: coverageLabel[entry.status] ?? entry.status, tone: entry.status === 'limited' ? 'amber' : '', people: entry.people.map(named).filter(Boolean), note: entry.note })),
            gaps: account.gaps.map((gap) => ({ question: gap.question, reason: gap.reason })),
            stop: account.stopReason,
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
  const notCollected = (what: string) => `${what} are not collected for accounts researched from a domain yet.`;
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
  if (id.status === 'resolved' && id.detail) enrichment.push(['Company check', id.detail]);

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
      footnote: `Researched from ${account.domain}` + (account.bundled ? ' · Saved snapshot bundled with the app' : ''),
      about: `Account research for ${name}, from ${account.domain}.`,
      facts,
      summary: { tools: [] },
      openSeat: null,
      org,
      // What a person's record says under "Reports to" when the account holds no line for them. Reporting
      // lines come only from the tree a provider states, never from a tier, a title or anything a model
      // writes. With a tree saved, each person's own record says where they stand on it instead.
      reportingNote: account.orgTree ? 'Not known. No reporting tree is saved for this account.' : 'Not known. No provider used here returns reporting lines.',
      contactLabel: active ? 'Finding contacts' : 'Contact details',
      emptyPeople: active ? 'Finding people.' : 'No people found.',
      // Each of these keeps its tab and its block on the overview, and says this there in place of rows.
      unsupported: { intent: notCollected('Intent signals'), tools: notCollected('Agentic tools'), posts: notCollected('Posts') },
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
    evidence: {},
    signals: {},
    toolsUsed: {},
    workflows: {},
    vendorComparisons: {},
    agenticCategories: [],
    posts: [],
    runs,
    // Everyone else on the org chart is found by search too, and opens where the chart shows them.
    search: { scopes: [['org', 'Org chart']], entries: liveSearchIndex(account).filter((entry) => entry.scope === 'org') },
  };
}
