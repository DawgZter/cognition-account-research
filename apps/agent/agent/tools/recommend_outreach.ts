import { defineTool } from 'eve/tools';
import { signalTools } from '../../lib/signal-tools.ts';
import { recommendOutreach } from '../../lib/signals.ts';

// The account agent's own synthesis, once both specialists have replied: who to write to and what about.
// It records a short note for the rep and nothing else. No draft is written and no other agent is asked.
export default defineTool({
  description: signalTools.recommend_outreach.description,
  inputSchema: signalTools.recommend_outreach.inputSchema,
  label: { start: () => 'Recording the recommended outreach', complete: () => 'Outreach recommended' },
  execute: ({ domain, ...outreach }) => recommendOutreach(domain, outreach),
});
