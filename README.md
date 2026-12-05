# Cognition account research

Give the agent a company domain. It builds an account page around three questions a rep needs answered before writing to anyone. What engineering work is underway? Who is closest to it? What source could the rep cite when reaching out? On request, the agent drafts an email and a LinkedIn note for a contact and revises them from feedback.

## Run it locally

Install Node.js 24 or newer. From the repository root, install the locked dependencies:

```zsh
npm run setup
```

For a credential-free walkthrough, start the agent and the web app in a shell without provider keys. Both company and people lookups use the included Deepline stand-in.

```zsh
DEEPLINE_BIN="$PWD/apps/agent/test/fixtures/deepline-stub.mjs" \
RESEARCH_MODEL=scripted ORG_CHART_SOURCE=deepline \
ACCOUNT_STORE_DIR="$PWD/work/stub-accounts" \
npm run dev
```

1. Open <http://127.0.0.1:3000>, enter `example.com`, and open its research page.
2. Under **People**, look for Ada Lovelace, the CTO of the fictional Example Systems. Open **Activity** to follow the lookups. The agent saves the record to `work/stub-accounts/example.com.json`.
3. Open **Signals**. The scripted pass resolves the company and buying group. Finding evidence on the public web and drafting messages require a reasoning model. The separate [Halden Freight sample](http://127.0.0.1:3000/halden-freight) illustrates how findings, people and drafts look together using authored fixture data.

Stop the servers with Ctrl+C. If an Eve server is already running for this checkout, stop it before switching between fixture and live settings. To use different ports, set `WEB_PORT` and `AGENT_PORT` on the dev command. The defaults are 3000 and 4317.

## Research and draft for a real account

Stop the fixture server. Set a [model credential](apps/agent/README.md#settings) in your shell and sign in to Deepline. To produce copy a rep can use, also set `PROSE_API_KEY`. Prose writes the email and LinkedIn message from the account brief. The rep can read the saved text immediately and approve delivery separately. The CLI installed by `npm run setup` can be used directly. On a machine that already has a Deepline sign-in, skip the registration command.

```zsh
./apps/agent/node_modules/.bin/deepline auth register
DEEPLINE_BIN="$PWD/apps/agent/node_modules/.bin/deepline" ORG_CHART_SOURCE=deepline npm run dev
```

This runs live provider lookups. In another terminal, use a target domain in place of `example.com` to request research and drafts together:

```zsh
curl -sS http://127.0.0.1:4317/eve/v1/research \
  -H 'Content-Type: application/json' -d '{"domain":"example.com","outreach":true}'
curl -sS 'http://127.0.0.1:4317/eve/v1/outreach?domain=example.com'
```

A rep makes the same request without curl: **Research and draft** beside the domain on the entry page, or “research example.com and draft outreach” to the app in Slack. Either way they are then shown the review of the draft when it is ready, and approve the send there. The entry page’s button needs the browser linked to the rep first, which they do by sending the app `connect web` in Slack. See [research and drafts in one ask](apps/agent/README.md#research-and-drafts-in-one-ask).

The first call starts asynchronous work. Follow the run on the account’s Activity page, then repeat the second call. A version ready for review contains the email and LinkedIn note under `drafts[].copy`, along with references to its findings. If the agent finds no evidence worth raising, there may be no draft. On the account’s overview, **Draft outreach** under Recommended outreach opens the same email and LinkedIn note in a popup to copy. The [outreach API](docs/account-research.md#outreach-drafts-and-feedback-on-request) also accepts feedback and returns the revised copy. In Slack, the rep can [review a saved draft and send it from a connected account](apps/agent/README.md#sending-from-a-thread).

## Implementation and rollout

The account is the unit of work. The buying-group specialist looks for people while the signals specialist investigates engineering work. A title can suggest a first contact, but it takes dated, attributable evidence to recommend an angle. The agent saves each result as it arrives, so a rep can open the source, challenge a claim or work from a partial account.

Enrichment is optional. Missing phone numbers and unverified reporting lines stay visible as gaps. A separate drafting step uses the account evidence and Cognition’s maintained product knowledge. Feedback stays attached to draft versions so a rep can see which edits carried forward.

For rollout, start with a small named-account list. Ask reps to check the proposed contact and the strongest source before using a draft. Review which findings change their approach, which drafts they edit or discard, and how much time it takes to get to a usable message before widening access.

## Repository guide

| Start here | What to inspect |
| --- | --- |
| [Research agent](apps/agent/README.md) | Eve specialists, API routes, provider settings and the Slack account card |
| [Account pages](apps/web/app) | Entry form at `/` and saved research at `/accounts/<domain>`, including People, Org chart, Agentic tools, Signals and Activity |
| [Account research](docs/account-research.md) | Evidence checks, reporting lines, buying roles, drafting and feedback |
| [Cognition knowledge](apps/agent/agent/skills) | Product positioning, customer proof and the source register. A [daily check](apps/agent/agent/schedules/cognition-knowledge.md) publishes sourced changes. |
| [Competitive landscape](docs/competitive-landscape.md) | Account evidence examples, [vendor battlecards](apps/agent/knowledge/competition/competitive-landscape.md), [product comparisons](apps/agent/knowledge/competition/competitive-landscape-by-product.md) and the [competitor roster](apps/agent/knowledge/competition/competitor-roster.md). |
| [Slack ingress](apps/slack-ingress/README.md) | Signed events and card actions forwarded to the same research service |
| [Review deployment](https://cognition-gtm-review.vercel.app) | Account pages for reviewers with the deployment password. The local walkthrough is available without it. The [service configuration](vercel.ts) routes `/eve/v1/*` to the agent. |

Run the checks from the repository root:

```zsh
npm run typecheck
npm test
```

The tests exercise the agent, page models and Slack ingress with provider stand-ins. For examples, follow the [signal tests](apps/agent/test/signals.test.mjs) from source passage to finding and the [outreach tests](apps/agent/test/outreach.test.mjs) from a saved finding through an email, LinkedIn note and feedback.
