import { defineAgent } from 'eve';
import { agentModel } from '../../../lib/agent-model.ts';

export default defineAgent({
  description:
    'Researches the buying group for one resolved account: finds current people by role, publishes the relevant ones with their evidence, looks up work email and phone, reads department and tier data, and reports the first contact, role coverage and open gaps. Send the domain, the resolved company name and anything already known. It does not see this conversation.',
  ...agentModel(),
});
