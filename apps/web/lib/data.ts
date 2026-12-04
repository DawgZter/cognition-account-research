// @ts-nocheck
// Fixture for the account pages. lib/model.ts re-exports these with loose types.
// All identities, quotations, measurements, source paths, and dates are a fictional scenario.
export const account = {
  name: 'Halden Freight',
  // The name the account goes by in a sentence, such as "No confirmed use at Halden".
  short: 'Halden',
  slug: 'halden-freight',
  domain: 'haldenfreight.com',
  description: 'Freight brokerage and logistics software',
  snapshot: '3 Dec 2026',
  // Run times are shown in the account's own zone.
  timezone: 'CT',
  mark: { glyph: 'halden' },
  footnote: 'Fictional account data and sample portraits',
  about: 'Account research for Halden Freight. Fictional fixture data.',
  facts: [
    ['Headquarters', 'Chicago, IL'],
    ['Employees', '2,400'],
    ['Engineering', '310'],
    ['Ownership', 'Private'],
    ['Revenue', '$410M est.'],
    ['Tech stack', 'Java, Angular, Postgres'],
  ],
  rep: { name: 'Kai Brennan', initials: 'KB' },
  // Confirmed tools in the order the account lists them, each with where it runs.
  summary: {
    tools: [
      ['devin', 'Carrier App'],
      ['factory', 'Build Tools pilot'],
      ['claude'],
      ['rabbit'],
      ['greptile'],
    ],
  },
  openSeat: {
    title: 'VP, Product Engineering',
    note: 'Product Engineering reports to the CTO. The VP is not identified.',
    evidence: 'org',
  },
  // The chart's top and the order of the branches under it. `null` is where the open seat sits.
  org: { root: 'priya', branches: ['marcus', 'dana', null, 'ingrid'] },
  // Who to write to and what about, with the signals it rests on. It restates only what those signals'
  // own sources say. `whyNow` is there because one of them is dated.
  outreach: {
    person: 'marcus',
    text: 'Marcus owns staffing for the Dispatch v1 migration and asked in public how others have staffed one like it. Ask who would need to approve a pilot batch.',
    whyNow: 'Dispatch v1 retires on December 15.',
    signals: ['staffing', 'deadline'],
  },
};

export const people = {
  marcus: {
    name: 'Marcus Oyelaran',
    title: 'VP, Platform Engineering',
    team: 'Platform Engineering',
    role: 'Champion',
    manager: 'priya',
    reports: 7,
    photo: '3ytz42jtmk4jtvcvy0w612q73d',
    email: 'm.oyelaran@haldenfreight.com',
    phone: '+1 312 555 0142',
    handle: '@marcusoye',
    short: 'Owns the Java 8 migration. Asked peers how to staff it.',
    subject: 'Retiring Dispatch v1',
    context:
      'Owns the Java 8 migration. Asked peers how to staff the work while platform roles stay vacant.',
    draft:
      'Your Dispatch migration plan mentions 214 libraries and a December 15 deadline. I’d like to scope a first batch for Devin.',
    question: 'Which libraries could a pilot upgrade without adding to the review queue?',
    evidence: ['blog', 'staffing'],
    workflow: 'migration',
  },
  dana: {
    name: 'Dana Kowalczyk',
    title: 'Director, Developer Productivity',
    team: 'Developer Productivity',
    role: 'Evaluator',
    manager: 'priya',
    reports: 4,
    photo: '31bkxxxkf8twx1kd1kysjg0vrj',
    email: 'd.kowalczyk@haldenfreight.com',
    phone: 'Pending lookup',
    short: 'Runs developer-tool pilots.',
    subject: 'Scoring a build-fix pilot',
    context:
      'Runs developer-tool pilots and uses merged pull requests per engineer as the evaluation metric.',
    draft:
      'I saw that you measure developer tools by merged pull requests per engineer. That could give the build-fix evaluation a common baseline.',
    question: 'Who would score a remote build-fix pilot, and what would count as an accepted change?',
    evidence: ['metric', 'factory'],
    workflow: 'remote',
  },
  priya: {
    name: 'Priya Raman',
    title: 'Chief Technology Officer',
    team: 'Engineering',
    role: 'Economic buyer',
    reports: 4,
    photo: '5c3w1cbc0kat4r95stfq44p3j1',
    email: 'Pending lookup',
    phone: 'Pending lookup',
    handle: '@priyaraman',
    short: 'Set the Java 8 deadline. Holds the engineering budget.',
    subject: 'The December 15 Dispatch deadline',
    context: 'Owns the engineering budget and set the Java 8 retirement deadline.',
    draft:
      'Your December 15 deadline for Dispatch caught my attention. A first batch of library upgrades could give Marcus an estimate for the remaining work.',
    question: 'What progress by December 15 would justify a second batch of upgrades?',
    evidence: ['interview', 'dates', 'org'],
    workflow: 'migration',
  },
  tomas: {
    name: 'Tomás Arrieta',
    title: 'Staff Engineer, Dispatch',
    team: 'Dispatch',
    role: 'Technical reviewer',
    manager: 'marcus',
    photo: '5qn30gn4tmkp3eyr7sg95gr5by',
    email: 'Pending lookup',
    phone: 'Pending lookup',
    handle: '@tomasarrieta',
    short: 'Reviews dependency upgrades for Dispatch.',
    subject: 'Reviewing dependency upgrades',
    context: 'Reviews dependency upgrades and carrier-sdk pull requests for Dispatch.',
    draft:
      'You mentioned reviewing 38 dependency upgrades in a month. I’d like to understand which parts of that review still need your judgment.',
    question: 'Which checks still need a Dispatch reviewer after a dependency bump passes CI?',
    evidence: ['review', 'queue'],
    workflow: 'maintenance',
  },
  ingrid: {
    name: 'Ingrid Solberg',
    title: 'Head of Security and Compliance',
    team: 'Security',
    role: 'Security',
    manager: 'priya',
    reports: 2,
    photo: '0c46q4q00n497t8yc6gec2t6k7',
    email: 'i.solberg@haldenfreight.com',
    phone: 'Not found',
    short: 'Reviews source-code access before a pilot.',
    subject: 'Source access for a Dispatch pilot',
    context:
      'Reviews source-code access before a tool pilot. The trial checklist calls for a repository allowlist and named reviewers.',
    draft:
      'Marcus’s team would need source access for a Dispatch migration pilot. I’d like to understand the repository restrictions before scoping it.',
    question: 'Which repositories and execution environments could Security approve for a pilot?',
    evidence: ['policy'],
    workflow: 'migration',
  },
  wen: {
    name: 'Wen Li',
    title: 'Engineering Manager, Build Tools',
    team: 'Build Tools',
    role: 'Practitioner',
    manager: 'dana',
    photo: '35ztkr1mcagfecv9mfn2cz42v4',
    email: 'w.li@haldenfreight.com',
    phone: 'Not looked up',
    short: 'Runs the Factory Droid evaluation.',
    subject: 'Your build-system evaluation',
    context: 'Runs the Factory Droid evaluation for Build Tools.',
    draft:
      'I saw your build-system evaluation runs in Halden’s sandboxes. I’d like to compare one of those tickets with a Devin run.',
    question: 'What happens after a remote build-fix task fails its first CI run?',
    evidence: ['factory'],
    workflow: 'remote',
  },
};

