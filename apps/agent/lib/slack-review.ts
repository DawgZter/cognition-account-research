// The durable step that shows a rep the review of the drafts they asked for with research, in Slack.
//
// A rep presses “Research and draft outreach” on an account's card. Research then runs for minutes in a
// session of its own, and the Slack request that carried the press ended in seconds. The research channel
// closes the run when its turn settles and does nothing else, and the card's follower only redraws the
// card: neither may reach a provider. Showing a review reads the rep's own mailbox or LinkedIn account
// for who it would go from, so it is a workflow of its own, started by that press and by nothing else
// (lib/slack-review-start.ts).
//
// It waits in slices, as the follower does (lib/slack-follow.ts): each is a step that looks at the saved
// account every few seconds and ends well inside a function's lifetime. When the run has closed it takes
// one more step, which shows the review to the rep who pressed, where the card is and where only they see
// it (showReviewFor in lib/slack-outreach.ts). That step shows it at most once, however often it runs.
//
// It sends nothing. The review is what the rep would be shown had they asked in the thread, and only
// their own press on it writes to a provider (lib/outreach-delivery.ts).
import { moveIntent, runClosed } from './outreach-intent.ts';
import { botCall } from './slack-api.ts';
import { showReviewFor } from './slack-outreach.ts';

// One slice looks for this long, then hands back to the workflow.
const SLICE_MS = 45_000;
// A run is waited on for an hour at most. One still open then stopped reporting long ago.
const MAX_SLICES = 80;

export async function reviewAfterResearchWorkflow(domain: string, runId: string) {
  'use workflow';
  let closed = false;
  for (let slice = 0; slice < MAX_SLICES && !closed; slice++) closed = await waitSlice(domain, runId);
  const outcome = closed ? await showStep(domain, runId) : await giveUp(domain, runId);
  return { domain, runId, outcome };
}

async function waitSlice(domain: string, runId: string): Promise<boolean> {
  'use step';
  return runClosed(domain, runId, SLICE_MS);
}

async function showStep(domain: string, runId: string): Promise<string> {
  'use step';
  return showReviewFor(botCall(), domain, runId);
}

// The run never closed. The ask is over, and nothing is shown for it.
async function giveUp(domain: string, runId: string): Promise<string> {
  'use step';
  await moveIntent(domain, runId, ['waiting'], 'ended');
  return 'gave up';
}
