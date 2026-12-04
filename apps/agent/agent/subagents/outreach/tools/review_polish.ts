import { defineTool } from 'eve/tools';
import { reviewPolish } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// The second gate on a rewrite, and the only way one becomes the copy: this specialist's own comparison of
// what the candidate says with what the draft and its evidence say. It asks no provider and no person.
export default defineTool({
  description: outreachTools.review_polish.description,
  inputSchema: outreachTools.review_polish.inputSchema,
  label: { start: () => 'Settling the rewrite', complete: (_input, output) => ((output as { status?: string } | undefined)?.status === 'accepted' ? 'Rewrite kept' : 'Draft kept as written') },
  execute: ({ domain, person, draftId, email, linkedin }) => reviewPolish(domain, person, { ...(email ? { email } : {}), ...(linkedin ? { linkedin } : {}) }, draftId),
});
