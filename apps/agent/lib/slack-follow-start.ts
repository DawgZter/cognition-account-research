// Starting the durable follower. Kept apart from the workflow itself, as lib/photo-pass-start.ts is: a
// workflow module may not import the API that starts runs.
import { start } from 'eve/workflow/api';
import { followAccountWorkflow } from './slack-follow.ts';

// `follower` is the token the card's thread record holds (lib/slack-account.ts). A follower that reads a
// different one there has been replaced and stops, so starting a second for the same card is harmless.
export async function startFollower(key: string, follower: string) {
  const run = await start(followAccountWorkflow, [key, follower]);
  return { runId: run.runId };
}
