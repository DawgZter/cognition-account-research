import { defineTool } from 'eve/tools';
import { currentKnowledge } from '../../lib/knowledge.ts';
import { knowledgeTools } from '../../lib/knowledge-tools.ts';

// The way in to the current Cognition knowledge: the baseline's date and what Cognition's own pages have
// changed since. The buying-group, signals and knowledge specialists have the same tool, and drafting
// reads the same thing in its own library (lib/outreach.ts).
export default defineTool({
  description: knowledgeTools.cognition_knowledge.description,
  inputSchema: knowledgeTools.cognition_knowledge.inputSchema,
  label: { start: () => 'Reading the current Cognition knowledge', complete: () => 'Cognition knowledge read' },
  execute: ({ topics }) => currentKnowledge({ topics }),
});
