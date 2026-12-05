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
//                              its own dates, below, exactly as a new record is worked out. A saved moment
//                              that is the end of the finding's own `date` was saved as a day it falls
//                              due. It is kept only while a passage states that day by this rule as it now
//                              is, and otherwise the finding is read by its latest source (standsUntil).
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
//
// One more thing is read here, for the same reason: whether a saved recommendation still has the findings
// it was written from (retiredSupport, at the end). The research can take a finding off the page, and
// keeps it among the retired. A recommendation that cites such a finding was written from a claim the
// account no longer publishes, so the agent and the page both withhold it until one is recorded again.
export const UNJUDGED_DAYS = 30;
export const MOST_DAYS = 92;
export const DAY_MS = 864e5;
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// What the rule reads of a finding. Both apps' own finding types fit it.
export type Dated = { id?: string; state?: string; strength?: string; date?: string; usefulDays?: number; currentUntil?: string; sources: { date?: string; passage?: string }[] };
// What the rule reads of the one source a saved reason to write now was recorded on.
export type Basis = { passage?: string; date?: string; event?: string; until?: string };

const anyDate = (date: unknown): date is string => typeof date === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(date);
const toTheMonth = (date: unknown): date is string => anyDate(date) && date.length >= 7;
// The period a date names: from its first moment to the first moment after it.
export const span = (date: string): [number, number] => {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  return [Date.UTC(year, (month || 1) - 1, dayOfMonth || 1), dayOfMonth ? Date.UTC(year, month - 1, dayOfMonth + 1) : month ? Date.UTC(year, month, 1) : Date.UTC(year + 1, 0, 1)];
};
// Whether a sentence tells of the date in it as over, from the words before the date and the words after
// it. The verb nearest the date decides: the last one before it, and when none comes before it, the first
// one after. “Is switched off on” and “will be completed by” look ahead. “Ended on” and “we completed the
// migration on” look back, and so does “last December”. Tense is read no further than that. A word in
// “-ed” that only describes (“the scheduled cutover”, “self-hosted runners”) is passed over, and words
// with no such verb at all (“Apply by”) tell of nothing as over. A shortened “is”, “are” or “will” counts
// only straight before the word it helps (“it’s scheduled for”), since “’s” is far more often a
// possessive: “the team’s pilot ended on” looks back.
const OVER = new Set(['was', 'were', 'did', 'had', 'went', 'took', 'began', 'ran', 'came', 'saw', 'broke', 'fell', 'ago']);
const AHEAD = new Set(['is', 'are', 'am', 'be', 'being', 'will', 'shall', 'must', 'should']);
const SHORTENED = new Set(['s', 're', 'll']);
const NAMING = new Set(['the', 'a', 'an', 'our', 'their', 'its', 'his', 'her', 'my', 'your', 'every', 'each', 'any', 'no', 'of', 'with', 'by', 'in', 'for']);
const wordsIn = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
function toldAsOver(before: string[], after: string[]): boolean {
  if (before.at(-1) === 'last' || /^(of )?last year( |$)/.test(after.join(' '))) return true;
  const told = (words: string[], at: number): boolean | undefined => {
    const word = words[at] ?? '';
    if (OVER.has(word)) return true;
    if (AHEAD.has(word)) return false;
    if (word.includes('-') || word.length < 5 || !/[^e]ed$/.test(word)) return undefined;
    const [helper, oneBack] = [words[at - 1] ?? '', words[at - 2] ?? ''];
    if (AHEAD.has(helper) || SHORTENED.has(helper) || AHEAD.has(oneBack)) return false;
    return NAMING.has(helper) ? undefined : true;
  };
  for (let at = before.length - 1; at >= 0; at--) {
    const answer = told(before, at);
    if (answer !== undefined) return answer;
  }
  for (let at = 0; at < after.length; at++) {
    const answer = told(after, at);
    if (answer !== undefined) return answer;
  }
  return false;
}
// Whether words state a date, at the precision given and no finer. A date is stated when it is written as
// one date: a year by its number, a month by its English name, a day by its number beside the month's
// name (“December 11”, “11 Dec”, “the 11th of December”), or the whole day as YYYY-MM-DD. A month, a
// number and a year that only share a passage state nothing: “11 vendors in December” is not December 11,
// and the year written with some other date is not this date's year.
//
// The year is the one written with the date, when one is: “December 11, 2025” is never a later December.
// Words that name no year take it from the date they were written on, and the date meant is then the next
// one after that. So “by December 11” in a page from an earlier year is not this December. That reading
// holds only for words that look ahead. Words that tell of the date as over (toldAsOver) mean the one
// before they were written, which is no date still to come.
//
// In doubt the date is not stated. Whoever asked then reads the record by its source's own date, so a date
// that words do not plainly set makes nothing more pressing than its source does.
export function statesDate(text: string, date: string, written?: string): boolean {
  if (!anyDate(date)) return false;
  const words = text.normalize('NFKC');
  const [year, month, dayOfMonth] = date.split('-');
  const left = '(?<![\\p{L}\\p{N}])';
  const right = '(?![\\p{L}\\p{N}])';
  if (!month) return new RegExp(left + year + right, 'u').test(words);
  if (dayOfMonth && new RegExp(`(?<!\\d)${year}[-/.\\u2010-\\u2015]${month}[-/.\\u2010-\\u2015]${dayOfMonth}(?!\\d)`, 'u').test(words)) return true;
  const name = MONTHS[Number(month) - 1];
  if (!name) return false;
  // “May” is a month only with its capital: “the remaining 11 may slip” names none.
  const named = name === 'may' ? 'M(?:ay|AY)' : `(?:${name}|${name.slice(0, 3)}\\.?)`;
  const numbered = (day: string) => `${day}(?:st|nd|rd|th)?${right}`;
  // A year written with the date, after it and in the same sentence: “, 2026”, “ 2026”, “ of 2026”.
  const yearToo = `(?:[^\\p{L}\\p{N}.!?;\\n]+(?:of\\s+)?((?:19|20)\\d{2})${right})?`;
  const shapes = dayOfMonth
    ? [`${named}\\s+(?:the\\s+)?${numbered('0?' + Number(dayOfMonth))}`, `${numbered('0?' + Number(dayOfMonth))}\\s+(?:of\\s+)?${named}${right}`]
    : [`${named}${right}(?:\\s+(?:the\\s+)?${numbered('\\d{1,2}')})?`];
  const from = anyDate(written) ? span(written)[0] : undefined;
  const follows = from !== undefined && span(date)[0] >= from && span(date)[0] < from + 366 * DAY_MS;
  const stop = /[.!?;]\s|\n/u;
  for (const shape of shapes) {
    const pattern = new RegExp(left + shape + yearToo, name === 'may' ? 'gu' : 'giu');
    for (let found = pattern.exec(words); found; found = pattern.exec(words)) {
      if (found[1]) {
        if (found[1] === year) return true;
        continue;
      }
      if (!follows) continue;
      const before = words.slice(0, found.index).split(stop).at(-1) ?? '';
      const after = words.slice(found.index + found[0].length).split(stop)[0] ?? '';
      if (!toldAsOver(wordsIn(before), wordsIn(after))) return true;
    }
  }
  return false;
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
//
// One saved moment is read again and not taken as it was saved: the end of the finding's own `date`, which
// is what a day it falls due was saved as. How words state a date has been held more closely since some of
// those were saved, so such a moment is kept only while a passage of the finding still states that day.
// Where none does, the finding is read by its latest source, as it is worked out when saved today. Nothing
// is researched again for that and the record is not rewritten. Every other saved moment is used as it is.
export function standsUntil(finding: Dated): number | undefined {
  if (finding.state === 'resolved') return undefined;
  const saved = typeof finding.currentUntil === 'string' ? Date.parse(finding.currentUntil) : NaN;
  const own = endFromDates(finding);
  const savedAsDue = anyDate(finding.date) && saved === span(finding.date)[1];
  return Number.isNaN(saved) || (savedAsDue && own?.by !== 'due') ? own?.until : saved;
}
// Whether a finding is one a rep can still raise as it is recorded, at the moment asked.
export const stands = (finding: Dated, nowMs: number): boolean => {
  const until = standsUntil(finding);
  return until !== undefined && until > nowMs;
};
// Whether a saved reason to write now is still carried by the source it was recorded on, at the moment
// asked: before the moment saved with it, which is compared as it was saved. A reason recorded on an event
// its passage states is read again in one respect, as a finding's due day is above: it is carried only
// while that passage still states the event by this rule as it now is. A reason recorded on its source
// being recent names no event and is read by its moment alone, as it always was.
export const reasonStands = (basis: Basis | undefined, nowMs: number): boolean =>
  basis !== undefined && Date.parse(basis.until ?? '') > nowMs && (basis.event === undefined || statesDate(basis.passage ?? '', basis.event, basis.date));
const RANK: Record<string, number> = { strong: 0, moderate: 1, weak: 2 };
// The date a finding is listed by: when it happened or falls due, or else its latest source's date.
export const listedDate = (finding: Dated): string => finding.date ?? finding.sources.map((source) => source.date).filter(Boolean).sort().at(-1) ?? '';
// The finding that leads at the moment asked, or none. The one the research named leads for as long as it
// stands. Once it does not, the best of those that still stand leads in its place, with no new research:
// the best supported, and among equals the most recent. When nothing stands, nothing leads. A finding
// that does not lead is still on the account to be read.
//
// More than one finding can be named, in the order they are to be asked: the one the recommended outreach
// was recorded to lead with (rankedLead, below), then the one the signals research named. The first of
// them that stands leads. A caller hands the first over only while that recommendation is one a rep may
// be shown, so the list of signals and the recommendation beside it are read from one decision.
export function leadOf<T extends Dated>(findings: T[], top: string | undefined | (string | undefined)[], nowMs: number): T | undefined {
  const standing = findings.filter((finding) => stands(finding, nowMs));
  for (const name of Array.isArray(top) ? top : [top]) {
    const named = name === undefined ? undefined : standing.find((finding) => finding.id === name);
    if (named) return named;
  }
  return [...standing].sort((a, b) => (RANK[a.strength ?? ''] ?? 3) - (RANK[b.strength ?? ''] ?? 3) || listedDate(b).localeCompare(listedDate(a)))[0];
}
// What the rule reads of a saved recommendation: the findings it cites, the one its reason to write now
// was recorded on, and the comparison it was recorded with, when it has one.
export type Advice = { findings?: unknown; whyNowBasis?: { finding?: unknown } | null; ranking?: { lead?: unknown } | null };
// The finding a saved recommendation was recorded to lead with, or none. Only a recommendation recorded
// with its comparison carries one. A record saved before that was kept has none, and is read as it always
// was: the finding the signals research named leads.
export const rankedLead = (advice: Advice | undefined | null): string | undefined => (advice && advice.ranking && typeof advice.ranking.lead === 'string' ? advice.ranking.lead : undefined);
// Whether a saved recommendation was recorded with its comparison, which is what makes its person the
// account's one answer to who a rep starts with. An earlier record is not, and the first contact the
// buying-group pass named stands beside it as before.
export const ranked = (advice: Advice | undefined | null): boolean => Boolean(advice && advice.ranking && typeof advice.ranking === 'object');
// What the rule reads of a finding to say whose own words it is in.
export type Told = { people?: ({ key?: string } | null)[]; sources: ({ relation?: string; author?: { key?: string } | null } | null)[] };
// The people a finding is first-hand from: each person it names who is published on the account and wrote
// one of its sources themselves, as the record holds that source (an employee's own statement, joined to
// that person by key). It is read from the record and from nothing else: no word in a title or a passage
// is looked for, and a name alone joins nobody. A finding about a team that a colleague commented on is
// first-hand from that colleague only when the finding names them.
export function ownWords(finding: Told, published: string[]): string[] {
  const named = new Set((finding.people ?? []).map((person) => person?.key).filter((key): key is string => typeof key === 'string' && published.includes(key)));
  const wrote = finding.sources.filter((source) => source?.relation === 'employee_statement').map((source) => source?.author?.key);
  return [...new Set(wrote.filter((key): key is string => typeof key === 'string' && named.has(key)))];
}
// The findings a saved recommendation was written from that the research has since taken off the page:
// each one it cites, or rests its reason to write now on, that is among the retired and not among the
// published. `published` and `retired` are the two lists of the saved signals, read as they come.
//
// A recommendation with any such finding is stale. Its sentences were written from all the findings it
// cites together, so it is withheld whole, with its reason, also when other findings it cites are still
// published. Nothing on the record is changed for that: the recommendation stays as it was saved, and it
// is read again if the finding is published again, or replaced when one is recorded again.
//
// Only a finding the record holds as retired counts. A recommendation that cites nothing was written
// without one and is never stale by this. An id the record holds nowhere says nothing either way, and is
// read as it was before findings could be retired.
export function retiredSupport(advice: Advice | undefined | null, published: unknown, retired: unknown): string[] {
  const ids = (list: unknown): string[] => (Array.isArray(list) ? list.map((entry) => (entry && typeof entry === 'object' ? (entry as { id?: unknown }).id : undefined)).filter((id): id is string => typeof id === 'string') : []);
  const off = ids(retired);
  if (!advice || !off.length) return [];
  const on = ids(published);
  const cited = [...(Array.isArray(advice.findings) ? advice.findings : []), advice.whyNowBasis ? advice.whyNowBasis.finding : undefined].filter((id): id is string => typeof id === 'string');
  return [...new Set(cited)].filter((id) => off.includes(id) && !on.includes(id));
}
