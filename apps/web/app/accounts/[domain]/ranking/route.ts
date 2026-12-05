// Which finding leads a researched account and who a rep starts with. GET reads the decision back as the
// agent holds it: what leads, who is first, the comparison that was recorded, and what each place a rep
// reads would show today. POST asks the agent to make the decision again from the saved record, which is
// not research: no run is opened and nothing is looked up. No page draws from this route.
// lib/ranking.ts does the work and says what a request may and may not do.
import { readRanking, startReevaluation } from '../../../../lib/ranking.ts';

export const dynamic = 'force-dynamic';
// A POST waits for the agent to open the re-evaluation, not for its turn.
export const maxDuration = 30;

type Context = { params: Promise<{ domain: string }> };
export const GET = async (request: Request, { params }: Context) => readRanking(request, (await params).domain);
export const POST = async (request: Request, { params }: Context) => startReevaluation(request, (await params).domain);
