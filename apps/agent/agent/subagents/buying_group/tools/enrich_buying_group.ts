import { defineTool } from 'eve/tools';
import { contactRounds } from '../../../../lib/research.ts';
import { enrichmentTools, roundLabel } from '../../../../lib/tool-input.ts';

// The same play the account agent can call (agent/tools/enrich_buying_group.ts). It hands back how the
// group stands after every round of three people. The last one is the result, and the earlier ones are
// progress a client can show while the lookups are out.
export default defineTool({
  description: enrichmentTools.enrich_buying_group.description,
  inputSchema: enrichmentTools.enrich_buying_group.inputSchema,
  async *execute({ domain, fields, priority }, ctx) {
    yield* contactRounds(domain, { fields, priority }, ctx.abortSignal);
  },
  label: {
    start: () => 'Looking up contact details for the buying group',
    delta: (_input, partial) => roundLabel(partial),
    complete: (_input, output) => roundLabel(output, true),
  },
});
