import { defineTool } from 'eve/tools';
import { currentKnowledge } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';

// What Cognition's own pages have changed since the persona guide this specialist plans from was written.
// The account agent has the same tool. An update is a hypothesis for the search, never evidence about the
// account, and nothing from it goes on the account page.
export default defineTool({
  description: knowledgeTools.cognition_knowledge.description,
  inputSchema: knowledgeTools.cognition_knowledge.inputSchema,
  label: { start: () => 'Reading the current Cognition knowledge', complete: () => 'Cognition knowledge read' },
  execute: ({ topics }) => currentKnowledge({ topics }),
});
