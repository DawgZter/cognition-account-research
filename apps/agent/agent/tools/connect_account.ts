import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { botCall } from '../../lib/slack-api.ts';
import { connectFromTurn } from '../../lib/slack-outreach.ts';

// Tells the rep who is asking, and only them, how their own Gmail or LinkedIn stands on this server, with
// a private sign-in link for Gmail where that is what is missing (lib/slack-outreach.ts). The rep is the
// one whose Slack message started the turn. Nothing is returned to the model but whether it was shown: no
// address, no link and no account.
//
// Its call is hidden. In a direct conversation what it posts stays in view and ends the turn.
export default defineTool({
  description:
    'Show the rep who is asking, privately, whether their own Gmail or LinkedIn is connected here, with a sign-in link for Gmail if it is not. Call it when the rep asks to connect, reconnect or check their own Gmail, Google account or LinkedIn account. With service “web” it shows them a private link that opens the web app as them in one browser, so they can review and send from the account pages: call it when the rep asks to connect, link or sign in to the web app or the account pages. It is about the rep’s own sign-in: connecting with a person on LinkedIn is `review_outreach` with kind “connect”, and whether they are connected with a person is `check_relationship`. Set `again` when they ask to reconnect or to use another mailbox. It is only ever for the person who is asking, never for someone else, and you are given no link and no address to repeat. LinkedIn is set up for each person by whoever runs the app, so for LinkedIn it only reports how things stand. It works only in a turn a Slack message started.',
  inputSchema: z.object({
    service: z.enum(['gmail', 'linkedin', 'web']),
    again: z.boolean().optional().describe('Gmail only. True when the rep asks to reconnect or to sign in with another mailbox.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: ({ service, again }, ctx) => connectFromTurn(botCall(), ctx.session.auth.current, service, Boolean(again)),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.silent,
});
