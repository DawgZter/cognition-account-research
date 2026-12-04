import { defineTool } from 'eve/tools';
import { signalDeps } from '../../../../../../lib/page-reader.ts';
import { signalTools } from '../../../../../../lib/signal-tools.ts';
import { readGithub } from '../../../../../../lib/signals.ts';

export default defineTool({
  description: signalTools.read_github.description,
  inputSchema: signalTools.read_github.inputSchema,
  label: { start: ({ org, repo, pullRequestTerm }) => (pullRequestTerm ? `Searching ${org}’s public pull requests` : repo ? `Reading ${org}/${repo} on GitHub` : `Listing ${org}’s repositories`), complete: () => 'GitHub read' },
  execute: ({ domain, ...query }, ctx) => readGithub(domain, query, signalDeps(ctx)),
});
