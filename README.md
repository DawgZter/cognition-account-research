# Cognition GTM research

A Slack agent and a persistent account page for sales research. This repository is the working checkout for both surfaces.

| Directory | Contents |
| --- | --- |
| [apps/web](apps/web) | Browsable account prototype covering the overview, engineering tools and workflows, intent, people, org chart, posts and research activity. |
| [apps/agent](apps/agent) | Vercel Eve Slack starter with a deterministic research fixture, Block Kit interactions and local webhook tests. |
| [Product spec](docs/account-research.md) | Account resolution, progressive enrichment, research, and planned provider integrations. |
| [Competitive landscape](docs/competitive-landscape.md) | Sourced product capabilities, deployment examples and questions for assessing a particular buying opportunity. |

Open [the overview](apps/web/index.html) locally or serve the pages with `python3 -m http.server 8000 --directory apps/web`. Detail views have shareable URLs. The account, people and evidence use fictional data, and the agent runs its own fixtures. A shared account store and live enrichment are future implementation work.

For the Slack starter, use Node 24 or newer.

```zsh
cd apps/agent
npm ci
npm run typecheck
npm test
npm run build
```

The editable [account screens](https://app.paper.design/file/01M974HBGHYAJ5HHKYG8QNE696/p-1-0) and [three coding tools layouts](https://app.paper.design/file/01M974HBGHYAJ5HHKYG8QNE696/p-2-0) are in Paper. The web prototype uses the table layout for now.
