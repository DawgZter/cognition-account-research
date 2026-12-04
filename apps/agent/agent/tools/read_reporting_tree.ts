import { defineTool } from 'eve/tools';
import { readReportingTree } from '../../lib/research.ts';
import { enrichmentTools } from '../../lib/tool-input.ts';

// The Org's reporting tree, when the agent asks for it. The buying-group specialist has the same tool, and
// one request is made in a run whoever asks.
export default defineTool({
  description: enrichmentTools.read_reporting_tree.description,
  inputSchema: enrichmentTools.read_reporting_tree.inputSchema,
  label: { start: () => 'Asking The Org for the reporting tree', complete: () => 'Reporting tree read' },
  execute: ({ domain }, ctx) => readReportingTree(domain, ctx.abortSignal),
});
