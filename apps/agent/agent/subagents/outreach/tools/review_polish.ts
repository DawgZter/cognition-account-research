import { defineTool } from 'eve/tools';
import { reviewPolish } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// The second gate on a rewrite, and the only way one becomes the copy: this specialist's own comparison of
// what the candidate says with what the draft and its evidence say. It asks no provider and no person.
// Its answer holds `copy` once every part of the version has come through Prose, and not before.
const SETTLED = { accepted: 'Rewrite kept', declined: 'Draft kept as written' } as const;
export default defineTool({
  description: outreachTools.review_polish.description,
  inputSchema: outreachTools.review_polish.inputSchema,
  label: {
    start: () => 'Settling the rewrite',
    complete: (_input, output) => {
      const settled = output as { status?: string; copy?: unknown } | undefined;
      return settled?.copy ? (SETTLED[settled.status as keyof typeof SETTLED] ?? 'Draft settled') : 'Settled, a part is not through Prose';
    },
  },
  execute: ({ domain, person, draftId, email, linkedin }) => reviewPolish(domain, person, { ...(email ? { email } : {}), ...(linkedin ? { linkedin } : {}) }, undefined, draftId),
});
