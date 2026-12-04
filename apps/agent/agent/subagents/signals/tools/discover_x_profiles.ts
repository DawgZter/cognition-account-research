import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { discoverGroupProfiles, discoveryLabel } from '../../../../lib/x-discovery.ts';
import { corroborateXCandidate, corroborationStanding } from '../../../../lib/x-identity.ts';
import { xTools } from '../../../../lib/x-tools.ts';

// Puts every published person through one separate lookup for their professional X profile, those who
// already have a verified handle as well as those who have none (lib/x-discovery.ts). Everything personal
// stays on the server: this tool takes no name, no address and no handle from the model, and hands back
// only how each person's lookup ended.
//
// A person who already has a verified handle keeps it, and that handle is the check on what the lookup
// suggests for them. For a person with none, a suggested profile is used only once something this server
// reads for itself ties that exact handle to them. That check is lib/x-identity.ts, handed in here as
// `corroborate`: a page on the company's own site, or the GitHub profile of a public member of the
// company's confirmed organisation. When the check cannot be made, as when no organisation is confirmed
// yet, the profile waits unconfirmed, to be taken up again once it can. `corroboration` is added to the
// answer to say what the check has to rest on for this account, and what would make it possible.
export default defineTool({
  description: xTools.discover_x_profiles.description,
  inputSchema: xTools.discover_x_profiles.inputSchema,
  label: { start: () => 'Looking for professional X profiles', complete: (_input, output) => discoveryLabel(output) },
  execute: ({ domain, retry }, ctx) => discoverGroupProfiles(domain, { retry }, { ...signalDeps(ctx), corroborate: corroborateXCandidate }).then(async (result) => ({ ...result, corroboration: await corroborationStanding(domain) })),
});
