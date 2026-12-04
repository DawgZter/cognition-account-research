import { defineTool } from 'eve/tools';
import { checkSources } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';
import { pageReader } from '../../../../lib/page-reader.ts';

// Reads the watched pages through Eve's own checked fetch and compares each with its last reading
// (lib/knowledge.ts). The list of pages is fixed in code: nothing a model writes chooses what is read here.
// The session is named so that a second trigger arriving while this one works leaves its check alone.
export default defineTool({
  description: knowledgeTools.check_cognition_sources.description,
  inputSchema: knowledgeTools.check_cognition_sources.inputSchema,
  label: { start: () => 'Checking Cognition’s own pages for changes', complete: () => 'Pages compared' },
  execute: (_input, ctx) => checkSources({ read: pageReader(ctx), by: ctx.session.id }),
});
