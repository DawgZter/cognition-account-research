// What an open account page asks to learn whether the record has moved on since the page was rendered:
// a run started from another tab, a refresh, or org chart photos arriving after research finished. It
// returns a version and nothing from the record itself, so the page re-reads only when there is something new.
import { liveState, readLive } from '../../../../lib/live.ts';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ domain: string }> }) {
  const account = await readLive(decodeURIComponent((await params).domain));
  if (!account) return Response.json({ error: 'not_found' }, { status: 404, headers: { 'cache-control': 'no-store' } });
  return Response.json(liveState(account), { headers: { 'cache-control': 'no-store' } });
}
