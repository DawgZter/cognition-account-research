// The competitive reference, against stand-in documents and against the three real ones. Nothing here
// reaches the web or a model: a document is text, and the library is a pure reading of it. These tests
// hold what the reference promises the agents that read it: a call returns one part and never the whole,
// every answer is dated and says when it has gone stale, a day the text treats as ahead is named once it
// has passed, a caution in the text travels with it, and nothing in it is offered as evidence about an
// account. The last tests hold the wiring: which agents have the tool, and what they are told about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const agentDir = join(root, 'agent');
const read = (...path) => readFileSync(join(root, ...path), 'utf8');

const { COMPETITION_DIR, COMPETITION_DOCS, COMPETITION_IDS, FRESH_DAYS, SECTION_CAP, THREATS, competitionLibrary, readCompetition } = await import('../lib/competition.ts');
const { competitionTools } = await import('../lib/competition-tools.ts');

// ---------------------------------------------------------------- Stand-in documents
const doc = (...lines) => lines.join('\n') + '\n';
const LANDSCAPE = doc(
  '---',
  'title: Landscape',
  'snapshot: 2026-12-08 (facts corrected 2026-12-09)',
  '---',
  '',
  '# Competitive landscape',
  '',
  '> A note before the first heading.',
  '',
  '## 0. How to use this',
  '- Never trash a competitor.',
  '',
  '## 2. Battlecards',
  '',
  '### Acme Agent (Acme Corp)',
  '- **Price:** Teams plan; a vendor-run benchmark says 70%.',
  '- Acme Agent shuts down its free tier 2026-12-31.',
  '',
  '### Bolt & Co',
  '- Bolt is an example. UNVERIFIED claim about Amp.',
  '',
  '## 5. Independent evidence',
  '| Study | Finding |',
  '|---|---|',
  '| Example et al. | Amp scored well ([X](https://x.com/someone/status/1)) |',
);
const BY_PRODUCT = doc(
  '---',
  'title: By product',
  'snapshot: 2026-12-09 (research cutoff 2026-12-08 UTC)',
  '---',
  '',
  '# By product',
  '',
  'Conventions: every figure has a date.',
  '',
  '---',
  '',
  '## 9. Devin Oncall (GA 2026-10-15)',
  '',
  '| Competitor | Move |',
  '|---|---|',
  '| **Pager Pal** | Primary on-call GA 2026-11-18 |',
  '',
  'This ranking is an analyst judgement (INFERENCE).',
  '',
  '---',
  '',
  '## 16a. Long tail (added 2026-12-09)',
  '',
  '- Acme Agent support ends 2027-01-30. Extended support ends 2027-04-30.',
  '',
  '```',
  '## not a heading',
  '```',
);
const ROSTER = doc(
  '---',
  'title: Roster',
  'snapshot: 2026-12-09 (research cutoff 2026-12-08 UTC)',
  '---',
  '',
  '# Competitor roster',
  '',
  '- **Src:** hand = checked. Open the link before quoting Exa rows.',
  '',
  '| Tool | Category | Devin overlap | What | Status / latest | Funding / traction | Threat | Src | Links |',
  '|---|---|---|---|---|---|---|---|---|',
  '| Acme Agent | Async cloud agent | Cloud agent, Bots | Agent swarms for teams | Active; 2026-12-04 release | $5M seed (vendor) | M-H | hand | [link](https://acme.example) |',
  '| Amp | Async cloud agent | Cloud agent | Terminal agent | Active | n/v | M | Exa | [link](https://amp.example/) |',
  '| Pager Pal | AI SRE / incident age… | Oncall | Investigates alerts | Active | Series B | H | hand | [link](https://pagerpal.example/news) |',
  '| Sample Review | Code review | Review | Reviews pull requests, for example | Active | unknown | L | HN/news | — |',
  '| Old Tool | Code review | Review | Shut down | Service ended 2026-10-05 | unknown | — | Exa | [link](https://old.example) |',
  '| Broken row | Code review | Review |',
);
const texts = { landscape: LANDSCAPE, 'by-product': BY_PRODUCT, roster: ROSTER };
const library = competitionLibrary(texts);
const SOON = '2026-12-10';

