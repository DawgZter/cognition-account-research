// When a finding stops standing, and which finding leads. The rule is one small file with no imports, kept
// word for word in both apps because they deploy apart and share no package: the agent reads a saved
// finding by it, and so does the page. These tests hold the two copies identical, and hold the rule
// itself against records in the shape accounts were saved in before any end was kept with a finding.
// Nothing here reaches a provider, a store or a clock: every read names its day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rule = await import('../lib/finding-end.ts');
const text = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const iso = (ms) => (ms === undefined ? undefined : new Date(ms).toISOString());

test('the page and the agent read a finding by the same file, word for word', () => {
  const [agent, web] = [text('../lib/finding-end.ts'), text('../../web/lib/finding-end.ts')];
  assert.equal(web, agent, 'apps/web/lib/finding-end.ts and apps/agent/lib/finding-end.ts have to be the same file. Make the change in both.');
  // It asks for nothing but the record: no import, no clock of its own and no store.
  assert.doesNotMatch(agent, /^\s*import\s|\brequire\(|Date\.now\(|process\.env/m);
  // Each app decides the lead with it and holds no second copy of the rule.
  const [signals, page] = [text('../lib/signals.ts'), text('../../web/lib/live-model.ts')];
  assert.match(signals, /import \{[^}]*\bleadOf\b[^}]*\} from '\.\/finding-end\.ts';/);
  assert.match(page, /import \{[^}]*\bleadOf\b[^}]*\} from '\.\/finding-end\.ts';/);
  // Each also asks the rule whether a saved reason to write now is still carried, and compares no moment
  // for that itself.
  for (const [name, source] of [['lib/signals.ts', signals], ['apps/web/lib/live-model.ts', page]]) assert.match(source, /\breasonStands\(basis, nowMs\)/, name + ' reads a saved reason by the shared rule');
  for (const [name, source] of [['lib/signals.ts', signals], ['apps/web/lib/live-model.ts', page]]) assert.doesNotMatch(source, /currentUntil\b[^\n]*Date\.parse|Date\.parse\([^)]*currentUntil/, name + ' compares the saved moment itself');
});

// ---------------------------------------------------------------- An account as it was saved before
// Three findings in the old shape: no `state`, no `usefulDays`, no `currentUntil`. The first is the one
// the research named, with a source dated nine days before the day of the first read. The second rests
// on a talk dated only to its year, and the third on a file that states no date.
const source = (date, passage = 'What the page says about the work, in its own words.') => ({ url: 'https://old.example.com/' + (date ?? 'undated'), date, passage });
const old = {
  top: 'rewrite',
  findings: [
    { id: 'rewrite', title: 'The renderer is being rewritten', strength: 'strong', sources: [source('2026-11-30')] },
    { id: 'talk', title: 'A talk on the review queue', strength: 'strong', sources: [source('2026')] },
    { id: 'file', title: 'A set-up file in the repository', strength: 'moderate', sources: [source(undefined)] },
  ],
};
const TODAY = Date.UTC(2026, 11, 9);
const DAY = 864e5;
const lead = (account, nowMs) => rule.leadOf(account.findings, account.top, nowMs)?.id;

