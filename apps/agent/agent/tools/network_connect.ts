import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { connectLookupsFromTurn } from '../../lib/linkedin-mcp.ts';
import { botCall } from '../../lib/slack-api.ts';

// Tells the rep who is asking, and only them, how their own LinkedIn lookups stand on this server: whose
// LinkedIn account their sign-in opens and which read actions it has here, or a private sign-in link where
// that is what is missing (lib/linkedin-mcp.ts). The rep is the one whose Slack message started the turn.
// Nothing is returned to the model but whether it was shown: no link, no name and no account.
//
// Its call is hidden. In a direct conversation what it posts stays in view and ends the turn.
export default defineTool({
  description:
    'Show the rep who is asking, privately, whether their own LinkedIn lookups are connected here, with a sign-in link if they are not. Call it when the rep asks to connect, reconnect or check LinkedIn lookups, LinkedIn search or the LinkedIn automation tools. Set `again` when they ask to reconnect or to sign in again. It is only ever for the person who is asking, never for someone else, and you are given no link and no name to repeat. It is not the account a LinkedIn note is sent from: for that, and for Gmail, use `connect_account`. It works only in a turn a Slack message started.',
  inputSchema: z.object({
    again: z.boolean().optional().describe('True when the rep asks to reconnect or to sign in again.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: ({ again }, ctx) => connectLookupsFromTurn(botCall(), ctx.session.auth.current, Boolean(again)),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.silent,
});
