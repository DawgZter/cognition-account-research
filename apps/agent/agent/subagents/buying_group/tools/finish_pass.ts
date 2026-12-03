import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { finishPass } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Record the outcome of this pass on the account page: the recommended first contact and why, coverage for each buying role, and why the search stopped. It then looks up work email and phone for every published person who is still short of one, and returns how those fields stand. Call it once, last, on a first pass and on a refresh.',
  inputSchema: z.object({
    domain: domainInput,
    recommendation: z
      .object({
        person: z.string().describe('Key of a published person.'),
        rationale: z.string().min(20).describe('The specific reason to approach this person first, and what is still missing.'),
      })
      .optional()
      .describe('Leave out when no one is a credible first contact.'),
    coverage: z
      .array(
        z.object({
          role: z.string().describe('Such as “Owner of the work”, “Evaluator”, “Sponsor” or “Approver”.'),
          status: z.enum(['covered', 'searched', 'waiting', 'limited']).describe('covered: supported by evidence. searched: looked for without enough evidence. waiting: needs research outside this pass. limited: a lookup failed or the allowance ran out.'),
          people: z.array(z.string()).describe('Keys of published people, possibly none.'),
          note: z.string().min(8),
        }),
      )
      .min(1),
    stopReason: z.string().min(12).describe('Why another lookup was unlikely to change the outcome.'),
  }),
  label: { start: () => 'Recording the outcome', complete: () => 'Outcome recorded' },
  execute: ({ domain, ...outcome }, ctx) => finishPass(domain, outcome, 'agent', ctx.abortSignal),
});