test('an account saved before any end was kept is read by its own sources’ dates: its sourced lead holds today and not forty days on', () => {
  // The named finding's source is dated 30 November, and nobody judged how long it lasts, so it stands for
  // the thirty days from the end of that day: until 31 December. It leads today.
  assert.deepEqual(old.findings.map((entry) => iso(rule.standsUntil(entry))), ['2026-12-31T00:00:00.000Z', undefined, undefined]);
  assert.deepEqual([lead(old, TODAY), lead(old, Date.UTC(2026, 11, 30, 23, 59))], ['rewrite', 'rewrite']);
  // Forty and a hundred days on, with nothing researched and nothing saved in between, it does not. The
  // other two never stood: a year alone does not say when in it, and no date says nothing. Being named,
  // or being strong, does not make either one lead. Nothing does.
  assert.deepEqual([lead(old, Date.UTC(2026, 11, 31)), lead(old, TODAY + 40 * DAY), lead(old, TODAY + 100 * DAY)], [undefined, undefined, undefined]);
  assert.deepEqual([lead({ ...old, top: 'talk' }, TODAY), lead({ ...old, top: 'file' }, TODAY), lead({ ...old, top: undefined }, TODAY)], ['rewrite', 'rewrite', 'rewrite']);
  assert.deepEqual(old.findings.map((entry) => rule.stands(entry, TODAY + 40 * DAY)), [false, false, false]);
  // Nothing about the record was changed by reading it, and every finding is still there.
  assert.deepEqual(old.findings.map((entry) => Object.keys(entry)), [['id', 'title', 'strength', 'sources'], ['id', 'title', 'strength', 'sources'], ['id', 'title', 'strength', 'sources']]);
});

test('the dates are the sources’ own, at the precision they state, and never a day of reading or refreshing', () => {
  const one = (over) => ({ id: 'one', strength: 'moderate', sources: [], ...over });
  const until = (over) => iso(rule.standsUntil(one(over)));
  // A day counts from the end of that day, a month from the end of that month, and the latest source that
  // states either is the one that counts. A year, or nothing, gives no moment.
  assert.deepEqual(
    [until({ sources: [source('2026-11-30')] }), until({ sources: [source('2026-11')] }), until({ sources: [source('2026-09-02'), source('2026-11'), source('2026')] }), until({ sources: [source('2026')] }), until({ sources: [source(undefined)] }), until({ sources: [] })],
    ['2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z', undefined, undefined, undefined],
  );
  // When the record was read, confirmed or refreshed is on it too, and none of that is asked: an old
  // source read again yesterday is as old as it was.
  const reread = { sources: [{ ...source('2026-03-10'), readAt: '2026-12-08T10:00:00.000Z' }], recordedAt: '2026-12-08T10:00:00.000Z', confirmedAt: '2026-12-08T10:00:00.000Z', runId: 'a-refresh' };
  assert.deepEqual([until(reread), rule.stands(one(reread), TODAY)], ['2026-04-10T00:00:00.000Z', false]);
  // The days are the short default, since nobody judged. A number the record does carry is used as it is,
  // and one that is not a whole number of days from 1 to 92 is not a judgement and is not used.
  assert.deepEqual([rule.UNJUDGED_DAYS, rule.MOST_DAYS], [30, 92]);
  assert.deepEqual([7, 90, 0, 400, 2.5, '60'].map((usefulDays) => until({ usefulDays, sources: [source('2026-11-30')] })), ['2026-12-08T00:00:00.000Z', '2027-03-01T00:00:00.000Z', '2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z']);
});

