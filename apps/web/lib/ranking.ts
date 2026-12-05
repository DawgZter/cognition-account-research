// Which finding leads an account and who a rep starts with, read back and decided again. Server only: the
// route under an account imports this, client components never do.
//
// The agent records both with the recommended outreach, as one decision, and every page reads them from
// that record (firstContactOf and namedLeadOf in lib/live-model.ts). This side does two things with it:
//   - it reads the decision back from the agent (readRanking): what leads, who is first, the comparison
//     that was recorded, and what each place a rep reads would show today;
//   - it asks the agent to make the decision again from the saved record (startReevaluation). That is not
//     research: the agent opens no run, looks nothing up, and records the recommendation and nothing else
//     (apps/agent/lib/reevaluate.ts).
// Nothing is decided here, and no page draws anything from this file.
//
// What a request may do:
//   - It names an account by its address, and only an account that is already saved.
//   - A re-evaluation is asked for only by a page of this app. It carries no person, no finding and no
//     direction: who leads is the agent's reading of the record, and nothing in a request can steer it.
//   - A read-only copy has no agent. It answers that, and starts nothing.
import { agentProblem, askAgent, hosted, readLive } from './live.ts';

export const READ_ONLY = 'This copy is read-only, so nothing can be read back or re-evaluated here.';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

// A browser says where a request came from, and a page on another site cannot say otherwise. A request
// with neither header is not from a page at all. The same rule guards drafts (lib/outreach.ts).
function fromAnotherSite(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const from = new URL(origin).host;
    return ![request.headers.get('x-forwarded-host'), request.headers.get('host'), new URL(request.url).host].includes(from);
  } catch {
    return true;
  }
}

export type RankingDeps = { ask?: typeof askAgent };
// The saved account an address names, or the answer that says why not.
async function saved(named: string) {
  let domain: string;
  try {
    domain = decodeURIComponent(named);
  } catch {
    return { refused: reply({ error: 'not_found' }, 404) };
  }
  const account = await readLive(domain);
  if (!account) return { refused: reply({ error: 'not_found' }, 404) };
  if (hosted() || account.bundled) return { refused: reply({ error: READ_ONLY }, 409) };
  return { domain };
}
// What the agent refused for a reason the caller can act on, passed on with its own status.
const SAID = [404, 409, 503];

// GET <account>/ranking: the decision as it stands, from the agent's own reading of the saved record.
export async function readRanking(_request: Request, named: string, deps: RankingDeps = {}): Promise<Response> {
  try {
    const found = await saved(named);
    if ('refused' in found) return found.refused;
    const answer = await (deps.ask ?? askAgent)('/eve/v1/research?domain=' + encodeURIComponent(found.domain), { timeoutMs: 25_000 });
    if (!answer || answer.status >= 300 || !answer.body?.ok) return reply({ error: agentProblem(answer) }, answer && SAID.includes(answer.status) ? answer.status : 502);
    return reply(answer.body);
  } catch {
    // What failed is all that is logged: never the record.
    console.error('Ranking: the saved account could not be read');
    return reply({ error: 'The saved account could not be read.' }, 502);
  }
}

// POST <account>/ranking: asks the agent to decide again from the saved record. The agent opens the
// re-evaluation and answers at once. The result is read back with GET once its turn has ended.
export async function startReevaluation(request: Request, named: string, deps: RankingDeps = {}): Promise<Response> {
  if (fromAnotherSite(request)) return reply({ error: 'forbidden' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > 1024) return reply({ error: 'bad_request' }, 400);
  try {
    const found = await saved(named);
    if ('refused' in found) return found.refused;
    // The body is not read: a re-evaluation takes the account and nothing else.
    const answer = await (deps.ask ?? askAgent)('/eve/v1/research', { method: 'POST', body: { domain: found.domain, reevaluate: true }, timeoutMs: 25_000 });
    if (!answer || answer.status >= 300 || !answer.body?.ok) return reply({ error: agentProblem(answer) }, answer && SAID.includes(answer.status) ? answer.status : 502);
    const started = answer.body.started === true;
    return reply({ ok: true, reevaluation: answer.body.reevaluation, started }, started ? 202 : 200);
  } catch {
    console.error('Ranking: the re-evaluation could not be started');
    return reply({ error: 'The re-evaluation could not be started.' }, 502);
  }
}
