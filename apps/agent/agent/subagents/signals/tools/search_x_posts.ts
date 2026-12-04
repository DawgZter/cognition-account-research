import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { keepReceipts } from '../../../../lib/signals.ts';
import { searchAccountPosts, X_POST_SOURCE, xLabel } from '../../../../lib/x-signals.ts';
import { xTools } from '../../../../lib/x-tools.ts';

// An optional source: what the account's verified X handles posted lately, found with xAI's X Search and
// then asked of X itself (lib/x-signals.ts). Handles are never taken from a model: only ones
// find_x_handles verified are searched. It publishes nothing. A post is cited through publish_finding or
// publish_tool, which read it from X again.
//
// With no `query` it is a survey: what each account wrote about its own work, one account to a request,
// saved per account so that a second call in a run reads only whoever has not been read. With a `query`
// it searches for posts that bear on that one question.
export default defineTool({
  description: xTools.search_x_posts.description,
  inputSchema: xTools.search_x_posts.inputSchema,
  label: { start: ({ query }) => (query ? 'Searching verified X handles' : 'Reading what people posted about their work'), complete: (_input, output) => xLabel(output) },
  // Each post's words are the ones X returned for it, so they are kept on the run as receipts: the post
  // can still be cited from them if X cannot be asked again when the finding is published.
  execute: async ({ domain, query, scope, handles }, ctx) => keepReceipts(domain, X_POST_SOURCE, await searchAccountPosts(domain, { query, scope, handles }, signalDeps(ctx))),
});
