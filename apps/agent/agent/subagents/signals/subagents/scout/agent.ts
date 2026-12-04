import { defineAgent } from 'eve';
import { agentModel } from '../../../../../lib/agent-model.ts';

// A focused search the signals specialist can run two or three of at once. Each call is a task of its
// own, so scouts started in one step work at the same time, and the specialist reads what they bring
// back together. A scout reads and reports. It has no tool that writes to the account page.
export default defineAgent({
  description:
    'Runs one focused search of public sources for one account and returns the evidence it read. Give it a single lane: the company’s repositories, its engineering writing and job posts, or what named people have said in public about their work. It searches, reads each page itself, and replies with every useful source: the address, the date the source states, the exact passage, who wrote it, how the source stands to the company, and what the passage shows. It publishes nothing and interprets nothing beyond that. Start two or three in the same step to search lanes at the same time. It does not see this conversation: send the domain, the company name and what it does, the lane, any names, handles or addresses to start from, and what to bring back.',
  ...agentModel(),
});