test('the documents are read as sections and rows, and the contents list them without their text', () => {
  assert.deepEqual(
    library.rows.map((row) => [row.tool, row.threat, row.checked, row.link]),
    [
      ['Acme Agent', 'M-H', 'hand', 'https://acme.example'],
      ['Amp', 'M', 'Exa', 'https://amp.example/'],
      ['Pager Pal', 'H', 'hand', 'https://pagerpal.example/news'],
      ['Sample Review', 'L', 'HN/news', undefined],
      // The roster writes a tool that has gone as a dash. A row without the table's nine cells is no row.
      ['Old Tool', 'exited', 'Exa', 'https://old.example'],
    ],
  );

  const contents = readCompetition(library, {}, SOON);
  assert.equal(contents.view, 'contents');
  assert.deepEqual(contents.documents.map((entry) => [entry.id, entry.snapshot, entry.ageDays]), [['landscape', '2026-12-08', 2], ['by-product', '2026-12-09', 1], ['roster', '2026-12-09', 1]]);
  // A numbered heading is addressed by its number, a part by its words, and what precedes the first
  // heading is the document's own account of itself. A heading inside a code block opens nothing.
  assert.deepEqual(contents.documents.map((entry) => entry.sections.map((section) => section.id)), [
    ['landscape/intro', 'landscape/0', 'landscape/2', 'landscape/2/acme-agent-acme-corp', 'landscape/2/bolt-co', 'landscape/5'],
    ['by-product/intro', 'by-product/9', 'by-product/16a'],
    ['roster/intro'],
  ]);
  assert.equal(contents.documents[0].sections[3].title, 'Acme Agent (Acme Corp)');
  assert.deepEqual(contents.roster, {
    rows: 5,
    categories: [{ category: 'Async cloud agent', rows: 2 }, { category: 'AI SRE / incident age…', rows: 1 }, { category: 'Code review', rows: 2 }],
    threats: [{ threat: 'H', rows: 1 }, { threat: 'M-H', rows: 1 }, { threat: 'M', rows: 1 }, { threat: 'L-M', rows: 0 }, { threat: 'L', rows: 1 }, { threat: 'exited', rows: 1 }],
  });
  // The contents hold names and sizes, and none of the documents' own lines.
  const said = JSON.stringify(contents);
  for (const line of ['Never trash a competitor', 'Pager Pal', 'Agent swarms']) assert.ok(!said.includes(line), line);
  assert.match(contents.note, /It is never evidence about an account/);
  assert.match(contents.note, /Snapshot 2026-12-08 and 2026-12-09, 2 days old\./);
  assert.match(contents.note, /source linked in the passage or roster row/);
  // The roster's table is read as rows and is never part of its text.
  const intro = readCompetition(library, { section: 'roster/intro' }, SOON);
  assert.ok(intro.text.includes('Open the link before quoting Exa rows') && !intro.text.includes('| Tool |') && !intro.text.includes('Acme'));
});

