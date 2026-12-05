// The competitive reference: the research behind the `cognition-competition` skill, read a part at a time.
//
// The skill is the condensed playbook, and an agent loads it whole. Behind it are three documents that are
// far too long to load: the company-level battlecards, the landscape product by product, and a roster
// with one row for each of some 450 tools. They are kept as they were written, under knowledge/competition,
// and nothing here rewrites them. This module is the one way in to them. It hands back the contents, one
// section, the rows and lines that name a tool, or the roster's rows for a category, so a turn pays for
// the part it asked for and no more.
//
// What it returns is Cognition's own dated research about vendors. Three things hold in code, whatever a
// model makes of it:
//
//   It is dated.  Every answer carries the snapshot of each document it drew on and how many days old
//     that is today. Past thirty days it says the reference is stale, which is the age the documents
//     themselves give a competitor fact.
//
//   A date that has come round is named.  A document written on its snapshot day speaks of days that were
//     still ahead: a shutdown, an end of support, a promotion's last day. When such a day is now behind,
//     the answer lists it, so "shuts down on the 31st" is not repeated after the 31st.
//
//   A caution in the text travels with it.  The documents mark what is unverified, what a vendor measured
//     about itself, and what is the authors' own judgement. An answer says which of those marks the text
//     it returns carries, so a figure does not lose its label on the way out.
//
// What it cannot hold in code is said in every answer's note: nothing here is evidence about an account.
//
// It has no imports, so a test can run it on the real files. The tool files hand it the documents' text
// (agent/tools/competitive_reference.ts and the signals specialist's copy import them with `?raw`).

// ---------------------------------------------------------------- The documents
// Where they live, from the agent app's root, and what each one holds. The ids are what a section's
// address starts with.
export const COMPETITION_DIR = 'knowledge/competition';
export const COMPETITION_DOCS = {
  landscape: {
    file: 'competitive-landscape.md',
    title: 'Competitive landscape',
    holds: 'The company-level battlecards: each direct rival with its price, its edge and where Devin differs, the adjacent and modernization specialists, the independent studies with their caveats, and the objection map.',
  },
  'by-product': {
    file: 'competitive-landscape-by-product.md',
    title: 'Competitive landscape by Devin product',
    holds:
      'Who competes with each Devin product, with dated moves, prices and traction as reported. Also the long tail, the ranked watchlist, public sentiment, how each tool shows up at a company, the landmines, and what was corrected against earlier claims.',
  },
  roster: {
    file: 'competitor-roster.md',
    title: 'Competitor roster',
    holds: 'One row for each tool: its category, the Devin product it overlaps, its status, its traction as reported, a threat level and how the row was checked. Read through `query`, `category` and `threat`.',
  },
} as const;
export type CompetitionDoc = keyof typeof COMPETITION_DOCS;
export const COMPETITION_IDS = Object.keys(COMPETITION_DOCS) as CompetitionDoc[];
export type CompetitionTexts = Record<CompetitionDoc, string>;

// The roster's threat levels, strongest first. The roster writes the last one as a dash: a tool that
// has exited or been absorbed.
export const THREATS = ['H', 'M-H', 'M', 'L-M', 'L', 'exited'] as const;
export type Threat = (typeof THREATS)[number];
const EXITED = '—';

