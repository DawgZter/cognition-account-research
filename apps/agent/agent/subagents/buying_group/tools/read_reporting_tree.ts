import { defineTool } from 'eve/tools';
import { readReportingTree } from '../../../../lib/research.ts';
import { enrichmentTools } from '../../../../lib/tool-input.ts';

// The same operation the account agent can call (agent/tools/read_reporting_tree.ts). One request is made
// in a run whoever asks, so the two never read the tree twice between them.
export default defineTool({
  description: enrichmentTools.read_reporting_tree.description,
  inputSchema: enrichmentTools.read_reporting_tree.inputSchema,
  label: { start: () => 'Asking The Org for the reporting tree', complete: () => 'Reporting tree read' },
  execute: ({ domain }, ctx) => readReportingTree(domain, ctx.abortSignal),
});
