// What the “Draft outreach” popup on a researched account's overview asks. GET reads the draft saved for
// the person the page recommends, and whether one is being written. POST asks the agent to write one.
// Nothing is sent to anyone from here: the popup shows the text and the rep copies it.
// lib/outreach.ts does the work and says what a request may and may not do.
import { readDraft, startDraft } from '../../../../lib/outreach.ts';

export const dynamic = 'force-dynamic';
// A POST waits for the agent to admit the request, not for the draft.
export const maxDuration = 30;

type Context = { params: Promise<{ domain: string }> };
export const GET = async (request: Request, { params }: Context) => readDraft(request, (await params).domain);
export const POST = async (request: Request, { params }: Context) => startDraft(request, (await params).domain);
