// The Cognition knowledge the signals specialist plans its searches from.
//
// There is one copy of each guide: the account agent's skills under agent/skills, which come from the
// cognition-knowledge snapshot. A subagent cannot load its parent's skills, so the specialist mounts the
// same files as skills of its own (agent/subagents/signals/skills/*.ts import their text). This module is
// the only thing between the two: it drops a file's frontmatter and puts a short note in front that says
// how a search reads the guide. No use case, customer, signal or product is written here, so a change to
// a guide reaches both agents at the next build and there is nothing to keep in step.
//
// It imports only the frontmatter reader, so a test can run it on the real files.
import { splitSkill, type MountedSkill } from './persona-guide.ts';

// What holds for all of them, said once in front of each.
const RULE = `**This is Cognition’s knowledge, not a finding about the account.** Read it for ideas about what to search for and which words to search with. Nothing in it is evidence, and nothing from it is published, quoted or cited on the account page:

- A use case, a fit signal or a competitor’s name tells you what would be worth finding at this company. Whether it is true there is decided by a source you read, and by nothing else.
- A customer story, a metric or a claim about another company is Cognition’s own dated material. When it names this account, follow the lead to the original public page. Only the passage read there can support a vendor-reported workflow.
- Do not publish a finding because the guide makes it likely. Do not word a finding or a tool in the guide’s terms. Say what the source says.
- When a search suggested by the guide finds nothing, that is the answer. Do not stretch a weaker source to fit the idea.`;

type Guide = { name: string; source: string; description: string; reading: string };
// The three guides, each with where it lives and how a signals search uses it.
export const SIGNAL_GUIDES = {
  'cognition-proof': {
    name: 'Use cases and proof',
    source: 'agent/skills/cognition-proof/SKILL.md',
    description:
      'Use when you plan your searches and when a lane comes back thin: Cognition’s use-case catalogue and customer stories, as ideas for the kinds of engineering work to look for at this company. Search ideas only, never evidence about the account and never a source.',
    reading: `**What you use.** The use-case catalogue in section A is a list of the kinds of work Devin is bought for. Turn each one that could plausibly exist at this company into something to look for in its own words: the migration, the upgrade, the backlog, the test gap, the security queue, the on-call load. The customer stories in section B show what such work looked like, in public, at companies of a similar industry and size, which tells you the vocabulary a team like this one uses for it. Pick the three or four ideas that fit what the company does and how big it is, and leave the rest.

**What you leave.** Every metric and quotation from the guide itself. The proof-selection rules in section C are for outreach, which is not your job.`,
  },
  'cognition-icp-personas': {
    name: 'ICP fit signals',
    source: 'agent/skills/cognition-icp-personas/SKILL.md',
    description:
      'Use when you plan your searches: Cognition’s ICP guide, for its fit signals and caution signals as topics to search this company’s public sources for. Search ideas only, never evidence about the account.',
    reading: `**What you use.** Section 3, the fit signals and the caution signals. Each is a thing that would matter if it were true of this company, so each is a topic for a search: of its engineering writing, its job posts, its repositories, and what its people have said in public. Section 2 tells you how the company’s size changes which signals are likely to exist at all. A small team has no platform group and no modernization programme to find.

**What you leave.** The buying-center map and the persona cheatsheet in sections 4 and 5 are for finding and addressing people, which another specialist does. Use section 4 only to know which roles’ public writing is worth reading. Never write a persona, a segment or a score on the account page.`,
  },
  'cognition-competition': {
    name: 'Competing tools',
    source: 'agent/skills/cognition-competition/SKILL.md',
    description:
      'Use when you search for the agentic tools this company’s engineers use: the names of the coding agents, cloud agents, AI reviewers, on-call and security agents in the market, and where each leaves a trace in a company’s own sources. Search terms and places to look only, never evidence that the account uses any of them.',
    reading: `**What you use.** The product and vendor names in sections 3 to 5, as terms to search this company’s repositories, engineering writing, job posts and public posts for. A tool you would not have thought to look for is the point of reading this: a reviewer, an on-call or security agent, or an agent platform built in-house, as well as a coding agent. Section 6 says where a tool leaves a trace in a company’s own sources: a bot account on its pull requests, a set-up file in a repository, a role that names it. Those are places to look. What you find there shows what the source you read shows, and no more. A scout has none of this, so when you hand a lane to one, put the names and the traces to look for in your message.

**What you leave.** Every comparison, benchmark, price, wedge, ranking, threat level and objection. Whether a tool is better or worse than Devin is not yours to say and never goes on the account page. A tool is recorded only as far as this company’s own sources show its engineers use it. That a tool is being shut down is Cognition’s dated note about its vendor. It is a reason to look for that tool here. It is not a finding about this company, and it is no deadline of theirs unless their own source says so.

**When the guide is not enough.** The guide is condensed. \`competitive_reference\` reads the research behind it: ask it for a category when a lane needs more names than the guide gives, or for one tool by name when a source here names something you do not recognise. Read what it returns exactly as you read this guide. It is never a search and never evidence.`,
  },
} as const satisfies Record<string, Guide>;
export type SignalGuide = keyof typeof SIGNAL_GUIDES;

// The skill the specialist loads: the rule, how to read this guide, then the guide exactly as the account agent has it.
export function discoveryGuide(which: SignalGuide, source: string): MountedSkill {
  const guide = SIGNAL_GUIDES[which];
  const { body, snapshot } = splitSkill(source);
  // An empty guide would leave the specialist planning from the note alone. Better that the build says so.
  if (!body) throw new Error(`The ${guide.name} guide is empty, so the signals specialist would have nothing to plan from. Check ${guide.source}.`);
  return {
    description: guide.description,
    metadata: { ...(snapshot ? { snapshot } : {}), source: guide.source },
    content: `# ${guide.name}, for the signals search\n\nBelow the line is the account agent’s \`${which}\` skill, word for word. There is one copy of it.\n\n${RULE}\n\n${guide.reading}\n\n---\n\n${body}\n`,
  };
}
