import { defineTool } from 'eve/tools';
import { finishCheck } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';

// Records how the check ended and keeps its readings. It looks nothing up and publishes nothing.
export default defineTool({
  description: knowledgeTools.finish_cognition_check.description,
  inputSchema: knowledgeTools.finish_cognition_check.inputSchema,
  label: { start: () => 'Recording how the check ended', complete: () => 'Check closed' },
  execute: (outcome) => finishCheck(outcome),
});
