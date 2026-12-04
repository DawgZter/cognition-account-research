// What a job title alone can and cannot say about a buying role.
// A title makes someone a plausible sponsor or evaluator. Ownership of a project, advocacy and approval
// authority each need a source, so nothing here ever produces Champion, Owner or Approver.
import type { BuyingRole } from './store.ts';

// The fixed searches the scripted pass runs. A reasoning agent chooses its own.
export const baselineSearches = [
  {
    question: 'Who could sponsor a change in engineering tooling?',
    roles: ['Chief Technology Officer', 'VP of Engineering', 'Head of Engineering', 'SVP Engineering'],
    limit: 4,
  },
  {
    question: 'Who evaluates developer tooling?',
    roles: ['Head of Developer Productivity', 'Director of Developer Experience', 'Head of Platform Engineering', 'Engineering Productivity lead', 'Head of AI Engineering'],
    limit: 5,
  },
  {
    question: 'Which practitioners would use a coding agent day to day?',
    roles: ['Staff Software Engineer', 'Principal Engineer', 'Engineering Manager'],
    limit: 4,
  },
];

// The Context line the scripted pass gives a person it publishes. No model wrote it, so it holds only
// what the lookups returned: the title, the company, and the search question the person matched, put to
// the rep as the thing to ask. It states no responsibility the title does not. The first sentence stands
// by itself, because some views show only that.
export function scriptedContext(person: { title: string; question?: string }, company?: string) {
  const job = [person.title.trim(), company?.trim()].filter(Boolean).join(' at ');
  const ask = person.question?.trim();
  return [job && job + '.', ask && 'Worth asking: ' + ask].filter(Boolean).join(' ');
}

const executive = /\b(chief|cto|cio|cpo|ceo|coo|founder|president)\b/i;
const vice = /\b(s?vp|evp|vice president)\b/i;
const head = /\b(head|director)\b/i;
const manager = /\b(manager|lead)\b/i;
const tooling = /developer (productivity|experience|tools|tooling|platform|infrastructure)|dev ?ex\b|engineering (productivity|effectiveness|enablement|systems)|platform|infrastructure|\bai\b|machine learning|tooling/i;
const engineering = /engineer|technology|technical|software|developer|architect|\bcto\b|\bsre\b|devops|\bdata\b|\bit\b/i;
const security = /security|compliance|\bciso\b|governance/i;

// Used to group people on the chart when no provider supplies tiers. It is a reading of the title, not a rank.
export function seniority(title: string): { rank: number; label: string } {
  if (executive.test(title)) return { rank: 1, label: 'Executive titles' };
  if (vice.test(title)) return { rank: 2, label: 'Vice president titles' };
  if (head.test(title)) return { rank: 3, label: 'Head and director titles' };
  if (manager.test(title)) return { rank: 4, label: 'Manager and lead titles' };
  return { rank: 5, label: 'Individual contributor titles' };
}

export function roleFromTitle(title: string): BuyingRole {
  const { rank } = seniority(title);
  const basis = 'title' as const;
  if (security.test(title)) return { label: 'Security', basis, rationale: `The title “${title}” covers security or compliance. Involvement in a tooling purchase is not established.` };
  if (!engineering.test(title) && !tooling.test(title))
    return { label: 'Contact', basis, rationale: `The title “${title}” does not place this person in engineering.` };
  if (tooling.test(title) && rank <= 4)
    return { label: 'Possible evaluator', basis, rationale: `The title “${title}” suggests responsibility for developer tooling or platform. No source shows this person evaluating a tool.` };
  if (rank <= 2) return { label: 'Possible sponsor', basis, rationale: `The title “${title}” is senior enough to sponsor an engineering purchase. Budget or approval authority is not established.` };
  if (rank === 3) return { label: 'Possible evaluator', basis, rationale: `The title “${title}” leads an engineering group. No source shows this person evaluating a tool.` };
  return { label: 'Practitioner', basis, rationale: `The title “${title}” is a hands-on engineering role. No source ties this person to a specific project.` };
}

// Roles a model may assign, and the ones that are refused without a checkable statement.
export const roleLabels = ['Owner', 'Evaluator', 'Champion', 'Sponsor', 'Approver', 'Possible sponsor', 'Possible evaluator', 'Practitioner', 'Security', 'Procurement', 'Contact'] as const;
export const needsEvidence = new Set<string>(['Owner', 'Evaluator', 'Champion', 'Sponsor', 'Approver']);

// Order for the first-contact rule in the scripted pass: tooling ownership first, then sponsors, then practitioners.
export const contactOrder = ['Possible evaluator', 'Possible sponsor', 'Practitioner', 'Security', 'Contact'];