test('a section comes back as its own text, dated, with the cautions it carries and the days that have passed', () => {
  const part = readCompetition(library, { section: 'landscape/2/acme' }, SOON);
  assert.deepEqual([part.view, part.id, part.title, part.document, part.snapshot, part.ageDays, part.from], ['section', 'landscape/2/acme-agent-acme-corp', 'Acme Agent (Acme Corp)', 'landscape', '2026-12-08', 2, 0]);
  assert.ok(part.text.startsWith('### Acme Agent (Acme Corp)') && part.text.includes('vendor-run') && !part.text.includes('Bolt'));
  assert.equal(part.chars, part.text.length);
  // A vendor's own figure keeps its label on the way out.
  assert.equal(part.cautions.length, 1);
  assert.match(part.cautions[0], /a vendor’s own figure or test\. Attribute it to the vendor/);
  // The 31st is still ahead, so nothing has passed and the reference is not stale.
  assert.deepEqual([part.passed, part.more], [undefined, undefined]);
  assert.match(part.note, /2 days old\. Give each claim with its own date/);
  assert.doesNotMatch(part.note, /past the 30 days/);

  // Read again once the 31st is behind and the snapshot is older than a competitor fact is good for.
  const later = readCompetition(library, { section: 'landscape/2/acme' }, '2027-02-01');
  assert.deepEqual([later.ageDays, later.passed], [55, ['2026-12-31']]);
  assert.equal(FRESH_DAYS, 30);
  assert.match(later.note, /now 55 days old\. That is past the 30 days this reference gives a competitor fact, so say that it may be out of date/);
  assert.match(later.note, /The text speaks of 2026-12-31 as still ahead, and that day has passed since it was written: say what was due then as past/);
  // Only a day that was ahead on the snapshot and is behind today is named: not one still to come, and
  // not one the text already wrote of as past.
  const tail = readCompetition(library, { section: 'by-product/16a' }, '2027-02-15');
  assert.deepEqual(tail.passed, ['2027-01-30']);

  // A section holds its parts. The rule the documents draw between two sections is not its text.
  const cards = readCompetition(library, { section: 'landscape/2' }, SOON);
  assert.ok(cards.text.includes('Acme Agent') && cards.text.includes('Bolt & Co') && !cards.text.includes('Independent evidence'));
  assert.deepEqual(cards.cautions.length, 2);
  const oncall = readCompetition(library, { section: 'by-product/9' }, SOON);
  assert.ok(oncall.text.endsWith('(INFERENCE).'));
  assert.match(oncall.cautions.join(' '), /the authors’ own judgement, marked as inference/);

  // An address is taken as a person would write it, as long as it names one section.
  for (const [asked, id] of [['by-product §9', 'by-product/9'], ['§16a', 'by-product/16a'], ['oncall', 'by-product/9'], ['Landscape/5', 'landscape/5']]) assert.equal(readCompetition(library, { section: asked }, SOON).id, id, asked);
  const several = readCompetition(library, { section: 'intro' }, SOON);
  assert.deepEqual([several.view, several.closest.map((entry) => entry.id)], ['no_section', ['landscape/intro', 'by-product/intro', 'roster/intro']]);
  const none = readCompetition(library, { section: 'nope/404' }, SOON);
  assert.deepEqual([none.view, none.closest, /Call with no input for the contents/.test(none.note)], ['no_section', undefined, true]);
});

test('a long section comes in parts that end on a whole line, and the parts make the section', () => {
  const rows = Array.from({ length: 380 }, (_, at) => `- row ${at} ` + 'x'.repeat(60));
  const long = competitionLibrary({ ...texts, 'by-product': doc('---', 'snapshot: 2026-12-09', '---', '# Long', '', '## 1. A long section', ...rows) });
  const first = readCompetition(long, { section: 'by-product/1' }, SOON);
  assert.ok(first.chars > SECTION_CAP && first.text.length <= SECTION_CAP && first.text.endsWith('x'.repeat(60)));
  assert.equal(first.more.offset, first.text.length);
  const second = readCompetition(long, { section: 'by-product/1', offset: first.more.offset }, SOON);
  assert.deepEqual([second.from, second.more], [first.text.length, undefined]);
  assert.equal(first.text + second.text, ['## 1. A long section', ...rows].join('\n'));
});

test('a name is found as a name, in the roster and in the documents, and nothing found is said as that', () => {
  // “Amp” is a tool. It is not found inside “example” or “Sample”.
  const amp = readCompetition(library, { query: 'Amp' }, SOON);
  assert.deepEqual([amp.view, amp.matched, amp.tools.map((row) => row.tool)], ['search', 'name', ['Amp']]);
  // A row a research sweep reported is marked: its link is opened before the row is repeated.
  assert.equal(amp.tools[0].reverify, true);
  assert.deepEqual(amp.passages.map((passage) => [passage.section, passage.lines]), [['landscape/2/bolt-co', 1], ['landscape/5', 1]]);
  assert.deepEqual(amp.snapshots.map((stamp) => stamp.document), ['roster', 'landscape']);
  // What is unverified and what was only found through a web index is said with the lines that hold it.
  assert.equal(amp.cautions.length, 2);
  assert.match(amp.cautions.join(' '), /marked unverified.*The posts on X were found through a web index/);
  assert.match(amp.note, /Open the link of an `Exa` or `HN\/news` row before you repeat it/);

  // The tool named comes first, then the sections that name it most.
  const acme = readCompetition(library, { query: 'acme agent' }, '2027-02-15');
  assert.deepEqual([acme.tools.map((row) => row.tool), acme.tools[0].reverify], [['Acme Agent'], undefined]);
  assert.deepEqual(acme.passages.map((passage) => [passage.section, passage.lines]), [['landscape/2/acme-agent-acme-corp', 2], ['by-product/16a', 1]]);
  assert.deepEqual(acme.passed, ['2026-12-31', '2027-01-30']);

  // Words that are nowhere together as a name are looked for apart, and the answer says so.
  const apart = readCompetition(library, { query: 'pager pal on-call' }, SOON);
  assert.deepEqual([apart.matched, apart.tools, apart.passages.map((passage) => passage.section)], ['all_words', [], ['by-product/9']]);
  assert.match(apart.note, /Nothing holds those words together as a name/);

  // The roster's rows can be held to a category and a threat level.
  const held = readCompetition(library, { query: 'review', category: 'code review', threat: ['L'] }, SOON);
  assert.deepEqual([held.tools.map((row) => row.tool), held.passages], [['Sample Review'], []]);
  assert.match(held.note, /The roster’s rows were held to the category and threat you gave/);

  // A tool the research does not name is not thereby no competitor.
  const missing = readCompetition(library, { query: 'Nonexistent Tool' }, SOON);
  assert.deepEqual([missing.matched, missing.tools, missing.passages], ['nothing', [], []]);
  assert.match(missing.note, /Nothing in the reference names “Nonexistent Tool”\./);
  assert.match(missing.note, /It does not show that the tool is no competitor/);
});

