import { defineTool } from 'eve/tools';
import { polishDraft } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// The only call to Prose. It takes a person's key and no text, so the copy sent is the copy already saved,
// which is what the rep reads, and nothing a model passes in. What comes back is a candidate: it becomes
// the copy only through review_polish. Unavailable, refused or not yet reviewed, the draft stands.
export default defineTool({
  description: outreachTools.polish_draft.description,
  inputSchema: outreachTools.polish_draft.inputSchema,
  label: { start: () => 'Polishing the saved draft', complete: (_input, output) => ((output as { status?: string } | undefined)?.status === 'candidate' ? 'Rewrite ready to compare' : 'Draft kept as written') },
  execute: ({ domain, person, draftId }, ctx) => polishDraft(domain, person, { signal: ctx.abortSignal }, draftId),
});