test('a day a finding falls due holds it up only when a source’s own passage states it', () => {
  const one = (over) => ({ id: 'one', strength: 'moderate', sources: [], ...over });
  const end = (over) => {
    const found = rule.endFromDates(one(over));
    return found ? [found.by, iso(found.until)] : undefined;
  };
  const roadmap = source('2026-05', 'The old API is switched off on December 12, and every client moves before then.');
  // An old roadmap whose words set a day that is still ahead: the finding stands until that day is over,
  // however old the page. The year is not in the words, so it is the next such day after the page's date.
  assert.deepEqual(end({ date: '2026-12-12', sources: [roadmap] }), ['due', '2026-12-13T00:00:00.000Z']);
  assert.deepEqual([rule.stands(one({ date: '2026-12-12', sources: [roadmap] }), TODAY), rule.stands(one({ date: '2026-12-12', sources: [roadmap] }), Date.UTC(2026, 11, 13))], [true, false]);
  // The same date with no passage that states it is somebody's word. It holds nothing up, and the finding
  // is read by its source: a page from May stood for thirty days from the end of May.
  assert.deepEqual(end({ date: '2026-12-12', sources: [source('2026-05')] }), ['source', '2026-07-01T00:00:00.000Z']);
  assert.deepEqual(end({ date: '2026-12-20', sources: [roadmap] }), ['source', '2026-07-01T00:00:00.000Z']);
  // Nor does a date at or before the source: that is when something happened. Nor one in an earlier
  // year's words: a page from 2025 that says December 12 meant that year's.
  assert.deepEqual(end({ date: '2026-11-28', sources: [source('2026-11-30', 'The outage on November 28 took checkout down for an hour.')] }), ['source', '2026-12-31T00:00:00.000Z']);
  assert.deepEqual(end({ date: '2026-12-12', sources: [source('2025-05', roadmap.passage)] }), ['source', '2025-07-01T00:00:00.000Z']);
  // With no dated source, the words have to give the year themselves.
  assert.deepEqual([end({ date: '2027-03', sources: [source(undefined, 'The old API goes in March 2027.')] }), end({ date: '2027-03', sources: [source(undefined, 'The old API goes in March.')] })], [['due', '2027-04-01T00:00:00.000Z'], undefined]);
  // A moment saved with the finding is the one used, whatever the dates beside it, and a resolved finding
  // has none. A saved value that is no moment at all is not trusted, and the dates are read instead.
  const saved = { currentUntil: '2026-12-10T00:00:00.000Z', sources: [source('2026-03-01')] };
  assert.deepEqual([iso(rule.standsUntil(one(saved))), rule.stands(one(saved), TODAY), rule.stands(one(saved), Date.UTC(2026, 11, 10))], ['2026-12-10T00:00:00.000Z', true, false]);
  assert.deepEqual([rule.standsUntil(one({ ...saved, state: 'resolved' })), iso(rule.standsUntil(one({ currentUntil: 'soon', sources: [source('2026-11-30')] })))], [undefined, '2026-12-31T00:00:00.000Z']);
});

// ---------------------------------------------------------------- What counts as words stating a date
// Three passages, read for 11 December 2026. The first two were once taken to state it and do not: one
// only holds a number, a month and a year that belong to other things, and the other writes the year
// before. The third sets it, with no year, in a page of three weeks earlier.
const SCATTERED = ['We evaluated 11 vendors in December. The pilot ended on November 30, 2026.', '2026-12-01'];
const YEAR_BEFORE = ['We completed the migration on December 11, 2025.', '2026-01-10'];
const SET_AHEAD = ['Regression testing is due December 11.', '2026-11-20'];

