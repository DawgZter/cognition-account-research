import { defineTool } from 'eve/tools';
import { reviewAccount } from '../../lib/research.ts';
import { enrichmentTools } from '../../lib/tool-input.ts';

// Where the account stands, read from the record. The buying-group specialist has the same tool.
export default defineTool({
  description: enrichmentTools.review_account.description,
  inputSchema: enrichmentTools.review_account.inputSchema,
  label: { start: () => 'Reading where the account stands', complete: () => 'Account read' },
  execute: ({ domain }) => reviewAccount(domain),
});