test('the roster is listed by category and by threat level, in its own order', () => {
  const names = (input) => readCompetition(library, input, SOON).tools.map((row) => row.tool);
  assert.deepEqual(names({ category: 'sre' }), ['Pager Pal']);
  // The roster cuts a long category short. Its full name still finds it.
  assert.deepEqual(names({ category: 'AI SRE / incident agent' }), ['Pager Pal']);
  assert.deepEqual(names({ threat: ['exited'] }), ['Old Tool']);
  assert.deepEqual(names({ threat: ['H', 'M-H'] }), ['Acme Agent', 'Pager Pal']);
  assert.deepEqual(names({ category: 'review', threat: ['L'] }), ['Sample Review']);
  const listed = readCompetition(library, { category: 'review' }, SOON);
  assert.deepEqual([listed.view, listed.total, listed.from, listed.more, listed.category], ['roster', 2, 0, undefined, 'review']);
  assert.match(listed.note, /It is never evidence about an account/);
  const empty = readCompetition(library, { category: 'games' }, SOON);
  assert.deepEqual([empty.total, empty.tools, empty.categories], [0, [], ['Async cloud agent', 'AI SRE / incident age…', 'Code review']]);
  assert.deepEqual([...THREATS], ['H', 'M-H', 'M', 'L-M', 'L', 'exited']);
});

test('a document that is empty, undated, without headings or without its table stops the build', () => {
  const dated = (...lines) => doc('---', 'snapshot: 2026-12-09', '---', ...lines);
  assert.throws(() => competitionLibrary({ ...texts, landscape: '---\nsnapshot: 2026-12-09\n---\n' }), /competitive-landscape\.md is empty/);
  assert.throws(() => competitionLibrary({ ...texts, 'by-product': '# Title\n\n## 1. A section\nText.\n' }), /competitive-landscape-by-product\.md carries no snapshot date/);
  assert.throws(() => competitionLibrary({ ...texts, landscape: dated('Just prose, with no heading.') }), /competitive-landscape\.md has no section headings/);
  assert.throws(() => competitionLibrary({ ...texts, roster: dated('# Roster', 'No table here.') }), /competitor-roster\.md holds no table of tools/);
});

// ---------------------------------------------------------------- The real documents
// Read when a test first asks, so a checkout that does not hold them yet fails those tests by name and
// still runs the ones above.
let parsed;
const realLibrary = () => (parsed ??= competitionLibrary(Object.fromEntries(COMPETITION_IDS.map((id) => [id, read(COMPETITION_DIR, COMPETITION_DOCS[id].file)])), read('agent/skills/cognition-competition/SKILL.md')));