test('words state a date only as one date, in the year written with it, and not as something over', () => {
  const states = (text, date, written) => rule.statesDate(text, date, written);
  assert.deepEqual([states(...SCATTERED.toSpliced(1, 0, '2026-12-11')), states(...YEAR_BEFORE.toSpliced(1, 0, '2026-12-11')), states(...SET_AHEAD.toSpliced(1, 0, '2026-12-11'))], [false, false, true]);
  // The day is the number beside the month's name, in either order. A number that only comes after the
  // month, across a comma or a full stop, is a count of something else.
  assert.deepEqual(
    ['The cutover is on 11 December 2026.', 'The cutover is on Dec. 11th, 2026.', 'The cutover is on the 11th of December 2026.', 'The cutover is on 2026-12-11.', 'In December, 11 services move to the new cluster in 2026.', 'We run 11 clusters. December 2026 is the freeze.'].map((text) => states(text, '2026-12-11')),
    [true, true, true, true, false, false],
  );
  // A year written with the date is the year meant, whatever the page's own date would have given, and a
  // year written elsewhere in the passage is not this date's. With no year in the words and no date on the
  // page, nothing says which December.
  assert.deepEqual(
    [
      states('The old API is switched off on December 11, 2027.', '2026-12-11', '2026-11-20'),
      states('The old API is switched off on December 11, 2026.', '2026-12-11'),
      states('Our 2026 plan is done. The old API was switched off on December 11, 2025.', '2026-12-11', '2026-01-10'),
      states('The old API is switched off on December 11.', '2026-12-11'),
    ],
    [false, true, false, false],
  );
  // With no year written, the next such date after the page was written is meant only by words that look
  // ahead. Words that tell of it as over mean the one before, whichever side of the date the verb is on,
  // and a page of January that says “completed on December 11” sets nothing for the December to come.
  const january = (text) => states(text, '2026-12-11', '2026-01-10');
  assert.deepEqual(
    [
      january('We completed the migration on December 11.'),
      january('The pilot ended on December 11.'),
      january('On December 11 the pilot ended.'),
      january('We shipped the last of it last December 11.'),
      january('The team’s pilot ended on December 11.'),
      january('The old API is switched off on December 11, and every client moves before then.'),
      january('The cutover will be completed by December 11.'),
      january('It’s scheduled for December 11.'),
      january('On December 11 the scheduled cutover begins.'),
      january('Apply by December 11.'),
    ],
    [false, false, false, false, false, true, true, true, true, true],
  );
  // The same for a month, which is stated by its name and no more: “may” the verb is not May.
  assert.deepEqual(
    [
      states('The old API is switched off in June.', '2026-06', '2026-05'),
      states('We shipped the first half in June.', '2026-06', '2026-05'),
      states('The old API goes in June 2027.', '2026-06', '2026-05'),
      states('The cutover is on May 11.', '2026-05-11', '2026-04-02'),
      states('The remaining 11 may slip into the summer.', '2026-05-11', '2026-04-02'),
    ],
    [true, false, false, true, false],
  );
  // What is no date at all states nothing and breaks nothing.
  assert.deepEqual([states('Due December 11.', 'December 11', '2026-11-20'), states('Due December 11.', '2026-13-11', '2026-11-20'), states('', '2026-12-11', '2026-11-20')], [false, false, false]);
});

test('a date its passage does not set holds nothing up: the finding is read by its source, also where the day was saved as due', () => {
  const one = (over) => ({ id: 'one', strength: 'strong', date: '2026-12-11', ...over });
  const cited = ([passage, date]) => [source(date, passage)];
  const end = (over) => {
    const found = rule.endFromDates(one(over));
    return found ? [found.by, iso(found.until)] : undefined;
  };
  // Worked out today, the two passages that set nothing leave the finding to its source's date and the
  // thirty days nobody judged otherwise. The one that sets the day holds the finding until it is over.
  assert.deepEqual([end({ sources: cited(SCATTERED) }), end({ sources: cited(YEAR_BEFORE) }), end({ sources: cited(SET_AHEAD) })], [['source', '2027-01-01T00:00:00.000Z'], ['source', '2026-02-10T00:00:00.000Z'], ['due', '2026-12-12T00:00:00.000Z']]);
  // The same three as they were saved before, each with the end of 11 December as the moment it stops
  // standing. That moment was saved as a due day, so it is kept only where a passage still states the
  // day. The page of January stopped standing in February: on 9 December it does not stand, and it does
  // not lead though the research named it. Nothing was researched again and no record was rewritten.
  const savedAsDue = (evidence) => one({ currentUntil: '2026-12-12T00:00:00.000Z', sources: cited(evidence) });
  const [scattered, yearBefore, setAhead] = [savedAsDue(SCATTERED), savedAsDue(YEAR_BEFORE), savedAsDue(SET_AHEAD)];
  assert.deepEqual([scattered, yearBefore, setAhead].map((entry) => iso(rule.standsUntil(entry))), ['2027-01-01T00:00:00.000Z', '2026-02-10T00:00:00.000Z', '2026-12-12T00:00:00.000Z']);
  assert.deepEqual([rule.stands(yearBefore, TODAY), rule.stands(setAhead, TODAY), rule.stands(setAhead, Date.UTC(2026, 11, 12))], [false, true, false]);
  assert.deepEqual([rule.leadOf([yearBefore], 'one', TODAY), rule.leadOf([setAhead], 'one', TODAY)?.id], [undefined, 'one']);
  assert.deepEqual(Object.keys(yearBefore), ['id', 'strength', 'date', 'currentUntil', 'sources']);
  // A saved moment that is not the end of the finding's own date was never a due day. It is used as it
  // was saved, whatever the passages beside it say.
  assert.equal(iso(rule.standsUntil(one({ currentUntil: '2026-12-20T00:00:00.000Z', sources: cited(YEAR_BEFORE) }))), '2026-12-20T00:00:00.000Z');
});

