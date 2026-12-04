import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { botCall } from '../../lib/slack-api.ts';
import { reviewFromTurn } from '../../lib/slack-outreach.ts';
import { domainInput } from '../../lib/tool-input.ts';

// The one thing the agent can do when a rep wants a saved draft to go out: have that rep shown a private
// review of it (lib/slack-outreach.ts). It is not a tool that sends. It takes the account, which of the
// two it is, and at most a person's key. The words, the recipient and the sender are read from the saved
// records and the rep's own connected account, never from anything the model wrote, and the rep it is
// shown to is the one whose Slack message started the turn.
//
// Whatever leaves, leaves by that rep's own press on the review, which arrives as a signed Slack click
// and not through the agent (agent/channels/slack.ts).
//
// Its call is hidden. In a direct conversation the review stays in view and ends the turn.
export default defineTool({
  description:
    'Show the rep who is asking a private review of the latest saved outreach copy for this thread’s account, so that they can send it themselves: the email (to send, to send as a reply in the conversation they already have with the person, or to save in their own Gmail drafts) or the LinkedIn note (as a connection invite or a message). Call it only when the rep asks for a saved email or LinkedIn note to be sent, replied with, saved to their drafts or reviewed for sending. It sends nothing and writes nothing: only the rep’s own press on the review does, from their own connected Gmail or LinkedIn. You pass no text and no recipient. The copy is the latest version saved for the person, so ask `outreach` for a draft first if none is saved or the rep wants changes. The result says whether the review is in front of the rep and what to tell them. Never say that anything was sent. It works only in a turn a Slack message started, in a thread that has an account.',
  inputSchema: z.object({
    domain: domainInput,
    channel: z.enum(['email', 'linkedin']).describe('“email” for the email, “linkedin” for the LinkedIn note.'),
    person: z.string().min(2).max(80).optional().describe('Key of the published person whose copy to review. Leave out for the person the most recent saved copy is to.'),
    fresh: z.boolean().optional().describe('Email only. True only when the rep asked for a new email and not a reply in the conversation they already have with the person.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: (ask, ctx) => reviewFromTurn(botCall(), ctx.session.auth.current, ask),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.silent,
});
