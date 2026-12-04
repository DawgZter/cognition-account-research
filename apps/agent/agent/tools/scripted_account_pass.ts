import { defineDynamic, defineTool } from 'eve/tools';
import { z } from 'zod';
import { modelChoice } from '../../lib/model.ts';
import { startDurablePhotoPass } from '../../lib/photo-pass-start.ts';
import { runScriptedPass } from '../../lib/research.ts';
import { domainInput } from '../../lib/tool-input.ts';

// Offered only when no reasoning model is configured. With a model, the agent uses resolve_account and buying_group.
//
// It is one play with every step written out (runScriptedPass): nothing in it runs as a side effect of
// something else, and nothing is left for the end of the turn. The photo pass over the org chart is one
// of its steps, so on a server whose passes are durable it is handed the way to start one.
export default defineDynamic(() =>
  modelChoice().mode !== 'scripted'
    ? null
    : defineTool({
        description:
          'Run the fixed research sequence for a domain: resolve the company, read the org chart with the photos it arrives with and launch the photo pass over it, ask for the reporting tree, run three set role searches, publish the matches with title-based roles, look up the work email, phone and portrait of everyone published, and record the outcome. Applies no judgment.',
        inputSchema: z.object({ domain: domainInput }),
        label: { start: ({ domain }) => 'Running the scripted pass for ' + domain, complete: () => 'Scripted pass finished' },
        endsTurn: true,
        execute: ({ domain }, ctx) => runScriptedPass(domain, ctx.abortSignal, { durable: startDurablePhotoPass }),
      }),
);