// Additional contacts sit outside the five-person buying group.
Object.assign(people, {
  jude: {
    name: 'Jude Okafor',
    title: 'Senior Engineer, Carrier App',
    team: 'Carrier App',
    role: 'Devin admin',
    email: 'j.okafor@haldenfreight.com',
    phone: 'Not found',
    short: 'Admin of a six-seat Devin workspace.',
    subject: 'Carrier App and Devin',
    context: 'Set up a six-seat self-serve Devin workspace for Carrier App.',
    draft:
      'I understand Carrier App already has a six-seat Devin workspace. I’d like to learn from a change your team accepted.',
    question: 'Which Carrier App tasks are already delegated, and who owns expansion decisions?',
    evidence: ['workspace'],
    workflow: 'carrier',
  },
  lena: {
    name: 'Lena Fischer',
    title: 'Senior Procurement Manager',
    team: 'Procurement',
    role: 'Commercial contact',
    email: 'Not found',
    phone: 'Not looked up',
    short: 'Signs software contracts above $50K.',
    subject: 'Purchasing steps for a team pilot',
    context:
      'Signs software contracts above $50K. Participation in a developer-tool purchase is unconfirmed.',
    draft:
      'I understand you review software contracts above $50K. We’re scoping a developer-tool pilot with engineering.',
    question: 'Which purchasing steps would a team pilot need before it could expand?',
    evidence: ['procurement'],
    workflow: 'remote',
  },
});
export const buyingGroup = ['marcus', 'dana', 'priya', 'tomas', 'ingrid'];

