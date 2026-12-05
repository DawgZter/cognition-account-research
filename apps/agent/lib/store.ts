// The account store. One JSON document per researched domain, written only by the agent and read by the web app.
// apps/web/lib/live.ts reads the same documents, so a change to these shapes needs a matching change there.
//
// Two places can hold the documents. A local workspace keeps them as files under work/accounts. A deployed
// server has no disk that outlives a request, so it keeps them in a private Vercel Blob store that the
// web app reads with the same token: <prefix>/<domain>.json and <prefix>/photos/<domain>/<file>.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export const SCHEMA = 1;

export type FieldStatus = 'pending' | 'found' | 'missing' | 'error' | 'skipped';
export type ContactField = {
  status: FieldStatus;
  value?: string;
  source?: string;
  validated?: boolean;
  validation?: string;
  lineType?: string;
  detail?: string;
  checkedAt?: string;
};
// A portrait saved beside the account. The image is copied once from the person's own LinkedIn profile,
// after the profile is checked against their name, so pages never depend on an expiring provider link.
// `tried` lists the sources asked, so a missing photo reads as what was looked up and never as a fact about the person.
export type Photo = { status: FieldStatus; file?: string; type?: string; source?: string; detail?: string; tried?: string[]; checkedAt?: string };
export type BuyingRole = {
  label: string;
  // "title" means inferred from the job title alone. "evidence" needs a statement a rep can check.
  basis: 'title' | 'evidence';
  rationale: string;
};
export type OrgPlacement = { department?: string; jobFunction?: string; tier?: number; subTier?: number; lastUpdated?: string; source: string };
export type Person = {
  key: string;
  name: string;
  firstName: string;
  lastName: string;
  title: string;
  linkedinUrl?: string;
  location?: string;
  source: string;
  confidence?: string;
  needsReview?: boolean;
  // The search questions that returned this person.
  foundBy: string[];
  evidence: { role: string[]; company: string[]; identity: string[] };
  observedAt: string;
  // Present once the person is published to the account page.
  publishedAt?: string;
  buyingRole?: BuyingRole;
  relevance?: string;
  team?: string;
  email: ContactField;
  phone: ContactField;
  photo?: Photo;
  org?: OrgPlacement;
};
// One profile a semantic people search returned, as the search provider's record of the profile states
// it. `stated` is that record's word for a current position at a company with the account's name or
// company page. It is an association and never proof that the person works at the account: a lead is
// not a person on the account until a lookup scoped to the account's domain returns them.
export type SemanticLead = {
  // Place in the provider's ranking, from 1. Fit to the search and nothing else.
  rank: number;
  name: string;
  firstName: string;
  lastName: string;
  linkedinUrl?: string;
  location?: string;
  headline?: string;
  stated?: { title?: string; company: string; since?: string; by: 'company page' | 'company name' };
  // What the profile says about that position, as written there.
  profileSays?: string;
};
// `semantic` is present on a search of profiles by responsibility, which asks for no roles: the sentence
// searched, the profiles it returned, the people on the account they were matched to, and `unavailable`
// when this run could not have a semantic search at all, so it does not ask again.
export type Search = { at: string; question: string; roles: string[]; seniority?: string[]; limit: number; found: number; newPeople: number; missReason?: string; error?: string; semantic?: { query: string; keys: string[]; leads?: SemanticLead[]; unavailable?: boolean } };
export type OrgRow = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  title: string;
  department: string;
  jobFunction?: string;
  tier?: number;
  subTier?: number;
  lastUpdated?: string;
  accuracy?: number;
  personKey?: string;
  // Settled once by the org chart photo pass: the portrait, or what was tried, and the profile it resolved to.
  photo?: Photo;
  linkedinUrl?: string;
  location?: string;
  // What a people list says about this person working at the company now. A row from ZoomInfo carries
  // none: there the provider's own record is the evidence.
  employment?: Employment;
};
// A people index matches anyone with a current position at the company's domain: employees, and also
// investors, board members, advisers and people whose profile was never updated.
//   current      the index returned that position and it is the person's main one: the one the index
//                marks as default, their only current employer, or the one their headline title belongs to
//   affiliated   the index returned a current position here, and the person's main position is elsewhere:
//                an investor, a board member, an adviser or a second job. Confirmed, and not staff
//   unconfirmed  a match and no more: the index returned no position at the domain
// `detail` says what was returned, in words a rep can check. `function`, `seniority` and `employmentType`
// are the index's own reading of the position here. Nothing is read from the wording of a title.
export type Employment = {
  status: 'current' | 'affiliated' | 'unconfirmed';
  detail: string;
  positionTitle?: string;
  since?: string;
  function?: string;
  seniority?: string;
  employmentType?: string;
  currentEmployers?: number;
};
// A person-to-manager edge between two rows of the chart. Neither rows provider returns one, so nothing
// writes these. The reporting lines a provider does state are The Org's, and they are kept whole, with
// their own provenance, in the account's `orgTree` below.
export type ReportingLine = { person: string; manager: string; provider: string; recordedAt: string };
// One position on the reporting tree, as The Org returned it.
export type OrgTreeNode = {
  id: string;
  // The provider's own number for the position, kept so a line can be traced back to its record.
  positionId?: number;
  // Absent for a position the provider lists with nobody named in it. The position stays, so the chain
  // of managers through it is the one the provider stated.
  name?: string;
  title: string;
  // The position this one reports to, exactly as given. Null at the top of the chart. Never inferred.
  managerId: string | null;
  nodeType?: string;
  // Set by the agent, never by the provider: the looked-up person and the roster row this position is.
  // The Org gives a name and a title and no profile, so a position is joined only on its whole name, and
  // only when one position, at most one person and at most one row carry it (see linkOrgTree).
  personKey?: string;
  rowId?: string;
};
// The reporting tree of the company: who reports to whom, as one provider states it. It is saved beside
// the roster in `orgChart` and replaces none of it. Everyone already on the account stays where they are,
// and a person the tree does not name is simply not on it.
export type OrgTree = {
  status: 'not_run' | 'pending' | 'available' | 'unavailable' | 'error';
  provider: 'theorg';
  source: string;
  // The request the positions came from. It carries the domain and no credential.
  endpoint?: string;
  // "api": this server read them. "file": they were seeded from a saved response of the same request,
  // named in `file`, without a new call.
  origin?: 'api' | 'file';
  file?: string;
  // When the positions shown were read from the provider. A failed refresh keeps the earlier tree and
  // this date with it. `triedAt` is the latest attempt, whatever came of it, and `seededAt` is when a
  // saved response was written into the record.
  checkedAt?: string;
  triedAt?: string;
  seededAt?: string;
  detail?: string;
  // How many requests the latest read took, counting retries.
  attempts?: number;
  fetched?: { returned: number; kept: number; unnamed: number; repeated: number; dropped: number; tops: number; unlinked: number };
  nodes: OrgTreeNode[];
};
// Which provider the rows came from. ZoomInfo places people in departments and tiers. Deepline's people
// index lists who works at the company, with a title and no placement, so those rows carry no tier at all.
export type OrgProvider = 'zoominfo' | 'deepline';
export type OrgChart = {
  status: 'not_run' | 'pending' | 'available' | 'unavailable' | 'error';
  source: string;
  // Absent on records written before the second provider existed. Those are ZoomInfo's.
  provider?: OrgProvider;
  checkedAt?: string;
  detail?: string;
  company?: { id: string; name: string; website: string };
  totalReported?: number;
  filter?: string;
  truncated?: boolean;
  // What the latest read returned: the allowance, ZoomInfo's reported total, and the people actually kept.
  fetched?: { limit: number; companyTotal?: number; reported?: number; pages: number; returned: number; unique: number; repeated: number; unnamed: number; order: string };
  rows: OrgRow[];
  // Where the photo pass over the rows stands. A pass starts when a research tool or `npm run photos`
  // launches one, and runs on after the research run it was launched in, a batch at a time. "paused" means
  // rows are still waiting for the next launch. Nothing resumes it by itself.
  // `worker` names the durable pass that holds it, so two passes never work the same rows.
  photos?: { status: 'running' | 'paused' | 'done'; updatedAt: string; error?: string; worker?: string };
  // Only edges a provider states. Tier data never creates one, and neither does anything a model writes.
  reportingLines: ReportingLine[];
};
export type Step = { at: string; label: string; status: 'running' | 'done' | 'failed' | 'skipped'; detail?: string; source?: string };
export type Run = {
  id: string;
  kind: 'first' | 'refresh';
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  // "agent" is a reasoning model choosing each lookup. "scripted" is a fixed sequence with no model.
  mode: 'agent' | 'scripted';
  model: string;
  sessionId?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  error?: string;
  summary?: string;
  // Set when the scripted pass takes the run, so a message delivered twice cannot run it twice.
  claimedAt?: string;
  // Paid lookups started in this run, counted against the run's allowances: contact fields and portraits
  // for the buying group, and the batches and follow-up lookups of an org chart photo pass launched for it.
  // `sourceReads` and `githubReads` count the public pages and GitHub requests the signals research made.
  // `semanticSearches` counts the semantic people searches the run sent to the provider.
  lookups: { email: number; phone: number; photo?: number; orgPhotoBatches?: number; orgPhotoGaps?: number; sourceReads?: number; githubReads?: number; semanticSearches?: number };
  // The contact fields a lookup was started for in this run, as "<person key>:<field>", so none is bought twice.
  tried?: string[];
  // Held while one server reads the reporting tree for this run, so every other server working the run
  // waits for what it saves instead of asking the provider again. `by` names the read, `at` is when it
  // was taken, and a claim older than a read can last is one its holder left behind (see readOrgTree).
  treeRead?: { by: string; at: string };
  steps: Step[];
};
export type Coverage = { role: string; status: 'covered' | 'searched' | 'waiting' | 'limited'; people: string[]; note: string };
export type Gap = { at: string; question: string; reason: string };

