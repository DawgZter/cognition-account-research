# Cognition GTM research

An account research agent for Cognition sales reps, and the account pages it fills. A rep enters a company domain. The agent researches the account and saves what it verifies to a page that fills in as lookups return.

| Directory | Contents |
| --- | --- |
| [apps/agent](apps/agent) | The research agent on Vercel Eve: an account agent that chooses its own lookups, with specialists for the buying group, public signals, outreach drafts and Cognition knowledge. Its [README](apps/agent/README.md) covers routes, specialists, settings and account research in Slack. |
| [apps/web](apps/web) | Next.js account pages. They start research through the agent and read the account store it writes. |
| [apps/slack-ingress](apps/slack-ingress) | The Slack app's Request URL, as a separate public Vercel project. It verifies Slack's signature and forwards events and clicks to the agent's Slack route on the protected production domain, so it is not repointed when a release ships. |
| [Product spec](docs/account-research.md) | Account resolution, progressive enrichment, research, and provider integrations. |
| [Competitive landscape](docs/competitive-landscape.md) | Sourced product capabilities, deployment examples and questions for assessing a particular buying opportunity. |

## Review deployment

<https://cognition-gtm-review.vercel.app> is password-protected. [vercel.ts](vercel.ts) deploys both apps as one Vercel project: `/eve/v1/*` goes to the agent and every other address to the pages. `npm run vercel:config` prints that service graph.

- The daily Cognition knowledge check is registered as a Vercel schedule for 07:00 Australia/Sydney.
- Outreach drafts are a separate request from research. They are saved for the rep to review and nothing sends them. On an account’s overview, “Draft outreach” under the recommendation opens the draft in a popup to copy.
- Slack is part of the same release. The agent's Slack route is `/eve/v1/slack` on this domain, and the [Slack ingress](apps/slack-ingress/README.md#the-target-is-production) forwards to it there. The Slack app's settings (`SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN`, `SLACK_ALLOWED_CHANNELS`) are set on this project for Production.

## Run it locally

Node 24 or newer.

```zsh
npm run setup      # npm ci at the root, in apps/agent and in apps/web
npm run typecheck
npm test
npm run dev        # agent on 127.0.0.1:4317, pages on 127.0.0.1:3000
```

`npm test` needs no credentials and spends no credit. Deepline, ZoomInfo, The Org, xAI, GitHub, Slack and the Blob store are all stand-ins.

Plain `npm run dev` makes real lookups. The local agent uses the `deepline` CLI signed in on the machine and ZoomInfo's `gtm` CLI, and with no model credential it runs a fixed scripted pass over the same providers. To walk the whole path with no credentials and no credit, use the test stand-in, in a shell with no provider keys set:

```zsh
DEEPLINE_BIN="$PWD/apps/agent/test/fixtures/deepline-stub.mjs" \
RESEARCH_MODEL=scripted ZOOMINFO_ORG_CHART=off \
ACCOUNT_STORE_DIR="$PWD/work/stub-accounts" \
npm run dev
```

Open <http://127.0.0.1:3000> and enter `example.com`. The stub answers with invented data and the scripted pass makes no model call. For research led by a model, see the settings in the [agent README](apps/agent/README.md#settings).

## Where to look

| Address | What it is |
| --- | --- |
| `/` | Enter a domain to research or refresh it. Lists the accounts already saved. |
| `/accounts/<domain>` | A researched account: the overview, then `/people`, `/org`, `/tools`, `/signals`, `/intent`, `/posts` and `/activity`. |
| `/halden-freight` | The fictional sample account that serves as the design reference. It is fixture data, not agent output. |
| `/index.html`, `/org-chart.html` | Redirects for bookmarks from the first static preview. There is no static file to open. |
| `/eve/v1/*` | The agent's routes, listed in the [agent README](apps/agent/README.md#entry-points). |

Research is gradual. Each fact is saved when its own lookup returns, so a page can be partial while a run is open and after it ends. A lookup that failed, or that the agent did not ask for, is saved as such, and Refresh is how it is taken up.

## Design files

The editable [account screens](https://app.paper.design/file/01M974HBGHYAJ5HHKYG8QNE696/p-1-0) and [three coding tools layouts](https://app.paper.design/file/01M974HBGHYAJ5HHKYG8QNE696/p-2-0) are in Paper.
