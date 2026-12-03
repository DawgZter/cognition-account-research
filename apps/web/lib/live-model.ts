// Puts an account researched from a domain into the shape the account pages draw (lib/model.ts), so a live
// account and the sample are rendered by the same components. Everything here comes from the saved record.
// What no provider collects stays empty and is named in `unsupported`: nothing is filled in from elsewhere.
import {
  BUNDLED_NOTE,
  HOSTED_NOTE,
  buyingGroup,
  chartScope,
  day,
  departments,
  displayName,
  evidencePair,
  fieldState,
  hosted,
  initials,
  isActive,
  isPeopleList,
  isStalled,
  liveBase,
  liveSearchIndex,
  liveState,
  money,
  orgPhotos,
  photoSrc,
  portraitOf,
  rowTitleGroups,
  runLabel,
  sentenceCase,
  tierLabel,
  tierOf,
  time,
  titleGroups,
  words,
  type Field,
  type LiveAccount,
  type LivePerson,
  type OrgRow,
} from './live.ts';
import type { Dataset, TierBand, TierCard, TierChart } from './model.ts';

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
// How many people a department's overview band shows before it offers the rest.
const PER_BAND = 4;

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
      onChart: Boolean(row),
      rows: [
        role && { label: 'Buying role', value: `${role.label} · ${role.basis === 'evidence' ? 'source cited by the agent' : 'read from the job title'}`, note: role.rationale },
        { label: 'Department', value: placement?.department ?? person.team, unknown: 'Unknown' },
        {
          label: 'Tier',
          value: placement && tierOf(placement) != null ? `${tierLabel(placement)} in the department` : undefined,
          note: placement ? placement.source + (placement.lastUpdated ? ', record updated ' + day(placement.lastUpdated) : '') : undefined,
          unknown: account.orgChart.status === 'available' ? 'Not placed on the org chart' : 'Unknown',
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
  const card = (row: OrgRow): TierCard => {
    const person = row.personKey ? published.get(row.personKey) : undefined;
    return { id: row.id, name: row.name, title: row.title || 'Title not listed', photo: photoSrc(account, portraitOf(person, row)) ?? undefined, tag: tierLabel(row) || undefined, person: person?.key };
  };
  const personCard = (person: LivePerson): TierCard => ({ id: person.key, name: person.name, title: person.title || 'Title not listed', photo: people[person.key].photoSrc, person: person.key });
  const chart = account.orgChart;
  const reading = chart.status === 'pending' || (chart.status === 'not_run' && active);
  const photos = orgPhotos(account);
  const photoNote = `Photos ${photos.found} of ${photos.total}` + (photos.running ? ', finding more' : photos.waiting ? `, ${photos.waiting} not looked up yet` : '');
  const placed = new Set(chart.rows.map((row) => row.personKey).filter(Boolean));
  const unplaced = group.filter((person) => !placed.has(person.key)).map(personCard);
  const groups = departments(account);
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
      groups: group.length ? [{ name: '', count: group.length, bands: titleGroups(group).map((band) => ({ label: band.label, cards: band.people.map(personCard) })) }] : [],
      unplaced: { title: '', cards: [] },
      preview: [],
    };
  else if (listed)
    org = {
      kind: 'tiers',
      available: true,
      blank: '',
      note: `Deepline people index, ${chartScope(account)} · ${day(chart.checkedAt)} · ${photoNote} · A list of who works here, grouped by job title. No departments, tiers or reporting lines.`,
      grouped: false,
      title: 'People at the company',
      meta: 'By job title',
      groups: [{ name: '', count: chart.rows.length, bands: rowTitleGroups(chart.rows).map((band) => ({ label: band.label, cards: band.rows.map(card) })) }],
      unplaced: { title: 'Not in the people list', cards: unplaced },
      preview: [],
    };
  else {
    // The overview's slice: the top of the leading department, then the tiers where the buying group sits.
    const inGroup = (row: OrgRow) => Boolean(row.personKey && published.has(row.personKey));
    const preview: TierChart['preview'] = [];
    groups.forEach((department, index) => {
      const wanted = department.tiers.filter((band, at) => band.tier != null && ((index === 0 && at < 2) || band.rows.some(inGroup)));
      for (const band of wanted.slice(0, 3)) {
        if (preview.length >= 5) return;
        const rows = [...band.rows].sort((a, b) => Number(inGroup(b)) - Number(inGroup(a))).slice(0, PER_BAND);
        preview.push({ label: `${department.name} · Tier ${band.tier}`, cards: rows.map(card), more: band.rows.length > rows.length ? { count: band.rows.length - rows.length, group: department.name } : undefined });
      }
    });
    org = {
      kind: 'tiers',
      available: true,
      blank: '',
      note: `ZoomInfo, ${chartScope(account)} · ${day(chart.checkedAt)} · ${photoNote} · Tiers rank within a department. No reporting lines.`,
      grouped: true,
      title: 'Org chart',
      groups: groups.map((department) => ({
        name: department.name,
        count: department.rows.length,
        bands: department.tiers.map((band): TierBand => ({ label: band.tier == null ? 'No tier' : 'Tier ' + band.tier, cards: band.rows.map(card) })),
      })),
      unplaced: { title: 'Not in the org chart', cards: unplaced },
      preview,
    };
  }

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

  return {
    account: {
      name,
      short: name,
      base: liveBase(account.domain),
      domain: account.domain,
      website: 'https://' + account.domain,
      description: line,
      snapshot,
      timezone: 'UTC',
      mark: markOf(account),
      footnote: `Researched from ${account.domain}` + (account.bundled ? ' · Saved snapshot bundled with the app' : ''),
      about: `Account research for ${name}, from ${account.domain}.`,
      facts,
      summary: { tools: [] },
      openSeat: null,
      org,
      // No provider used here says who reports to whom, and nothing a model writes is accepted as a reporting line.
      reportingNote: 'Not known. No provider used here returns reporting lines.',
      contactLabel: active ? 'Finding contacts' : 'Contact details',
      emptyPeople: active ? 'Finding people.' : 'No people found.',
      unsupported: { intent: notCollected('Intent signals'), tools: notCollected('Agentic tools'), posts: notCollected('Posts') },
      runLog,
      live: {
        domain: account.domain,
        active,
        run: { busy: active, failed: run.status === 'failed', label: run.status === 'completed' ? 'Snapshot ' + snapshot : stalled ? 'Research stopped responding' : (runLabel[run.status] ?? run.status) },
        // On a read-only copy there is no agent to run a refresh, so the button says why instead of acting.
        unavailable: hosted() ? HOSTED_NOTE : account.bundled ? BUNDLED_NOTE : undefined,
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
