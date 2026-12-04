import { defineAgent } from 'eve';
import { agentModel } from '../../../lib/agent-model.ts';

// Called only when a rep asked for drafts or gave feedback on one. It is no part of a research run that
// nobody asked to end in a draft. It reads the saved records, writes for the rep to review, and has no
// tool that sends, publishes or researches.
export default defineAgent({
  description:
    'Drafts outreach for one researched account, only when the rep asked for it: one email and one LinkedIn connection note to one published person, written from the published findings and Cognition’s own messaging and proof, saved for the rep to review. It also takes the rep’s feedback on a draft, keeps it, and redrafts. It reads the account record itself and researches nothing, so the account must already be researched. It sends nothing. Never call it as part of ordinary research. Send the domain, the key of the person if the rep named one, any angle or tone the rep asked for in their words, and feedback word for word when there is some. To revise a draft, call it again with the same taskId. It does not see this conversation. Its reply is the drafts as saved, the sources behind them, and the feedback they follow.',
  ...agentModel(),
});
