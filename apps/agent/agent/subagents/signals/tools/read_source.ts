import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { readSource } from '../../../../lib/signals.ts';

// The one way this specialist reads a page. Its scouts have the same tool (subagents/scout/tools/read_source.ts).
export default defineTool({
  description: signalTools.read_source.description,
  inputSchema: signalTools.read_source.inputSchema,
  label: { start: () => 'Reading a public source', complete: () => 'Source read' },
  execute: ({ domain, url }, ctx) => readSource(domain, url, signalDeps(ctx)),
});
