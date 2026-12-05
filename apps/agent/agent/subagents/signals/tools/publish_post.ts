import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../lib/page-reader.ts';
import { signalTools } from '../../../../lib/signal-tools.ts';
import { publishPost } from '../../../../lib/signals.ts';

// One post, kept on the page of the published person who wrote it. Which posts are worth a rep's reading
// is the specialist's to judge. Whose words a post is, is not: the server reads it again and keeps it
// only as the words of the person named, on a handle verified for them (lib/signals.ts).
export default defineTool({
  description: signalTools.publish_post.description,
  inputSchema: signalTools.publish_post.inputSchema,
  label: { start: () => 'Checking a person’s post', complete: (_input, output) => ((output as { published?: boolean } | undefined)?.published ? 'Post kept' : 'Post not kept') },
  execute: ({ domain, shows, ...post }, ctx) => publishPost(domain, { ...post, supports: shows }, signalDeps(ctx)),
});
