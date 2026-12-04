# Research agent

The Eve agent behind the account pages. It researches one company account per durable session and saves what it verifies to the account store the pages read. Setup and the credential-free local run are in the [root README](../../README.md#run-it-locally).

## How it works

The account agent decides every lookup ([agent/instructions.md](agent/instructions.md)). The research channel starts a turn and records how it ends, and does nothing else: no lookup runs as a side effect, and a step the agent did not ask for is saved as not looked up.

| Agent | Code | What it does |
| --- | --- | --- |
| Account agent | `agent/tools/` | Resolves the company, delegates to the specialists, reads the saved record back, and records one recommended contact. It can also ask for contact details, the reporting tree and org chart photos itself. |
| `buying_group` | `agent/subagents/buying_group/` | Finds and publishes who to approach, with evidence, and chooses its own enrichment. |
| `signals`, with `scout` | `agent/subagents/signals/` | Reads public sources and publishes only findings it can quote from a source it read. Scouts search in parallel and publish nothing. |
| `outreach` | `agent/subagents/outreach/` | Drafts one email and one LinkedIn note, only when a rep asks. It saves them for review and has no tool that sends. |
| `knowledge` | `agent/subagents/knowledge/` | Checks Cognition's own pages for product, positioning and customer story changes, and publishes dated updates with the passage quoted. |

`buying_group` and `signals` run at the same time. The research tools work only inside a run that `POST /eve/v1/research` opened. With no model configured the agent runs `scripted_account_pass` instead: a fixed sequence with no model call and no judgment. A deployed server refuses to research in that mode.

## Entry points

| Route | Use |
| --- | --- |
| `GET /eve/v1/health` | Liveness. |
| `GET /eve/v1/research` | What this server will run: whether it is ready and why not, the mode and model, the store, providers and limits. Names and numbers, never a credential. |
| `POST /eve/v1/research` | `{"domain": "example.com"}` starts or refreshes research. 202 when a run starts, 200 when it joins one already open. `"outreach": true` asks for drafts after the research. |
| `GET /eve/v1/outreach?domain=…` | The drafts and feedback saved for an account. |
| `POST /eve/v1/outreach` | `{"domain", "person"?, "note"?, "feedback"?}` drafts for an account that is already researched. Needs a model. Starts no research run. |
| `POST /eve/v1/slack` | The legacy Slack demo, below. |

A local dev server accepts calls from the machine itself. A deployed server accepts only the project's own server code, proved by its Vercel OIDC token, so on the review deployment the agent is reached through the account pages and not with curl. The pages call the research route only. They neither request nor show drafts.

With `npm run dev` running at the repository root:

```zsh
curl -s http://127.0.0.1:4317/eve/v1/research
curl -s -X POST http://127.0.0.1:4317/eve/v1/research \
  -H 'content-type: application/json' -d '{"domain":"example.com"}'
curl -s 'http://127.0.0.1:4317/eve/v1/outreach?domain=example.com'
```

Records are saved under `work/accounts` unless `ACCOUNT_STORE_DIR` says otherwise: `<domain>.json` for an account and `outreach/<domain>.json` for its drafts. `npm run dev` reuses an agent dev server that is already running, with that server's own settings.

## Daily knowledge check

[agent/schedules/cognition-knowledge.md](agent/schedules/cognition-knowledge.md) asks for the check every day at 07:00 Australia/Sydney. The account agent hands it to `knowledge`, which compares a fixed list of pages on cognition.com, cognition.ai and devin.ai with their last reading. An update is published only with a passage the server read on the page it cites. A failed or incomplete check is recorded under that name, never as a day without change.

The committed `cognition-*` skills in `agent/skills/` are the baseline. Updates sit beside them and reach the other agents through `cognition_knowledge`.

On the review deployment the schedule is registered with Vercel. On 9 December 2026 its first scheduled run had not yet executed.

## Settings

Names only. `GET /eve/v1/research` reports which are in effect.

| Setting | Effect |
| --- | --- |
| `RESEARCH_MODEL` | `scripted`, `anthropic[:id]`, `openai[:id]`, `chatgpt[:id]` or an AI Gateway model id. Unset, the first of `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and AI Gateway decides, and none of them means the scripted pass. |
| `DEEPLINE_BIN` | The binary run as the Deepline CLI, such as `test/fixtures/deepline-stub.mjs`. Unset, a local server uses the installed `deepline` and its sign-in. |
| `DEEPLINE_API_KEY`, `COMPANY_PROFILE_PLAY`, `COMPANY_PEOPLE_PLAY`, `COMPANY_PHOTOS_PLAY`, `PROFILE_PHOTO_PLAY` | Deployed servers only. They run saved Deepline plays by name and never upload play code. |
| `ACCOUNT_STORE_DIR` | The local store. Default `work/accounts`. |
| `BLOB_READ_WRITE_TOKEN`, `ACCOUNT_STORE_PREFIX` | The private Vercel Blob store a deployed agent writes and the pages read. |
| `ORG_CHART_SOURCE`, `ZOOMINFO_ORG_CHART=off` | Where the people of a company are read from: `zoominfo` (local sign-in only), `deepline` or `off`. |
| `THE_ORG_API_KEY`, `XAI_API_KEY`, `GITHUB_TOKEN`, `PROSE_API_KEY` | Optional: reporting lines, X search, a higher GitHub request limit, and a wording polish for drafts. Research runs without them. |
| `RESEARCH_MAX_RUNS_PER_DAY` | Runs this server starts in 24 hours across all accounts. Default 25, and 0 turns research off. |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Lets the pages reach the agent on a deployment behind Deployment Protection. |

## Scripts

Run these in `apps/agent`.

| Command | Does |
| --- | --- |
| `npm test` | Checks the embedded plays, then runs the tests against stand-ins. Two test files start `eve dev` on loopback. |
| `npm run typecheck`, `npm run build` | `tsc --noEmit` and `eve build`. |
| `npm run plays` | Rewrites `lib/play-sources.ts` after a play in `plays/` changes. `npm test` fails when it is out of date. |
| `npm run org-tree` | Adds a reporting tree to one saved account. See the [product spec](../../docs/account-research.md#reporting-lines). |
| `npm run seed:hosted` | Copies local accounts to the hosted store. It only reports what it would copy unless given `--write`. |

## Legacy Slack demo

The Slack channel is the earlier UX rehearsal, kept apart from account research. It answers “Research Arcwell” and “Research Meridian” with fictional packets from `lib/cards.mjs` through the `research_sample` tool: a progress card, a brief, and private evidence and draft views. Every excerpt, person and draft in it is a fixture.

It opens no research run, and its cards and buttons render only those fixtures. A Slack thread does not fill an account page.

```zsh
npm run preview    # writes slack-preview.html, a browser rehearsal of the same cards
```

| File | Responsibility |
| --- | --- |
| `agent/channels/slack.ts` | Thread routing, suggested prompts, progress rendering, button responses |
| `agent/tools/research_sample.ts` | Sample stages and tool activity labels |
| `lib/cards.mjs` | Sample packets, draft variants and Block Kit layouts |
| `lib/fixture-model.mjs` | Deterministic replies when no model is configured |
| `preview/` | The standalone browser rehearsal |
| `test/slack.test.mjs` | Card navigation, and signed events against a mock Slack API on loopback |

The loopback test verifies payloads and routing only. A workspace test needs a dedicated Slack app in a test workspace, its signing secret and bot token on the Eve host, and a reachable HTTPS endpoint. Use `/eve/v1/slack` for both Event Subscriptions and Interactivity, enable Agents & AI Apps, subscribe to `assistant_thread_started`, `message.im` and `app_mention`, and include `assistant:write`.

[Eve Slack setup](https://github.com/vercel/eve/blob/main/docs/channels/slack/index.mdx) · [Eve rendering reference](https://github.com/vercel/eve/blob/main/docs/channels/slack/reference.mdx) · [Slack assistant features](https://docs.slack.dev/tools/bolt-js/concepts/adding-agent-features/) · [Chat SDK structured streaming](https://github.com/vercel/chat/blob/main/apps/docs/content/docs/streaming.mdx)