// Snapshots live in the fixture. Display their original-looking paths as text only.
export const evidence = {
  blog: {
    source: 'Engineering blog',
    path: 'haldenfreight.example/engineering/retiring-dispatch-v1',
    date: '21 Nov 2026',
    author: 'marcus',
    type: 'Buyer statement',
    quote:
      'Retiring Dispatch v1: 1.1 million lines, 214 internal libraries, one deadline. If you have staffed a migration like this, I would like to hear how.',
    context: 'December 15 retirement deadline. Marcus owns staffing for the 214-library migration.',
  },
  dates: {
    source: 'X',
    path: 'x.example/priyaraman/status/0612',
    date: '27 Nov 2026',
    author: 'priya',
    type: 'Buyer statement',
    quote:
      'Four months in. The most useful thing we did was put a date on the Java 8 work. Dates make debt real.',
    context: 'Priya set the deadline. The engineering blog gives the date as December 15.',
  },
  review: {
    source: 'X',
    path: 'x.example/tomasarrieta/status/0528',
    date: '12 Nov 2026',
    author: 'tomas',
    type: 'Practitioner opinion',
    quote: 'Reviewing my 38th dependency upgrade this month. They all look the same.',
    context: 'One reviewer’s count. Review time per upgrade is unknown.',
  },
  metric: {
    source: 'LinkedIn',
    path: 'linkedin.example/posts/dana/pilot-metrics',
    date: '29 Oct 2026',
    author: 'dana',
    type: 'Evaluator statement',
    quote: 'We now judge every developer tool on one number: merged pull requests per engineer.',
    context: 'Dana’s pilot metric is merged PRs per engineer. Target value unknown.',
  },
  interview: {
    source: 'Freight Tech Weekly',
    path: 'freighttechweekly.example/interviews/halden-cto',
    date: '29 Oct 2026',
    author: 'priya',
    type: 'Buyer interview',
    quote: 'I was hired to pay the debt down on a schedule, not someday.',
    context: 'Priya joined in August to lead engineering modernization.',
  },
  staffing: {
    source: 'LinkedIn',
    path: 'linkedin.example/posts/marcus/platform-staffing',
    date: '15 Oct 2026',
    author: 'marcus',
    type: 'Buyer statement',
    quote: 'We are not backfilling platform roles this half. Doing more with the team we have.',
    context: 'The staffing constraint applies to Platform Engineering.',
  },
  jobs: {
    source: 'Careers page',
    path: 'haldenfreight.example/careers/engineering',
    date: '30 Nov 2026',
    type: 'Listing comparison',
    quote: 'Engineering openings: 41 on September 1. Engineering openings: 9 on November 30.',
    context: '32 fewer openings in 90 days. Reasons for individual closures unknown.',
  },
  queue: {
    source: 'GitHub',
    label: 'Dispatch pull requests',
    path: 'github.example/halden/dispatch/pulls',
    date: '3 Dec 2026',
    type: 'Repository observation',
    quote: 'Awaiting review: 15 changes on September 10, 61 changes on December 3.',
    context:
      'The comparison covers the sampled Dispatch repositories. It includes dependency updates and application changes.',
  },
  factory: {
    source: 'Build Tools pilot note',
    path: 'haldenfreight.example/build-tools/droid-evaluation',
    date: '1 Dec 2026',
    author: 'wen',
    type: 'Pilot owner feedback',
    quote:
      'Droid saves me setup time on repeat build fixes, but I still have to rerun flaky integration tests.\n\nI route selected build-fix tickets to Droid on a remote runner. We review the resulting PRs before they can merge. This is still a build-system evaluation.',
    context:
      'Build Tools pilot. Halden hosts the sandboxes. Vendor spend and the post-pilot decision are unknown.',
  },
  claude: {
    source: 'X',
    path: 'x.example/tomasarrieta/status/0611',
    date: '26 Nov 2026',
    author: 'tomas',
    type: 'Practitioner statement',
    quote:
      'I use Claude Code from my terminal to untangle failing tests in a Dispatch checkout. I still drive the session and review the diff myself.',
    context: 'Local CLI use reported by Tomás. Team seat count and remote sessions unknown.',
  },
  rabbit: {
    source: 'Pull request review',
    label: 'carrier-sdk #418',
    path: 'github.example/halden/carrier-sdk/pull/418',
    date: '2 Dec 2026',
    type: 'Repository observation',
    quote:
      'CodeRabbit requested a null check in the dispatch route adapter. A Dispatch maintainer pushed the fix and approved the pull request.',
    context:
      'CodeRabbit reviewed carrier-sdk PRs. Contract owner and coverage outside this repository are unknown.',
  },
  workspace: {
    source: 'Workspace brief',
    path: 'haldenfreight.example/carrier-app/devin-workspace',
    date: '27 Nov 2026',
    author: 'jude',
    type: 'Workspace admin statement',
    quote:
      'We set up six self-serve Devin seats for Carrier App. Engineers delegate small fixes and review the branches before merging.',
    context: 'Six self-serve seats in Carrier App. No Platform workspace is identified.',
  },
  procurement: {
    source: 'Purchasing guide',
    path: 'haldenfreight.example/procurement/software',
    date: '26 Nov 2026',
    type: 'Account record',
    quote: 'Lena signs software contracts above $50K.',
    context: 'Contract threshold: $50,000. Pilot amount unknown.',
  },
  policy: {
    source: 'Security checklist',
    path: 'haldenfreight.example/security/code-access-pilots',
    date: '25 Nov 2026',
    author: 'ingrid',
    type: 'Review requirement',
    quote:
      'Before a pilot can access source, submit the repository allowlist, execution environment, and named code reviewers.',
    context: 'Security approval is outstanding for a delegated migration pilot.',
  },
  org: {
    source: 'Engineering brief',
    path: 'haldenfreight.example/engineering/leadership',
    date: '26 Nov 2026',
    type: 'Account record',
    quote:
      'Priya owns the engineering budget. Platform, Developer Productivity, Product Engineering and Security report to the CTO. Dispatch sits under Marcus and Build Tools under Dana.',
    context: 'Product Engineering VP unidentified. Devin budget owner unconfirmed.',
  },
};

