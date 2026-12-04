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
| `POST /eve/v1/slack` | Slack's events and button clicks, signed by Slack. See [Slack](#slack). |

A local dev server accepts calls from the machine itself. A deployed server accepts only the project's own server code, proved by its Vercel OIDC token, so on the review deployment the agent is reached through the account pages and not with curl. The pages call the research route only. They neither request nor show drafts. Slack reaches the agent on its own route, which takes only requests that carry Slack's signature.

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
| `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` | The Slack app. The secret verifies what Slack sends. The token posts the account card and, outside a request, keeps it current. |
| `SLACK_ALLOWED_CHANNELS` | The Slack conversations the app answers in: conversation ids (`C…`, `G…`, `D…`), never channel names, separated by commas or spaces. `*` is every conversation. Unset, a local server answers everywhere and a deployed server answers nowhere. |
| `ACCOUNT_PAGE_ORIGIN` | Where the account pages are served, for the link on every Slack card. Default `https://cognition-gtm-review.vercel.app`. |

## Scripts

Run these in `apps/agent`.

| Command | Does |
| --- | --- |
| `npm test` | Checks the embedded plays, then runs the tests against stand-ins. Two test files start `eve dev` on loopback. |
| `npm run typecheck`, `npm run build` | `tsc --noEmit` and `eve build`. |
| `npm run plays` | Rewrites `lib/play-sources.ts` after a play in `plays/` changes. `npm test` fails when it is out of date. |
| `npm run org-tree` | Adds a reporting tree to one saved account. See the [product spec](../../docs/account-research.md#reporting-lines). |
| `npm run seed:hosted` | Copies local accounts to the hosted store. It only reports what it would copy unless given `--write`. |

## Slack

A rep mentions the app with a company domain. The thread under that message becomes the account's, and one card in it shows the account from then on. The [product spec](../../docs/account-research.md#the-account-in-slack) has the rules. In short:

1. **Name the account.** `@app ramp.com` posts the card in the thread. For a domain nobody has researched it offers to research it. For a saved account it shows what the record holds to act on. No model runs and nothing is looked up.
2. **Confirm.** Research, or Refresh on a saved account, starts the run the account page's own button starts: `startResearch` in `lib/research-start.ts` admits it for both, and the request goes to the account's own session through the research channel. A second click joins the run at work.
3. **Watch one message.** The card is rewritten in place from the saved record. While the run is open it shows the run's parts as a progress block, and the first finding appears as soon as it is saved. It links to `/accounts/<domain>` throughout. A durable follower does this (`lib/slack-follow.ts`), so it outlives the request that started it, and it stops when the run has closed.
4. **Ask in the thread.** A later mention in the thread goes to the account agent with the account named. It answers from the saved record (`review_account`) and can draft through `outreach`. It cannot start research: that is the card's button.

The card is drawn from the account record and from nothing else (`lib/slack-report.ts`), and it holds only what a rep acts on:

| Part | What it shows |
| --- | --- |
| Header | The company's name, or the domain until the company is resolved. |
| Progress | Only while a run is open: company, buying group, public signals and first contact, each read from the record. |
| Signal | The strongest finding: its title, its summary, and one link to its first source with the publisher and the source's date. |
| Contact | The one person to start with, their title, what to raise with them, and the reason to write now while it stands. Before the record names anyone, one line of the buying group stands in its place. |
| Buttons | Open account, and Refresh once the run has closed. Slack asks before a refresh is sent, and says when the account was last researched. A company that was never identified gets Research again instead, with no second question. |

It carries no grey context lines. The company's facts, the rest of the buying group, the other findings, the tools, the counts and the run's times stay on the account page, and so does every contact detail. A run that failed, was stopped or found nothing says so in the card's body. A domain with no record shows that it has none.

| File | Responsibility |
| --- | --- |
| `agent/channels/slack.ts` | Which messages open a card, which go to the agent, and what a click does |
| `lib/slack-account.ts` | The thread's record, and the three operations on a card: open, confirm, sync |
| `lib/slack-report.ts` | The card's Block Kit, from an account record |
| `lib/slack-follow.ts`, `lib/slack-follow-start.ts` | The durable follower and the one place it is started |
| `lib/slack-api.ts` | Slack's Web API with the bot token, for the follower |
| `lib/research-start.ts` | Admission, the daily limit and the request, shared with the research route |
| `test/slack-account.test.mjs` | The card and its operations against a recorded Slack, with retries, refusals and a deleted card |
| `test/slack.test.mjs` | Signed events and clicks through `eve dev` against a stand-in Slack API on loopback |

The Slack app needs the bot scopes `app_mentions:read` and `chat:write`, the `app_mention` event, and `/eve/v1/slack` as the Request URL for both Event Subscriptions and Interactivity. Direct messages work the same way and need `message.im` and `im:history`. The app must be a member of the channel it is mentioned in.

`SLACK_ALLOWED_CHANNELS` decides where the app answers at all. A mention, a direct message, an edit and a click are all held to it, and outside the conversations it names the app does nothing and says nothing. Production is closed while it is unset: a click starts paid research, so a deployed server takes one only where it has been told to. The private pilot sets it to `C0B7C6ZP19A`, the one channel the pilot runs in. A direct message is answered only when its own `D…` conversation id is on the list.

The token and secret are the two settings above: the app is installed in one workspace, and an install through Vercel Connect would change how `lib/slack-api.ts` finds its token.

The loopback test verifies payloads and routing: a signed mention, the confirmation, and that the run it starts is in the session the account page's research uses. It cannot show how Slack draws the card. On 9 December 2026 the review workspace accepted the progress block, and the card was checked there against a saved account. A workspace that refuses that block gets the card once more with progress as text, which then stays that way for the thread.

Not built yet: starting from a company name instead of a domain, answering a thread reply that does not mention the app, and draft buttons on the card. Until a model is configured (`RESEARCH_MODEL`), a question in a thread is answered with a pointer to the account page.

### The earlier rehearsal

`lib/cards.mjs`, `lib/fixture-model.mjs` and `preview/` are what is left of the first Slack rehearsal, with its fictional Arcwell and Meridian packets. Its `research_sample` tool has been removed, so the agent has no tool that returns a sample, and the Slack channel reads none of what remains. `npm run preview` still writes the offline browser rehearsal, and the model stand-in in `lib/model.ts` still falls back to `lib/fixture-model.mjs` for a message that is not a research request. With the tool gone that fallback can only reply in text.

[Eve Slack setup](https://github.com/vercel/eve/blob/main/docs/channels/slack/index.mdx) · [Eve Slack reference](https://github.com/vercel/eve/blob/main/docs/channels/slack/reference.mdx)
