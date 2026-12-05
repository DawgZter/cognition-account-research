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
// It is also how a rep is handed an email they asked the agent to draft, in the same turn. `draft` is the
// id of the version outreach returned, and the review is of that version or is not made, so the rep is
// shown the email this turn wrote and never one another thread saved meanwhile. An id can pick a saved
// version and cannot supply one: the words are still the record's.
//
// A LinkedIn note and a LinkedIn message are handed over the same way, and each is a kind of its own. The
// kind is what the rep asked for. It is never chosen from how they stand to the person, and the review is
// shown either way: where the one asked for cannot go, the rep can still read it, edit it and discard it.
//
// Its call is hidden, and a review that is shown ends the turn: it is the whole answer, in a channel and in
// a direct conversation alike. Nothing is then said in the thread, so nothing there tells everyone that a
// review is waiting once the rep has pressed and the review itself says “Invite sent”. `more` is the one
// case where the turn goes on: the agent still owes the rep something the review does not show.
export default defineTool({
  description:
    'Show the rep who is asking a private review of something to send from their own account, for this thread’s account, so that they can send it themselves. With channel “email”: the latest saved email, to send, to send as a reply in the conversation they already have with the person, or to save in their own Gmail drafts. With channel “linkedin” and kind “connect”: a connection request with no note. Use it whenever the rep asks to connect with, add or invite someone on LinkedIn without a note. It needs no saved copy and no draft, so never ask `outreach` for one first and never tell the rep to do it by hand. With kind “note” (the default): the latest saved LinkedIn copy as a connection note, which goes as an invitation with that note and as nothing else. With kind “message”: the latest saved LinkedIn copy as a message, which goes to someone the rep is connected with and as nothing else. The kind is the one the rep asked for, a note or a message. Never choose it from whether they are connected, and never change it for them: the review is shown either way, for the rep to read, edit or discard, and where that one cannot go it says so. With kind “comment” and `post`: the latest saved LinkedIn copy as a comment under that person’s own post, or as a reply under the comment the link names. Call it when the rep asks for one of these, or asks to see or review a saved email, LinkedIn note or LinkedIn message. Call it also, with channel “email”, to hand the rep an email that `outreach` has just returned in this turn: give `person` and, as `draft`, the version id its answer opens with. The review is then how the rep is given that email, with the controls to edit it, save it to their Gmail drafts or send it, so do not give the email as text as well. Call it the same way, with channel “linkedin”, kind “note” or “message”, `person` and `draft`, to hand the rep a LinkedIn note or message they asked for that `outreach` has just returned: the review is how they are given it, with the controls to edit it or discard it, so do not give it as text as well. It sends nothing and writes nothing: only the rep’s own press on the review does. You pass no text, ever. Where words go out they are the latest copy `outreach` saved for the person, so ask `outreach` first when none is saved, when the rep wants other words, or when the copy was written for something else. `person` says who: give the key from `review_account` of the person the rep means, also when they said “him”, “her” or “them” about someone this thread has been discussing. When the review is shown your turn ends, and the review is the whole answer: write nothing before the call and nothing about the review. With `more` your turn goes on, for what the result names and nothing else. When it is not shown, the result says why and who it could be, and you tell the rep. When it says to give the email or the LinkedIn text in your reply instead, do that. Never say that anything was sent. It works only in a turn a Slack message started, in a thread that has an account.',
  inputSchema: z.object({
    domain: domainInput,
    channel: z.enum(['email', 'linkedin']).describe('“email” for the email, “linkedin” for anything on LinkedIn.'),
    kind: z.enum(['note', 'message', 'connect', 'comment']).optional().describe('LinkedIn only, and the one the rep asked for. “connect” is a connection request with no note. “note” is the saved LinkedIn copy as a connection note, sent with an invitation, and is the default. “message” is the saved LinkedIn copy as a message to a connection. “comment” is the saved LinkedIn copy under a post, and needs `post`.'),
    person: z.string().min(2).max(80).optional().describe('Who it is to: the key of the published person, or their name as the rep gave it. Leave out only when the rep named nobody and the thread has discussed nobody in particular: it is then the person the most recent saved copy is to, or the account’s first contact.'),
    post: z.string().min(20).max(600).optional().describe('With kind “comment” only: the link to the LinkedIn post, or to one comment on it, exactly as the rep gave it.'),
    fresh: z.boolean().optional().describe('Email only. True only when the rep asked for a new email and not a reply in the conversation they already have with the person.'),
    draft: z.string().min(4).max(100).optional().describe('The id of the version `outreach` returned in this turn, exactly as its answer gives it, such as ada-lovelace-v3. Give it whenever you call this for an email or a LinkedIn copy `outreach` has just returned. The review is then of that version or is not shown. Leave it out when nothing was drafted in this turn: the review is then of the latest version saved for the person.'),
    more: z.boolean().optional().describe('True only when the review will not be your whole answer, because you still owe the rep something it does not show: a second review they asked for in the same message, such as a LinkedIn note beside an email, or a sentence `outreach` said they must be told. Your turn then goes on for that alone. Leave it out otherwise.'),
  }),
  availableInSubagents: false,
  label: false,
  execute: (ask, ctx) => reviewFromTurn(botCall(), ctx.session.auth.current, ask),
  // Declared after execute, so its output is the one read here.
  endsTurn: (output) => output.silent,
});
