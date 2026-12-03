import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { resolveAccount } from '../../lib/research.ts';
import { domainInput } from '../../lib/tool-input.ts';

export default defineTool({
  description:
    'Resolve a company from its website domain with the Deepline company-to-info play, and save the identity and company facts to the account page. It then reads what the company does from PredictLeads’ record for the domain, when that holds a description. Returns the company name, LinkedIn page, industry, headcount, headquarters, funding and that description, or the reason nothing matched.',
  inputSchema: z.object({ domain: domainInput }),
  label: { start: ({ domain }) => 'Resolving ' + domain, complete: () => 'Company resolved' },
  execute: ({ domain }, ctx) => resolveAccount(domain, ctx.abortSignal),
});
