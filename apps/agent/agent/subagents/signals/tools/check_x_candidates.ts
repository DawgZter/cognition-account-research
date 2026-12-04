import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { candidateLabel, checkCandidates } from '../../../../lib/x-candidates.ts';
import { corroborateXCandidate } from '../../../../lib/x-identity.ts';
import { xTools } from '../../../../lib/x-tools.ts';

// Checks the X handles the account holds only as candidates, the ones a provider's profile of a published
// person states and nothing independent confirms, against public pages (lib/x-candidates.ts). It takes no
// name and no handle from the model, and hands back a handle only once it is confirmed.
//
// The check is lib/x-identity.ts, handed in as `corroborate`: the company's own pages, the person's
// employer-anchored GitHub profile, and last the X account's own bio, held to what those two establish.
// No provider is asked and nothing is bought, so a candidate saved in any run is checked here at no
// provider's cost, and again on every refresh.
export default defineTool({
  description: xTools.check_x_candidates.description,
  inputSchema: xTools.check_x_candidates.inputSchema,
  label: { start: () => 'Checking suggested X handles against public pages', complete: (_input, output) => candidateLabel(output) },
  execute: ({ domain }, ctx) => checkCandidates(domain, { ...signalDeps(ctx), corroborate: corroborateXCandidate }),
});
