import { defineAgent } from 'eve';
import { agentModel } from '../../../lib/agent-model.ts';

export default defineAgent({
  description:
    'Researches the buying group for one resolved account: reads who works there, finds current people by role, publishes the relevant ones with their evidence, and reports the first contact, role coverage and open gaps. It chooses its own enrichment along the way: contact details and portraits for the people it publishes, the reporting tree, and the photo pass over the org chart. It makes only the lookups it asks for, so its reply says what it left. It plans its searches from the ICP and persona guide, which it has itself, fitted to the size and shape of the account, and treats every persona as a hypothesis. Send the domain, the resolved company name, headcount, industry and what the company does when known, an angle only if the rep named one, whether this is a first pass or a refresh, and on a refresh what the account still lacks. It does not see this conversation or your other skills.',
  ...agentModel(),
});
