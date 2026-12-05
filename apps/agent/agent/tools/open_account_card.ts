import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { openCardFromTurn } from '../../lib/slack-ambient.ts';
import { botCall } from '../../lib/slack-api.ts';
import { startFollower } from '../../lib/slack-follow-start.ts';
import { domainInput } from '../../lib/tool-input.ts';

// The account's card, for a turn the agent answers in a thread with no account (lib/slack-ambient.ts):
// a message that asked for a company without mentioning the app, and a rep's pick of a company the
// agent found for a name, with a mention, in a direct message or without either. A mention with a domain
// gets its card from the channel itself, with no model. This is the same card for the same thread,
// posted with the app's own token because the request that carried the message has ended.
//
// It takes a domain, and whether the rep asked for outreach drafts with the research. Where the card goes
// is read from the turn: the conversation and the thread Eve recorded for the Slack message, never
// anything the model wrote. It researches nothing and starts nothing that costs: the card offers Research,
// and a rep's click on it starts the run (confirmResearch in lib/slack-account.ts). The follower it may
// start only redraws a card while a run someone else started is open.
//
// `outreach` carries an ask across the turns it takes to settle which company is meant: “research Acme
// and draft outreach”, the agent's question, “the first one”. It changes which buttons the card offers,
// one for research and drafts together beside the one for research alone, and nothing else. No draft is
// written and no run is started because of it: the rep's press on the card decides what runs.
//
// It is the agent's reading, and it is asked last. What the rep's own words said about drafts in this
// thread is kept by the channel as they are written, for that rep alone, and the card reads that first
// (openAccount in lib/slack-account.ts). So an ask the agent forgot still reaches the card, and “research
// only” said since is honoured whatever is passed here.
//
// Which domain it is given is the agent's instruction and not a check here: one the rep wrote, or one a
// public_search result showed and the rep then picked. A wrong one costs a card the rep can dismiss, and
// never a run.
//
// Its call is hidden, so a card that is the whole answer leaves no status behind in the thread.
export default defineTool({
  description:
    'Post the account card for one company in the Slack thread of the message you are answering. Call it only in one of two cases. A Slack message clearly asks you to research, look into or open one company and gives its website domain. Or the rep has picked a company you offered in this conversation after public_search, and the domain is the one its results showed for that company. Never call it with a domain from memory, and never for a company the rep has not picked. The card shows the saved record, or offers to research a company nobody has researched. It researches nothing itself: research starts only when the rep presses the button on the card. Set `outreach` to true when the rep also asked for outreach drafts, an email or a LinkedIn note with the research, in this message or earlier in this conversation: the card then offers research and drafts as one button, and still starts nothing by itself. When the card is posted your turn ends, and the card is the whole answer. When it is not, the result says why and what to tell the rep. It works only in a turn that a Slack message started, and a thread holds one account.',
  inputSchema: z.object({
    domain: domainInput,
    outreach: z.boolean().optional().describe('True only when the rep asked for outreach drafts, an email or a LinkedIn note along with the research, in this message or in an earlier one of this conversation. Leave out for research alone.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: ({ domain, outreach }, ctx) => openCardFromTurn(botCall(), ctx.session.auth.current, domain, (key, follower) => startFollower(key, follower), { drafts: outreach === true }),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.opened,
});
