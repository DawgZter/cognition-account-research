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
  assert.match(page, /import \{ leadOf \} from '\.\/finding-end\.ts';/);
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
