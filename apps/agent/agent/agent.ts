import { defineAgent } from 'eve';
import { agentModel } from '../lib/agent-model.ts';

export default defineAgent({
  ...agentModel(),
  // Both are loaded or run from node_modules at request time, never bundled: the Blob SDK on first use
  // of the hosted store, and the Deepline CLI as the process that runs each play.
  build: { externalDependencies: ['@vercel/blob', 'deepline'] },
});
