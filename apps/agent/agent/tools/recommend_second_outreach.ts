import { defineTool } from 'eve/tools';
import { secondOutreachTool } from '../../lib/signal-tools.ts';
import { recommendSecondOutreach } from '../../lib/signals.ts';

// A second suggestion beside the recommended outreach: another published person, on a finding the
// recommendation does not cite. One recommendation is the normal case, so the library refuses whatever is
// not a second one (recommendSecondOutreach in lib/signals.ts). Like the first it records a short note
// for the rep and nothing else. No draft is written and no other agent is asked.
export default defineTool({
  description: secondOutreachTool.description,
  inputSchema: secondOutreachTool.inputSchema,
  label: { start: () => 'Recording a second suggestion', complete: () => 'Second suggestion recorded' },
  execute: ({ domain, ...outreach }) => recommendSecondOutreach(domain, outreach),
});
