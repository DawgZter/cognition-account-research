import { defineTool } from 'eve/tools';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { finishSignals } from '../../../../lib/signals.ts';
import { readAccount } from '../../../../lib/store.ts';
import { groupOnX } from '../../../../lib/x-coverage.ts';

// Records how the research ended, and hands back where the buying group stands on X at that moment
// (lib/x-coverage.ts). The buying group is published while this specialist works, so somebody can be
// published after its last lookup or its last survey. `buyingGroupOnX` names them, and says apart who
// has not been through the separate professional profile lookup, which a verified handle does not stand
// in for. That lets the specialist reach them and finish again. It reads the record and asks nothing.
export default defineTool({
  description: signalTools.finish_signals.description,
  inputSchema: signalTools.finish_signals.inputSchema,
  label: { start: () => 'Recording the signals outcome', complete: () => 'Signals recorded' },
  execute: async ({ domain, ...outcome }) => {
    const recorded = await finishSignals(domain, outcome);
    const account = await readAccount(domain);
    return account ? { ...recorded, buyingGroupOnX: groupOnX(account) } : recorded;
  },
});
