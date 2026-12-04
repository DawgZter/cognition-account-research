import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { recordGap } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description: 'Record a question about the company’s engineering work or its tools that public sources left open, with what was tried. It is listed with the run’s open questions.',
  inputSchema: z.object({
    domain: domainInput,
    question: z.string().min(8).describe('The open question, such as “Which team runs the Java 8 migration?”.'),
    reason: z.string().min(8).describe('What was searched or read and why it is still open.'),
  }),
  label: { start: () => 'Recording an open question', complete: () => 'Open question recorded' },
  execute: ({ domain, question, reason }) => recordGap(domain, question, reason),
});
