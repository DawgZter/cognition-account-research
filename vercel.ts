// One Vercel project, two services: the account pages (Next.js, apps/web) and the research agent (Eve,
// apps/agent). Pages and server actions go to the web service. /eve/v1/* goes to the agent, whose sessions
// run on Vercel Workflow, so research carries on with no machine of ours running.
//
// The project's Root Directory is this folder. There is no vercel.json: a project reads one of the two.
import { join } from 'node:path';
import { withEve } from 'eve/vercel';

const AGENT = 'apps/agent';

const composed = await withEve(
  {
    services: {
      // Each app keeps its own lockfile, so each service installs for itself before it builds. A build runs
      // with NODE_ENV=production, where npm leaves out devDependencies unless told to keep them, and both
      // builds need theirs (TypeScript and the type packages).
      web: { framework: 'nextjs', root: 'apps/web', buildCommand: 'npm ci --include=dev --no-audit --no-fund && npm run build' },
    },
    // Everything the agent does not own. withEve puts the agent's /eve/v1/* route ahead of this one.
    routes: [{ src: '^(.*)$', destination: { type: 'service', service: 'web' } }],
  },
  { root: join(process.cwd(), AGENT) },
);

// withEve describes the agent's service from the agent's own folder, where it expects this file to live.
// This file sits two levels up, so the service root is given from here. Its build command already steps
// from that root back to apps/agent, and installs there first.
const services = Object.fromEntries(
  Object.entries(composed.services).map(([name, service]) =>
    service.framework === 'eve' && typeof service.root === 'string' && typeof service.buildCommand === 'string'
      ? [name, { ...service, root: `${AGENT}/${service.root}`, buildCommand: service.buildCommand.replace(/^(cd '[^']+' && )/, '$1npm ci --include=dev --no-audit --no-fund && ') }]
      : [name, service],
  ),
);

export default { ...composed, services };
