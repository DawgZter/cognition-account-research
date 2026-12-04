import { defineTool } from 'eve/tools';
import { z } from 'zod';
import { publicSearch, searchSkipped } from '../../lib/public-search.ts';

// The account agent's one web search: a fast public lookup in a turn a Slack message started
// (lib/public-search.ts). It answers a question in an account's thread that the saved record cannot, and
// it finds which company a rep means when they name one without its domain (FIND_COMPANY in
// lib/slack-ambient.ts). It is a tool of ours and not the hosted one, so a use of it is a call in the
// session and a line in the log, and an answer can be checked against both. Research does not use it:
// the signals specialist reads every source before it publishes anything.
export default defineTool({
  description:
    'Make one fast public web search, in a turn a Slack message started. It is for two things: a question in an account’s thread that the saved account record cannot answer, and finding which company a rep means when they name one without its website domain. It runs Parallel’s turbo search and returns `searched`, a receipt, and up to five results, each with the page’s `url`, title, date and an excerpt. It saves nothing to the account. Only when `searched` is true has a search run: then use only what the results hold and give addresses exactly as they read there. A company’s website domain is given only when a result shows it. When `searched` is false no search ran, and you must not say that you searched, checked or looked anything up. One call answers a question; call it again only for a different question, or when the rep corrects or adds to which company they mean. Never use it for a contact detail or anything about a person’s private life. It works only in a turn that a Slack message started.',
  inputSchema: z.object({
    objective: z.string().min(8).max(600).describe('What to find, as one plain sentence with the company or person named in full, such as “Turso’s documentation on embedded replicas”, or “The official website of the insurance software company named Acme”.'),
    queries: z.array(z.string().min(2).max(120)).max(3).optional().describe('Two or three short keyword queries for the same thing.'),
  }),
  availableInSubagents: false,
  // The label reads the result as it comes, as lib/tool-input.ts does: its type is not inferred here.
  label: { start: () => 'Searching the web', complete: (_input, output) => ((output as { searched?: boolean } | null)?.searched ? 'Searched the web' : 'The web search did not run') },
  execute: (input, ctx) => (ctx.session.auth.current?.authenticator === 'slack-webhook' ? publicSearch(input, { signal: ctx.abortSignal }) : searchSkipped('unavailable')),
});
