import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { findXHandles } from '../../../../lib/x-signals.ts';
import { xTools } from '../../../../lib/x-tools.ts';

// The only way a handle becomes searchable for this specialist. Given a page on the company's own site,
// the server reads it and keeps what the page itself ties to the company or to one named person
// (lib/x-handles.ts). Whenever a run is open it also asks a provider for the profiles of the published
// buying-group people who still have no handle, once each in a run, and keeps a handle only from the
// profile that is that person's (lib/x-signals.ts). A model never supplies a handle.
export default defineTool({
  description: xTools.find_x_handles.description,
  inputSchema: xTools.find_x_handles.inputSchema,
  label: { start: () => 'Checking X handles', complete: () => 'X handles checked' },
  execute: ({ domain, url }, ctx) => findXHandles(domain, url, signalDeps(ctx)),
});
