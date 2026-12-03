import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { enrichContact } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Look up work email and phone for a published person with the Deepline person-to-email and person-to-phone plays. Both are looked up unless `fields` names one. Each field settles on its own and appears on the page when it does, as found, not found or failed with the reason. The person’s LinkedIn profile photo is read in the same call. A value already found is reused, and so is a lookup this run already made. finish_pass looks up whatever is left for everyone published, so this is for seeing a result before then.',
  inputSchema: z.object({
    domain: domainInput,
    key: z.string().describe('The published person’s key.'),
    fields: z.array(z.enum(['email', 'phone'])).min(1).optional().describe('Leave out to look up both. Name one only to look up that field alone.'),
  }),
  label: { start: () => 'Looking up contact details', complete: () => 'Contact lookup finished' },
  execute: ({ domain, key, fields }, ctx) => enrichContact(domain, key, fields, ctx.abortSignal),
});
