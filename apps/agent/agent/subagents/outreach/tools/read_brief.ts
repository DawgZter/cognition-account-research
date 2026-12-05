import { defineTool } from 'eve/tools';
import { outreachBrief } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// What a draft is written from, read from the saved records. No provider is asked and no run is needed.
// A draft asked for from one signal names its finding and the version it was admitted with, and the brief
// is then that signal's. A finding named without its version selects nothing and is refused there.
export default defineTool({
  description: outreachTools.read_brief.description,
  inputSchema: outreachTools.read_brief.inputSchema,
  label: { start: () => 'Reading what the account holds', complete: () => 'Brief read' },
  execute: ({ domain, person, recommendationVersion, finding, findingVersion }) =>
    outreachBrief(domain, person, Date.now(), recommendationVersion, finding || findingVersion ? { finding: finding ?? '', version: findingVersion ?? '' } : undefined),
});