// ---------------------------------------------------------------- Signals
// What the signals research found in public sources (lib/signals.ts). Everything here was read by this
// server in a run: a source is kept only when the page was fetched and the quoted passage is on it, or,
// for a page a signed-out reader cannot open, when a provider's own result for that page holds it (a
// receipt, below).
//
// How a source stands to the account decides what it can support. Only the first four can show that the
// company itself uses a tool. A page about the company's product working with a tool, or the company's
// own marketing, says what it sells and nothing about how its engineers work.
//   employee_statement   a named person at the company, in their own words: a post, a talk, an interview
//   company_engineering  the company's engineering blog, docs, changelog or handbook
//   own_repository       a file or commit in a repository of an organisation confirmed as the company's
//   job_posting          the company's own job description
//   vendor_claim         a tool vendor naming the company as a customer. The vendor's claim, dated
//   press                a third party reporting on the company
//   product_integration  the company's product integrates with, supports or resells the tool
//   marketing            the company's marketing or sales page
export type SourceRelation = 'employee_statement' | 'company_engineering' | 'own_repository' | 'job_posting' | 'vendor_claim' | 'press' | 'product_integration' | 'marketing';
export type SignalSource = {
  // The page a rep opens, and the same address in the form sources are compared by.
  url: string;
  canonical: string;
  title?: string;
  // Where it was published, as a reader would name it: "GitHub", "X", "LinkedIn", or the site's host.
  publisher: string;
  // When the source was published or last changed, as far as the source says: YYYY, YYYY-MM or YYYY-MM-DD.
  // Absent when the page gives no date. The day it was read is `readAt`, and never stands in for this.
  date?: string;
  // The words on the page this source is cited for, as they were found there.
  passage: string;
  // Who wrote or said it, when the page names them. `key` is set when that name is one person on the account.
  author?: { name: string; role?: string; key?: string };
  relation: SourceRelation;
  // Who or what the passage supports, in one plain sentence.
  supports: string;
  readAt: string;
  // How the passage was confirmed: "page" when this server read the page itself, "provider" when the
  // page needs a sign-in and a provider's result for it holds the passage. `provider` names that provider.
  // Absent on sources saved before receipts existed, which were all read as pages.
  checked?: 'page' | 'provider';
  provider?: string;
};
// What a provider returned for one public item, kept so the item can be cited when its page cannot be
// read without a sign-in: a LinkedIn post, comment or job, or a post on X. A receipt is written by the
// server from the provider's response and never from anything a model wrote. It holds the permalink, the
// item's own words, and the author and date when the provider gave them. It serves the run it was
// written in: a refresh searches again.
export type SourceReceipt = {
  url: string;
  canonical: string;
  provider: string;
  // What the item is, in the provider's terms: "post", "comment", "job".
  kind?: string;
  text: string;
  author?: { name: string; role?: string };
  // YYYY-MM-DD, YYYY-MM or YYYY, as the provider states it.
  date?: string;
  at: string;
  runId: string;
};
export type SignalPerson = { name: string; key?: string };
// What a finding changes for the rep, as the research judged it when it published the finding. A finding
// is published because it changes who a rep should contact, what they should bring up, or when, and this
// says which, whose pain or decision the matter is, and what the rep would do about it. It is the
// research's reading and no source: the page draws none of it, and the account agent reads it when it
// chooses who to recommend and what to raise. Absent on a record saved before it was asked.
export type RepBearing = { changes: ('who' | 'what' | 'when')[]; whose: string; action: string };
export type Finding = {
  id: string;
  title: string;
  // What the sources add up to, in one or two sentences a rep reads. `unknown` is what they leave open.
  summary: string;
  unknown?: string;
  kind: string;
  strength: 'strong' | 'moderate' | 'weak';
  // When it happened or falls due, when the sources say. Otherwise the latest dated source stands for it.
  date?: string;
  // How the finding stands in time, as the research judged it for this finding and no other. Both are
  // absent on a record saved before they were asked, and on one the research gave no judgement for.
  //   state       "resolved" once a source says the work is finished, shipped, cancelled or decided. A
  //               resolved finding stays as a record, leads nothing and carries no reason to write now.
  //               "open" says a source shows it still has to be carried.
  //   usefulDays  how many days after the source that shows it open the finding is still worth raising:
  //               a week or two for something that moves fast, about a month for most things, up to
  //               about three months for slow engineering work. Never a rule by kind (findingTiming in
  //               lib/signals.ts).
  state?: 'open' | 'resolved';
  usefulDays?: number;
  // The moment the finding stops being one a rep can raise as it is recorded: its days run out, or the
  // day a source says it falls due has passed. It is worked out when the finding is saved, from the two
  // fields above and its sources' own dates, by the rule in lib/finding-end.ts, which the page holds word
  // for word. Past it the finding stays as a record and no longer leads. Absent on a resolved finding and
  // on one no source dates to a month or a day, which stand at no time. Absent too on every record saved
  // before this was kept: such a record is read by the same rule from the dates it does hold, under the
  // short default, so it stops leading as a new record would and never because of the day it was read.
  // A reader takes it as saved, but for one saved as a due day: the end of `date` is kept only while a
  // passage of the finding still states that day (standsUntil in lib/finding-end.ts).
  currentUntil?: string;
  forRep?: RepBearing;
  people: SignalPerson[];
  team?: string;
  sources: SignalSource[];
  recordedAt: string;
  // The last run that read its sources again, and when.
  confirmedAt: string;
  runId: string;
};
// A finding the research took off the page: it judged that the finding does not change who a rep
// contacts, what they bring up or when, or that it is the same event as another finding (`into`, the one
// it was merged into). Nothing of it is deleted. It is kept whole, with the reason in the research's own
// words, so a later run knows what was already judged and can bring it back by publishing it again.
export type RetiredFinding = Finding & { retired: { at: string; runId: string; reason: string; into?: string } };
// A retirement the open run has decided on and not yet made. It is made when the run records how its
// signals research ended (finishSignals in lib/signals.ts) and at no other time, so a run that stops
// before then leaves every finding the account held where it was.
export type StagedRetirement = { id: string; reason: string; into?: string; at: string };
// One tool at one team. The same tool at two teams is two records, because adoption is a fact about a
// team: a pilot in one group says nothing about the group beside it.
//
// What one person does with a tool by themselves is a fact about that person and about no team. It is a
// record of its own, marked `scope: "personal"`: one named person, resting on their own words, with no
// team. `adoption` then says how far that person's own words go: in_use, evaluating (trying it out),
// mentioned or declined. It never says a team uses the tool, and every reader keeps the two apart. A
// record at a team has no `scope`, as every record saved before the mark was kept has none.
export type ProductSite = { domain: string; url: string; passage: string };
export type AgenticTool = {
  productSite?: ProductSite;
  id: string;
  name: string;
  vendor?: string;
  category: string;
  scope?: 'personal';
  // The team the sources name, or "Company-wide" only when a source says so. "Not stated" otherwise, and
  // always for one person's own use.
  team: string;
  //   in_use      a first-party source shows current use
  //   pilot       a bounded trial with a stated scope
  //   evaluating  the company says it is assessing the tool
  //   mentioned   named by an employee or a job post, with no statement of use
  //   reported    only a vendor or the press says so
  //   declined    a first-party source says it was tried and dropped, or ruled out
  adoption: 'in_use' | 'pilot' | 'evaluating' | 'mentioned' | 'reported' | 'declined';
  use: string;
  people: SignalPerson[];
  questions: string[];
  sources: SignalSource[];
  recordedAt: string;
  confirmedAt: string;
  runId: string;
};
// A GitHub organisation looked up for the account. `confirmed` says what was found to tie it to the
// company when it was saved: its profile lists the account's domain, or a page on the company's own site
// links to it. Whether it stands as the company's is read through lib/github-orgs.ts and never from this
// word alone: `site` stands only for an account that carries the company's name, and a record saved
// before that rule says `site` for every account a company page linked.
export type GithubOrg = { name: string; website?: string; confirmed?: 'profile' | 'site'; checkedAt: string };
// One post a published person wrote about their own work, as an earlier run kept it for that person's
// page. It is neither a finding nor a tool. Nothing writes one any more: a person's post is on the page
// only as a source of a finding or of a tool record, and no page lists these. The ones an account holds
// stay as they were saved, each confirmed as that person's own words, and a refresh judges them like any
// other post it reads (keptPosts in lib/signals.ts).
export type PersonPost = { id: string; person: { name: string; key: string }; source: SignalSource; recordedAt: string; confirmedAt: string; runId: string };
// A post the open run's searches returned that the research read and published nowhere, with why in a few
// words. It is the research's own note on its reading, shown to no rep, and it lasts the run.
export type PostLeftOut = { url: string; canonical: string; reason: string; at: string; runId: string };
export type Signals = {
  status: 'pending' | 'available' | 'error';
  // The run that last worked on them, and when it recorded its outcome.
  runId: string;
  startedAt: string;
  finishedAt?: string;
  detail?: string;
  // What is published: the page, the account agent and the drafting brief read these and no others.
  findings: Finding[];
  // What a run took off the page, the latest last. No reader of the page or of a draft is handed these.
  // Absent until a run retires one, which includes every record saved before findings could be retired.
  retired?: RetiredFinding[];
  // What the open run has decided to retire when it finishes. It belongs to that run alone: another
  // run's is never applied, and the next run starts without it.
  staged?: { runId: string; retire: StagedRetirement[] };
  tools: AgenticTool[];
  orgs: GithubOrg[];
  // Posts an earlier run kept for a person's page, which no run adds to now, and the open run's note of
  // the posts it read and left out. Both are absent on a record that never held one.
  posts?: PersonPost[];
  postsLeftOut?: PostLeftOut[];
  // Provider results of the open run that a source can be confirmed against. Absent until one is saved.
  receipts?: SourceReceipt[];
  // The finding the research names as the strongest current one. It is saved as named and leads only
  // while it stands (leadFinding in lib/signals.ts). The rest are read by date.
  top?: string;
  stopReason?: string;
};
// Who to write to and what about, as the account agent put it together from the verified people and the
// findings. One person, one or two sentences, and the findings they rest on. `whyNow` is optional, and
// `whyNowBasis` is what it was recorded on: one cited finding, one source of it that a rep can open, and
// that source's passage. Either the source was recent enough for this reason (`date`, and `days`, the
// number of days from that date the reason was given to stay useful), or its passage states an event that
// had not passed (`event`, at the precision the passage gives it). `until` is the moment that basis runs
// to: `days` after the source's date, or the end of the event. A reader shows the reason only before
// then, never once its finding is recorded as resolved, and never looks for another source to hold it up
// (presentBasis and standingOutreach in lib/signals.ts). A record saved while every recent source stood
// for a quarter has a `date` and no `days`, and its `until` is honoured as it was saved. A record saved
// before any of this was checked has a reason and no basis, and its reason is not shown. A reason recorded
// on an `event` is shown only while the passage saved here still states that event (reasonStands in
// lib/finding-end.ts), so one saved before a date had to be written as one date is withheld on read.
// Nothing here is a draft: the rep writes the message.
//
// `posts` are posts the recommended person wrote that explain the recommendation: why they are the one
// to ask, or where the question comes from. Each is saved whole from the account's own verified copy of
// it when the recommendation is recorded (ownPosts in lib/signals.ts), so it is drawn from here and from
// no list of posts: its address, the same address in the form sources are compared by, the day it was
// written, its own words, and the person it was confirmed as the words of. A reader shows it only while
// it still stands as theirs (linkedPostStands in lib/x-authorship.ts). Absent on a recommendation that
// links none, which includes every one saved before a post could be linked.
export type WhyNowBasis = { finding: string; url: string; passage: string; date?: string; days?: number; event?: string; until: string };
export type OutreachPost = { url: string; canonical: string; date: string; passage: string; author: { name: string; key: string } };
// The comparison a recommendation was recorded with (rankingFor in lib/signals.ts). It is the account
// agent's one decision on which finding a rep raises first and who they start with, saved with what the
// record showed at that moment, so the decision can be read back beside its evidence. Every reader takes
// the lead and the first contact from here while the recommendation is one a rep may be shown: the
// Signals list, the overview, the Slack card and the drafting brief (leadOf and ranked in
// lib/finding-end.ts). Absent on a recommendation saved before it was kept, which is read as before.
//   lead        the finding raised first, one of those cited that stood on the day. Absent when the
//               recommendation rests on no finding that stood
//   why         the agent's sentence on why that one leads, when it gave one
//   setAside    the other findings it weighed, each with why it does not lead. `ground` is there when the
//               finding set aside is first-hand and the lead is not, and names what the record shows for
//               that: `deadline`, with the day a passage of the lead states (`date`), or `team_blocker`,
//               with the one source of the lead in the team's own voice that the agent read as saying so
//               (`source` and its `passage`, as saved)
//   contactWhy  why the person recommended is somebody other than the one whose own words the lead is in
//   compared    what stood on the day, as the record showed it: how each stood and until when, its latest
//               source's date, and the published people it is first-hand from (ownWords)
//   basis       whether a research run recorded it, or a re-evaluation of the saved record (below)
export type RankingGround = 'deadline' | 'team_blocker';
export type RankedFinding = { finding: string; stands: 'current' | 'due'; until?: string; latestSource?: string; ownWords: string[] };
export type Ranking = {
  lead?: string;
  why?: string;
  setAside?: { finding: string; because: string; ground?: RankingGround; source?: string; passage?: string; date?: string }[];
  contactWhy?: string;
  compared: RankedFinding[];
  basis: 'research' | 'reevaluation';
};
export type Outreach = { person: string; message: string; whyNow?: string; whyNowBasis?: WhyNowBasis; findings: string[]; posts?: OutreachPost[]; at: string; runId: string; ranking?: Ranking };
// A re-evaluation of the recommended outreach from the saved record alone (lib/reevaluate.ts). It is not a
// research run: `run` is untouched, no lookup tool works inside it, and it is listed in no history. It
// lets one thing happen, the account agent recording the recommendation again, for as long as it is open:
// the first one, and then the others kept beside it. `before` is who and what led when it was asked for,
// with the people the others were shown for when there were any (`others`), and `outcome` how it ended:
// `recorded` when a recommendation was saved in it, `unchanged` when its turn ended without one, and
// otherwise how the turn failed. `othersRecordedAt` is when its turn decided the others again, a list or
// none. Absent on one that recorded the first, the others are as an earlier turn kept them. A
// re-evaluation still open long after it began is read as ended (reevaluating in lib/signals.ts).
export type Reevaluation = {
  id: string;
  startedAt: string;
  model?: string;
  sessionId?: string;
  before: { person?: string; lead?: string; findings?: string[]; others?: string[] };
  recordedAt?: string;
  othersRecordedAt?: string;
  closedAt?: string;
  outcome?: 'recorded' | 'unchanged' | 'failed' | 'cancelled';
  error?: string;
  summary?: string;
};
export type Identity = {
  status: 'pending' | 'resolved' | 'unresolved' | 'error';
  source: string;
  checkedAt?: string;
  detail?: string;
  name?: string;
  // What the company does, in a provider's own words, with the provider and the day it was read. The
  // company lookup returns facts and no description, so this comes from its own lookup and is absent when
  // that returned none. `summary` is a shorter statement of the same when the provider holds one.
  description?: string;
  summary?: string;
  descriptionSource?: string;
  describedAt?: string;
  linkedinUrl?: string;
  industry?: string;
  headcount?: number;
  hq?: string;
  hqCountry?: string;
  foundedYear?: number;
  totalFundingUsd?: number;
  fundingStage?: string;
  lastFundingDate?: string;
};
export type Account = {
  schema: number;
  domain: string;
  createdAt: string;
  updatedAt: string;
  identity: Identity;
  run: Run;
  history: Pick<Run, 'id' | 'kind' | 'status' | 'mode' | 'model' | 'startedAt' | 'finishedAt' | 'error'>[];
  // Everyone a lookup returned. Only people with publishedAt appear on the account page.
  people: Record<string, Person>;
  searches: Search[];
  orgChart: OrgChart;
  // Absent on an account no run has read a reporting tree for, which includes every record saved before
  // the tree existed. A refresh reads it.
  orgTree?: OrgTree;
  recommendation?: { person: string; rationale: string; basis: 'agent' | 'scripted'; at: string };
  coverage: Coverage[];
  gaps: Gap[];
  stopReason?: string;
  // Absent on an account no run has researched public signals for, which includes every record saved
  // before that research existed, and every scripted pass. The page then says they are not collected.
  signals?: Signals;
  outreach?: Outreach;
  additionalOutreach?: Outreach[];
  // The latest re-evaluation of the recommended outreach from the saved record. Absent until one is asked for.
  reevaluation?: Reevaluation;
};

