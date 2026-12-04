import { defineTool } from 'eve/tools';
import { contactRounds } from '../../lib/research.ts';
import { enrichmentTools, roundLabel } from '../../lib/tool-input.ts';

// The contact-card play for everyone published, when the agent asks for it. The buying-group specialist
// has the same tool. A field is looked up once in a run whoever asks, so the two never buy one twice.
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
