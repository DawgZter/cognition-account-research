import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { finishPass } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Record the outcome of this pass on the account page: the recommended first contact and why, coverage for each buying role, and why the search stopped. It records and looks nothing up. It returns how the buying group’s contact fields stand, and says when some were never asked for in this run, so you can still call enrich_buying_group for them. Call it once you have made the lookups you chose to make, on a first pass and on a refresh. Calling it again replaces the outcome.',
  inputSchema: z.object({
    domain: domainInput,
    recommendation: z
      .object({
        person: z.string().describe('Key of a published person.'),
        rationale: z
          .string()
          .min(20)
          .describe(
            'Why the rep should approach this person first, in two or three short plain sentences the rep reads: what is verified about their job, the one question to ask them first, and the one thing still not known that matters most. Nothing about how you planned the search, and no contact-field status.',
          ),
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
  execute: ({ domain, ...outcome }) => finishPass(domain, outcome, 'agent'),
});