// ---------------------------------------------------------------- Location
// Both apps default to <repository>/work/accounts, which the repository already ignores.
function repositoryRoot(from = process.cwd()) {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'apps', 'web', 'package.json'))) return dir;
    if (dirname(dir) === dir) return resolve(from);
  }
}
// A deployed server (Vercel sets VERCEL) always uses the Blob store: a file written there is gone with the
// request. Anywhere else the files are used unless ACCOUNT_STORE=blob asks for the hosted store, so a
// token that happens to be in a local environment never sends local research to the hosted records.
export type StoreKind = 'files' | 'blob';
export const storeKind = (env: NodeJS.ProcessEnv = process.env): StoreKind => (env.ACCOUNT_STORE === 'blob' || (env.VERCEL && env.ACCOUNT_STORE !== 'files') ? 'blob' : 'files');
export const storeDir = () => (process.env.ACCOUNT_STORE_DIR ? resolve(process.env.ACCOUNT_STORE_DIR) : join(repositoryRoot(), 'work', 'accounts'));
// Where the hosted records sit inside the Blob store. A preview deployment can be given its own prefix
// so it never writes over production's accounts.
export const blobPrefix = (env: NodeJS.ProcessEnv = process.env) => (env.ACCOUNT_STORE_PREFIX || 'accounts').replace(/^\/+|\/+$/g, '');
const safeDomain = (domain: string) => {
  if (!/^[a-z0-9.-]+$/.test(domain) || domain.includes('..')) throw new Error('Not a normalized domain: ' + domain);
  return domain;
};
// Portraits for one account, as <person key>.<extension>. Files only: the hosted store has no directories.
export const photoDir = (domain: string) => join(storeDir(), 'photos', safeDomain(domain));
const fileFor = (domain: string) => join(storeDir(), safeDomain(domain) + '.json');
const blobFor = (domain: string) => `${blobPrefix()}/${safeDomain(domain)}.json`;
const photoBlobFor = (domain: string, file: string) => {
  if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(file)) throw new Error('Not a portrait file name: ' + file);
  return `${blobPrefix()}/photos/${safeDomain(domain)}/${file}`;
};

