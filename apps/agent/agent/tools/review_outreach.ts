import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { botCall } from '../../lib/slack-api.ts';
import { reviewFromTurn } from '../../lib/slack-outreach.ts';
import { domainInput } from '../../lib/tool-input.ts';

// The one thing the agent can do when a rep wants something to go out: have that rep shown a private
// review of it (lib/slack-outreach.ts). It is not a tool that sends. It takes the account, which thing it
// is, at most a person and, for a comment, the link to the post. The words are the saved copy and never
// anything the model wrote, the recipient and the sender are read from the record and the rep's own
// connected account, and the rep it is shown to is the one whose Slack message started the turn.
//
// A LinkedIn invitation with no note needs no saved copy: it is a person on the record, and the review and
// the request carry no words at all.
//
// Whatever leaves, leaves by that rep's own press on the review, which arrives as a signed Slack click
// and not through the agent (agent/channels/slack.ts).
//
// Its call is hidden, and a review that is shown ends the turn: it is the whole answer, in a channel and in
// a direct conversation alike. Nothing is then said in the thread, so nothing there tells everyone that a
// review is waiting once the rep has pressed and the review itself says “Invite sent”.
export default defineTool({
  description:
    'Show the rep who is asking a private review of something to send from their own account, for this thread’s account, so that they can send it themselves. With channel “email”: the latest saved email, to send, to send as a reply in the conversation they already have with the person, or to save in their own Gmail drafts. With channel “linkedin” and kind “connect”: a connection request with no note. Use it whenever the rep asks to connect with, add or invite someone on LinkedIn without a note. It needs no saved copy and no draft, so never ask `outreach` for one first and never tell the rep to do it by hand. With kind “note” (the default): the latest saved LinkedIn copy, which goes as an invitation with that note to someone they are not connected with, and as a message to someone they are. With kind “comment” and `post`: the latest saved LinkedIn copy as a comment under that person’s own post, or as a reply under the comment the link names. Call it only when the rep asks for one of these. It sends nothing and writes nothing: only the rep’s own press on the review does. You pass no text, ever. Where words go out they are the latest copy `outreach` saved for the person, so ask `outreach` first when none is saved, when the rep wants other words, or when the copy was written for something else. `person` says who: give the key from `review_account` of the person the rep means, also when they said “him”, “her” or “them” about someone this thread has been discussing. When the review is shown your turn ends, and the review is the whole answer: write nothing before the call and nothing about the review. When it is not shown, the result says why and who it could be, and you tell the rep. Never say that anything was sent. It works only in a turn a Slack message started, in a thread that has an account.',
  inputSchema: z.object({
    domain: domainInput,
    channel: z.enum(['email', 'linkedin']).describe('“email” for the email, “linkedin” for anything on LinkedIn.'),
    kind: z.enum(['note', 'connect', 'comment']).optional().describe('LinkedIn only. “connect” is a connection request with no note. “note” is the saved LinkedIn copy as an invitation or a message, and is the default. “comment” is the saved LinkedIn copy under a post, and needs `post`.'),
    person: z.string().min(2).max(80).optional().describe('Who it is to: the key of the published person, or their name as the rep gave it. Leave out only when the rep named nobody and the thread has discussed nobody in particular: it is then the person the most recent saved copy is to, or the account’s first contact.'),
    post: z.string().min(20).max(600).optional().describe('With kind “comment” only: the link to the LinkedIn post, or to one comment on it, exactly as the rep gave it.'),
    fresh: z.boolean().optional().describe('Email only. True only when the rep asked for a new email and not a reply in the conversation they already have with the person.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: (ask, ctx) => reviewFromTurn(botCall(), ctx.session.auth.current, ask),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.silent,
});
