import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { recordGap } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description: 'Record a buying-group question that is still open, with the reason it could not be answered in this pass.',
  inputSchema: z.object({
    domain: domainInput,
    question: z.string().min(8).describe('The open question, such as “Who approves engineering tooling spend?”.'),
    reason: z.string().min(8).describe('What was tried and why it is still open.'),
  }),
  label: { start: () => 'Recording an open question', complete: () => 'Open question recorded' },
  execute: ({ domain, question, reason }) => recordGap(domain, question, reason),
});
