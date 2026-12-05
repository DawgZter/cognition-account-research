import { defineAgent } from 'eve';
import { agentModel } from '../../../lib/agent-model.ts';

// Called only when a rep asked for drafts or gave feedback on one. It is no part of a research run that
// nobody asked to end in a draft. It reads the saved records, writes for the rep to review, and has no
// tool that sends, publishes or researches.
export default defineAgent({
  description:
    'Drafts outreach for one researched account, only when the rep asked for it: one email and one LinkedIn connection note to one published person, written from the published findings and Cognition’s own messaging and proof, saved for the rep to review. It is the only writer of outreach text, whatever the rep calls it: an email, a reply, a follow-up, a LinkedIn message, a connection note, and every revision of one. Each version it writes is rewritten by Prose, and it checks that the rewrite kept the facts before it returns anything, so never write or reword a draft yourself. It also takes the rep’s feedback on a draft, keeps it, and redrafts. It reads the account record itself and researches nothing, so the account must already be researched. It sends nothing. Never call it as part of ordinary research. For a selected recommendation send its version and person key. Send the domain, the key of the person if the rep named one, and the rep’s own words unchanged, saying which of two things they are. A direction for this draft is what the rep asks of it: who it is for, what to open on, the length, the tone. It is followed once and not kept. Feedback is the rep’s response to a draft, sent only when the rep gave some, and it is kept for later drafts. A request for drafts is not feedback, also when a draft already exists. To revise a draft, call it again with the same taskId. It does not see this conversation. Its reply opens with the id of the version it returned and the key of the person it is to, which is for `review_outreach` and is never shown to the rep. Then it is the drafts to show the rep, the sources behind them, and the feedback they follow, or why it saved none, or that a draft is saved and is not ready because Prose did not process it.',
  ...agentModel(),
});
