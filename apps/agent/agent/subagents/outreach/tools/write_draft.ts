import { defineTool } from 'eve/tools';
import messaging from '../../../skills/cognition-messaging/SKILL.md?raw';
import products from '../../../skills/cognition-products/SKILL.md?raw';
import proof from '../../../skills/cognition-proof/SKILL.md?raw';
import { writeDraft } from '../../../../lib/outreach.ts';
import { knowledgeFrom, outreachTools, repName } from '../../../../lib/outreach-tools.ts';

// The baseline a passage may be offered from: the same three files the specialist loads as skills. What
// Cognition's own pages have changed since is read at each write (currentKnowledge in lib/outreach.ts).
const knowledge = knowledgeFrom({ 'cognition-messaging': messaging, 'cognition-proof': proof, 'cognition-products': products });

// Prose writes the draft, from a brief the server makes out of the saved records (lib/outreach.ts). This
// tool takes no copy: the specialist hands over who it is to, the passages of Cognition's knowledge to
// offer and the rep's own words, and gets back what Prose wrote as `copy`, which is what the rep is
// shown. Nothing checks that text against the sources, here or after. It sends nothing to the contact.
//
// Who is writing is read here and not from the model: the name on the identity of the turn that asked,
// which a delegated task runs with, and only where a signed Slack message gave it (repName). A draft
// asked for from the account page has no rep to name, and its brief names none.
const WROTE = { written: 'Draft written', failed: 'Prose did not answer', skipped: 'Prose was not asked', refused: 'Draft could not be saved' } as const;
export default defineTool({
  description: outreachTools.write_draft.description,
  inputSchema: outreachTools.write_draft.inputSchema,
  label: { start: () => 'Prose is writing the draft', complete: (_input, output) => WROTE[(output as { processing?: keyof typeof WROTE } | undefined)?.processing ?? 'written'] ?? 'Draft written' },
  // The session is the top one of this turn: the specialist has Prose write as a subagent, and the
  // account's research run is recorded under the session that started it. It lets the write mark a
  // version as the draft a research run wrote itself (lib/outreach.ts). It comes from the turn and from
  // no input.
  execute: ({ domain, ...draft }, ctx) => writeDraft(domain, draft, { knowledge, sender: repName(ctx.session.auth.current), prose: { signal: ctx.abortSignal }, session: ctx.session.parent?.rootSessionId ?? ctx.session.id }),
});
