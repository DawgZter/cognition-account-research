// When a finding stops standing, and which finding leads: the one rule a saved finding is read by.
//
// This file is kept word for word in apps/agent/lib and apps/web/lib, and a test in apps/agent holds the
// two copies identical (test/finding-end.test.mjs). The two apps are deployed apart and share no package,
// and the page has to read a saved finding exactly as the agent does. So the rule lives here, imports
// nothing, and asks for nothing but the record. Change it in one copy and the other with it.
//
// A finding stands until one moment, which is read from the record and never from the day it was read or
// refreshed:
//
//   the moment saved with it   `currentUntil`, which the agent works out with this same rule when it saves
//                              the finding. A record saved before that was kept has none, and is read by
//                              its own dates, below, exactly as a new record is worked out.
//   a day it falls due         the finding's `date`, when it is later than every dated source and a
//                              source's own passage states it. It stands until that day is over. A date
//                              no passage states is somebody's word and holds nothing up.
//   its latest source          otherwise, the end of the day or the month its latest source states, plus
//                              the days the finding was judged worth raising, or the short default when
//                              nobody judged. Nothing here chooses a number for a finding.
//
// A date is the period it names, at the precision it states, and is never given a day it does not state:
// a source dated to a month counts from the end of that month. A year alone does not say when in it, so a
// source dated only to a year, like one with no date, shows nothing about when the finding was true. Such
// a finding has no moment at all. It stays on the account to be read, and it does not lead.
export const UNJUDGED_DAYS = 30;
export const MOST_DAYS = 92;
export const DAY_MS = 864e5;
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// What the rule reads of a finding. Both apps' own finding types fit it.
export type Dated = { id?: string; state?: string; strength?: string; date?: string; usefulDays?: number; currentUntil?: string; sources: { date?: string; passage?: string }[] };

const anyDate = (date: unknown): date is string => typeof date === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(date);
const toTheMonth = (date: unknown): date is string => anyDate(date) && date.length >= 7;
// The period a date names: from its first moment to the first moment after it.
export const span = (date: string): [number, number] => {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  return [Date.UTC(year, (month || 1) - 1, dayOfMonth || 1), dayOfMonth ? Date.UTC(year, month - 1, dayOfMonth + 1) : month ? Date.UTC(year, month, 1) : Date.UTC(year + 1, 0, 1)];
};
// Whether words state a date, at the precision given and no finer: the year, the month by its English
// name, the day by its number, or the whole day written as YYYY-MM-DD. Words that name no year take it
// from the date they were written on: the date meant is the next one after that. So “by December 11” in a
// page from an earlier year is not this December.
export function statesDate(text: string, date: string, written?: string): boolean {
  const words = ' ' + text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const has = (pattern: string) => new RegExp(` (${pattern}) `).test(words);
  const [year, month, dayOfMonth] = date.split('-');
  if (!month) return has(year);
  if (dayOfMonth && has(`${year} ${month} ${dayOfMonth}`)) return true;
  const name = MONTHS[Number(month) - 1];
  if (!name) return false;
  const yearKnown = has(year) || (written !== undefined && span(date)[0] >= span(written)[0] && span(date)[0] < span(written)[0] + 366 * DAY_MS);
  return yearKnown && has(`${name}|${name.slice(0, 3)}`) && (!dayOfMonth || has(`${Number(dayOfMonth)}(st|nd|rd|th)?`));
}
// The days a finding was judged worth raising, or the short default when nobody judged.
export const daysOf = (finding: Dated): number => {
  const days = finding.usefulDays;
  return typeof days === 'number' && Number.isInteger(days) && days >= 1 && days <= MOST_DAYS ? days : UNJUDGED_DAYS;
};
// The moment a finding's own dates give, and which of the two ways gave it. None when no source states a
// month or a day and no passage states a day it falls due.
export function endFromDates(finding: Dated): { until: number; by: 'due' | 'source' } | undefined {
  const shown = finding.sources
    .map((source) => source.date)
    .filter(toTheMonth)
    .sort((a, b) => span(a)[1] - span(b)[1])
    .at(-1);
  const date = anyDate(finding.date) ? finding.date : undefined;
  const stated = date !== undefined && finding.sources.some((source) => statesDate(source.passage ?? '', date, anyDate(source.date) ? source.date : undefined));
  if (date !== undefined && stated && (!shown || span(date)[0] > span(shown)[0])) return { until: span(date)[1], by: 'due' };
  return shown ? { until: span(shown)[1] + daysOf(finding) * DAY_MS, by: 'source' } : undefined;
}
// The moment a finding stops standing: the one saved with it, or the one its own dates give. None for a
// resolved finding and for one nothing dates.
export function standsUntil(finding: Dated): number | undefined {
  if (finding.state === 'resolved') return undefined;
  const saved = typeof finding.currentUntil === 'string' ? Date.parse(finding.currentUntil) : NaN;
  return Number.isNaN(saved) ? endFromDates(finding)?.until : saved;
}
// Whether a finding is one a rep can still raise as it is recorded, at the moment asked.
export const stands = (finding: Dated, nowMs: number): boolean => {
  const until = standsUntil(finding);
  return until !== undefined && until > nowMs;
};
const RANK: Record<string, number> = { strong: 0, moderate: 1, weak: 2 };
// The date a finding is listed by: when it happened or falls due, or else its latest source's date.
export const listedDate = (finding: Dated): string => finding.date ?? finding.sources.map((source) => source.date).filter(Boolean).sort().at(-1) ?? '';
// The finding that leads at the moment asked, or none. The one the research named leads for as long as it
// stands. Once it does not, the best of those that still stand leads in its place, with no new research:
// the best supported, and among equals the most recent. When nothing stands, nothing leads. A finding
// that does not lead is still on the account to be read.
export function leadOf<T extends Dated>(findings: T[], top: string | undefined, nowMs: number): T | undefined {
  const standing = findings.filter((finding) => stands(finding, nowMs));
  return (top === undefined ? undefined : standing.find((finding) => finding.id === top)) ?? [...standing].sort((a, b) => (RANK[a.strength ?? ''] ?? 3) - (RANK[b.strength ?? ''] ?? 3) || listedDate(b).localeCompare(listedDate(a)))[0];
}
