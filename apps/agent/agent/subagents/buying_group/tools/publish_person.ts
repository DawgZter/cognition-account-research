import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { publishPerson } from '../../../../lib/research.ts';
import { domainInput, roleInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Publish a person to the account page with their buying role and a line of context for the rep: what they do and why to reach out. Only a person a lookup returned can be published: pass the key from find_people, or the id of an org chart row. find_people_semantic gives one or the other for each profile it could confirm, and neither for a lead. Owner, Evaluator, Champion, Sponsor and Approver are refused unless the role’s basis is evidence.',
  inputSchema: z
    .object({
      domain: domainInput,
      key: z.string().optional().describe('The person key returned by find_people.'),
      orgRowId: z.string().optional().describe('The id of a read_org_chart row, for a person no role search returned.'),
      role: roleInput,
      relevance: z
        .string()
        .min(12)
        .describe(
          'The Context line beside this person on the People list. Two short plain sentences, about 15 to 25 words in all. First what they do here, from their title and any source about them, stated as fact. Then why a rep would reach out, worded as one specific question to ask them, since it is not yet verified. No provider, search or method, and nothing about how you planned the search.',
        ),
      team: z.string().optional().describe('The team or department, when a lookup returned it.'),
    })
    .refine((input) => input.key || input.orgRowId, 'Pass key or orgRowId.'),
  label: { start: () => 'Publishing a person', complete: () => 'Person published' },
  execute: ({ domain, ...entry }) => publishPerson(domain, entry),
});
