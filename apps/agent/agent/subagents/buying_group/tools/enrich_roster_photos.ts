import { defineTool } from 'eve/tools';
import { startDurablePhotoPass } from '../../../../lib/photo-pass-start.ts';
import { enrichRosterPhotos } from '../../../../lib/research.ts';
import { enrichmentTools, launchLabel } from '../../../../lib/tool-input.ts';

// The same launch the account agent can call (agent/tools/enrich_roster_photos.ts). On a server whose
// passes are durable the pass is a workflow of its own, and a tool is a caller that may start one.
export default defineTool({
  description: enrichmentTools.enrich_roster_photos.description,
  inputSchema: enrichmentTools.enrich_roster_photos.inputSchema,
  execute: ({ domain }) => enrichRosterPhotos(domain, { durable: startDurablePhotoPass }),
  label: { start: () => 'Starting the photo pass over the org chart', complete: (_input, output) => launchLabel(output) },
});
