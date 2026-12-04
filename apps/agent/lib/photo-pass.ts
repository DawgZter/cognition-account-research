// The durable org chart photo pass.
//
// A local server starts the pass in its own process and leaves it running. A deployed function cannot do
// that: anything it leaves behind stops when the request ends. So on a server the pass is a workflow of
// its own. It works in slices, each a step that ends well inside a function's lifetime and saves what it
// settled. Between slices nothing is running, and a restart or a redeploy resumes at the next slice.
// Rows settled once are never looked up again, so a slice that is retried repeats nothing it finished.
//
// It is started in one way: a caller inside an open research run chose to, through the roster photo tool
// or as a step of the scripted pass, and handed it what that run had left to spend
// (lib/photo-pass-start.ts). No run starts one by ending, and no HTTP route starts or resumes one.
import { getWorkflowMetadata } from 'eve/workflow';
import { enrichOrgPhotos, finishOrgPhotoPass } from './research.ts';

// What the pass may spend. `runId` names the research run it was launched in: what it starts is counted
// on that run, so a second launch in the same run is given only what this one left.
export type Budget = { maxBatches: number | null; gapLookups: number; runId?: string | null };
type Slice = { waiting: number; gaps: number; batches: number; looked: number; error?: string; yielded?: boolean };

// One slice may start lookups for this long. The longest single play then has this long again to finish,
// which keeps the whole step under the five minutes a function is given.
const SLICE_MS = 110_000;
const PLAY_SECONDS = 110;
// A pass is given up as stalled after this many slices, whatever is left. 1,000 rows need about 40.
const MAX_SLICES = 400;

export async function orgPhotoPassWorkflow(domain: string, budget: Budget) {
  'use workflow';
  const worker = getWorkflowMetadata().workflowRunId;
  let batchesLeft = budget.maxBatches;
  let gapsLeft = budget.gapLookups;
  let last: Slice = { waiting: 0, gaps: 0, batches: 0, looked: 0 };
  for (let slice = 0; slice < MAX_SLICES; slice++) {
    last = await photoSlice(domain, worker, batchesLeft, Math.min(gapsLeft, 30), budget.runId ?? null);
    if (last.yielded) return { domain, outcome: 'another pass holds this account' };
    if (batchesLeft !== null) batchesLeft = Math.max(0, batchesLeft - last.batches);
    gapsLeft = Math.max(0, gapsLeft - last.looked);
    const moreRows = last.waiting > 0 && batchesLeft !== 0;
    const moreGaps = last.gaps > 0 && gapsLeft > 0;
    // Stop on an error, when nothing is left, or when a slice had work and settled none of it.
    if (last.error || (!moreRows && !moreGaps) || last.batches + last.looked === 0) break;
  }
  await endPass(domain, worker, last.error);
  return { domain, outcome: last.error ? 'paused' : 'finished', waiting: last.waiting, error: last.error };
}

async function photoSlice(domain: string, worker: string, batchesLeft: number | null, gapLookups: number, runId: string | null): Promise<Slice> {
  'use step';
  try {
    const result = await enrichOrgPhotos(domain, {
      worker,
      maxBatches: batchesLeft ?? undefined,
      gapLookups,
      deadlineAt: Date.now() + SLICE_MS,
      playTimeoutSeconds: PLAY_SECONDS,
      runId: runId ?? undefined,
    });
    return { waiting: result.waiting, gaps: result.gapsLeft ?? 0, batches: result.batches, looked: result.gaps ?? 0, error: result.error, yielded: result.yielded };
  } catch (error) {
    // Reported on the account and ended there. A retry would only meet the same failure.
    return { waiting: 0, gaps: 0, batches: 0, looked: 0, error: 'The photo pass stopped: ' + String((error as Error)?.message ?? error).slice(0, 200) };
  }
}

async function endPass(domain: string, worker: string, error?: string) {
  'use step';
  await finishOrgPhotoPass(domain, worker, error);
}
