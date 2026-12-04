import { defineTool } from 'eve/tools';
import { publishUpdate } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';
import { pageReader } from '../../../../lib/page-reader.ts';

// The server reads every source again before anything is saved (lib/knowledge.ts). Only this specialist
// publishes, and only into the knowledge record: it has no tool that writes to an account.
export default defineTool({
  description: knowledgeTools.publish_cognition_update.description,
  inputSchema: knowledgeTools.publish_cognition_update.inputSchema,
  label: { start: () => 'Checking an update’s sources', complete: () => 'Update published' },
  execute: (update, ctx) => publishUpdate(update, { read: pageReader(ctx) }),
});
