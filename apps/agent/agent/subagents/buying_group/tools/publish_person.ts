import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { publishPerson } from '../../../../lib/research.ts';
import { domainInput, roleInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Publish a person to the account page with their buying role and the reason they matter. Only a person a lookup returned can be published: pass the key from find_people, or the id of an org chart row. Owner, Evaluator, Champion, Sponsor and Approver are refused unless the role’s basis is evidence.',
  inputSchema: z
    .object({
      domain: domainInput,
      key: z.string().optional().describe('The person key returned by find_people.'),
      orgRowId: z.string().optional().describe('The id of a read_org_chart row, for a person no role search returned.'),
      role: roleInput,
      relevance: z.string().min(12).describe('One sentence a rep can repeat about why this person matters for Devin.'),
      team: z.string().optional().describe('The team or department, when a lookup returned it.'),
    })
    .refine((input) => input.key || input.orgRowId, 'Pass key or orgRowId.'),
  label: { start: () => 'Publishing a person', complete: () => 'Person published' },
  execute: ({ domain, ...entry }) => publishPerson(domain, entry),
});
