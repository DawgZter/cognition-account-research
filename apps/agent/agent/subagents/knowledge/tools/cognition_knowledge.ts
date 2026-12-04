import { defineTool } from 'eve/tools';
import { currentKnowledge } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';

// What is already published, so a change is published once and an update is replaced by its id.
export default defineTool({
  description: knowledgeTools.cognition_knowledge.description,
  inputSchema: knowledgeTools.cognition_knowledge.inputSchema,
  label: { start: () => 'Reading the current Cognition knowledge', complete: () => 'Cognition knowledge read' },
  execute: ({ topics }) => currentKnowledge({ topics }),
});
