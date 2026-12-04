import { defineTool } from 'eve/tools';
import messaging from '../../../skills/cognition-messaging/SKILL.md?raw';
import products from '../../../skills/cognition-products/SKILL.md?raw';
import proof from '../../../skills/cognition-proof/SKILL.md?raw';
import { saveDraft } from '../../../../lib/outreach.ts';
import { knowledgeFrom, outreachTools } from '../../../../lib/outreach-tools.ts';

// The baseline a proof may be quoted from: the same three files the specialist loads as skills. What
// Cognition's own pages have changed since is read at each save (currentKnowledge in lib/outreach.ts).
const knowledge = knowledgeFrom({ 'cognition-messaging': messaging, 'cognition-proof': proof, 'cognition-products': products });

// The server checks a draft against the records before it is kept (lib/outreach.ts). It sends nothing.
export default defineTool({
  description: outreachTools.save_draft.description,
  inputSchema: outreachTools.save_draft.inputSchema,
  label: { start: () => 'Checking the draft against the account', complete: () => 'Draft saved for review' },
  execute: ({ domain, ...draft }) => saveDraft(domain, draft, { knowledge }),
});