// ---------------------------------------------------------------- Words
const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const fold = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (value: string) => fold(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A name as a whole word: “Amp” is not found in “example”, and “cursor” is found in “cursor[bot]”.
const wordMatcher = (phrase: string) => new RegExp('(?:^|[^a-z0-9])' + escaped(fold(phrase)) + '(?:[^a-z0-9]|$)');

// ---------------------------------------------------------------- Parsing
export type CompetitionSection = { id: string; doc: CompetitionDoc; title: string; depth: 1 | 2 | 3; start: number; end: number };
export type RosterRow = { tool: string; category: string; overlap: string; what: string; status: string; traction: string; threat: Threat; checked: string; link?: string };
type ParsedDoc = { id: CompetitionDoc; snapshot: string; lines: string[]; sections: CompetitionSection[]; owner: number[] };
export type CompetitionLibrary = { docs: Record<CompetitionDoc, ParsedDoc>; rows: RosterRow[] };

const FRONTMATTER = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/;
const snapshotDate = (front: string) => /^\s*snapshot:\s*"?(\d{4}-\d\d-\d\d)/m.exec(front)?.[1];
const TABLE_HEAD = /^\|\s*Tool\s*\|\s*Category\s*\|/i;

// One document as its lines and its sections. A `##` heading opens a section, addressed by its number
// (“## 16a. Long tail” is `by-product/16a`) or by its words when it has none. A `###` heading opens a
// part of the section above it (`landscape/2/factory-droids`). What comes before the first heading is the
// document's own account of its conventions, as `intro`.
function parseDoc(id: CompetitionDoc, source: string, prose: (lines: string[]) => string[] = (lines) => lines, companion?: { file: string; snapshot?: string }): ParsedDoc & { all: string[] } {
  const file = `${COMPETITION_DIR}/${COMPETITION_DOCS[id].file}`;
  const front = FRONTMATTER.exec(source);
  const body = (front ? source.slice(front[0].length) : source).trim();
  // An empty document would leave the tool answering from nothing. Better that the build says so.
  if (!body) throw new Error(`The competitive reference ${file} is empty. Copy the document there as it was written.`);
  const metadata = front?.[1] ?? '';
  const sourceFile = /^snapshot_from:[ \t]*(\S+)[ \t]*\r?$/m.exec(metadata)?.[1];
  const snapshot = snapshotDate(metadata) ?? (companion && sourceFile === companion.file ? companion.snapshot : undefined);
  if (!snapshot) throw new Error(`The competitive reference ${file} carries no snapshot date in its frontmatter, so nothing in it could be dated. Keep the frontmatter it was written with.`);

  const all = body.split(/\r?\n/);
  const lines = prose(all);
  const sections: CompetitionSection[] = [{ id: `${id}/intro`, doc: id, title: 'Introduction and conventions', depth: 1, start: 0, end: lines.length }];
  const taken = new Set([sections[0].id]);
  const address = (wanted: string) => {
    let name = wanted;
    for (let n = 2; taken.has(name); n++) name = `${wanted}-${n}`;
    taken.add(name);
    return name;
  };
  let fenced = false;
  let second: CompetitionSection | undefined;
  let third: CompetitionSection | undefined;
  for (let at = 0; at < lines.length; at++) {
    if (/^\s*(?:```|~~~)/.test(lines[at])) fenced = !fenced;
    const heading = fenced ? null : /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(lines[at]);
    if (!heading) continue;
    if (sections.length === 1) sections[0].end = at;
    const numbered = /^(\d+[a-z]?)\.\s+(.+)$/.exec(heading[2]);
    const title = clean((numbered ? numbered[2] : heading[2]).replace(/\*\*|`/g, ''));
    if (third) third.end = at;
    third = undefined;
    if (heading[1].length === 2) {
      if (second) second.end = at;
      second = { id: address(`${id}/${numbered ? numbered[1] : slug(title) || 'section'}`), doc: id, title, depth: 2, start: at, end: lines.length };
      sections.push(second);
    } else {
      third = { id: address(`${second ? second.id : id}/${slug(title) || 'part'}`), doc: id, title, depth: 3, start: at, end: lines.length };
      sections.push(third);
    }
  }
  // Each line belongs to the deepest section that holds it. A part is listed after the section it is in,
  // so the later one wins.
  const owner = new Array<number>(lines.length).fill(0);
  sections.forEach((section, index) => {
    for (let at = section.start; at < section.end; at++) owner[at] = index;
  });
  return { id, snapshot, lines, sections, owner, all };
}

// The roster's table, one row to a tool. A row that does not have the table's nine cells is not a row.
function parseRows(lines: string[]): RosterRow[] {
  const head = lines.findIndex((line) => TABLE_HEAD.test(line));
  if (head < 0) return [];
  const rows: RosterRow[] = [];
  for (const line of lines.slice(head + 1)) {
    if (!line.trimStart().startsWith('|')) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => clean(cell));
    if (cells.length < 9 || /^:?-{2,}:?$/.test(cells[0]) || !cells[0]) continue;
    const [tool, category, overlap, what, status, traction, level, checked] = cells;
    const threat = level === EXITED ? 'exited' : (THREATS as readonly string[]).includes(level) ? (level as Threat) : undefined;
    if (!threat) continue;
    const link = /\]\((https?:\/\/[^)\s]+)\)/.exec(cells.slice(8).join('|'))?.[1];
    rows.push({ tool, category, overlap, what, status, traction, threat, checked, ...(link ? { link } : {}) });
  }
  return rows;
}

