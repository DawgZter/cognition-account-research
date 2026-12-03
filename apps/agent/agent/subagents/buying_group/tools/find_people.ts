import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { findPeople } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Find people who currently hold given roles at the account, with the Deepline company-to-contact play. The play checks the roles against the company’s actual titles and returns each match with its evidence. Returned people are candidates: they appear on the page only after publish_person.',
  inputSchema: z.object({
    domain: domainInput,
    question: z.string().min(8).describe('The buying-group question this search answers, such as “Who evaluates developer tooling?”.'),
    roles: z.array(z.string().min(2)).min(1).max(6).describe('Role titles or descriptions.'),
    seniority: z.array(z.enum(['C-Level', 'Founder', 'VP', 'Head', 'Director', 'Manager', 'Senior', 'Entry'])).optional().describe('Only for searches whose roles are management roles. A seniority filter drops individual contributors.'),
    limit: z.number().int().min(1).max(10).optional().describe('Most people to return. Defaults to 5.'),
  }),
  label: { start: ({ question }) => question, complete: () => 'Role search finished' },
  execute: ({ domain, ...query }, ctx) => findPeople(domain, query, ctx.abortSignal),
});
