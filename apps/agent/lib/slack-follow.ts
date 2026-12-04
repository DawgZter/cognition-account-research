// The durable follower of one account card in Slack.
//
// A research run takes minutes, in a session of its own, and the Slack request that started it ends in
// seconds. Something has to outlive that request to keep the card current, and on a deployed server
// nothing a request leaves behind does. So following a card is a workflow of its own, like the org chart
// photo pass (lib/photo-pass.ts). It works in slices: each is a step that looks at the saved account
// every few seconds, rewrites the card when what it would show has changed, and ends well inside a
// function's lifetime. Between slices nothing is running, and a restart or a redeploy resumes at the next.
//
// It reads the account record and writes to Slack. It asks no provider, starts no lookup and never
// touches the run: research does not know it is being followed. It stops when the run has closed and the
// card shows how it ended, when a newer follower holds the card, or when the card is gone.
import { followFor, releaseCard, type Synced } from './slack-account.ts';
import { botCall } from './slack-api.ts';

// One slice looks for this long, then hands back to the workflow.
const SLICE_MS = 45_000;
// A card is followed for an hour at most. A run that is still open then has stopped reporting long ago.
const MAX_SLICES = 80;

export async function followAccountWorkflow(key: string, follower: string) {
  'use workflow';
  let last: Synced = { done: false, updated: false };
  for (let slice = 0; slice < MAX_SLICES && !last.done; slice++) last = await followSlice(key, follower);
  if (!last.done) await giveUp(key, follower);
  return { key, outcome: last.done ? 'finished' : 'gave up', reason: last.reason };
}

async function followSlice(key: string, follower: string): Promise<Synced> {
  'use step';
  return followFor(botCall(), key, follower, SLICE_MS);
}

async function giveUp(key: string, follower: string) {
  'use step';
  await releaseCard(key, follower);
}
