import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { openCardFromTurn } from '../../lib/slack-ambient.ts';
import { botCall } from '../../lib/slack-api.ts';
import { startFollower } from '../../lib/slack-follow-start.ts';
import { domainInput } from '../../lib/tool-input.ts';

// The account's card, for a Slack message that asked for a company without mentioning the app
// (lib/slack-ambient.ts). A mention with a domain gets its card from the channel itself, with no model.
// This is the same card for the same thread, posted with the app's own token because the request that
// carried the message has ended.
//
// It takes a domain and nothing else. Where the card goes is read from the turn: the conversation and
// the thread Eve recorded for the Slack message, never anything the model wrote. It researches nothing
// and starts nothing that costs: the card offers Research, and a rep's click on it starts the run
// (confirmResearch in lib/slack-account.ts). The follower it may start only redraws a card while a run
// someone else started is open.
//
// Its call is hidden, so a card that is the whole answer leaves no status behind in the thread.
export default defineTool({
  description:
    'Post the account card for one company in the Slack thread of the message you are answering. Call it only when a Slack message clearly asks you to research, look into or open one company and gives its website domain. The card shows the saved record, or offers to research a company nobody has researched. It researches nothing itself: research starts only when the rep presses the button on the card. When the card is posted your turn ends, and the card is the whole answer. When it is not, the result says why and what to tell the rep. It works only in a turn that a Slack message started, and a thread holds one account.',
  inputSchema: z.object({ domain: domainInput }),
  availableInSubagents: false,
  label: false,
  execute: ({ domain }, ctx) => openCardFromTurn(botCall(), ctx.session.auth.current, domain, (key, follower) => startFollower(key, follower)),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.opened,
});