test('a saved reason to write now is carried until its moment, and one recorded on an event only while its passage states that event', () => {
  const onEvent = ([passage, date]) => ({ finding: 'one', url: 'https://old.example.com/plan', passage, date, event: '2026-12-11', until: '2026-12-12T00:00:00.000Z' });
  // Recorded on the day its passage sets, the reason is carried until that day is over.
  assert.deepEqual([rule.reasonStands(onEvent(SET_AHEAD), TODAY), rule.reasonStands(onEvent(SET_AHEAD), Date.UTC(2026, 11, 12))], [true, false]);
  // Saved before, on words that set no such day, it is not carried, though its moment is still ahead.
  assert.deepEqual([rule.reasonStands(onEvent(SCATTERED), TODAY), rule.reasonStands(onEvent(YEAR_BEFORE), TODAY), rule.reasonStands({ ...onEvent(SET_AHEAD), event: 'December 11' }, TODAY)], [false, false, false]);
  // A reason recorded on its source being recent names no event and is read by its moment alone: with
  // the days it was given, and as saved while every recent source stood for a quarter, with none.
  const recent = { finding: 'one', url: 'https://old.example.com/review', passage: 'Six follow-up actions from the outage are still open.', date: '2026-11-20' };
  assert.deepEqual(
    [rule.reasonStands({ ...recent, days: 30, until: '2026-12-21T00:00:00.000Z' }, TODAY), rule.reasonStands({ ...recent, until: '2027-02-21T00:00:00.000Z' }, TODAY), rule.reasonStands({ ...recent, days: 14, until: '2026-12-05T00:00:00.000Z' }, TODAY)],
    [true, true, false],
  );
  // No basis, or one with no moment, carries nothing.
  assert.deepEqual([rule.reasonStands(undefined, TODAY), rule.reasonStands(recent, TODAY), rule.reasonStands({ ...recent, until: 'soon' }, TODAY)], [false, false, false]);
});

test('among those that stand the named one leads, then the best supported, then the most recent', () => {
  const held = (id, strength, date) => ({ id, title: id, strength, sources: [source(date)] });
  const account = { findings: [held('weak-new', 'weak', '2026-12-05'), held('strong-old', 'strong', '2026-11-12'), held('strong-new', 'strong', '2026-11-20'), held('gone', 'strong', '2026-08-01')] };
  assert.deepEqual([lead(account, TODAY), lead({ ...account, top: 'weak-new' }, TODAY), lead({ ...account, top: 'gone' }, TODAY), lead({ ...account, top: 'nobody' }, TODAY)], ['strong-new', 'weak-new', 'strong-new', 'strong-new']);
  // Day by day, with nothing saved in between: the named one while it stands, then the best of the rest
  // as each runs out, then nothing.
  const named = { ...account, top: 'strong-old' };
  assert.deepEqual([TODAY, Date.UTC(2026, 11, 13), Date.UTC(2026, 11, 21), Date.UTC(2027, 0, 5)].map((nowMs) => lead(named, nowMs)), ['strong-old', 'strong-new', 'weak-new', undefined]);
  assert.equal(rule.leadOf([], 'anything', TODAY), undefined);
});
