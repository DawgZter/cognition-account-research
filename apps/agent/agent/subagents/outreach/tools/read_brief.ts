import { defineTool } from 'eve/tools';
import { outreachBrief } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// What a draft is written from, read from the saved records. No provider is asked and no run is needed.
export default defineTool({
  description: outreachTools.read_brief.description,
  inputSchema: outreachTools.read_brief.inputSchema,
  label: { start: () => 'Reading what the account holds', complete: () => 'Brief read' },
  execute: ({ domain, person, recommendationVersion }) => outreachBrief(domain, person, Date.now(), recommendationVersion),
});
