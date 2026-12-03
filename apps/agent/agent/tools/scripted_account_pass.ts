import { defineDynamic, defineTool } from 'eve/tools';
import { z } from 'zod';
import { modelChoice } from '../../lib/model.ts';
import { runScriptedPass } from '../../lib/research.ts';
import { domainInput } from '../../lib/tool-input.ts';

// Offered only when no reasoning model is configured. With a model, the agent uses resolve_account and buying_group.
export default defineDynamic(() =>
  modelChoice().mode !== 'scripted'
    ? null
    : defineTool({
        description:
          'Run the fixed research sequence for a domain: resolve the company, run three set role searches, read department and tier data, publish the matches with title-based roles and look up contact details. Applies no judgment.',
        inputSchema: z.object({ domain: domainInput }),
        label: { start: ({ domain }) => 'Running the scripted pass for ' + domain, complete: () => 'Scripted pass finished' },
        endsTurn: true,
        execute: ({ domain }, ctx) => runScriptedPass(domain, ctx.abortSignal),
      }),
);
