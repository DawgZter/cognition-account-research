// All identities, quotations, measurements, source paths, and dates are a fictional scenario.
const account = {
  name: 'Halden Freight',
  slug: 'halden-freight',
  domain: 'haldenfreight.com',
  description: 'Freight brokerage and logistics software',
  snapshot: '18 Jun 2026',
  facts: [
    ['Headquarters', 'Chicago, IL'],
    ['Employees', '2,400'],
    ['Engineering', '310'],
    ['Ownership', 'Private'],
    ['Revenue', '$410M est.'],
    ['Tech stack', 'Java, Angular, Postgres'],
  ],
};

const people = {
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
    context:
      'Owns the Java 8 migration. Asked peers how to staff the work while platform roles stay vacant.',
    draft:
      'Your Dispatch migration plan mentions 214 libraries and a June 30 deadline. I’d like to scope a first batch for Devin.',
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
    context: 'Owns the engineering budget and set the Java 8 retirement deadline.',
    draft:
      'Your June 30 deadline for Dispatch caught my attention. A first batch of library upgrades could give Marcus an estimate for the remaining work.',
    question: 'What progress by June 30 would justify a second batch of upgrades?',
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
    context:
      'Signs software contracts above $50K. Participation in a developer-tool purchase is unconfirmed.',
    draft:
      'I understand you review software contracts above $50K. We’re scoping a developer-tool pilot with engineering.',
    question: 'Which purchasing steps would a team pilot need before it could expand?',
    evidence: ['procurement'],
    workflow: 'remote',
  },
});
const buyingGroup = ['marcus', 'dana', 'priya', 'tomas', 'ingrid'];

// Snapshots live in the fixture. Display their original-looking paths as text only.
const evidence = {
  blog: {
    source: 'Engineering blog',
    path: 'haldenfreight.example/engineering/retiring-dispatch-v1',
    date: '6 Jun 2026',
    author: 'marcus',
    type: 'Buyer statement',
    quote:
      'Retiring Dispatch v1: 1.1 million lines, 214 internal libraries, one deadline. If you have staffed a migration like this, I would like to hear how.',
    context: 'June 30 retirement deadline. Marcus owns staffing for the 214-library migration.',
  },
  dates: {
    source: 'X',
    path: 'x.example/priyaraman/status/0612',
    date: '12 Jun 2026',
    author: 'priya',
    type: 'Buyer statement',
    quote:
      'Four months in. The most useful thing we did was put a date on the Java 8 work. Dates make debt real.',
    context: 'Priya set the deadline. The engineering blog gives the date as June 30.',
  },
  review: {
    source: 'X',
    path: 'x.example/tomasarrieta/status/0528',
    date: '28 May 2026',
    author: 'tomas',
    type: 'Practitioner opinion',
    quote: 'Reviewing my 38th dependency upgrade this month. They all look the same.',
    context: 'One reviewer’s count. Review time per upgrade is unknown.',
  },
  metric: {
    source: 'LinkedIn',
    path: 'linkedin.example/posts/dana/pilot-metrics',
    date: '14 May 2026',
    author: 'dana',
    type: 'Evaluator statement',
    quote: 'We now judge every developer tool on one number: merged pull requests per engineer.',
    context: 'Dana’s pilot metric is merged PRs per engineer. Target value unknown.',
  },
  interview: {
    source: 'Freight Tech Weekly',
    path: 'freighttechweekly.example/interviews/halden-cto',
    date: '14 May 2026',
    author: 'priya',
    type: 'Buyer interview',
    quote: 'I was hired to pay the debt down on a schedule, not someday.',
    context: 'Priya joined in February to lead engineering modernization.',
  },
  staffing: {
    source: 'LinkedIn',
    path: 'linkedin.example/posts/marcus/platform-staffing',
    date: '30 Apr 2026',
    author: 'marcus',
    type: 'Buyer statement',
    quote: 'We are not backfilling platform roles this half. Doing more with the team we have.',
    context: 'The staffing constraint applies to Platform Engineering.',
  },
  jobs: {
    source: 'Careers page',
    path: 'haldenfreight.example/careers/engineering',
    date: '15 Jun 2026',
    type: 'Listing comparison',
    quote: 'Engineering openings: 41 on March 17. Engineering openings: 9 on June 15.',
    context: '32 fewer openings in 90 days. Reasons for individual closures unknown.',
  },
  queue: {
    source: 'GitHub',
    path: 'github.example/halden/dispatch/pulls',
    date: '18 Jun 2026',
    type: 'Repository observation',
    quote: 'Awaiting review: 15 changes on March 26, 61 changes on June 18.',
    context:
      'The comparison covers the sampled Dispatch repositories. It includes dependency updates and application changes.',
  },
  factory: {
    source: 'Build Tools pilot note',
    path: 'haldenfreight.example/build-tools/droid-evaluation',
    date: '16 Jun 2026',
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
    date: '11 Jun 2026',
    author: 'tomas',
    type: 'Practitioner statement',
    quote:
      'I use Claude Code from my terminal to untangle failing tests in a Dispatch checkout. I still drive the session and review the diff myself.',
    context: 'Local CLI use reported by Tomás. Team seat count and remote sessions unknown.',
  },
  rabbit: {
    source: 'Pull request review',
    path: 'github.example/halden/carrier-sdk/pull/418',
    date: '17 Jun 2026',
    type: 'Repository observation',
    quote:
      'CodeRabbit requested a null check in the dispatch route adapter. A Dispatch maintainer pushed the fix and approved the pull request.',
    context:
      'CodeRabbit reviewed carrier-sdk PRs. Contract owner and coverage outside this repository are unknown.',
  },
  workspace: {
    source: 'Workspace brief',
    path: 'haldenfreight.example/carrier-app/devin-workspace',
    date: '12 Jun 2026',
    author: 'jude',
    type: 'Workspace admin statement',
    quote:
      'We set up six self-serve Devin seats for Carrier App. Engineers delegate small fixes and review the branches before merging.',
    context: 'Six self-serve seats in Carrier App. No Platform workspace is identified.',
  },
  procurement: {
    source: 'Purchasing guide',
    path: 'haldenfreight.example/procurement/software',
    date: '11 Jun 2026',
    type: 'Account record',
    quote: 'Lena signs software contracts above $50K.',
    context: 'Contract threshold: $50,000. Pilot amount unknown.',
  },
  policy: {
    source: 'Security checklist',
    path: 'haldenfreight.example/security/code-access-pilots',
    date: '10 Jun 2026',
    author: 'ingrid',
    type: 'Review requirement',
    quote:
      'Before a pilot can access source, submit the repository allowlist, execution environment, and named code reviewers.',
    context: 'Security approval is outstanding for a delegated migration pilot.',
  },
  org: {
    source: 'Engineering brief',
    path: 'haldenfreight.example/engineering/leadership',
    date: '11 Jun 2026',
    type: 'Account record',
    quote:
      'Priya owns the engineering budget. Platform, Developer Productivity, Product Engineering and Security report to the CTO. Dispatch sits under Marcus and Build Tools under Dana.',
    context: 'Product Engineering VP unidentified. Devin budget owner unconfirmed.',
  },
};

