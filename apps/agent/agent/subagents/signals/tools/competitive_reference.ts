import { defineTool } from 'eve/tools';
import landscape from '../../../../knowledge/competition/competitive-landscape.md?raw';
import byProduct from '../../../../knowledge/competition/competitive-landscape-by-product.md?raw';
import playbook from '../../../skills/cognition-competition/SKILL.md?raw';
import roster from '../../../../knowledge/competition/competitor-roster.md?raw';
import { competitionLibrary, readCompetition } from '../../../../lib/competition.ts';
import { competitionTools } from '../../../../lib/competition-tools.ts';

// The full competitive research behind the specialist's `cognition-competition` guide, a part at a time:
// which tools exist in a category, and how one of them shows up in a company's own sources. The account
// agent has the same tool, over the same three documents. For this specialist it is one more idea for
// what to look for, never evidence about the account, and nothing from it is published, quoted or cited.
const library = competitionLibrary({ landscape, 'by-product': byProduct, roster }, playbook);

export default defineTool({
  description: competitionTools.competitive_reference.description,
  inputSchema: competitionTools.competitive_reference.inputSchema,
  label: { start: ({ section, query, category }) => `Reading the competitive reference${section || query || category ? ': ' + (section || query || category) : ''}`, complete: () => 'Competitive reference read' },
  execute: async (input) => readCompetition(library, input),
});
