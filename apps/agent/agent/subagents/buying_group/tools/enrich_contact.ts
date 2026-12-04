import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { enrichContact } from '../../../../lib/research.ts';
import { cardFieldsInput, domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Look up contact-card fields for one published person: work email and phone with the Deepline person-to-email and person-to-phone plays, and the portrait from the person’s own LinkedIn profile. Only the fields you name in `fields` are looked up. Each settles on its own and appears on the page when it does, as found, not found or failed with the reason. A value already found is reused, and so is a lookup this run already made. Use this to see one person’s result before you decide something, such as who to recommend. To cover the whole group, call enrich_buying_group once instead.',
  inputSchema: z.object({
    domain: domainInput,
    key: z.string().describe('The published person’s key.'),
    fields: cardFieldsInput,
  }),
  label: { start: () => 'Looking up contact details', complete: () => 'Contact lookup finished' },
  execute: ({ domain, key, fields }, ctx) => enrichContact(domain, key, fields, ctx.abortSignal),
});
