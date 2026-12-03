import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { enrichContact } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Look up work email and phone for a published person with the Deepline person-to-email and person-to-phone plays. Each field settles on its own and appears on the page when it does. The person’s LinkedIn profile photo is read in the same call. A value already found is reused. Each run allows a limited number of lookups, phone fewest.',
  inputSchema: z.object({
    domain: domainInput,
    key: z.string().describe('The published person’s key.'),
    fields: z.array(z.enum(['email', 'phone'])).min(1).describe('Which fields to look up.'),
  }),
  label: { start: () => 'Looking up contact details', complete: () => 'Contact lookup finished' },
  execute: ({ domain, key, fields }, ctx) => enrichContact(domain, key, fields, ctx.abortSignal),
});
