// What the account search dialog asks when semantic search is on: which of this account's results answer
// what was typed, by meaning. It answers with the names of results the page already holds and nothing else.
// The account is the one the address names, read here on the server. An account researched from a domain
// is answered at /accounts/<domain>/search, whose route file re-exports this one.
// lib/semantic.ts does the work and says what a request may and may not do.
import type { AccountParams } from '../../../lib/scope.ts';
import { accountIndex, answerSearch } from '../../../lib/semantic.ts';

export const maxDuration = 10;

export async function POST(request: Request, { params }: { params: AccountParams }) {
  const named = await params;
  return answerSearch(request, () => accountIndex(named));
}
