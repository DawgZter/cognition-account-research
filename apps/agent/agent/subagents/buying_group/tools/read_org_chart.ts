import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { loadOrgChart } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Read who works at the account and save it to the org chart. What comes back depends on the provider this server has. ZoomInfo returns each person with a department and a tier that ranks them inside it (1 is highest). Deepline’s people index returns a plain list of the profiles it matches to the company, with no department or tier, and says for each whether it confirms the person on the staff, holding another affiliation, or only matched. Neither is a reporting line. The result says which one it is, in `provider` and `note`. Returns the people and, when there are departments, their sizes.',
  inputSchema: z.object({
    domain: domainInput,
    department: z.string().optional().describe('A department name from an earlier read, to fetch that department in full.'),
  }),
  label: { start: () => 'Reading the people at the company', complete: () => 'Org chart read' },
  execute: ({ domain, department }, ctx) => loadOrgChart(domain, { department }, ctx.abortSignal),
});
