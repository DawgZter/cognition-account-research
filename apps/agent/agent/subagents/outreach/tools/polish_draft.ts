import { defineTool } from 'eve/tools';
import { polishDraft } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// The way back for a version Prose has not processed. Every save asks Prose itself (save_draft), so this
// is called only when that did not go through: it asks again about the parts with no answer, or hands
// back a rewrite an earlier turn left waiting. It takes a person's key and no text, so the copy sent is
// the copy already saved and nothing a model passes in. What comes back is a candidate: it becomes the
// copy only through review_polish. Until every part has come through, the version has no copy to show.
const ASKED = { waiting: 'Rewrite ready to compare', kept: 'Draft kept as written', reviewed: 'Draft settled', earlier: 'Not through Prose', failed: 'Prose did not answer', skipped: 'Not through Prose' } as const;
export default defineTool({
  description: outreachTools.polish_draft.description,
  inputSchema: outreachTools.polish_draft.inputSchema,
  label: { start: () => 'Asking Prose again', complete: (_input, output) => ASKED[(output as { processing?: keyof typeof ASKED } | undefined)?.processing ?? 'kept'] ?? 'Prose asked' },
  execute: ({ domain, person, draftId }, ctx) => polishDraft(domain, person, { signal: ctx.abortSignal }, undefined, draftId),
});
