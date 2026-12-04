import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { botCall } from '../../lib/slack-api.ts';
import { relationshipFromTurn } from '../../lib/slack-outreach.ts';
import { domainInput } from '../../lib/tool-input.ts';

// How the rep who is asking stands, on LinkedIn, to one person of the thread's account: connected or not,
// an invitation waiting, and the last messages between the two. It is read as that rep's own LinkedIn
// account and shown to that rep alone (lib/slack-outreach.ts). The model is told whether they are
// connected and nothing of what was written. It reads and never writes.
//
// Its call is hidden. In a direct conversation what it posts stays in view and ends the turn.
export default defineTool({
  description:
    'Show the rep who is asking, privately, how their own LinkedIn account stands to one person of this thread’s account: whether they are connected, whether an invitation is waiting, and the last messages between them. Call it when the rep asks whether they are connected with someone, whether an invitation was accepted, whether someone replied, or what was last said on LinkedIn, and before a follow-up when you do not know how they stand. It reads as that rep’s own account and writes nothing. You are told whether they are connected, and nothing of their messages, which only the rep is shown: never describe or guess them. `person` is the key from `review_account` of the person the rep means, also when they said “him”, “her” or “them”. It works only in a turn a Slack message started, in a thread that has an account.',
  inputSchema: z.object({
    domain: domainInput,
    person: z.string().min(2).max(80).optional().describe('Who: the key of the published person, or their name as the rep gave it. Leave out only when the rep named nobody and the thread has discussed nobody in particular.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: (ask, ctx) => relationshipFromTurn(botCall(), ctx.session.auth.current, ask),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.silent,
});
