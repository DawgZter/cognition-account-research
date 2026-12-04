// What a page says about a lookup or a run that could not do its work, as a rep reads it.
//
// The agent saves why a lookup did not run in the words that help whoever runs the server: the setting to
// change, the play file it stands for, what to install. That record stays exactly as it was saved, and the
// agent goes on reading it. A page is read by a rep, who can act on none of that, and a saved run is old:
// the setting it names may have been put right since. So a page says what happened in that run and
// nothing about how the server is set up, then or now. The status drawn beside the words (skipped, failed)
// is untouched, so the fact that a lookup did not run is never lost.

// A sentence is an operator's only when it is recognisably one of the agent's own diagnostics. Research
// is full of the same kinds of word: a team evaluates a CLI, a blog post names CI_JOB_TOKEN or
// GITHUB_TOKEN. So nothing here matches a kind of word. Each pattern is one of three things.
//
// The agent's own settings, by name: the ones its diagnostics name (apps/agent/lib/deepline.ts,
// theorg.ts, x-search.ts, prose.ts, research.ts). A public identifier such as GITHUB_TOKEN is not one of
// them, since a source can be about it.
const OWN_SETTING = /\b(?:COMPANY_(?:PROFILE|PEOPLE|PHOTOS)_PLAY|PROFILE_PHOTO_PLAY|DEEPLINE_[A-Z0-9_]+|THE_ORG_API_KEY|XAI_API_KEY|PROSE_API_KEY|ZOOMINFO_ORG_CHART[A-Z0-9_]*|ORG_CHART_SOURCE|ORG_PHOTO_[A-Z0-9_]+|RESEARCH_(?:MODEL|MAX_[A-Z0-9_]+)|ACCOUNT_STORE[A-Z0-9_]*|BLOB_READ_WRITE_TOKEN)\b/;
// Any setting's name, for the instructions below, which are told by their wording and not by the name.
const NAME = '[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+';
const SETUP = [
  OWN_SETTING,
  // An instruction to whoever runs the server, in the forms the agent writes one: a whole sentence that
  // opens with the verb. "Set X to …", "Check X.", "Setting GITHUB_TOKEN raises the limit."
  new RegExp(`^Set ${NAME} to\\b`),
  new RegExp(`^Check ${NAME}\\.?$`),
  new RegExp(`^Setting ${NAME} raises the limit\\b`),
  // The agent's diagnostics about its own plays, its own CLI and the server it runs on.
  /\b[\w-]+\.play\.ts\b/,
  /\bsaved Deepline plays?\b/i,
  /\bDeepline CLI\b/i,
  /\bthe CLI (?:stopped without a result|exited with code)\b/i,
  /^This server sends unsigned requests\b/,
  /\bnot (?:configured|set up) on this server\b/i,
  /\bnot packaged with this server\b/i,
];
export const forOperator = (text: string) => SETUP.some((pattern) => pattern.test(text));

// What was being read, told from the setting or the play the saved words name.
const SUBJECTS: [RegExp, string][] = [
  [/COMPANY_PROFILE_PLAY|company-profile\.play/, 'Company profile'],
  [/COMPANY_PEOPLE_PLAY|company-people\.play/, 'People list'],
  [/photo/i, 'Profile photos'],
  [/THE_ORG_/, 'Reporting lines'],
  [/XAI_/, 'X search'],
  [/GITHUB_/, 'GitHub'],
];
const sentences = (text: string) => text.trim().split(/(?<=[.!?])\s+/).filter(Boolean);

// The outcome of something that failed or was skipped. Words a rep can read are returned as they are.
// Sentences written for an operator are left out. When the saved words open with one, or are nothing
// else, the outcome opens with what was unavailable and in which run: "Company profile unavailable in
// this run." `subject` names what was being read when the saved words do not say, and `when` names the
// run for a surface that is not inside one, such as the Org chart tab ("in the latest run").
export function plainOutcome(text: string | undefined, subject = 'Lookup', when = 'in this run'): string {
  if (!text?.trim()) return '';
  const parts = sentences(text);
  const dropped = parts.filter(forOperator);
  if (!dropped.length) return text;
  const kept = parts.filter((part) => !forOperator(part));
  const named = SUBJECTS.find(([pattern]) => pattern.test(dropped.join(' ')))?.[1] ?? subject;
  const unavailable = `${named} unavailable ${when}.`;
  if (!kept.length) return unavailable;
  return forOperator(parts[0]) ? unavailable + ' ' + kept.join(' ') : kept.join(' ');
}
// Prose the research wrote about a run that went through, such as its summary. A sentence that passes on
// an operator's diagnostic is left out, and nothing is put in its place: the lookup it is about says how
// it ended in the run's own list.
export const withoutSetup = (text: string | undefined): string => (text?.trim() ? (sentences(text).some(forOperator) ? sentences(text).filter((part) => !forOperator(part)).join(' ') : text) : '');