export const profileNames = {
  marcus: 'marcusoyelaran',
  dana: 'danakowalczyk',
  priya: 'priyaraman',
  tomas: 'tomasarrieta',
  ingrid: 'ingridsolberg',
  wen: 'wenli',
  jude: 'judeokafor',
  lena: 'lenafischer',
};
for (const [key, p] of Object.entries(people)) {
  p.profiles = ['linkedin-' + key];
  evidence['linkedin-' + key] = {
    source: 'LinkedIn profile',
    path: 'linkedin.example/in/' + profileNames[key],
    date: '26 Nov 2026',
    author: key,
    type: 'Profile record',
    quote: p.name + ' · ' + p.title + ' · Halden Freight',
    context: '',
  };
  if (p.handle) {
    p.profiles.push('x-' + key);
    evidence['x-' + key] = {
      source: 'X profile',
      path: 'x.example/' + p.handle.slice(1),
      date: '26 Nov 2026',
      author: key,
      type: 'Profile record',
      quote: p.name + ' · ' + p.handle,
      context: '',
    };
  }
}

Object.assign(evidence, {
  build: {
    source: 'Build queue',
    label: 'Build Tools pull requests',
    path: 'github.example/halden/build-tools/pulls',
    date: '2 Dec 2026',
    type: 'Repository observation',
    quote:
      'Droid opened 23 pull requests and 14 merged over six weeks. Median wait for human review: 2.6 days. The repository has 31 open issues.',
    context: 'Build Tools only. Ticket assignment and human review are part of the pilot.',
  },
  sandboxes: {
    source: 'BuildConf talk',
    path: 'buildconf.example/sessions/halden-build-tools',
    date: '12 Nov 2026',
    author: 'wen',
    type: 'Pilot owner statement',
    quote:
      'The build agent takes a ticket, runs in a sandbox we host and opens a pull request. A Build Tools engineer reviews it.',
    context: 'Halden hosts the evaluation environment. Expansion decision pending.',
  },
  workspaceStats: {
    source: 'Workspace activity',
    path: 'haldenfreight.example/carrier-app/devin-usage',
    date: '2 Dec 2026',
    type: 'Workspace record',
    quote:
      'Carrier App: 6 seats, 41 sessions and 17 merged pull requests in 30 days. All sessions were started by an engineer.',
    context: 'One self-serve workspace. Enterprise sponsor and security approval unknown.',
  },
  greptile: {
    source: 'Repository configuration',
    label: 'shipper-web reviews',
    path: 'github.example/halden/shipper-web/blob/main/greptile.json',
    date: '2 Dec 2026',
    type: 'Repository observation',
    quote: 'Greptile configuration and review comments in shipper-web.',
    context: 'Product Engineering repository. Contract owner unknown.',
  },
  attribution: {
    source: 'Commit history',
    label: 'carrier-sdk commit history',
    path: 'github.example/halden/carrier-sdk/commits',
    date: '3 Dec 2026',
    type: 'Repository observation',
    quote: 'A Claude co-author line appears on 31% of sampled carrier-sdk commits in the last 90 days.',
    context: 'Repository scope: carrier-sdk. Assisted commits do not identify seat count.',
  },
  gateway: {
    source: 'CI workflow',
    label: 'carrier-sdk CI workflow',
    path: 'github.example/halden/carrier-sdk/blob/main/.github/workflows/model.yml',
    date: '3 Dec 2026',
    type: 'Weak signal',
    quote: 'The workflow references OPENROUTER_API_KEY.',
    context: 'CI configuration only. Active traffic and the consuming agent are unknown.',
  },
});
export const posts = [
  'factory',
  'dates',
  'workspace',
  'claude',
  'blog',
  'review',
  'metric',
  'interview',
  'staffing',
];
// The first signal is the strongest supported one. Overview and Intent both lead with it.
// `date` is when the event happened or falls due. Each source keeps its own date.
// `subject`, `draft` and `question` are the outreach a draft opened from the signal carries. Each restates
// only what the signal's own sources say, and is addressed to the signal's owner.
export const signals = {
  staffing: {
    title: 'VP Platform asked peers how they staffed a similar migration',
    kind: 'Public ask',
    date: '21 Nov 2026',
    evidence: ['blog', 'staffing'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'Marcus is evaluating staffing options for the migration.',
    gap: 'Pilot budget and approval authority.',
    subject: 'Staffing the Dispatch v1 migration',
    draft:
      'Your post on retiring Dispatch v1 asked how others have staffed a migration like it. With 214 internal libraries and no platform backfills this half, I’d like to show how a first batch could be staffed with Devin.',
    question: 'If a pilot batch looked useful, who would need to approve it?',
  },
  deadline: {
    title: 'Java 8 retirement deadline',
    kind: 'Deadline',
    date: '15 Dec 2026',
    evidence: ['blog', 'dates'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'Platform could pilot a batch of Java 8 upgrades before December 15.',
    gap: 'Remaining library count as of December 3.',
    subject: 'Dispatch v1 before December 15',
    draft:
      'Your post on retiring Dispatch v1 gives the work one deadline, and Priya wrote that putting a date on the Java 8 work made the debt real. I’d like to scope a batch of upgrades that could run before December 15.',
    question: 'How many of the 214 libraries are still to be upgraded?',
  },
  backlog: {
    title: 'Changes awaiting review rose from 15 to 61',
    qualifier: 'since 10 Sep, sampled Dispatch repos',
    kind: 'Workload',
    date: '3 Dec 2026',
    evidence: ['queue', 'review', 'rabbit'],
    person: 'tomas',
    workflow: 'maintenance',
    reading: 'Dispatch has 46 more changes awaiting review than in September.',
    gap: 'Share of the backlog attributable to dependency upgrades.',
    subject: 'The Dispatch review queue',
    draft:
      'The Dispatch repositories we sampled had 15 changes awaiting review on September 10 and 61 on December 3. You also mentioned reviewing your 38th dependency upgrade in a month.',
    question: 'How much of that queue is dependency upgrades?',
  },
  hiring: {
    title: 'Open engineering roles fell from 41 to 9',
    qualifier: 'since 1 Sep',
    kind: 'Hiring',
    date: '30 Nov 2026',
    evidence: ['jobs', 'staffing'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'Platform backfills are on hold through December.',
    gap: 'Hiring plans outside Platform.',
    subject: 'Engineering openings and the Dispatch migration',
    draft:
      'Halden’s careers page listed 41 engineering openings on September 1 and 9 on November 30, and you wrote that Platform is not backfilling roles this half. I’d like to understand what that leaves for the migration.',
    question: 'Which migration work is waiting on roles that will not be filled this half?',
  },
  backfill: {
    title: 'Platform Engineering is not backfilling roles this half',
    kind: 'Hiring',
    date: '15 Oct 2026',
    evidence: ['staffing'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'The migration has to be staffed from the current Platform team.',
    gap: 'Whether contractors or tools are in scope.',
    subject: 'Doing more with the team you have',
    draft:
      'You wrote that Platform is not backfilling roles this half and is doing more with the team it has. I’d like to show where Devin could take upgrade work off that team.',
    question: 'Are contractors or tools in scope for the migration?',
  },
  cto: {
    title: 'New CTO joined to pay down technical debt',
    kind: 'Leadership',
    date: 'Aug 2026',
    evidence: ['interview', 'org'],
    person: 'priya',
    workflow: 'migration',
    reading: 'Priya holds the engineering budget for modernization.',
    gap: 'Migration budget and vendor shortlist.',
    subject: 'Paying the debt down on a schedule',
    draft:
      'You told Freight Tech Weekly you were hired to pay the debt down on a schedule, not someday. I’d like to understand how the modernization work is budgeted.',
    question: 'Is there a migration budget and a vendor shortlist yet?',
  },
};

// Earlier signal addresses for tool observations now open the matching Agentic tools record.
export const movedSignals = { buildPilot: 'factory', reviewBot: 'rabbit', terminal: 'claude', seats: 'devin' };

export const toolsUsed = {
  factory: {
    name: 'Factory Droid',
    category: 'Cloud agent',
    details: [
      ['Team', 'Developer Productivity · Build Tools'],
      ['Owner', { person: 'dana' }],
      ['Pilot lead', { person: 'wen' }],
      ['Used for', 'Build-fix tickets to PRs'],
      ['Usage', '23 PRs opened, 14 merged, 6 weeks'],
      ['Runs in', 'Halden-hosted sandboxes'],
      ['Contract', null],
      ['Decision after pilot', null],
    ],
    questions: ['Share of build tickets assigned to Droid', 'Vendor spend and the post-pilot decision'],
    signal: 'Pilot',
    summary: 'Build Tools merged 14 of 23 pilot PRs.',
    location: 'Build Tools',
    feedbackPost: 'factory',
    mode: 'Halden-hosted sandboxes',
    team: 'Developer Productivity · Build Tools',
    status: 'In evaluation',
    evidence: ['build', 'sandboxes', 'factory'],
    scope:
      'Selected build tickets trigger remote runs. Droid opened 23 PRs in six weeks. Build Tools merged 14. Dana scores the pilot and Wen operates it.',
  },
  rabbit: {
    name: 'CodeRabbit',
    category: 'Code review',
    details: [
      ['Team', 'Platform Engineering · Dispatch'],
      ['Reviewer', { person: 'tomas' }],
      ['Used for', 'PR review in carrier-sdk'],
      ['Usage', 'Requested a fix on PR #418'],
      ['Contract owner', null],
      ['Other repositories', null],
    ],
    questions: ['Who owns the CodeRabbit contract', 'Coverage outside carrier-sdk'],
    signal: 'Repository use',
    summary: 'Reviews pull requests in carrier-sdk.',
    location: 'Dispatch · carrier-sdk',
    mode: 'Pull request review',
    team: 'Platform Engineering · Dispatch',
    status: 'In use',
    evidence: ['rabbit'],
    scope:
      'CodeRabbit reviews PRs in carrier-sdk. A maintainer applies fixes and approves the merge. Contract owner unknown.',
  },
  claude: {
    name: 'Claude Code',
    category: 'Coding agent',
    details: [
      ['Team', 'Platform Engineering · Dispatch'],
      ['User', { person: 'tomas' }],
      ['Used for', 'Debugging failing tests locally'],
      ['Usage', 'Co-author line on 31% of sampled commits'],
      ['Seats', null],
      ['Remote sessions', null],
    ],
    questions: ['Team seat count', 'Which test failures need interactive debugging'],
    signal: 'Individual use',
    summary: 'Tomás debugs Dispatch tests from his terminal.',
    location: 'Dispatch',
    mode: 'Local CLI',
    team: 'Platform Engineering · Dispatch',
    status: 'In use',
    evidence: ['claude', 'attribution'],
    scope:
      'Tomás uses Claude Code in a local checkout. Claude appears in co-author lines on 31% of carrier-sdk commits sampled over 90 days. Seat count unknown.',
  },
  devin: {
    name: 'Devin',
    category: 'Cloud agent',
    details: [
      ['Team', 'Product Engineering · Carrier App'],
      ['Admin', { person: 'jude' }],
      ['Used for', 'Small fixes delegated by engineers'],
      ['Usage', '6 seats, 41 sessions, 17 merged PRs in 30 days'],
      ['Plan', 'Self-serve'],
      ['Enterprise sponsor', null],
      ['Security approval', null],
    ],
    questions: ['Who approved the six seats', 'Repositories the workspace can access'],
    signal: 'Workspace usage',
    summary: 'Carrier App ran 41 sessions across 6 seats.',
    location: 'Carrier App',
    mode: 'Cloud sessions',
    team: 'Product Engineering · Carrier App',
    status: 'Self-serve',
    evidence: ['workspaceStats', 'workspace'],
    scope:
      'Six seats, 41 engineer-started sessions and 17 merged PRs in 30 days. Jude administers the Carrier App workspace.',
  },
  gateway: {
    name: 'OpenRouter',
    category: 'Model gateway',
    details: [
      ['Team', 'Platform Engineering'],
      ['Seen in', 'carrier-sdk CI workflow'],
      ['Active traffic', null],
      ['Consuming agent', null],
      ['Spend', null],
    ],
    questions: ['Whether the key is in active use'],
    signal: 'Unconfirmed',
    summary: 'A key name appears in carrier-sdk CI. Active use is unknown.',
    location: 'carrier-sdk CI',
    mode: 'Model gateway',
    team: 'Platform Engineering',
    status: 'Unconfirmed',
    evidence: ['gateway'],
    scope:
      'An OpenRouter key name appears in carrier-sdk CI. Active usage, agent identity and spend are unknown.',
  },
  greptile: {
    name: 'Greptile',
    category: 'Code review',
    details: [
      ['Team', 'Product Engineering'],
      ['Used for', 'PR review in shipper-web'],
      ['Usage', 'Configuration and review comments'],
      ['Contract owner', null],
      ['Other repositories', null],
    ],
    questions: ['Contract owner', 'Other repositories covered'],
    signal: 'Repository use',
    summary: 'Reviews pull requests in shipper-web.',
    location: 'Product Engineering · shipper-web',
    mode: 'Pull request review',
    team: 'Product Engineering',
    status: 'In use',
    evidence: ['greptile'],
    scope:
      'Configuration and review comments in shipper-web. Other repositories and contract terms unknown.',
  },
};

export const agenticCategories = [
  { name: 'Cloud agent', checked: ['capy'] },
  { name: 'Coding agent' },
  { name: 'Code review' },
  { name: 'Workflow automation' },
];

export const workflows = {
  remote: {
    name: 'Build-fix tickets',
    team: 'Developer Productivity',
    group: 'Build Tools',
    owner: 'wen',
    tools: ['factory'],
    evidence: ['build', 'sandboxes', 'factory', 'metric'],
    today:
      'Selected tickets run in Halden-hosted sandboxes. Droid opens a PR and Build Tools reviews it. Median time to human review is 2.6 days.',
    mode: 'Remote ticket-to-PR automation',
    angle: 'Run matched build fixes with Devin and Droid. Compare merged PRs and reviewer time.',
    fit: 'Factory pilot',
    uncertainty:
      'Both agents could handle the same build queue. Routing after the evaluation, budget and vendor selection are undecided.',
    next: 'Of the last ten build tickets, how many went to Droid, merged and needed manual fixes?',
  },
  maintenance: {
    name: 'PR review in carrier-sdk',
    team: 'Platform Engineering',
    group: 'Dispatch',
    owner: 'tomas',
    tools: ['rabbit'],
    evidence: ['rabbit', 'queue', 'review'],
    today: 'CodeRabbit reviews pull requests. A Dispatch maintainer makes fixes and approves merges.',
    mode: 'Repository-triggered review',
    angle: 'Submit migration PRs through the existing CodeRabbit review step.',
    fit: 'Review incumbent',
    uncertainty:
      'CodeRabbit can remain in place for code generation. Devin Review would overlap on this repository. Replacement intent is unknown.',
    next: 'Who owns the CodeRabbit contract for carrier-sdk?',
  },
  local: {
    name: 'Local test debugging',
    team: 'Platform Engineering',
    group: 'Dispatch',
    owner: 'tomas',
    tools: ['claude'],
    evidence: ['claude', 'attribution'],
    today: 'Tomás uses Claude Code in his terminal to debug failing tests and inspects each diff.',
    mode: 'Interactive local CLI',
    angle: 'Delegate an isolated failing test and compare the result with an engineer-led session.',
    fit: 'Potential coexistence',
    uncertainty:
      'Local sessions could continue alongside remote tasks. Team licensing and interest in switching are unknown.',
    next: 'Which test failures need interactive debugging?',
  },
  migration: {
    name: 'Dispatch Java 8 migration',
    team: 'Platform Engineering',
    group: 'Dispatch',
    owner: 'marcus',
    tools: ['claude', 'rabbit'],
    evidence: ['blog', 'claude', 'rabbit', 'policy'],
    today: 'Platform owns the library upgrades. Dispatch reviews the changes. December 15 deadline.',
    mode: 'Proposed remote sessions',
    angle:
      'Assign one library batch to Devin. Run existing CI checks and have Tomás review each change.',
    fit: 'Potential coexistence',
    uncertainty:
      'The proposal retains local coding and PR review. Agent assignment for existing upgrade tickets is unknown.',
    next: 'Which library and repository can Ingrid approve for a first batch?',
  },
  carrier: {
    name: 'Carrier App fixes',
    team: 'Product Engineering',
    group: 'Carrier App',
    owner: 'jude',
    tools: ['devin'],
    evidence: ['workspaceStats', 'workspace'],
    today:
      'Engineers start Devin sessions in a six-seat workspace. Carrier App reviews and merges the changes.',
    mode: 'Engineer-started cloud sessions',
    angle: 'Review one accepted PR with Jude before scoping a second team.',
    fit: 'Expansion unconfirmed',
    uncertainty:
      'The current workspace covers one squad. Platform access, budget and an expansion sponsor are unconfirmed.',
    next: 'Who approved the six seats and which repositories can the workspace access?',
  },
  productReview: {
    name: 'PR review in shipper-web',
    team: 'Product Engineering',
    group: 'Product Engineering',
    owner: null,
    tools: ['greptile'],
    evidence: ['greptile'],
    today: 'Greptile posts review comments on shipper-web pull requests.',
    mode: 'Repository-triggered review',
    angle: null,
    fit: 'Review incumbent',
    uncertainty:
      'Greptile could review agent-authored PRs. There is no recorded reviewer replacement decision.',
    next: null,
  },
  routing: {
    name: 'CI model routing',
    team: 'Platform Engineering',
    group: 'Dispatch',
    owner: null,
    tools: ['gateway'],
    evidence: ['gateway'],
    today: 'A CI workflow references an OpenRouter key. Traffic is unconfirmed.',
    mode: 'Model gateway',
    angle: null,
    fit: 'Usage unconfirmed',
    uncertainty: 'Coding and review usage unknown.',
    next: null,
  },
};

// Vendor references are independent of Halden's dated account observations.
export const vendorComparisons = {
  capy: {
    name: 'Capy',
    summary: 'Isolated sessions and multi-session coordination',
    workflow: 'remote',
    references: [
      {
        label: 'Cloud Agents',
        url: 'https://capy.ai/features/cloud-agents',
        citation: 'Capy Cloud Agents',
        description: 'Isolated Linux sessions run tests and return pull requests.',
      },
      {
        label: 'Captains',
        url: 'https://capy.ai/features/captains',
        citation: 'Capy Captains',
        description: 'Captains assign work across sessions and collect their results.',
      },
    ],
  },
  'amp-orbs': {
    name: 'Amp Orbs',
    summary: 'Cloud sandboxes with schedules and event triggers',
    workflow: 'remote',
    references: [
      {
        label: 'Execution',
        url: 'https://ampcode.com/docs/orbs',
        citation: 'Amp Orbs',
        description:
          'Each thread has an isolated cloud workspace for editing code, running the app and testing changes.',
      },
      {
        label: 'Automation',
        url: 'https://ampcode.com/docs/orbs/event-driven',
        citation: 'Amp event triggers',
        description: 'A schedule or event such as a GitHub CI result can wake an existing thread.',
      },
    ],
  },
  'codex-cloud': {
    name: 'OpenAI Codex Cloud',
    summary: 'Remote tasks in reusable project environments',
    workflow: 'remote',
    references: [
      {
        label: 'Cloud tasks',
        url: 'https://developers.openai.com/codex/cloud/',
        citation: 'OpenAI Codex Cloud',
        description:
          'Each task gets its own workspace. Engineers review the changes and checks before committing or opening a pull request.',
      },
    ],
  },
  'copilot-cloud': {
    name: 'GitHub Copilot cloud agent',
    summary: 'Repository tasks and pull requests on GitHub',
    workflow: 'remote',
    references: [
      {
        label: 'Execution',
        url: 'https://docs.github.com/en/copilot/concepts/copilot-surfaces/copilot-on-github',
        citation: 'GitHub Docs',
        description:
          'Cloud sandbox and GitHub Actions sessions work on one branch and can open one pull request per task.',
      },
      {
        label: 'Public deployment',
        url: 'https://devblogs.microsoft.com/dotnet/ten-months-with-cca-in-dotnet-runtime/',
        citation: '.NET team report',
        description:
          'The .NET runtime team reported 878 agent pull requests over ten months. Maintainers merged 535.',
      },
    ],
  },
  'grok-build': {
    name: 'Grok Build',
    summary: 'Cloud VM sessions and the former Cursor desktop app',
    workflow: 'remote',
    references: [
      {
        label: 'Cloud execution',
        url: 'https://grok.com/news/cursor-is-now-grok-build',
        citation: 'Grok Build announcement',
        description:
          'Grok Build supports web and desktop cloud sessions. Agents can check UI changes on cloud VMs.',
      },
      {
        label: 'Public deployment',
        url: 'https://cursor.com/blog/amplitude',
        citation: 'Cursor customer report',
        description:
          'Under the Cursor name, Amplitude used cloud agents to investigate Slack bug reports, open tickets and write fixes.',
      },
    ],
  },
  ona: {
    name: 'Ona',
    summary: 'Background agents and repository workflows',
    workflow: 'remote',
    references: [
      {
        label: 'Background agents',
        url: 'https://ona.com/',
        citation: 'Ona product overview',
        description:
          'Agents run tasks in cloud environments and return pull requests. PR events, schedules and webhooks can trigger workflows.',
      },
    ],
  },
  'augment-cloud': {
    name: 'Augment Cloud Agents',
    summary: 'Sandboxed ticket, review and verification tasks',
    workflow: 'remote',
    references: [
      {
        label: 'Cloud agents',
        url: 'https://www.augmentcode.com/product/cloud-agents',
        citation: 'Augment Cloud Agents',
        description:
          'A ticket, pull request or alert can start a sandboxed VM task. Outputs include a patch, a review or a finding for approval.',
      },
    ],
  },
};

export const runs = {
  refresh: {
    name: 'Dispatch refresh',
    date: '3 Dec 2026',
    time: '09:42',
    summary: '61 changes awaiting review, up from 15 in September.',
    outputs: [
      ['intent', 'backlog'],
      ['footprint', 'maintenance'],
    ],
    evidence: ['queue', 'rabbit'],
    steps: [
      'Compared the September 10 and December 3 review queues.',
      'Matched the CodeRabbit review to carrier-sdk.',
    ],
  },
  footprint: {
    name: 'Agentic coding research',
    date: '2 Dec 2026',
    time: '15:20',
    summary: 'Build Tools pilot, repository reviewers and Carrier App workspace.',
    outputs: [
      ['footprint', 'remote'],
      ['footprint', 'rabbit'],
      ['footprint', 'claude'],
      ['footprint', 'devin'],
      ['footprint', 'greptile'],
    ],
    evidence: ['build', 'sandboxes', 'rabbit', 'claude', 'workspaceStats', 'greptile'],
    steps: [
      'Matched 23 Factory PRs to the build-tools queue.',
      'Checked reviewer comments in carrier-sdk and shipper-web.',
      'Matched the six-seat workspace to Carrier App.',
    ],
  },
  baseline: {
    name: 'Account research',
    date: '30 Nov 2026',
    time: '11:08',
    summary: 'Java 8 deadline, five buying-group contacts and three additional people.',
    outputs: [
      ['people', 'marcus'],
      ['people', 'ingrid'],
      ['intent', 'deadline'],
      ['posts', 'blog'],
    ],
    evidence: ['org', 'blog', 'policy', 'jobs'],
    steps: [
      'Matched Halden Freight to its engineering brief.',
      'Recorded the December 15 deadline and code-access requirements.',
      'Identified four contact fields in the buying group.',
    ],
  },
};

// A refresh replays the fixed snapshot. It never advances evidence timestamps.
export const replayRun = {
  ...runs.refresh,
  name: 'Account refresh',
  summary: 'Four buying-group contact fields available. Source dates unchanged.',
  steps: ['Loaded the saved Dispatch queue.', 'Recounted work email and phone fields.'],
};
