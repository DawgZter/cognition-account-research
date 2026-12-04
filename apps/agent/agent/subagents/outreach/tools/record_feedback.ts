import { defineTool } from 'eve/tools';
import { recordFeedback } from '../../../../lib/outreach.ts';
import { outreachTools } from '../../../../lib/outreach-tools.ts';

// Keeps the rep's words for later drafts. A note is never read when a draft's claims are checked.
export default defineTool({
  description: outreachTools.record_feedback.description,
  inputSchema: outreachTools.record_feedback.inputSchema,
  label: { start: () => 'Keeping the feedback', complete: () => 'Feedback kept' },
  execute: ({ domain, ...feedback }) => recordFeedback(domain, feedback),
});