test('the three documents are in place, whole, and each part of them can be asked for', () => {
  assert.deepEqual(COMPETITION_IDS, ['landscape', 'by-product', 'roster']);
  assert.equal(COMPETITION_DIR, 'knowledge/competition');
  assert.deepEqual(COMPETITION_IDS.map((id) => COMPETITION_DOCS[id].file), ['competitive-landscape.md', 'competitive-landscape-by-product.md', 'competitor-roster.md']);
  for (const id of COMPETITION_IDS) assert.ok(existsSync(join(root, COMPETITION_DIR, COMPETITION_DOCS[id].file)), `${COMPETITION_DIR}/${COMPETITION_DOCS[id].file} is not there. Copy the document in as it was written.`);
  // They are the documents as written, not an excerpt: some 220 KB between them.
  assert.ok(COMPETITION_IDS.reduce((size, id) => size + read(COMPETITION_DIR, COMPETITION_DOCS[id].file).length, 0) > 120_000);

  const real = realLibrary();
  const contents = readCompetition(real, {}, '2026-12-09');
  assert.deepEqual(contents.documents.map((entry) => [entry.id, entry.snapshot]), [['landscape', '2026-12-08'], ['by-product', '2026-12-09'], ['roster', '2026-12-09']]);
  const ids = (at) => contents.documents[at].sections.map((section) => section.id);
  assert.deepEqual(ids(0).filter((id) => id.split('/').length === 2), ['landscape/intro', ...['0', '1', '2', '3', '4', '5', '6'].map((label) => 'landscape/' + label)]);
  assert.equal(ids(0).filter((id) => id.startsWith('landscape/2/')).length, 8);
  assert.deepEqual(ids(1), ['by-product/intro', ...[...Array.from({ length: 17 }, (_, at) => String(at)), '16a', '17', '18', '19', '20', '21', '22'].map((label) => 'by-product/' + label)]);
  assert.deepEqual(ids(2), ['roster/intro']);
  // One row for each tool, each with a category, a threat level and how it was checked.
  assert.equal(real.rows.length, 452);
  assert.equal(contents.roster.rows, 452);
  assert.ok(real.rows.every((row) => row.tool && row.category && row.checked && THREATS.includes(row.threat)));
  assert.ok(contents.roster.categories.length > 5 && contents.roster.threats.every((entry) => entry.rows > 0));
  // The contents are a page, not the reference.
  assert.ok(JSON.stringify(contents).length < 16_000, JSON.stringify(contents).length + ' characters of contents');

  // No call returns more than one part, whatever is asked.
  for (const section of contents.documents.flatMap((entry) => entry.sections)) {
    const part = readCompetition(real, { section: section.id }, '2026-12-09');
    assert.deepEqual([part.view, part.id], ['section', section.id]);
    assert.ok(part.text.length <= SECTION_CAP && part.text.length > 0, section.id);
  }
  for (const query of ['Codex', 'Claude', 'Devin', 'agent']) assert.ok(JSON.stringify(readCompetition(real, { query }, '2026-12-09')).length < 28_000, query);
  assert.ok(JSON.stringify(readCompetition(real, { category: 'agent' }, '2026-12-09')).length < 28_000);
});

test('the real reference answers for a tool, a product and a category, and dates what it says', () => {
  const real = realLibrary();
  // The startup the first research pass missed: its roster row first, then the sections that name it.
  const capy = readCompetition(real, { query: 'Capy' }, '2026-12-09');
  assert.equal(capy.matched, 'name');
  const { tool, threat, checked, link, reverify } = capy.tools[0];
  assert.deepEqual([tool, threat, checked, link, reverify], ['Capy (ex-Scrapybara / Scout)', 'M-H', 'hand', 'https://capy.ai', undefined]);
  const named = [...capy.passages.map((passage) => passage.section), ...(capy.moreSections ?? [])];
  for (const id of ['by-product/16a', 'by-product/17', 'by-product/19', 'landscape/2/others-to-recognise-one-line-each']) assert.ok(named.includes(id), id);
  assert.ok(capy.passages.every((passage) => passage.shown.length && passage.shown.every((line) => /capy/i.test(line) && line.length <= 522)));

  // One product's rivals, and the studies with the label of whoever ran them.
  const oncall = readCompetition(real, { section: 'by-product/9' }, '2026-12-09');
  assert.equal(oncall.title, 'Devin Oncall (GA 2026-10-15)');
  assert.ok(oncall.text.includes('ResolveAI'));
  const studies = readCompetition(real, { section: 'landscape/5' }, '2026-12-09');
  assert.ok(studies.text.includes('Pinna et al.'));
  assert.match(studies.cautions.join(' '), /a vendor’s own figure or test/);
  // The roster by category.
  const reviewers = readCompetition(real, { category: 'code review' }, '2026-12-09');
  assert.ok(reviewers.total > 10 && reviewers.tools.every((row) => /code review/i.test(row.category)));
  assert.ok(readCompetition(real, { threat: ['H'] }, '2026-12-09').total > 0);

  // On its snapshot day the reference is current. Two months on it says it is stale, and names the
  // shutdowns it wrote of as ahead that are now behind.
  const windows = readCompetition(real, { section: 'by-product/19' }, '2026-12-09');
  assert.deepEqual([windows.ageDays, windows.passed], [0, undefined]);
  const later = readCompetition(real, { section: 'by-product/19' }, '2027-02-01');
  assert.equal(later.ageDays, 54);
  for (const day of ['2026-12-31', '2027-01-30']) assert.ok(later.passed.includes(day), day);
  assert.ok(!later.passed.includes('2027-04-30'));
  assert.match(later.note, /past the 30 days this reference gives a competitor fact/);
});

