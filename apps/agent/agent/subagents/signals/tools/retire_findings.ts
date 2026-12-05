import { defineTool } from 'eve/tools';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { retireFindings } from '../../../../lib/signals.ts';

// Stages findings to come off the page, each with the specialist's reason. It asks nothing and reads no
// page. Nothing is retired here: finish_signals does that in the write that records the outcome, so a run
// that stops early leaves the account as it was, and a retired finding is kept whole (lib/signals.ts).
export default defineTool({
  description: signalTools.retire_findings.description,
  inputSchema: signalTools.retire_findings.inputSchema,
  label: { start: () => 'Reviewing the signals the account holds', complete: () => 'Review noted' },
  execute: ({ domain, findings }) => retireFindings(domain, findings),
});
