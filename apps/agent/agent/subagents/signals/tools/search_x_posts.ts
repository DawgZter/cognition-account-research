import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { keepReceipts } from '../../../../lib/signals.ts';
import { searchAccountPosts, X_POST_SOURCE, xLabel } from '../../../../lib/x-signals.ts';
import { xTools } from '../../../../lib/x-tools.ts';

// An optional source: what the account's verified X handles posted lately, found with xAI's X Search and
// then asked of X itself (lib/x-signals.ts). Handles are never taken from a model: only ones
// find_x_handles verified are searched. It publishes nothing. A post is cited through publish_finding or
// publish_tool, which read it from X again.
export default defineTool({
  description: xTools.search_x_posts.description,
  inputSchema: xTools.search_x_posts.inputSchema,
  label: { start: () => 'Searching verified X handles', complete: (_input, output) => xLabel(output) },
  // Each post's words are the ones X returned for it, so they are kept on the run as receipts: the post
  // can still be cited from them if X cannot be asked again when the finding is published.
  execute: async ({ domain, query, scope, handles }, ctx) => keepReceipts(domain, X_POST_SOURCE, await searchAccountPosts(domain, { query, scope, handles }, signalDeps(ctx))),
});
