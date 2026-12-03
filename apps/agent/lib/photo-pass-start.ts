// Starting the durable photo pass. Kept apart from the workflow itself: a workflow module may not import
// the API that starts runs.
import { start } from 'eve/workflow/api';
import { orgPhotoPassWorkflow } from './photo-pass.ts';
import { orgPhotoBudget, orgPhotoWork } from './research.ts';
import { readAccount } from './store.ts';

// Starts a pass for the account unless there is nothing to do or one is already at work. Called from the
// research channel, which is a route or an event handler and so may start a workflow.
export async function startDurablePhotoPass(domain: string) {
  const { maxBatches, gapLookups } = orgPhotoBudget();
  if (maxBatches === 0) return { started: false, reason: 'ORG_PHOTO_BATCHES_PER_RUN is 0' };
  const account = await readAccount(domain);
  const work = orgPhotoWork(account, gapLookups);
  if (!work.waiting && !work.gaps) return { started: false, reason: 'no rows are waiting' };
  const state = account!.orgChart.photos;
  if (state?.status === 'running' && Date.now() - Date.parse(state.updatedAt) < 3 * 60_000) return { started: false, reason: 'a pass is already running' };
  const run = await start(orgPhotoPassWorkflow, [domain, { maxBatches: maxBatches ?? null, gapLookups }]);
  return { started: true, runId: run.runId };
}
