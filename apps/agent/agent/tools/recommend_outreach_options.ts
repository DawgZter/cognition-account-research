import { defineTool } from 'eve/tools';
import { outreachOptionsTool } from '../../lib/signal-tools.ts';
import { recommendOutreachOptions } from '../../lib/signals.ts';

// The other recommendations the account agent keeps beside the first one, after `recommend_outreach` has
// recorded that. Up to four, each for somebody else and resting on a published finding, or none. It
// records notes for the rep and nothing else. No draft is written and no other agent is asked.
export default defineTool({
  description: outreachOptionsTool.description,
  inputSchema: outreachOptionsTool.inputSchema,
  label: { start: () => 'Recording the other recommendations', complete: () => 'Other recommendations recorded' },
  execute: ({ domain, options }) => recommendOutreachOptions(domain, { options }),
});