// ---------------------------------------------------------------- Hosted store
// The few Blob calls the store makes. Tests replace them with an in-memory stand-in.
export type BlobClient = {
  // The document and the version it was read at, or null when there is none.
  read(path: string): Promise<{ text: string; version: string } | null>;
  // Writes only if the document is still at `version` (null: only if it does not exist yet).
  // Resolves false when someone else wrote first, so the caller reads again and reapplies its change.
  write(path: string, text: string, version: string | null): Promise<boolean>;
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
};
let injected: BlobClient | null = null;
export const setBlobClient = (client: BlobClient | null) => void (injected = client);
// The version a write must name for a document that was read.
//
// A GET of a record large enough to be compressed in transit answers with a weak validator, W/"hash".
// HEAD, list and the store's own comparison use the strong form, "hash", for that same version. A write
// that names the weak form is refused every time, as if someone else had written first. So the version
// kept from a read is always the strong form: the hash is the same, only the transport marker is dropped.
export const writeVersion = (etag: string) => etag.trim().replace(/^W\//i, '');

// The part of the Blob SDK the store uses. Tests pass a stand-in that behaves like the real store.
export type BlobSdk = {
  get(path: string, options: { access: 'private'; token: string; useCache: false }): Promise<{ statusCode: number; stream: ReadableStream<Uint8Array> | null; blob: { etag: string } } | null>;
  put(path: string, body: string | Buffer, options: { access: 'private'; token: string; contentType: string; addRandomSuffix: false; ifMatch?: string; allowOverwrite?: boolean }): Promise<unknown>;
  list(options: { prefix: string; token: string; cursor?: string; limit: number }): Promise<{ blobs: { pathname: string }[]; hasMore: boolean; cursor?: string }>;
  BlobPreconditionFailedError: new (...args: any[]) => Error;
};
export function blobClientFor(blob: BlobSdk, token: string): BlobClient {
  const access = 'private' as const;
  return {
    async read(path) {
      // Read from origin, never the CDN: a change is applied to exactly what was read.
      const found = await blob.get(path, { access, token, useCache: false });
      if (!found || found.statusCode !== 200 || !found.stream) return null;
      return { text: await new Response(found.stream).text(), version: writeVersion(found.blob.etag) };
    },
    async write(path, text, version) {
      try {
        await blob.put(path, text, { access, token, contentType: 'application/json', addRandomSuffix: false, ...(version ? { ifMatch: writeVersion(version) } : { allowOverwrite: false }) });
        return true;
      } catch (error) {
        // Written by someone else since the read, or created by someone else a moment ago.
        if (error instanceof blob.BlobPreconditionFailedError) return false;
        if (!version && /already exists|allowOverwrite/i.test(String((error as Error)?.message))) return false;
        throw error;
      }
    },
    async put(path, bytes, contentType) {
      await blob.put(path, Buffer.from(bytes), { access, token, contentType, addRandomSuffix: false, allowOverwrite: true });
    },
    async list(prefix) {
      const paths: string[] = [];
      for (let cursor: string | undefined; ; ) {
        const page = await blob.list({ prefix, token, cursor, limit: 1000 });
        paths.push(...page.blobs.map((entry) => entry.pathname));
        if (!page.hasMore || !page.cursor) return paths;
        cursor = page.cursor;
      }
    },
  };
}
let real: Promise<BlobClient> | null = null;
// The SDK is loaded on first use, so a local run that never touches the hosted store never loads it.
// Exported for the outreach documents (lib/outreach.ts), which sit beside the accounts in the same store.
export function blobClient(): Promise<BlobClient> {
  if (injected) return Promise.resolve(injected);
  return (real ??= (async () => {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token)
      throw new Error('The hosted account store is not configured: connect a private Vercel Blob store to this project so BLOB_READ_WRITE_TOKEN is set.');
    return blobClientFor((await import('@vercel/blob')) as unknown as BlobSdk, token);
  })());
}

