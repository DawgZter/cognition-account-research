// Starting the durable photo pass. Kept apart from the workflow itself: a workflow module may not import
// the API that starts runs. For the same reason lib/research.ts, which the workflow imports, never
// imports this file: a caller that can start a workflow hands `startDurablePhotoPass` to the operation
// that needs it (enrichRosterPhotos, runScriptedPass).
import { start } from 'eve/workflow/api';
import { orgPhotoPassWorkflow } from './photo-pass.ts';
import { orgPhotoBudget, orgPhotoWork } from './research.ts';
import { readAccount } from './store.ts';

// What a research run has left to spend on the pass, and the run it is counted on.
export type PhotoGrant = { maxBatches: number | null; gapLookups: number; runId: string };

// Starts a pass for the account unless there is nothing to do or one is already at work. It is called
// from a tool, which runs inside a step and so may start a workflow.
//
// A pass cannot be started without a grant. The grant is worked out by enrichRosterPhotos from the open
// run's allowance less what that run has already started, so every pass belongs to a run whose agent
// asked for it, and no caller can hand one the server's whole budget afresh. There is no HTTP route to
// this function.
export async function startDurablePhotoPass(domain: string, grant: PhotoGrant) {
  if (orgPhotoBudget().maxBatches === 0) return { started: false, reason: 'ORG_PHOTO_BATCHES_PER_RUN is 0' };
  const { maxBatches, gapLookups, runId } = grant;
  const account = await readAccount(domain);
  // The grant names a run. If the account has moved on to another one, this launch is not that run's to make.
  if (!account || account.run.id !== runId) return { started: false, reason: 'the run that asked for the pass is no longer the account’s run' };
  const work = orgPhotoWork(account, gapLookups);
  // Rows count as work only while there is a batch left to look them up with.
  if (!(work.waiting && maxBatches !== 0) && !work.gaps) return { started: false, reason: 'no rows are waiting' };
  const state = account.orgChart.photos;
  if (state?.status === 'running' && Date.now() - Date.parse(state.updatedAt) < 3 * 60_000) return { started: false, reason: 'a pass is already running' };
  const run = await start(orgPhotoPassWorkflow, [domain, { maxBatches, gapLookups, runId }]);
  return { started: true, runId: run.runId };
}
