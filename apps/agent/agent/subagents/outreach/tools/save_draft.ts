import { defineTool } from 'eve/tools';
import messaging from '../../../skills/cognition-messaging/SKILL.md?raw';
import products from '../../../skills/cognition-products/SKILL.md?raw';
import proof from '../../../skills/cognition-proof/SKILL.md?raw';
import { saveDraft } from '../../../../lib/outreach.ts';
import { knowledgeFrom, outreachTools } from '../../../../lib/outreach-tools.ts';

// The baseline a proof may be quoted from: the same three files the specialist loads as skills. What
// Cognition's own pages have changed since is read at each save (currentKnowledge in lib/outreach.ts).
const knowledge = knowledgeFrom({ 'cognition-messaging': messaging, 'cognition-proof': proof, 'cognition-products': products });

// The server checks a draft against the records and asks Prose to reword it before the version is kept,
// in that order and in the one call (lib/outreach.ts). Asking Prose is no choice of the model's: it is
// part of the save. What comes back says where the version stands, and holds `copy` only when there is
// text a rep may be shown. It sends nothing to the contact.
const SAVED = { waiting: 'Draft saved, rewrite ready to compare', kept: 'Draft saved for review', reviewed: 'Draft saved for review', earlier: 'Draft saved for review', failed: 'Draft saved, Prose did not answer', skipped: 'Draft saved, not through Prose' } as const;
export default defineTool({
  description: outreachTools.save_draft.description,
  inputSchema: outreachTools.save_draft.inputSchema,
  label: { start: () => 'Checking the draft and asking Prose', complete: (_input, output) => SAVED[(output as { processing?: keyof typeof SAVED } | undefined)?.processing ?? 'kept'] ?? 'Draft saved' },
  // The session is the top one of this turn: the specialist saves as a subagent, and the account's
  // research run is recorded under the session that started it. It lets the save mark a version as the
  // draft a research run wrote itself (lib/outreach.ts). It comes from the turn and from no input.
  execute: ({ domain, ...draft }, ctx) => saveDraft(domain, draft, { knowledge, prose: { signal: ctx.abortSignal }, session: ctx.session.parent?.rootSessionId ?? ctx.session.id }),
});
