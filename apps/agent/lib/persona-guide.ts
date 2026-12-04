// The ICP and personas guide, as the buying-group specialist reads it.
//
// There is one copy of the persona details: agent/skills/cognition-icp-personas/SKILL.md, the account
// agent's skill. A subagent cannot load its parent's skills, so the specialist mounts that same file as a
// skill of its own (agent/subagents/buying_group/skills/cognition-icp-personas.ts imports its text). This
// module is the only thing between the two: it drops the file's frontmatter and puts a short note in
// front that says how a search reads the guide. No persona, title, segment or signal is written here, so
// a change to the guide reaches both agents at the next build and there is nothing to keep in step.
//
// It has no imports, so a test can run it on the real file.

// Where the guide lives, from the agent app's root. Named in the mounted skill so a reader can find the source.
export const PERSONA_SOURCE = 'agent/skills/cognition-icp-personas/SKILL.md';

const FRONTMATTER = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/;
// A skill file's body without its frontmatter, and the snapshot date the frontmatter carries.
export function splitSkill(source: string) {
  const match = FRONTMATTER.exec(source);
  const body = (match ? source.slice(match[0].length) : source).trim();
  const snapshot = /^\s*snapshot:\s*"?(\d{4}-\d\d-\d\d)"?\s*$/m.exec(match?.[1] ?? '')?.[1];
  return { body, snapshot };
}

// What the specialist is told before the guide itself. It is about reading, and adds no fact of its own.
export const SPECIALIST_NOTE = `# The ICP and persona guide, for the buying-group search

Below the line is the account agent's \`cognition-icp-personas\` skill, word for word. There is one copy of it, so what you read here is what the account agent reads. It was written for scoring accounts and drafting outreach as well as for finding people. For your search, read it this way.

**Everything in it is a hypothesis about this account until a lookup says otherwise.**

- **Not evidence of authority.** A row of the buying-center map says which titles usually play a part when a company buys Devin. It does not show that anyone at this company plays that part. "Economic buyer" and "technical champion" are the map's names for a pattern. On the account page a title still supports only "Possible sponsor", "Possible evaluator" or "Practitioner", and Owner, Evaluator, Champion, Sponsor and Approver each need a source that shows it for this person.
- **Not evidence of a reporting line.** "Direct reports" and "under the CTO" tell you which titles to search for next. They do not say who reports to whom here. Never record, state or imply a manager from them. Reporting lines come from The Org's tree and nowhere else.
- **Not a fact about the account.** Segments, fit signals and named customers describe Cognition's market. A segment the account seems to fit, or a signal that would suit it, is something to check against what your lookups return. It is not something to write down as found. If the account is itself named as a customer, that is Cognition's claim, not a finding of this pass.

**What you use.** Section 2 to read the account's size against Cognition's segments. Section 3 only where your message or a lookup shows a signal, and its caution signals to report back when one applies. Section 4 for the search itself: "Typical titles" are search terms, "What they care about" is where a question for the rep to ask that person comes from, and the direct-report heuristics are adjacent titles to try.

**What stays in your plan.** The guide itself. The rep never reads it, so nothing you write to the account page names a persona, a segment or a row of the map, or says what the guide suggests. The page says what a lookup returned about a person's job and what the rep should ask them.

**What you leave to the account agent.** The "Devin hook" and "Proof to cite" columns, the messaging cheatsheet in section 5, and every product name, price and customer metric. They are for outreach. None of them goes on the account page.

How to turn this into a search plan for one account, and how to weigh a small team against a large one, is in your \`cognition-buying-center\` skill.`;

export type MountedSkill = { description: string; content: string; metadata: Record<string, string> };
// The skill the specialist loads: the note, a rule, then the guide exactly as the account agent has it.
export function specialistPersonaGuide(source: string): MountedSkill {
  const { body, snapshot } = splitSkill(source);
  // An empty guide would leave the specialist planning from the note alone. Better that the build says so.
  if (!body) throw new Error(`The ICP and personas guide is empty, so the buying-group specialist would have nothing to plan from. Check ${PERSONA_SOURCE}.`);
  return {
    description:
      'Use on a first pass before your first role search, and whenever you choose or refine a role search: Cognition’s own ICP and persona guide, with its segments, fit signals, the buying-center map (typical titles and what each role cares about) and where to look beneath a leader. Hypotheses for the search, never evidence about the account.',
    metadata: { ...(snapshot ? { snapshot } : {}), source: PERSONA_SOURCE },
    content: `${SPECIALIST_NOTE}\n\n---\n\n${body}\n`,
  };
}
