import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { publishTool } from '../../../../lib/signals.ts';

// One tool at one team. What the company sells is refused as evidence of what it uses (lib/signals.ts).
export default defineTool({
  description: signalTools.publish_tool.description,
  inputSchema: signalTools.publish_tool.inputSchema,
  label: { start: ({ name }) => `Checking the sources for ${name}`, complete: () => 'Tool published' },
  execute: ({ domain, ...tool }, ctx) => publishTool(domain, tool, signalDeps(ctx)),
});
