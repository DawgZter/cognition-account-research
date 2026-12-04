import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../../../lib/page-reader.ts';
import { signalTools } from '../../../../../../lib/signal-tools.ts';
import { readSource } from '../../../../../../lib/signals.ts';

// The same read the signals specialist has, counted on the same run.
export default defineTool({
  description: signalTools.read_source.description,
  inputSchema: signalTools.read_source.inputSchema,
  label: { start: () => 'Reading a public source', complete: () => 'Source read' },
  execute: ({ domain, url }, ctx) => readSource(domain, url, signalDeps(ctx)),
});
