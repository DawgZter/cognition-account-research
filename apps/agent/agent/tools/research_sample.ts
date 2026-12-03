import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { setTimeout as delay } from 'node:timers/promises';
import { steps } from '../../lib/cards.mjs';

export default defineTool({
  description: 'Run the fictional sample account. The Slack renderer delivers the brief and ends the turn.',
  inputSchema: z.object({ account: z.enum(['arcwell', 'meridian']) }),
  outputSchema: z.object({ account: z.string(), phase: z.string() }),
  label: {
    start: () => steps[0],
    delta: (_input, partial) => partial.phase,
    complete: () => 'Account brief ready',
  },
  endsTurn: true,
  async *execute({ account }, ctx) {
    for (const phase of steps) {
      yield { account, phase };
      await delay(1200, undefined, { signal: ctx.abortSignal });
    }
    yield { account, phase: 'Account brief ready' };
  }
});
