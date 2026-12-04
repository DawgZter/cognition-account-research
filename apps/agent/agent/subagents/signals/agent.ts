import { defineAgent } from 'eve';
import { agentModel } from '../../../lib/agent-model.ts';

export default defineAgent({
  description:
    'Researches what public sources show about one resolved account: the engineering work under way and what makes it timely (the Signals), and which agentic tools which of its teams use (the Agentic tools). It searches the company’s repositories, its engineering blog and changelog, its job posts, and what its people have said in public, reads each source itself, and publishes only findings whose sources it has read and can quote. It runs beside buying_group and does not depend on it: delegate to both in the same step. Send the domain, the resolved company name, what the company does, headcount and industry when known, an angle only if the rep named one, whether this is a first pass or a refresh, and the names and titles of people already on the account if there are any. It does not see this conversation. Its reply says what it published, the strongest current finding, what each published person has been writing about in public, and what it could not establish. It can check specific customer or tool sources found by the buying group after its pass. It also takes a short follow-up for people the buying group published too late for it to read: say it is a follow-up and name them, and it reads their public posts without running the pass again.',
  ...agentModel(),
});
