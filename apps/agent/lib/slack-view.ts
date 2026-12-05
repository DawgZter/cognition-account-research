// A submission of one of this app's own Slack modals, read from the request that carries it.
//
// The Slack channel's route takes button clicks and Eve's own question modal. A modal the app opens
// itself, such as the email editor (lib/slack-outreach.ts), is submitted to the same route as a
// `view_submission`, and the installed Eve answers 200 to any such submission that is not its own and
// does nothing with it. So the route looks for one first (agent/channels/slack.ts), and this is how:
//
//   it is Slack's   Slack's own signature over the body as it arrived, with the secret the channel
//                   verifies with, and a timestamp within five minutes. Anything else is not read: the
//                   request goes on to Eve's handler, which refuses it.
//   it is this app's   a `view_submission` whose view carries one of the callback ids given. Anything else
//                   is Eve's: a click, a command, or Eve's own modal.
//
// What comes back is what Slack signed and nothing worked out from it: who submitted, in which workspace,
// the view's id and hash, what the view was opened with, and what was typed. A modal's payload names no
// conversation, so none is read here. Which review a submission belongs to, whose it is and where it was
// shown are the review's own record's to say (lib/outreach-edit.ts).
import { createHmac, timingSafeEqual } from 'node:crypto';

const SKEW_SECONDS = 300;
const MAX_BODY_BYTES = 1_000_000;

export type ViewSubmission = {
  callbackId: string;
  viewId: string;
  hash?: string;
  userId: string;
  teamId?: string;
  // Slack's id for the submission, the same on every delivery of it.
  triggerId?: string;
  // What the view was opened with, as the app wrote it. Slack returns it and a person cannot change it.
  metadata: string;
  // What was typed, by the id of the block each field is in.
  values: Record<string, string>;
};

// Whether a body is Slack's: v0= and the hex HMAC-SHA256 of v0:<timestamp>:<body>, over the body's bytes
// as they are.
export function signedBySlack(secret: string | undefined, headers: Headers, raw: Uint8Array, nowMs = Date.now()) {
  const stamp = headers.get('x-slack-request-timestamp') ?? '';
  const signature = headers.get('x-slack-signature') ?? '';
  if (!secret || !/^\d{1,12}$/.test(stamp) || !/^v0=[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(nowMs / 1000 - Number(stamp)) > SKEW_SECONDS) return false;
  const expected = 'v0=' + createHmac('sha256', secret).update(`v0:${stamp}:`).update(raw).digest('hex');
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
// The submission in a form body, when it is one of the views named. A field's value is a text input's.
export function viewSubmissionIn(body: string, callbackIds: readonly string[]): ViewSubmission | null {
  let payload: Record<string, any> | null;
  try {
    const json = new URLSearchParams(body).get('payload');
    payload = json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
  const view = payload?.view;
  if (!payload || payload.type !== 'view_submission' || !view || typeof view !== 'object') return null;
  const callbackId = text(view.callback_id);
  const viewId = text(view.id);
  const userId = text(payload.user?.id);
  if (!callbackId || !callbackIds.includes(callbackId) || !viewId || !userId) return null;
  const values: Record<string, string> = {};
  for (const [block, fields] of Object.entries((view.state?.values ?? {}) as Record<string, Record<string, { value?: unknown }>>)) {
    const typed = Object.values(fields ?? {}).find((field) => typeof field?.value === 'string')?.value;
    if (typeof typed === 'string') values[block] = typed;
  }
  const teamId = text(payload.team?.id) ?? text(payload.user?.team_id);
  const hash = text(view.hash);
  const triggerId = text(payload.trigger_id);
  return { callbackId, viewId, userId, metadata: typeof view.private_metadata === 'string' ? view.private_metadata : '', values, ...(teamId ? { teamId } : {}), ...(hash ? { hash } : {}), ...(triggerId ? { triggerId } : {}) };
}

// Reads one request to the Slack route. It returns a submission only for a signed form that holds one of
// the views named, and null for everything else, which is then Eve's to handle. The request it is given
// is a copy, so the one Eve reads is untouched.
export async function ownViewSubmission(request: Request, callbackIds: readonly string[], env: NodeJS.ProcessEnv = process.env, nowMs = Date.now()): Promise<ViewSubmission | null> {
  if (request.method !== 'POST' || !(request.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded')) return null;
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return null;
  const raw = new Uint8Array(await request.clone().arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) return null;
  const body = new TextDecoder().decode(raw);
  // Most forms are clicks. Only a submission is verified and read here.
  if (!body.includes('view_submission')) return null;
  if (!signedBySlack(env.SLACK_SIGNING_SECRET, request.headers, raw, nowMs)) return null;
  return viewSubmissionIn(body, callbackIds);
}
