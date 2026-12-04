import { defineTool } from 'eve/tools';
import { reviewAccount } from '../../../../lib/research.ts';
import { enrichmentTools } from '../../../../lib/tool-input.ts';

// The same readback the account agent can call (agent/tools/review_account.ts). Its `signals` lists the
// findings and tools the account holds, and its `buyingGroup` the people found so far.
export default defineTool({
  description: enrichmentTools.review_account.description,
  inputSchema: enrichmentTools.review_account.inputSchema,
  label: { start: () => 'Reading where the account stands', complete: () => 'Account read' },
  execute: ({ domain }) => reviewAccount(domain),
});
