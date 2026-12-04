import { defineTool } from 'eve/tools';
import { readSource } from '../../../../lib/knowledge.ts';
import { knowledgeTools } from '../../../../lib/knowledge-tools.ts';
import { pageReader } from '../../../../lib/page-reader.ts';

// The one way this specialist reads a page. An address that is not on Cognition's own sites is refused
// before it is asked for (firstPartyUrl in lib/knowledge.ts).
export default defineTool({
  description: knowledgeTools.read_cognition_source.description,
  inputSchema: knowledgeTools.read_cognition_source.inputSchema,
  label: { start: () => 'Reading a page on Cognition’s own sites', complete: () => 'Page read' },
  execute: ({ url }, ctx) => readSource(url, { read: pageReader(ctx) }),
});