// ---------------------------------------------------------------- Reads and writes
export const now = () => new Date().toISOString();
export function emptyAccount(domain: string, run: Run): Account {
  const at = now();
  return {
    schema: SCHEMA,
    domain,
    createdAt: at,
    updatedAt: at,
    identity: { status: 'pending', source: 'Deepline company-to-info' },
    run,
    history: [],
    people: {},
    searches: [],
    orgChart: { status: 'not_run', source: 'Org chart', rows: [], reportingLines: [] },
    coverage: [],
    gaps: [],
  };
}
export const newRun = (kind: Run['kind'], mode: Run['mode'], model: string): Run => {
  const at = now();
  return { id: randomUUID(), kind, status: 'queued', mode, model, startedAt: at, updatedAt: at, lookups: { email: 0, phone: 0 }, steps: [] };
};

const parse = (text: string) => {
  const account = JSON.parse(text) as Account;
  return account.schema === SCHEMA ? account : null;
};
export async function readAccount(domain: string): Promise<Account | null> {
  if (storeKind() === 'blob') {
    const found = await (await blobClient()).read(blobFor(domain));
    return found ? parse(found.text) : null;
  }
  try {
    return parse(await readFile(fileFor(domain), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
export async function listDomains() {
  if (storeKind() === 'blob') {
    const prefix = blobPrefix() + '/';
    return (await (await blobClient()).list(prefix)).filter((path) => path.endsWith('.json') && !path.slice(prefix.length).includes('/')).map((path) => path.slice(prefix.length, -5));
  }
  try {
    return (await readdir(storeDir())).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
  } catch {
    return [];
  }
}
// Saves a portrait's bytes under the account, replacing an earlier one with the same name.
export async function writePhoto(domain: string, file: string, bytes: Uint8Array, type: string) {
  if (storeKind() === 'blob') return (await blobClient()).put(photoBlobFor(domain, file), bytes, type);
  const dir = photoDir(domain);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file + '.tmp'), bytes);
  await rename(join(dir, file + '.tmp'), join(dir, file));
}

// A change is a function of the document it is handed and nothing else. In the hosted store it can run
// more than once: when another server instance wrote first, the document is read again and the change is
// reapplied to the newer copy. So a change that reports something to its caller (a flag, a count) must
// set it afresh every time it runs, never add to what an earlier attempt left behind.
// Returning false leaves the stored document untouched, including its timestamps.
type Change = (account: Account) => void | false | Account;
export function updateAccount(domain: string, change: Change, create?: () => Account): Promise<Account> {
  return storeKind() === 'blob' ? updateBlob(domain, change, create) : updateFile(domain, change, create);
}
const missing = (domain: string) => new Error('No account record for ' + domain + '. Start research for the domain first.');
const stamp = (account: Account) => {
  account.updatedAt = account.run.updatedAt = now();
  return account;
};

// Files. Lookups for one account settle concurrently, so every change is a read-modify-write under a lock.
// The in-process chain orders writers in this server. The lock directory covers a second process.
const chains = new Map<string, Promise<unknown>>();
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function withLock<T>(file: string, work: () => Promise<T>): Promise<T> {
  const lock = file + '.lock';
  for (let attempt = 0; ; attempt++) {
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      const age = await stat(lock).then((s) => Date.now() - s.mtimeMs, () => 0);
      if (age > 15_000) await rm(lock, { recursive: true, force: true });
      else if (attempt > 400) throw new Error('The account store is locked: ' + lock);
      else await sleep(25);
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}
function updateFile(domain: string, change: Change, create?: () => Account): Promise<Account> {
  const file = fileFor(domain);
  const next = (chains.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
    await mkdir(dirname(file), { recursive: true });
    return withLock(file, async () => {
      let account = await readAccount(domain);
      if (!account) {
        if (!create) throw missing(domain);
        account = create();
      }
      const changed = change(account);
      if (changed === false) return account;
      account = stamp(changed ?? account);
      const temporary = file + '.' + randomUUID() + '.tmp';
      await writeFile(temporary, JSON.stringify(account, null, 2));
      await rename(temporary, file);
      return account;
    });
  });
  chains.set(file, next);
  return next;
}

// Hosted. There is no lock to take, so a write names the version it read and is refused if the document
// has moved on. Changes that arrive while a write is in flight are applied together in the next one:
// lookups that settle at the same moment cost one write, not one each.
type Waiting = { change: Change; create?: () => Account; resolve: (account: Account) => void; reject: (error: unknown) => void };
const waiting = new Map<string, Waiting[]>();
const writing = new Set<string>();
function updateBlob(domain: string, change: Change, create?: () => Account): Promise<Account> {
  const path = blobFor(domain);
  return new Promise<Account>((resolve, reject) => {
    waiting.set(path, [...(waiting.get(path) ?? []), { change, create, resolve, reject }]);
    void drain(path, domain);
  });
}
async function drain(path: string, domain: string) {
  if (writing.has(path)) return;
  writing.add(path);
  try {
    for (let batch = waiting.get(path); batch?.length; batch = waiting.get(path)) {
      waiting.delete(path);
      await commit(path, domain, batch).catch((error) => batch!.forEach((item) => item.reject(error)));
    }
  } finally {
    writing.delete(path);
  }
}
async function commit(path: string, domain: string, batch: Waiting[]) {
  const client = await blobClient();
  for (let attempt = 0; ; attempt++) {
    const found = await client.read(path);
    let account = found ? parse(found.text) : null;
    let dirty = false;
    // Each change works on its own copy, so one that throws leaves the others' work intact.
    const settle: (() => void)[] = [];
    for (const item of batch) {
      try {
        const draft = account ? structuredClone(account) : item.create?.();
        if (!draft) throw missing(domain);
        const changed = item.change(draft);
        if (changed === false) {
          settle.push(() => item.resolve(draft));
          continue;
        }
        const next = stamp(changed ?? draft);
        account = next;
        dirty = true;
        settle.push(() => item.resolve(next));
      } catch (error) {
        settle.push(() => item.reject(error));
      }
    }
    if (!dirty || (await client.write(path, JSON.stringify(account), found?.version ?? null))) return settle.forEach((done) => done());
    if (attempt >= 20) throw new Error('The account record for ' + domain + ' kept changing and could not be saved.');
    await sleep(20 + Math.random() * 40 * (attempt + 1));
  }
}

// ---------------------------------------------------------------- Shared documents
// A document that belongs to no account, such as what the daily knowledge check has published
// (lib/knowledge.ts). It sits one level below the accounts: <store>/<folder>/<name>.json as a file, and
// <prefix>/<folder>/<name>.json in the hosted store, so a preview deployment with its own prefix keeps its
// own copy. Listing the accounts reads the top level only, here and in the web app, so a shared document
// is never taken for an account.
const SHARED_NAME = /^[a-z0-9-]+\/[a-z0-9-]+$/;
const sharedPath = (name: string) => {
  if (!SHARED_NAME.test(name)) throw new Error('Not a shared document name: ' + name);
  return name + '.json';
};
export async function readDocument<T>(name: string): Promise<T | null> {
  const path = sharedPath(name);
  if (storeKind() === 'blob') {
    const found = await (await blobClient()).read(`${blobPrefix()}/${path}`);
    return found ? (JSON.parse(found.text) as T) : null;
  }
  try {
    return JSON.parse(await readFile(join(storeDir(), path), 'utf8')) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
// Reads the document, applies the change and writes it, as one step. The change is handed the document
// as it stands, or null when there is none, and returns the document to save. Returning false writes
// nothing. As with an account, the hosted store may apply it more than once, to a newer copy each time,
// so it has to be a function of what it is handed and nothing else.
export async function updateDocument<T>(name: string, change: (current: T | null) => T | false): Promise<T | null> {
  const path = sharedPath(name);
  if (storeKind() === 'blob') {
    const client = await blobClient();
    const key = `${blobPrefix()}/${path}`;
    for (let attempt = 0; ; attempt++) {
      const found = await client.read(key);
      const current = found ? (JSON.parse(found.text) as T) : null;
      const next = change(current);
      if (next === false) return current;
      if (await client.write(key, JSON.stringify(next), found?.version ?? null)) return next;
      if (attempt >= 20) throw new Error('The shared document ' + name + ' kept changing and could not be saved.');
      await sleep(20 + Math.random() * 40 * (attempt + 1));
    }
  }
  const file = join(storeDir(), path);
  const step = (chains.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
    await mkdir(dirname(file), { recursive: true });
    return withLock(file, async () => {
      const current = await readDocument<T>(name);
      const next = change(current);
      if (next === false) return current;
      const temporary = file + '.' + randomUUID() + '.tmp';
      await writeFile(temporary, JSON.stringify(next, null, 2));
      await rename(temporary, file);
      return next;
    });
  });
  chains.set(file, step);
  return step;
}

// ---------------------------------------------------------------- Run activity
// A step is what the page shows while research runs. Starting one returns a function that settles it.
export async function startStep(domain: string, label: string, source?: string) {
  const at = now();
  await updateAccount(domain, (account) => {
    account.run.steps.push({ at, label, status: 'running', source });
  });
  return (status: Step['status'], detail?: string) =>
    updateAccount(domain, (account) => {
      const step = account.run.steps.find((s) => s.at === at && s.label === label);
      if (step) Object.assign(step, { status, detail });
    });
}