// ---------------------------------------------------------------- The wiring
test('the account agent and the signals specialist have the tool over the same three documents, and nobody else does', () => {
  const entries = (...path) => readdirSync(join(agentDir, ...path)).filter((name) => !name.startsWith('.'));
  const has = (...path) => entries(...path).includes('competitive_reference.ts');
  assert.ok(has('tools') && has('subagents', 'signals', 'tools'));
  // A scout is told what to look for by the specialist. Drafting, the buying group and the daily check
  // have no use for a competitor's facts.
  for (const dir of [['subagents', 'signals', 'subagents', 'scout', 'tools'], ['subagents', 'buying_group', 'tools'], ['subagents', 'outreach', 'tools'], ['subagents', 'knowledge', 'tools']]) assert.equal(has(...dir), false, dir.join('/'));

  for (const [dir, up] of [[['tools'], '../../'], [['subagents', 'signals', 'tools'], '../../../../']]) {
    const tool = readFileSync(join(agentDir, ...dir, 'competitive_reference.ts'), 'utf8');
    // The documents are imported as text from where they are kept, and none of their content is in the file.
    for (const [name, id] of [['landscape', 'landscape'], ['byProduct', 'by-product'], ['roster', 'roster']])
      assert.ok(tool.includes(`import ${name} from '${up}${COMPETITION_DIR}/${COMPETITION_DOCS[id].file}?raw';`), dir.join('/') + ' ' + id);
    assert.ok(tool.includes("const library = competitionLibrary({ landscape, 'by-product': byProduct, roster }, playbook);"));
    assert.ok(tool.includes('description: competitionTools.competitive_reference.description,') && tool.includes('inputSchema: competitionTools.competitive_reference.inputSchema,'));
    assert.match(tool, /execute: async \(input\) => readCompetition\(library, input\),/);
    // It reads text held on the server. It cannot reach a page, a provider, an account or a channel.
    assert.deepEqual([...tool.matchAll(/from '([^']+)'/g)].map((match) => match[1]).filter((from) => !from.endsWith('?raw')), ['eve/tools', up + 'lib/competition.ts', up + 'lib/competition-tools.ts']);
  }
  const library = read('lib', 'competition.ts');
  assert.doesNotMatch(library, /^import /m);
  assert.doesNotMatch(library, /\bfetch\(|readDocument|updateDocument|process\.env/);

  // The tool takes one thing to read and where to carry on from. It has no field for an account.
  const schema = competitionTools.competitive_reference.inputSchema;
  assert.deepEqual(Object.keys(schema.shape), ['section', 'query', 'category', 'threat', 'offset']);
  for (const good of [{}, { query: 'Capy' }, { section: 'by-product/9', offset: 16000 }, { category: 'review', threat: ['H', 'exited'] }]) assert.equal(schema.safeParse(good).success, true, JSON.stringify(good));
  for (const bad of [{ query: 'x' }, { threat: ['severe'] }, { offset: -1 }, { offset: 1.5 }, { section: '' }]) assert.equal(schema.safeParse(bad).success, false, JSON.stringify(bad));
  const description = competitionTools.competitive_reference.description;
  assert.match(description, /it is never a search and never a check of what a vendor offers today/);
  assert.match(description, /It is never evidence that an account uses, trials or dropped a tool\./);
});

test('the skill is the short version of the reference, and every agent is told what the reference is and is not', async () => {
  const real = realLibrary();
  const skill = read('agent', 'skills', 'cognition-competition', 'SKILL.md');
  // The skill carries the date of the research it is condensed from, and every part of the reference it
  // points to exists.
  assert.ok(skill.includes(`snapshot: "${real.docs['by-product'].snapshot}"`));
  const pointers = [...new Set([...skill.matchAll(/`((?:landscape|by-product|roster)\/[a-z0-9/-]+)`/g)].map((match) => match[1]))];
  assert.ok(pointers.length > 25, pointers.length + ' pointers');
  for (const id of pointers) assert.equal(readCompetition(real, { section: id }, '2026-12-09').view, 'section', id);
  assert.ok(skill.includes('`competitive_reference`'));
  assert.match(skill, /\*\*It is about vendors, never about an account\.\*\*/);
  assert.match(skill, /\*\*It is dated research, not the present\.\*\*/);
  assert.match(skill, /Evidence: what the account’s record shows|Evidence: what the account's record shows/);
  // It is far shorter than what it is condensed from.
  assert.ok(skill.length < 24_000, skill.length + ' characters of skill');

  // The account agent: the record says what an account uses, the research says what a vendor offers,
  // and reading either is not a search.
  const rootGuide = read('agent', 'instructions.md');
  assert.match(rootGuide, /## Competing tools and the landscape/);
  assert.match(rootGuide, /\*\*What this account uses: the saved record, and nothing else\.\*\*/);
  assert.match(rootGuide, /Never work out use from the landscape/);
  assert.match(rootGuide, /\*\*Reading is not searching\.\*\* The skill and the reference are saved text\. Never say you searched, checked or looked something up because you read them\./);
  assert.match(rootGuide, /When `competitive_reference` says the snapshot is past its thirty days, or lists a day under `passed`, say so in the answer/);
  assert.match(rootGuide, /An answer about the landscape changes no finding, tool, recommendation or draft on the account/);
  const context = read('agent', 'instructions', 'cognition.md');
  assert.match(context, /the tool `competitive_reference`, not a skill/);
  assert.match(context, /The daily check does not cover other vendors, so nothing refreshes this/);
  assert.match(context, /The research never shows that an account uses a tool/);
  // In Slack the same rule is in the turn's own guidance, with an account and without one.
  assert.match(read('agent', 'channels', 'slack.ts'), /which tools this account uses comes only from the saved record, and what a vendor offers comes from the cognition-competition skill and competitive_reference/);
  assert.match(read('lib', 'slack-ambient.ts'), /from the cognition-competition skill and competitive_reference\. They are Cognition’s dated research and neither research nor a search/);

  // The signals specialist: names and places to look, never a source. Its scouts get the names from it.
  const { SIGNAL_GUIDES } = await import('../lib/signal-guides.ts');
  assert.match(SIGNAL_GUIDES['cognition-competition'].reading, /`competitive_reference` reads the research behind it/);
  assert.match(SIGNAL_GUIDES['cognition-competition'].reading, /It is never a search and never evidence\./);
  const signals = read('agent', 'subagents', 'signals', 'instructions.md');
  assert.match(signals, /which `competitive_reference` reads a part at a time\. It reads saved text and spends nothing/);
  assert.match(signals, /What Cognition’s research says about a tool or its vendor is never a source\./);
  assert.match(signals, /One pull request does not show a team’s practice/);
  assert.match(signals, /It has none of your guides and no `competitive_reference`, so when its lane is the repositories or the tools, name the tools and the traces it should look for/);
  assert.match(signals, /Never write there how the tool compares with Devin or any other/);
  const scout = read('agent', 'subagents', 'signals', 'subagents', 'scout', 'instructions.md');
  assert.doesNotMatch(scout, /competitive_reference/);
  assert.match(scout, /A list of tools in your message is a list of things to look for\. It is not evidence that any of them is used here/);
  // Keeping it current is a person's work, and the maintenance skill says so.
  assert.match(read('agent', 'skills', 'cognition-knowledge-maintenance', 'SKILL.md'), /The check reads none of another vendor's pages, so nothing refreshes them/);
});

test('every document a module embeds is inside the package, and the loopback tests copy the directory it is in', () => {
  // eve embeds a `?raw` import from anywhere inside the project package, in `eve dev` and in a production
  // build alike, and rejects one that leaves it. So a document is portable when it is inside apps/agent,
  // and a test that runs the agent from a copy has to copy the directory it lives in.
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : /\.(?:ts|mjs)$/.test(entry.name) ? [join(dir, entry.name)] : []));
  const tops = new Set();
  for (const file of [...sources(agentDir), ...sources(join(root, 'lib'))])
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/^import \w+ from '(\.[^']*)\?raw';$/gm)) {
      const target = resolve(dirname(file), from);
      const inside = relative(root, target);
      assert.ok(existsSync(target), `${relative(root, file)} embeds ${from}, which is not there`);
      assert.ok(!inside.startsWith('..') && !isAbsolute(inside), `${relative(root, file)} embeds ${from}, which is outside the package`);
      tops.add(inside.split(sep)[0]);
    }
  assert.deepEqual([...tops].sort(), ['agent', COMPETITION_DIR.split('/')[0]]);
  for (const harness of ['research-http.test.mjs', 'slack.test.mjs']) {
    const copied = /for \(const entry of \[([^\]]+)\]\) cpSync\(join\(app, entry\), join\(copy, entry\), \{ recursive: true \}\);/.exec(read('test', harness))?.[1] ?? '';
    for (const top of tops) assert.ok(copied.includes(`'${top}'`), `test/${harness} runs the agent from a copy that leaves out ${top}/, which its modules embed`);
  }
});

