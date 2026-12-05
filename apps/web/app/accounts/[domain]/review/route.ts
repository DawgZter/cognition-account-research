// What the send review on a researched account's page asks. GET says whether this browser is a rep's and
// whether the drafts that rep asked for with the research are ready. POST asks the agent for the review, or
// carries the rep's press on one. lib/review.ts does the work and says what a request may and may not do.
import { postReview, readReview } from '../../../../lib/review.ts';

export const dynamic = 'force-dynamic';
// A press that sends waits for the provider's answer.
export const maxDuration = 60;

type Context = { params: Promise<{ domain: string }> };
export const GET = async (request: Request, { params }: Context) => readReview(request, (await params).domain);
export const POST = async (request: Request, { params }: Context) => postReview(request, (await params).domain);
