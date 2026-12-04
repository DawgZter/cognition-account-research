import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { listXHandles, verifyPageHandles } from '../../../../lib/x-signals.ts';
import { xTools } from '../../../../lib/x-tools.ts';

// The only way a handle becomes searchable for this specialist: the server reads a page on the company's
// own site and keeps what the page itself ties to the company or to one named person (lib/x-handles.ts).
// The page is read through the same reader as every other source. Without a page it only lists.
export default defineTool({
  description: xTools.find_x_handles.description,
  inputSchema: xTools.find_x_handles.inputSchema,
  label: { start: () => 'Checking X handles', complete: () => 'X handles checked' },
  execute: ({ domain, url }, ctx) => (url ? verifyPageHandles(domain, url, signalDeps(ctx)) : listXHandles(domain)),
});