test('a mention or a direct message with no domain reaches the agent as a question, behind the same channel check', () => {
  const slack = read('agent', 'channels', 'slack.ts');
  const hook = slack.slice(slack.indexOf('async function inbound('), slack.indexOf('async function reply('));
  // The check on the conversation is the hook's first line, before the thread, the store or the message
  // is read. A mention and a direct message are this one hook, so neither has a way round it.
  assert.match(hook, /^async function inbound\([^\n]*\{\n  if \(!answersIn\(message\.channelId, [^\n]*\)\) return null;\n/);
  assert.match(slack, /\n  onAppMention: inbound,\n  onDirectMessage: inbound,\n/);
  // Then, in order: a thread that has an account keeps its own path, an edit starts nothing, and only a
  // message with no domain at all goes to the agent as a question. One domain still opens the card with
  // no model turn, and several are still refused.
  const steps = [
    'if (!answersIn(message.channelId',
    'await threadAccount(',
    'if (ctx.edit) return null;',
    'const domains = domainsIn(message.text);',
    "if (!domains.length && modelChoice().mode !== 'scripted') return { auth: auth && heardAuth(auth, message.ts), guidance: WITHOUT_DOMAIN, title: 'Question · ' + message.channelId };",
    'if (domains.length !== 1) {',
    'await openAccount(',
  ].map((step) => hook.indexOf(step));
  assert.ok(steps.every((at, index) => at >= 0 && (index === 0 || at > steps[index - 1])), steps.join(' '));
  assert.match(hook, /One account to a thread\. Mention me with one of: /);
  // A server with no model cannot answer a question, so there the rep is still told how an account opens.
  assert.match(hook, /Mention me with a company domain to open its account/);
  // It is an answered turn, not a quiet one: the rep addressed the agent.
  assert.equal(hook.includes("status: 'deferred'"), false);

  // What the agent is told with such a message is authored text, with nothing of the message in it.
  const authored = /const WITHOUT_DOMAIN = \[\n([\s\S]*?)\n\]\.join\(' '\);/.exec(slack)?.[1] ?? '';
  assert.ok(authored.length > 400);
  assert.doesNotMatch(authored, /\$\{/);
  assert.match(authored, /Load the cognition-competition skill, and call competitive_reference/);
  assert.match(authored, /Reading it is not a search, so never say that you searched, checked or looked anything up/);
  assert.match(authored, /say nothing about which tools any company uses, since no account is open here/);
  // A company named without its domain is found and offered by the text a message without a mention
  // carries too, and the tools are held to that one use (test/slack-account.test.mjs holds what it says).
  // It still researches nothing: that takes the card's button.
  assert.match(authored, /\n  FIND_COMPANY,\n/);
  assert.match(authored, /\n  NO_ACCOUNT_LIMITS,\n/);
  assert.doesNotMatch(authored, /ask for the domain|do not call open_account_card|do not search the web/);
  const guide = read('agent', 'instructions.md');
  assert.match(guide, /## A Slack mention or direct message with no domain/);
  assert.match(guide, /Call no research tool and delegate to nobody\. `public_search` is here only to find which company a rep means, and `open_account_card` only for the company the rep then picks\./);
  assert.match(guide, /You were addressed, so always answer: `no_reply` is not for this\./);
});
