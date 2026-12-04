import { defineTool } from 'eve/tools';
import { currentKnowledge } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';

// What Cognition's own pages have changed since the guides this specialist plans from were written. The
// account agent has the same tool. An update is one more idea for a search, never evidence about the account.
export default defineTool({
  description: knowledgeTools.cognition_knowledge.description,
  inputSchema: knowledgeTools.cognition_knowledge.inputSchema,
  label: { start: () => 'Reading the current Cognition knowledge', complete: () => 'Cognition knowledge read' },
  execute: ({ topics }) => currentKnowledge({ topics }),
});
