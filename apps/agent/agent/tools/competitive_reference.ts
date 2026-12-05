import { defineTool } from 'eve/tools';
import landscape from '../../knowledge/competition/competitive-landscape.md?raw';
import byProduct from '../../knowledge/competition/competitive-landscape-by-product.md?raw';
import playbook from '../skills/cognition-competition/SKILL.md?raw';
import roster from '../../knowledge/competition/competitor-roster.md?raw';
import { competitionLibrary, readCompetition } from '../../lib/competition.ts';
import { competitionTools } from '../../lib/competition-tools.ts';

// The full competitive research behind the `cognition-competition` skill, a part at a time. The three
// documents are kept as they were written under knowledge/competition and imported as text. They are
// parsed once, when the tool is loaded: a document that is missing, empty or undated stops the build.
// The signals specialist has the same tool. A call reads this text and nothing else, so it is never a
// search (lib/competition.ts).
const library = competitionLibrary({ landscape, 'by-product': byProduct, roster }, playbook);

export default defineTool({
  description: competitionTools.competitive_reference.description,
  inputSchema: competitionTools.competitive_reference.inputSchema,
  label: { start: ({ section, query, category }) => `Reading the competitive reference${section || query || category ? ': ' + (section || query || category) : ''}`, complete: () => 'Competitive reference read' },
  execute: async (input) => readCompetition(library, input),
});