// The three documents, parsed once. A document that is empty, undated or has lost its table stops the
// build, since every later answer would be wrong in the same way.
export function competitionLibrary(texts: CompetitionTexts, playbook = ''): CompetitionLibrary {
  const landscape = parseDoc('landscape', texts.landscape);
  const byProduct = parseDoc('by-product', texts['by-product'], undefined, {
    file: 'cognition-competition/SKILL.md',
    snapshot: snapshotDate(FRONTMATTER.exec(playbook)?.[1] ?? ''),
  });
  // The roster's prose stops where its table starts. The table is read as rows, never as text.
  const roster = parseDoc('roster', texts.roster, (lines) => {
    const head = lines.findIndex((line) => TABLE_HEAD.test(line));
    return head < 0 ? lines : lines.slice(0, head);
  }, { file: COMPETITION_DOCS['by-product'].file, snapshot: byProduct.snapshot });
  const rows = parseRows(roster.all);
  if (!rows.length) throw new Error(`The competitor roster ${COMPETITION_DIR}/${COMPETITION_DOCS.roster.file} holds no table of tools that could be read. Copy the document there as it was written.`);
  for (const doc of [landscape, byProduct]) if (doc.sections.length < 2) throw new Error(`The competitive reference ${COMPETITION_DIR}/${COMPETITION_DOCS[doc.id].file} has no section headings, so no part of it could be asked for.`);
  const kept = ({ all: _all, ...doc }: ParsedDoc & { all: string[] }): ParsedDoc => doc;
  return { docs: { landscape: kept(landscape), 'by-product': kept(byProduct), roster: kept(roster) }, rows };
}

// ---------------------------------------------------------------- Dating
// How long the documents themselves give a competitor fact before it has to be checked again.
export const FRESH_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;
const dayOf = (at: string | number | Date) => new Date(at).toISOString().slice(0, 10);
export type Dated = { document: CompetitionDoc; snapshot: string; ageDays: number };
const dated = (library: CompetitionLibrary, ids: readonly CompetitionDoc[], today: string): Dated[] =>
  ids.map((id) => ({ document: id, snapshot: library.docs[id].snapshot, ageDays: Math.max(0, Math.round((Date.parse(today) - Date.parse(library.docs[id].snapshot)) / DAY_MS)) }));

const RULE =
  'This is Cognition’s own research about vendors and the market, as of its snapshot. It is never evidence about an account: it does not show that any company uses, trials or dropped a tool, and nothing in it is a finding. A threat level, a ranking, a wedge and a “where Devin wins” line are the authors’ judgement, not a sourced fact.';
function age(stamps: Dated[]) {
  const oldest = stamps.reduce((a, b) => (b.ageDays > a.ageDays ? b : a));
  const when = [...new Set(stamps.map((stamp) => stamp.snapshot))].sort().join(' and ');
  return oldest.ageDays > FRESH_DAYS
    ? `Snapshot ${when}, now ${oldest.ageDays} days old. That is past the ${FRESH_DAYS} days this reference gives a competitor fact, so say that it may be out of date, give each claim with its own date, and re-verify it before it is said as what a vendor offers today or goes into a draft.`
    : `Snapshot ${when}, ${oldest.ageDays} days old. Give each claim with its own date. A claim whose own date is more than ${FRESH_DAYS} days back is re-verified before it goes into a draft.`;
}
// The days a text names that were still ahead when it was written and are behind today.
function passedSince(text: string, snapshot: string, today: string) {
  const days = new Set<string>();
  for (const match of text.matchAll(/\b(20\d\d-\d\d-\d\d)\b/g)) if (match[1] > snapshot && match[1] < today) days.add(match[1]);
  return [...days].sort().slice(0, 12);
}
const passedNote = (days: string[]) =>
  days.length ? ` The text speaks of ${days.join(', ')} as still ahead, and ${days.length === 1 ? 'that day has' : 'those days have'} passed since it was written: say what was due then as past, and re-verify it before you rely on it.` : '';

