// What “Saved draft” on a person's record of a researched account reads: the draft saved for that person
// in general, written for no recommendation and no signal. There is only a GET. Nothing is asked of the
// agent from here and nothing is sent: lib/outreach-person.ts does the work and says what it may read.
import { readPersonDraft } from '../../../../../lib/outreach-person.ts';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ domain: string }> };
export const GET = async (request: Request, { params }: Context) => readPersonDraft(request, (await params).domain);
