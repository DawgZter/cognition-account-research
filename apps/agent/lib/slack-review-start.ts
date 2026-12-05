// Starting the step that shows a Slack review once research has drafted. Kept apart from the workflow
// itself, as lib/slack-follow-start.ts is: a workflow module may not import the API that starts runs.
import { start } from 'eve/workflow/api';
import { reviewAfterResearchWorkflow } from './slack-review.ts';

// Started for one run, by the press that asked that run for drafts (agent/channels/slack.ts). A second
// one for the same run is harmless: the review is shown by whichever takes the ask first, and once.
export async function startReviewer(domain: string, runId: string) {
  const run = await start(reviewAfterResearchWorkflow, [domain, runId]);
  return { runId: run.runId };
}