// The marks the documents put on a claim, as sentences. Which of them a returned text carries.
const CAUTIONS: readonly (readonly [RegExp, string])[] = [
  [/UNVERIFIED|\bn\/v\b|re-verify|re-check/i, 'Part of this is marked unverified or to be re-checked: it came from one secondary source or a research run and was not confirmed on a primary page. Do not state it as fact.'],
  [/vendor[- ]run|vendor claim|\(vendor\b|vendor says|competitor-run|cognition-run|[a-z]-reported\b/i, 'Part of this is a vendor’s own figure or test. Attribute it to the vendor (“X says”) and never repeat it as a fact.'],
  [/INFERENCE|our inference|analyst judgement/i, 'Part of this is the authors’ own judgement, marked as inference. It is not a sourced fact.'],
  [/\bx\.com\//i, 'The posts on X were found through a web index and were not read again on X. Re-check a post before you quote it.'],
];
const cautionsIn = (text: string) => CAUTIONS.filter(([mark]) => mark.test(text)).map(([, caution]) => caution);

// ---------------------------------------------------------------- Reading
export type CompetitionQuery = { section?: string; query?: string; category?: string; threat?: readonly Threat[]; offset?: number };
// What one call may return. A section longer than this comes in parts.
export const SECTION_CAP = 16_000;
const ROW_CAP = 30;
const FOUND_ROWS = 10;
const FOUND_SECTIONS = 6;
const FOUND_LINES = 3;
const LINE_CAP = 520;
const HOW_ROWS =
  'The roster cuts its cells short (“…”) and leaves prices out. `checked` says how a row was verified: `hand` against primary pages on the snapshot day, `by-product` where the detail is in the by-product document, `Exa` and `HN/news` where a research sweep or a launch post reported it. Open the link of an `Exa` or `HN/news` row before you repeat it.';

// A section's own text, without the rule the documents draw between two sections.
const sectionText = (doc: ParsedDoc, held: CompetitionSection) => doc.lines.slice(held.start, held.end).join('\n').trim().replace(/\n+-{3,}$/, '');
// A section by its address, forgivingly: “by-product §9”, “9” when only one document has a section 9, or
// the start of a part's name (“landscape/2/factory”).
function findSection(library: CompetitionLibrary, asked: string): { found?: CompetitionSection; near: CompetitionSection[] } {
  const all = COMPETITION_IDS.flatMap((id) => library.docs[id].sections);
  const wanted = fold(asked).replace(/§/g, '/').replace(/\s+/g, '').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
  if (!wanted) return { near: [] };
  const exact = all.find((section) => section.id === wanted);
  if (exact) return { found: exact, near: [] };
  const tail = all.filter((section) => section.id.endsWith('/' + wanted));
  if (tail.length === 1) return { found: tail[0], near: [] };
  const starts = all.filter((section) => section.id.startsWith(wanted));
  if (starts.length === 1) return { found: starts[0], near: [] };
  const named = all.filter((section) => fold(section.title).includes(fold(asked).trim()) || section.id.includes(wanted));
  if (named.length === 1) return { found: named[0], near: [] };
  return { near: [...new Set([...tail, ...starts, ...named])].slice(0, 12) };
}
const listed = (doc: ParsedDoc, held: CompetitionSection) => ({ id: held.id, title: held.title, chars: sectionText(doc, held).length });

function contentsView(library: CompetitionLibrary, today: string) {
  const stamps = dated(library, COMPETITION_IDS, today);
  const count = (key: (row: RosterRow) => string) => {
    const counts = new Map<string, number>();
    for (const row of library.rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
    return counts;
  };
  const threats = count((row) => row.threat);
  return {
    reference: 'competition' as const,
    view: 'contents' as const,
    documents: COMPETITION_IDS.map((id, at) => ({ id, title: COMPETITION_DOCS[id].title, holds: COMPETITION_DOCS[id].holds, snapshot: stamps[at].snapshot, ageDays: stamps[at].ageDays, sections: library.docs[id].sections.map((section) => listed(library.docs[id], section)) })),
    roster: {
      rows: library.rows.length,
      categories: [...count((row) => row.category)].map(([category, rows]) => ({ category, rows })),
      threats: THREATS.map((threat) => ({ threat, rows: threats.get(threat) ?? 0 })),
    },
    note: `${RULE} ${age(stamps)} Ask for one part at a time: \`section\` with an id above, \`query\` with a tool’s or a vendor’s name, or \`category\` and \`threat\` for the roster’s rows. Open the source linked in the passage or roster row to verify a claim.`,
  };
}

function sectionView(library: CompetitionLibrary, asked: string, offset: number, today: string) {
  const { found, near } = findSection(library, asked);
  if (!found)
    return {
      reference: 'competition' as const,
      view: 'no_section' as const,
      asked: clean(asked).slice(0, 80),
      ...(near.length ? { closest: near.map((entry) => ({ id: entry.id, title: entry.title })) } : {}),
      note: near.length ? 'No single section has that address. Ask again with one of the ids in `closest`.' : 'No section has that address. Call with no input for the contents, and ask with an id from it.',
    };
  const doc = library.docs[found.doc];
  const text = sectionText(doc, found);
  const from = Math.min(Math.max(0, Math.trunc(offset) || 0), text.length);
  let part = text.slice(from, from + SECTION_CAP);
  // A part ends on a whole line, so a table row is never cut in two.
  if (from + part.length < text.length && part.lastIndexOf('\n') > 0) part = part.slice(0, part.lastIndexOf('\n'));
  const next = from + part.length;
  const stamps = dated(library, [found.doc], today);
  const passed = passedSince(part, doc.snapshot, today);
  return {
    reference: 'competition' as const,
    view: 'section' as const,
    id: found.id,
    title: found.title,
    document: found.doc,
    snapshot: doc.snapshot,
    ageDays: stamps[0].ageDays,
    chars: text.length,
    from,
    text: part,
    ...(next < text.length ? { more: { offset: next, note: `This is characters ${from} to ${next} of ${text.length}. Ask again with this offset for the rest.` } } : {}),
    cautions: cautionsIn(part),
    ...(passed.length ? { passed } : {}),
    note: `${RULE} ${age(stamps)}${passedNote(passed)}`,
  };
}

// A line cut to what surrounds the words asked for, so a long table row comes back as the cell that matters.
function around(line: string, matcher: RegExp) {
  const text = clean(line);
  if (text.length <= LINE_CAP) return text;
  const at = Math.max(0, fold(text).search(matcher));
  const start = Math.max(0, Math.min(at - 120, text.length - LINE_CAP));
  return (start ? '…' : '') + text.slice(start, start + LINE_CAP) + (start + LINE_CAP < text.length ? '…' : '');
}
const THREAT_ORDER = new Map<string, number>(THREATS.map((threat, at) => [threat, at]));
const served = (row: RosterRow) => ({ ...row, ...(/^(?:exa|hn)/i.test(row.checked) ? { reverify: true as const } : {}) });
const rowText = (row: RosterRow) => [row.tool, row.category, row.overlap, row.what, row.status, row.traction].join(' | ');
// A category by part of its name. The roster cuts long names short, so a name given in full matches the
// row that holds its start. The mark the roster ends a cut name with is dropped, however it is written.
const bare = (value: string) => fold(value).replace(/[.…\s]+$/, '').trim();
function inCategory(row: RosterRow, category: string) {
  const held = bare(row.category);
  const asked = bare(category);
  return asked.length > 1 && (held.includes(asked) || (held.length >= 8 && asked.startsWith(held)));
}

function searchView(library: CompetitionLibrary, input: CompetitionQuery, today: string) {
  const query = clean(input.query).slice(0, 80);
  const whole = wordMatcher(query);
  const words = fold(query).split(/[^a-z0-9.+#-]+/).filter((word) => word.length > 1).map((word) => wordMatcher(word));
  const allWords = (text: string) => words.length > 1 && words.every((word) => word.test(text));
  const prose = COMPETITION_IDS.map((id) => library.docs[id]);
  const scope = library.rows.filter((row) => (!input.category || inCategory(row, input.category)) && (!input.threat?.length || input.threat.includes(row.threat)));

  // The name as written first. Only when nothing holds it are its words looked for apart.
  const run = (matches: (text: string) => boolean) => {
    const rows = scope
      .filter((row) => matches(fold(rowText(row))))
      .map((row) => ({ row, named: matches(fold(row.tool)) }))
      .sort((a, b) => Number(b.named) - Number(a.named) || (THREAT_ORDER.get(a.row.threat) ?? 9) - (THREAT_ORDER.get(b.row.threat) ?? 9));
    const hits = new Map<string, { section: CompetitionSection; doc: ParsedDoc; lines: string[] }>();
    for (const doc of prose)
      doc.lines.forEach((line, at) => {
        if (!line.trim() || !matches(fold(line))) return;
        const held = doc.sections[doc.owner[at]];
        const hit = hits.get(held.id) ?? { section: held, doc, lines: [] };
        hit.lines.push(line);
        hits.set(held.id, hit);
      });
    return { rows, hits: [...hits.values()].sort((a, b) => b.lines.length - a.lines.length) };
  };
  let matched: 'name' | 'all_words' | 'nothing' = 'name';
  let result = run((text) => whole.test(text));
  if (!result.rows.length && !result.hits.length && words.length > 1) {
    matched = 'all_words';
    result = run(allWords);
  }
  if (!result.rows.length && !result.hits.length) matched = 'nothing';

  const cut = matched === 'all_words' ? words[0] : whole;
  const tools = result.rows.slice(0, FOUND_ROWS).map(({ row }) => served(row));
  const passages = result.hits.slice(0, FOUND_SECTIONS).map((hit) => ({ section: hit.section.id, title: hit.section.title, lines: hit.lines.length, shown: hit.lines.slice(0, FOUND_LINES).map((line) => around(line, cut)) }));
  const used = [...new Set<CompetitionDoc>([...(tools.length ? (['roster'] as const) : []), ...result.hits.slice(0, FOUND_SECTIONS).map((hit) => hit.section.doc)])];
  const stamps = dated(library, used.length ? used : COMPETITION_IDS, today);
  const text = [...tools.map(rowText), ...passages.flatMap((passage) => passage.shown)].join('\n');
  const passed = passedSince(text, stamps.map((stamp) => stamp.snapshot).sort()[0], today);
  const filtered = input.category || input.threat?.length ? ' The roster’s rows were held to the category and threat you gave. The documents’ lines were not.' : '';
  const base = { reference: 'competition' as const, view: 'search' as const, query, matched, snapshots: stamps };
  if (matched === 'nothing')
    return {
      ...base,
      tools: [],
      passages: [],
      note: `Nothing in the reference names “${query}”.${filtered} That says only that the research did not cover it on its snapshot day. It does not show that the tool is no competitor, and the roster lists its own gaps (\`roster/intro\`). Say that the reference does not hold it. ${age(stamps)}`,
    };
  return {
    ...base,
    tools,
    ...(result.rows.length > tools.length ? { moreTools: result.rows.length - tools.length } : {}),
    passages,
    ...(result.hits.length > passages.length ? { moreSections: result.hits.slice(FOUND_SECTIONS, FOUND_SECTIONS + 12).map((hit) => hit.section.id) } : {}),
    cautions: cautionsIn(text),
    ...(passed.length ? { passed } : {}),
    note: `${RULE} ${age(stamps)}${passedNote(passed)}${filtered} Each passage shows the first lines that name it. Ask for the \`section\` by its id for the whole of it, with its sources.${tools.length ? ' ' + HOW_ROWS : ''}${matched === 'all_words' ? ' Nothing holds those words together as a name, so these are the lines and rows that hold each of them.' : ''}`,
  };
}

function rosterView(library: CompetitionLibrary, input: CompetitionQuery, today: string) {
  const stamps = dated(library, ['roster'], today);
  const rows = library.rows.filter((row) => (!input.category || inCategory(row, input.category)) && (!input.threat?.length || input.threat.includes(row.threat)));
  const from = Math.min(Math.max(0, Math.trunc(input.offset ?? 0) || 0), rows.length);
  const shown = rows.slice(from, from + ROW_CAP);
  const asked = { ...(input.category ? { category: clean(input.category).slice(0, 60) } : {}), ...(input.threat?.length ? { threat: [...input.threat] } : {}) };
  const base = { reference: 'competition' as const, view: 'roster' as const, ...asked, snapshots: stamps, total: rows.length, from };
  if (!rows.length)
    return {
      ...base,
      tools: [],
      categories: [...new Set(library.rows.map((row) => row.category))],
      note: `No row of the roster has that category and threat level. The roster’s own categories are listed: a part of a name is enough, such as “review” or “pentest”. ${age(stamps)}`,
    };
  const text = shown.map(rowText).join('\n');
  const passed = passedSince(text, stamps[0].snapshot, today);
  return {
    ...base,
    tools: shown.map(served),
    ...(from + shown.length < rows.length ? { more: { offset: from + shown.length, note: `These are rows ${from + 1} to ${from + shown.length} of ${rows.length}. Ask again with this offset for the next.` } } : {}),
    cautions: cautionsIn(text),
    ...(passed.length ? { passed } : {}),
    note: `${RULE} ${age(stamps)}${passedNote(passed)} ${HOW_ROWS}`,
  };
}

// The one operation. With nothing asked it is the contents. `section` returns one section's own text,
// `query` the rows and lines that name something, and `category` or `threat` the roster's rows. `today`
// is the day the age is counted to: left out everywhere but in tests, where it stands in for the calendar.
export function readCompetition(library: CompetitionLibrary, input: CompetitionQuery = {}, today: string | number | Date = Date.now()) {
  const day = dayOf(today);
  if (clean(input.section)) return sectionView(library, input.section as string, input.offset ?? 0, day);
  if (clean(input.query).length > 1) return searchView(library, input, day);
  if (clean(input.category) || input.threat?.length) return rosterView(library, input, day);
  return contentsView(library, day);
}
