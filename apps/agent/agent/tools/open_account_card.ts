import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { cardEndsTurn, openCardFromTurn } from '../../lib/slack-ambient.ts';
import { botCall } from '../../lib/slack-api.ts';
import { startFollower } from '../../lib/slack-follow-start.ts';
import { domainInput } from '../../lib/tool-input.ts';

// The account's card, for a turn the agent answers in a thread with no account (lib/slack-ambient.ts):
// a message that asked for a company without mentioning the app, and a rep's pick of a company the
// agent found for a name, with a mention, in a direct message or without either. A mention with a domain
// gets its card from the channel itself, with no model. This is the same card for the same thread,
// posted with the app's own token because the request that carried the message has ended.
//
// It takes a domain, and at most one of two words beside it. Where the card goes is read from the turn:
// the conversation and the thread Eve recorded for the Slack message, never anything the model wrote. It
// researches nothing and starts nothing that costs: the card offers Research, and a rep's click on it
// starts the run (confirmResearch in lib/slack-account.ts). The follower it may start only redraws a card
// while a run someone else started is open.
//
// `then: "draft"` is for a rep who asked for a draft to someone at the company before the thread had its
// account, and said nothing of research. It is a choice of one and holds no text: who the draft is to and
// what the rep asked of it stay in the conversation, where the agent reads them. The tool decides what
// becomes of the request from the saved record and says so in its result. For a company with nothing to
// draft from, that is the card and nothing beside it: the card says the research comes first and offers
// research and that draft as one button, and the rep's own words, which the channel kept as they were
// written, go with the run their press starts. It sends nothing, and it shows no review.
//
// `outreach: true` is for a rep who asked for research and drafts together: “research Acme and draft
// outreach”, the agent's question, “the first one”. For a company with nothing to draft from yet it
// changes which buttons the card offers, one for research and drafts together beside the one for research
// alone. No draft is written and no run is started because of it: the rep's press on the card decides
// what runs, and they are shown the review when that run has closed.
//
// Each ask is answered one way, whatever is passed here (carryFor in lib/slack-ambient.ts). A card that
// offers research and drafts as one button never also leaves “Write the draft” under it, and a draft
// asked for of an account that already has research is written now and offers no second one. That
// button waits under a card only while a run someone else started is still open. `outreach` is the agent's
// reading and is asked last: what the rep's own words said about research and drafts in this thread is
// kept by the channel as they are written, for that rep alone, and is read first. So an ask the agent
// forgot still reaches the card, and “research only” said since is honoured.
//
// Which domain it is given is the agent's instruction and not a check here: one the rep wrote, or one a
// public_search result showed and the rep then picked. A wrong one costs a card the rep can dismiss, and
// never a run.
//
// Its call is hidden, so a card that is the whole answer leaves no status behind in the thread.
export default defineTool({
  description:
    'Post the account card for one company in the Slack thread of the message you are answering. Call it only in one of two cases. A Slack message clearly asks you to research, look into or open one company and gives its website domain. Or the rep has picked a company you offered in this conversation after public_search, and the domain is the one its results showed for that company. Never call it with a domain from memory, and never for a company the rep has not picked. The card shows the saved record, or offers to research a company nobody has researched. It researches nothing itself: research starts only when the rep presses the button on the card. When the card is posted your turn ends, and the card is the whole answer. When it is not, the result says why and what to tell the rep. Set `then` to “draft” only when the rep’s request that led to this company, in this conversation, asked for an email, a LinkedIn note or drafts to someone there: the result then says whether to go on and write that draft in this turn, or that the card offers the rep research and that draft as one button and your turn ends on the card. A pick is never a request to send, so `then` carries a draft and nothing else. Set `outreach` to true instead when the rep asked for research and for outreach drafts together, in this message or earlier in this conversation: for a company with nothing to draft from yet the card then offers research and drafts as one button, it still starts nothing by itself, and the card is the whole answer. Give one of `then` and `outreach`, never both. It works only in a turn that a Slack message started, and a thread holds one account.',
  inputSchema: z.object({
    domain: domainInput,
    then: z.enum(['draft']).optional().describe('Only when the rep asked for a draft to someone at this company before the thread had its account. Leave it out for a request to research, look into or open the company.'),
    outreach: z.boolean().optional().describe('True only when the rep asked for research and for outreach drafts together, in this message or in an earlier one of this conversation. Leave out for research alone, and for a draft asked for with nothing said of research.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: ({ domain, then, outreach }, ctx) => openCardFromTurn(botCall(), ctx.session.auth.current, domain, (key, follower) => startFollower(key, follower), then, { drafts: outreach === true }),
  // Declared after execute, so its output is the one read here.
  endsTurn: cardEndsTurn,
});
