import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { publishFinding } from '../../../../lib/signals.ts';

// The server reads every source again before anything is saved (lib/signals.ts). Only this specialist
// publishes: a scout gathers and returns what it read.
export default defineTool({
  description: signalTools.publish_finding.description,
  inputSchema: signalTools.publish_finding.inputSchema,
  label: { start: () => 'Checking a finding’s sources', complete: () => 'Finding published' },
  execute: ({ domain, ...finding }, ctx) => publishFinding(domain, finding, signalDeps(ctx)),
});