const profileNames = {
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
    date: '11 Jun 2026',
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
      date: '11 Jun 2026',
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
    path: 'github.example/halden/build-tools/pulls',
    date: '17 Jun 2026',
    type: 'Repository observation',
    quote:
      'Droid opened 23 pull requests and 14 merged over six weeks. Median wait for human review: 2.6 days. The repository has 31 open issues.',
    context: 'Build Tools only. Ticket assignment and human review are part of the pilot.',
  },
  sandboxes: {
    source: 'BuildConf talk',
    path: 'buildconf.example/sessions/halden-build-tools',
    date: '28 May 2026',
    author: 'wen',
    type: 'Pilot owner statement',
    quote:
      'The build agent takes a ticket, runs in a sandbox we host and opens a pull request. A Build Tools engineer reviews it.',
    context: 'Halden hosts the evaluation environment. Expansion decision pending.',
  },
  workspaceStats: {
    source: 'Workspace activity',
    path: 'haldenfreight.example/carrier-app/devin-usage',
    date: '17 Jun 2026',
    type: 'Workspace record',
    quote:
      'Carrier App: 6 seats, 41 sessions and 17 merged pull requests in 30 days. All sessions were started by an engineer.',
    context: 'One self-serve workspace. Enterprise sponsor and security approval unknown.',
  },
  greptile: {
    source: 'Repository configuration',
    path: 'github.example/halden/shipper-web/blob/main/greptile.json',
    date: '17 Jun 2026',
    type: 'Repository observation',
    quote: 'Greptile configuration and review comments in shipper-web.',
    context: 'Product Engineering repository. Contract owner unknown.',
  },
  attribution: {
    source: 'Commit history',
    path: 'github.example/halden/carrier-sdk/commits',
    date: '18 Jun 2026',
    type: 'Repository observation',
    quote: 'A Claude co-author line appears on 31% of sampled carrier-sdk commits in the last 90 days.',
    context: 'Repository scope: carrier-sdk. Assisted commits do not identify seat count.',
  },
  gateway: {
    source: 'CI workflow',
    path: 'github.example/halden/carrier-sdk/blob/main/.github/workflows/model.yml',
    date: '18 Jun 2026',
    type: 'Weak signal',
    quote: 'The workflow references OPENROUTER_API_KEY.',
    context: 'CI configuration only. Active traffic and the consuming agent are unknown.',
  },
});
const posts = [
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
const signals = {
  deadline: {
    title: 'Core dispatch system must be upgraded by June 30',
    kind: 'Deadline',
    evidence: ['blog', 'dates'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'Platform could pilot a batch of Java 8 upgrades before June 30.',
    gap: 'Remaining library count as of June 18.',
  },
  staffing: {
    title: 'VP Platform asked peers how they staffed a similar migration',
    kind: 'Public ask',
    evidence: ['blog', 'staffing'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'Marcus is evaluating staffing options for the migration.',
    gap: 'Pilot budget and approval authority.',
  },
  hiring: {
    title: 'Open engineering roles fell from 41 to 9 in 90 days',
    kind: 'Hiring constraint',
    evidence: ['jobs', 'staffing'],
    person: 'marcus',
    workflow: 'migration',
    reading: 'Platform backfills are on hold through June.',
    gap: 'Hiring plans outside Platform.',
  },
  cto: {
    title: 'New CTO joined to cut technical debt',
    kind: 'New leader',
    evidence: ['interview', 'org'],
    person: 'priya',
    workflow: 'migration',
    reading: 'Priya holds the engineering budget for modernization.',
    gap: 'Migration budget and vendor shortlist.',
  },
  backlog: {
    title: 'Code changes waiting on review quadrupled in 12 weeks',
    kind: 'Review backlog',
    evidence: ['queue', 'review', 'rabbit'],
    person: 'tomas',
    workflow: 'maintenance',
    reading: 'Dispatch has 46 more changes awaiting review than in March.',
    gap: 'Share of the backlog attributable to dependency upgrades.',
  },
  buildPilot: {
    title: 'Factory Droid opened 23 build-fix PRs in six weeks',
    kind: 'Active pilot',
    evidence: ['build', 'sandboxes'],
    person: 'wen',
    workflow: 'remote',
    reading: 'Droid already handles tickets from the Build Tools queue. Fourteen pilot PRs merged.',
    gap: 'Share of eligible tickets and the vendor decision after evaluation.',
  },
  reviewBot: {
    title: 'CodeRabbit flagged a null check on carrier-sdk PR #418',
    kind: 'Tool usage',
    evidence: ['rabbit'],
    person: 'tomas',
    workflow: 'maintenance',
    reading: 'A coding pilot can retain the existing PR review step.',
    gap: 'Review contract owner and renewal date.',
  },
  terminal: {
    title: 'Tomás reported using Claude Code to debug Dispatch tests',
    kind: 'Practitioner statement',
    evidence: ['claude', 'attribution'],
    person: 'tomas',
    workflow: 'local',
    reading: 'Tomás drives terminal sessions. Remote task delegation is unconfirmed.',
    gap: 'Team seats and eligibility for remote execution.',
  },
  seats: {
    title: 'Carrier App merged 17 Devin PRs in 30 days',
    kind: 'Existing customer',
    evidence: ['workspaceStats', 'workspace'],
    person: 'jude',
    workflow: 'carrier',
    reading: 'Engineers started 41 sessions and merged 17 PRs in 30 days.',
    gap: 'Expansion sponsor and security approval.',
  },
};

const toolsUsed = {
  factory: {
    name: 'Factory Droid',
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
    location: 'Product Engineering · shipper-web',
    mode: 'Pull request review',
    team: 'Product Engineering',
    status: 'In use',
    evidence: ['greptile'],
    scope:
      'Configuration and review comments in shipper-web. Other repositories and contract terms unknown.',
  },
};

const workflows = {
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
    today: 'Platform owns the library upgrades. Dispatch reviews the changes. June 30 deadline.',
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
const vendorComparisons = {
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

const runs = {
  refresh: {
    name: 'Dispatch refresh',
    date: '18 Jun 2026',
    time: '09:42',
    summary: '61 changes awaiting review, up from 15 in March.',
    outputs: [
      ['intent', 'backlog'],
      ['footprint', 'maintenance'],
    ],
    evidence: ['queue', 'rabbit'],
    steps: [
      'Compared the March 26 and June 18 review queues.',
      'Matched the CodeRabbit review to carrier-sdk.',
    ],
  },
  footprint: {
    name: 'Agentic coding research',
    date: '17 Jun 2026',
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
    date: '15 Jun 2026',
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
      'Recorded the June 30 deadline and code-access requirements.',
      'Identified four contact fields in the buying group.',
    ],
  },
};
