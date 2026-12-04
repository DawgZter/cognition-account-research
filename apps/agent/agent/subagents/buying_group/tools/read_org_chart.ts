import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { loadOrgChart } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Read who works at the account and save it to the org chart. What comes back depends on the provider this server has. ZoomInfo returns each person with a department and a tier that ranks them inside it (1 is highest). Deepline’s people index returns a plain list of the profiles it matches to the company, with no department or tier, and says for each whether it confirms the person on the staff, holding another affiliation, or only matched. Neither is a reporting line. The result says which one it is, in `provider` and `note`. Returns the people and, when there are departments, their sizes. For a people list it returns `functions` instead: how many of the people the index confirms on the staff are in each function, among the rows read. Use either to judge the size and shape of the engineering team before you choose which roles to search for. This reads the roster and nothing else: it does not ask for the reporting tree (read_reporting_tree does) and it does not start the photo pass over the rows (enrich_roster_photos does). `reportingLines` says only whether a tree is already saved. A people list arrives with a photo link for most rows, and the links are not kept, so say in `copyListedPhotos` whether to copy those photos now.',
  inputSchema: z.object({
    domain: domainInput,
    department: z.string().optional().describe('A department name from an earlier read, to fetch that department in full.'),
    copyListedPhotos: z
      .boolean()
      .describe(
        'Whether to copy the profile photos a people list arrives with into the account, in this call (it can add up to a minute). true copies them at no provider cost, and `listedPhotos` says how many. false copies none: those rows can then only get a photo from the photo pass, which looks each one up by name at provider cost. A ZoomInfo chart arrives with no photos, so the choice changes nothing there.',
      ),
  }),
  label: { start: () => 'Reading the people at the company', complete: () => 'Org chart read' },
  execute: ({ domain, department, copyListedPhotos }, ctx) => loadOrgChart(domain, { department, copyPhotos: copyListedPhotos }, ctx.abortSignal),
});
