import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { findPeopleSemantic } from '../../../../lib/research.ts';
import { domainInput } from '../../../../lib/tool-input.ts';

export default defineTool({
  description:
    'Find people at the account by what they do, when titles will not find them: a semantic search of professional profiles for one sentence about the work, such as “maintains the build system and CI for the engineering team”. Use it beside find_people, never in place of it, and ask the same question both ways when that helps. It ranks profiles by fit to the sentence, and a fit is retrieval evidence only: it supports no buying role. A profile’s employer is a name on the profile, so the tool matches each profile against what this account’s own lookups hold and returns three lists. `people` are already on the account: publish by key. `roster` are org chart rows that confirm the person works here: publish by orgRowId. `leads` are not confirmed at the company and cannot be published until find_people or the org chart returns them. Calling it again with the same query searches nothing and reads the saved profiles against the account as it now stands. A run allows a few searches. A search that fails or is unavailable is never answered by a title search.',
  inputSchema: z.object({
    domain: domainInput,
    question: z.string().min(8).describe('The buying-group question this search answers, such as “Who looks after the build and release tooling?”. It is shown on the account page.'),
    query: z
      .string()
      .min(12)
      .max(300)
      .describe('What the person does, as one plain sentence about the work or the responsibility. Not a list of titles, and without the company’s name: the search is pointed at the account for you.'),
    limit: z.number().int().min(1).max(10).optional().describe('Most profiles to return. Defaults to 8.'),
  }),
  label: { start: ({ question }) => question, complete: () => 'Profile search finished' },
  execute: ({ domain, ...query }, ctx) => findPeopleSemantic(domain, query, ctx.abortSignal),
});
