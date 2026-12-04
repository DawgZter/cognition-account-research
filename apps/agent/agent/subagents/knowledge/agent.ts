import { defineAgent } from 'eve';
import { agentModel } from '../../../lib/agent-model.ts';

// The daily knowledge check, as a task of its own. The schedule asks the account agent for it, and the
// account agent hands it here. This specialist can read pages on Cognition's own sites and write to the
// knowledge record, and nothing else: it has no research tool, no account and no channel.
export default defineAgent({
  description:
    'Checks Cognition’s own pages for changes to the Devin products, to how Cognition positions them and to the customer use cases it shows, and publishes each supported change as a dated update with its source, which `cognition_knowledge` then returns. Use it only for the scheduled daily knowledge check, or when a person asks you to refresh the Cognition knowledge. It is never part of researching an account, and it takes no account, company or person: send it one line asking it to run the check. It does not see this conversation. Its reply says what it published, what it saw and could not confirm, and which pages it could not read.',
  ...agentModel(),
});
