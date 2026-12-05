import { defineTool } from 'eve/tools';
import { reviewDraft } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// The check on what Prose wrote, and the only way a text becomes the copy: this specialist's own reading
// of each statement against the source it rests on, and of whose words it is. It asks no provider and no
// person. Its answer holds `copy` once both parts are approved or corrected, and not before.
const SETTLED = { reviewed: 'Draft checked', rejected: 'Draft rejected' } as const;
export default defineTool({
  description: outreachTools.review_draft.description,
  inputSchema: outreachTools.review_draft.inputSchema,
  label: { start: () => 'Checking the draft against its sources', complete: (_input, output) => SETTLED[(output as { processing?: keyof typeof SETTLED } | undefined)?.processing ?? 'reviewed'] ?? 'Draft settled' },
  execute: ({ domain, person, draftId, findings, proof, email, linkedin }) => reviewDraft(domain, person, { ...(findings ? { findings } : {}), ...(proof ? { proof } : {}), email, linkedin }, undefined, draftId),
});
