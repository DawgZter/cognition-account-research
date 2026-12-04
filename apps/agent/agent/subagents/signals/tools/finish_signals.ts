import { defineTool } from 'eve/tools';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { finishSignals } from '../../../../lib/signals.ts';

export default defineTool({
  description: signalTools.finish_signals.description,
  inputSchema: signalTools.finish_signals.inputSchema,
  label: { start: () => 'Recording the signals outcome', complete: () => 'Signals recorded' },
  execute: ({ domain, ...outcome }) => finishSignals(domain, outcome),
});
