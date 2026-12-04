import { defineTool } from 'eve/tools';
import { startDurablePhotoPass } from '../../lib/photo-pass-start.ts';
import { enrichRosterPhotos } from '../../lib/research.ts';
import { enrichmentTools, launchLabel } from '../../lib/tool-input.ts';

// The photo pass over the org chart, when the agent asks for it. The buying-group specialist has the same
// tool. One pass works an account at a time, so a second launch joins the first.
export default defineTool({
  description: enrichmentTools.enrich_roster_photos.description,
  inputSchema: enrichmentTools.enrich_roster_photos.inputSchema,
  execute: ({ domain }) => enrichRosterPhotos(domain, { durable: startDurablePhotoPass }),
  label: { start: () => 'Starting the photo pass over the org chart', complete: (_input, output) => launchLabel(output) },
});
