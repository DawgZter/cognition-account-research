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

A local dev server accepts calls from the machine itself. A deployed server accepts only the project's own server code, proved by its Vercel OIDC token, so on the review deployment the agent is reached through the account pages and not with curl. The pages call the research route only. They neither request nor show drafts. Slack reaches the agent on its own route, which takes only requests that carry Slack's signature. All of these ship as one production release: the pages, the research route and the Slack route are one deployment of one project.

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

On the review deployment the schedule is registered with Vercel.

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
| `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` | The Slack app. The secret verifies what arrives on the Slack route, and is what the [Slack ingress](../slack-ingress/README.md) signs with as `SLACK_UPSTREAM_SIGNING_SECRET`. The token posts the account card and, outside a request, keeps it current. On the review project both are set for Production: the ingress forwards to the production release. |
| `SLACK_ALLOWED_CHANNELS` | The Slack conversations the app answers in: conversation ids (`C…`, `G…`, `D…`), never channel names, separated by commas or spaces. `*` is every conversation. Unset, a local server answers everywhere and a deployed server answers nowhere, and says nothing in Slack about it. Set for Production on the review project. |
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
| `npm run slack:socket` | The Socket Mode relay, and `--replay` for a missed mention. Slack now arrives through the [Slack ingress](../slack-ingress/README.md). See [the relay](#the-socket-mode-relay). |

## Slack

A rep mentions the app with a company domain. The thread under that message becomes the account's, and one card in it shows the account from then on. The [product spec](../../docs/account-research.md#the-account-in-slack) has the rules. In short:

1. **Name the account.** `@app ramp.com` posts the card in the thread. For a domain nobody has researched it offers to research it. For a saved account it shows what the record holds to act on. No model runs and nothing is looked up.
2. **Confirm.** Research, or Refresh on a saved account, starts the run the account page's own button starts: `startResearch` in `lib/research-start.ts` admits it for both, and the request goes to the account's own session through the research channel. A second click joins the run at work.
3. **Watch one message.** The card is rewritten in place from the saved record. While the run is open it shows the run's parts as a progress block, and the first finding appears as soon as it is saved. It links to `/accounts/<domain>` throughout. A durable follower does this (`lib/slack-follow.ts`), so it outlives the request that started it, and it stops when the run has closed.
4. **Ask in the thread.** A later message in the thread goes to the account agent with the account named, with a mention of the app or without one. It answers from the saved record (`review_account`) and can draft through `outreach`: the drafts are its reply in the thread, and nothing is sent to anyone outside it. For what the record does not hold it may make one fast public search, and says which part of its answer is which. It cannot start research: that is the card's button.

**Messages without a mention.** The app hears what people write in the channel without tagging it, in the channel itself and in any thread, the way the Adapt GTM agent does (`lib/slack-ambient.ts`). Who a message is for is the agent's own call:

| Message | What happens |
| --- | --- |
| An app wrote it, or it mentions a colleague, a group or everyone | No turn. `overheard` decides this without a model. A message that mentions the app arrives as a mention as well and is answered once, as the mention. An edit is never heard. |
| Anything else a person wrote | A quiet turn: `status: "deferred"`, so the thread shows no status, with authored guidance to decide who the message is for before calling any tool. |
| Not for the agent, or unclear | The agent calls `no_reply`. Nothing appears in the thread. |
| Clearly for the agent, in an account's thread | Answered as a mention there is. |
| Clearly asks for a company by its domain, in a thread with no account | The agent calls `open_account_card`. The card a mention opens is posted under the message, the thread is bound to the account, and the turn ends with the card as its whole answer. The tool researches nothing: Research on the card still starts the run. |
| Clearly for the agent, with no domain | A sentence or two. It asks for the domain and never guesses one. |

Every such message costs one model call, also the ones that end in `no_reply`, and each message in the channel itself gets a session of its own. A server with no model hears none of them. As in Adapt's agent, each turn in a thread carries the thread's replies since the agent last answered (`threadContext: { since: 'last-agent-reply' }`), so the agent reads a message beside the talk between people that came before it, including messages that got no turn. That needs the conversation's history scope, which the pilot's app has. If Slack cannot be read, the history is empty or stale and the turn still runs on the saved record and its own session. One thing differs from Adapt's agent: this one has no approval that waits on a person, so it needs no second check before a message joins a waiting turn.

**The search in a thread.** The account agent searches the web with one tool of its own, `public_search` (`lib/public-search.ts`), and Eve's hosted `web_search` is off for it (`agent/tools/web_search.ts`). The hosted tool runs inside the model call, so a use of it left no call to audit, a call that named no mode ran as Parallel's `basic`, and an answer could say it had checked with nothing behind it.

| | |
| --- | --- |
| What runs | Parallel's `turbo` search through AI Gateway, with the project's own identity. The Gateway runs a search only inside a model call, and Deepline has no Parallel tool, so the tool makes one small step with the agent's own model, at its own reasoning and service tier: one tool, `gateway.tools.parallelSearch({ mode: 'turbo' })`, and a tool choice that forces it. |
| What is used | The tool's own output. A result's `url` is kept only when it is an http or https address, and no address is built or taken from text. Nothing the step's model writes is used. |
| When it counts as a search | Only when the step holds a call to that tool and that call's own result carries Parallel's `search_id`, a list of results and no error. A step with no call, a call with no result of its own, a result that carries an error whatever else it holds, a failed request and a model not reached through AI Gateway all answer `searched: false` with the reason. |
| The receipt | `public-search {"backend":"parallel","mode":"turbo","ok":true,"results":3}`: one log line for each use, and the same four fields in the tool's result. Never the question, a query, an address or an excerpt. `mode` is what the call asked for. |
| What the agent may say | That it searched, only after `searched: true` in that turn, and then only links that are a result's `url`. This part is the agent's instruction and the tool's own note, not a check on what it writes: nothing reads the reply. A reply that claims a search can be held against the session's tool calls and the log. |

A search saves nothing to the account. The signals specialist and its scouts keep Eve's `web_search` as before, and publish only what `read_source` has read. `ai`, which the tool imports, is a dependency of this app at the version Eve's peer dependency already locked.

The card is drawn from the account record and from nothing else (`lib/slack-report.ts`), and it holds only what a rep acts on:

| Part | What it shows |
| --- | --- |
| Header | The company's name, or the domain until the company is resolved. |
| Progress | Only while a run is open: company, buying group, public signals and first contact, each read from the record. |
| Signal | The strongest finding: its title, its summary, and one link to its first source with the publisher and the source's date. |
| Contact | The one person to start with, their title, what to raise with them, and the reason to write now while it stands. Before the record names anyone, one line of the buying group stands in its place. |
| Buttons | Open account, and Refresh once the run has closed. Slack asks before a refresh is sent, and says when the account was last researched. A company that was never identified gets Research again instead, with no second question. |

It carries no grey context lines. The company's facts, the rest of the buying group, the other findings, the tools, the counts and the run's times stay on the account page, and so does every contact detail. A run that failed, was stopped or found nothing says so in the card's body. A domain with no record shows that it has none.

A run still marked open that has saved nothing for twenty minutes has stopped, and the card reads it as the account page does: “Research stopped responding” in place of the progress, and the button back. It is the same number as the page's (`STALLED_MS`), and longer than the fifteen minutes after which `startResearch` lets a new request replace the run, so that button always starts one. The follower draws this at its next look while it still holds the card. A card whose follower has ended keeps what it last showed, and a new mention of the domain draws the account as it stands.

| File | Responsibility |
| --- | --- |
| `agent/channels/slack.ts` | Which messages open a card, which go to the agent, and what a click does |
| `lib/slack-account.ts` | The thread's record, and the three operations on a card: open, confirm, sync |
| `lib/slack-ambient.ts` | Messages that mention nobody: which are heard, what the agent is told, and the card its tool opens |
| `agent/tools/open_account_card.ts`, `agent/tools/no_reply.ts` | The two tools that path adds: the card for a request made without a mention, and the end of a turn with no reply |
| `lib/slack-report.ts` | The card's Block Kit, from an account record |
| `lib/slack-follow.ts`, `lib/slack-follow-start.ts` | The durable follower and the one place it is started |
| `lib/slack-api.ts` | Slack's Web API with the bot token, for the follower |
| `lib/research-start.ts` | Admission, the daily limit and the request, shared with the research route |
| `test/slack-account.test.mjs` | The card and its operations against a recorded Slack, with retries, refusals and a deleted card |
| `test/slack.test.mjs` | Signed events and clicks through `eve dev` against a stand-in Slack API on loopback |

The Slack app (Account Research Agent) needs the bot scopes `app_mentions:read` and `chat:write`, the `app_mention` event, and Interactivity switched on. Direct messages work the same way and need `message.im` and `im:history`. The app must be a member of the channel it is mentioned in.

A message that mentions nobody reaches the app only when it is subscribed to the channel's messages: the bot event `message.channels` with the scope `channels:history` for a public channel, and `message.groups` with `groups:history` for a private one. The pilot's app has them, and the ingress logs `forwarded message C… <ts> → 200` for each such message. Without them Slack sends nothing, and no log anywhere shows it. A new scope takes effect once the app is reinstalled in the workspace.

Slack reaches `/eve/v1/slack` through the [Slack ingress](../slack-ingress/README.md), a small Vercel project of its own. The review project is password-protected, so Slack cannot call this route itself. The app's Request URLs, for both Event Subscriptions and Interactivity, are the ingress. It verifies Slack's signature and forwards the same bytes here, signed with this project's `SLACK_SIGNING_SECRET`, with no machine of ours running. The Socket Mode relay below is the earlier way in. It works only while Socket Mode is switched on for the app, and is kept for replaying a missed mention.

The ingress forwards to one address, `https://cognition-gtm-review.vercel.app/eve/v1/slack`, which is the production release whichever deployment that is. So this route ships with every production release, and nothing is repointed when one ships:

| Across a release | What happens |
| --- | --- |
| The next mention or click | Reaches the new release. Thread records and accounts are in the shared store, so a card posted before the release is still the thread's card. |
| A run at work | Stays in the deployment that started it, and so does the follower of its card. A click on that card joins the run: `startResearch` admits one run for an account, whichever deployment asks. |
| The next run for an account | Starts in a session of the new release. The session's address carries the deployment (`sessionAddress` in `lib/domain.ts`), for a run started here exactly as for one started from the page. A turn that ends late in the older deployment cannot close it: a turn settles only the run it was sent (`settleRun`). |
| A question in a thread | Goes to the thread's own Slack session, which Eve moves to the deployment that takes the message once the session is idle. |
| Settings | Read from the review project's Production environment by the release that is deployed after they are set. |

[The ingress README](../slack-ingress/README.md#the-target-is-production) has the operating steps.

`SLACK_ALLOWED_CHANNELS` decides where the app answers at all. A mention, a direct message, an edit and a click are all held to it, and outside the conversations it names the app does nothing and says nothing. Production is closed while it is unset: a click starts paid research, so a deployed server takes one only where it has been told to. The private pilot sets it to `C0B7C6ZP19A`, the one channel the pilot runs in. A direct message is answered only when its own `D…` conversation id is on the list.

The token and secret are the two settings above: the app is installed in one workspace, and an install through Vercel Connect would change how `lib/slack-api.ts` finds its token.

The loopback test verifies payloads and routing: a signed mention, the confirmation, and that the run it starts is in the session the account page's research uses. It cannot show how Slack draws the card. On 9 December 2026 the review workspace accepted the progress block, and the card was checked there against a saved account. A workspace that refuses that block gets the card once more with progress as text, which then stays that way for the thread.

Not built yet: starting from a company name instead of a domain, and draft buttons on the card. Until a model is configured (`RESEARCH_MODEL`), a question in a thread is answered with a pointer to the account page.

### The Socket Mode relay

The [Slack ingress](../slack-ingress/README.md) replaces this relay for delivery. With Socket Mode switched off in the app's manifest the relay receives nothing. Its `--check` and `--replay` still work, because they open no socket: they post to the route directly, signed with the deployment's own secret.

`npm run slack:socket` (`scripts/slack-socket.mjs`, rules in `lib/slack-relay.mjs`) opens the app's Socket Mode connection and posts what arrives to the agent's Slack route, as the request Slack itself would have sent, signed with the app's signing secret. It is a relay and nothing else. It reads no account, starts no research and holds no state, and the server it forwards to still decides everything a rep sees. It uses Node's own WebSocket and adds no package.

| Setting | For |
| --- | --- |
| `SLACK_APP_TOKEN` | The app-level token (`xapp-…`, `connections:write`). Only the relay holds it. |
| `SLACK_SIGNING_SECRET` | The app's signing secret. It must be the one the agent verifies with. |
| `SLACK_RELAY_TARGET` | The one address it posts to. For `--check` and `--replay` against the release Slack reaches, that is `https://cognition-gtm-review.vercel.app/eve/v1/slack`, the address the ingress forwards to. `http://127.0.0.1:<port>/eve/v1/slack` is for QA. Any other scheme, path, query or sign-in is refused, and a redirect is an error. |
| `SLACK_ALLOWED_CHANNELS` | The conversation ids it forwards from. Required here, as ids: the relay takes no `*`. The pilot is `C0B7C6ZP19A`. |
| `SLACK_TEAM_ID`, `SLACK_APP_ID` | Optional pins. Set, anything from another workspace or app is dropped. |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Optional, for a deployment behind Vercel's protection. Sent as `x-vercel-protection-bypass`, to an https target only. |
| `SLACK_BOT_TOKEN` | Only to replay a missed mention. |

Every setting comes from the environment, and none is printed: a log line holds a time, the kind of thing forwarded, the conversation id, the message ts and the status. The agent it forwards to needs its own `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` and `SLACK_ALLOWED_CHANNELS`.

```zsh
cd apps/agent
npm run slack:socket -- --check    # reads the settings and proves the route takes this signature
npm run slack:socket               # connects, and forwards until stopped
```

It forwards mentions and messages that people wrote, and button clicks, from the allowed conversations. The agent's own card and its updates come back from Slack as messages and are never sent round again. Before it connects it sends the route Slack's own `url_verification` handshake, so a wrong address, a wrong signing secret or a protection page stops it there instead of losing a mention later. It tells Slack at once that an envelope arrived and then delivers it. A delivery that did not get through (a failed connection, or a 5xx or 429 answer) is tried three times. A refusal (4xx) and a timeout are not retried, and the log says `NOT DELIVERED` with the command to replay it. It opens a fresh connection every twenty minutes and whenever Slack asks, and reconnects with a growing wait after a close.

Run it supervised, on one machine. Nothing restarts it, and a second copy on another machine would share the app's events with the first.

**Replaying a missed mention.** A mention sent while no relay was connected is not delivered later. It can be put through the route as itself:

```zsh
npm run slack:socket -- --replay --channel C0B7C6ZP19A --ts 1765250000.000100
npm run slack:socket -- --replay --channel C0B7C6ZP19A --ts 1765250009.000100 --thread-ts 1765250000.000100
```

The relay reads that message from Slack with the bot token (`conversations.history`, which needs the conversation's history scope: `channels:history`, or `groups:history` for a private channel), checks that a person wrote it and that it mentions the app, and sends the `app_mention` event Slack would have sent, with the message's own timestamp. The card lands in that message's thread. A mention that already opened a card is recognised by its timestamp and posts nothing twice. A question in a thread that was already answered would be answered again, so replay only what got no reply. Where the app cannot read history, give the message as it was written with `--user U…` and `--text '<@U…> remote.com'`. A click is not replayed: press the button again.

The request, for a script of your own. An event is posted as JSON, and a click as a form with one field, `payload`, holding the JSON. Both carry `x-slack-request-timestamp` (now, in seconds) and `x-slack-signature`, which is `v0=` and the hex HMAC-SHA256, keyed with the signing secret, of `v0:<timestamp>:<body>`.

```json
{
  "type": "event_callback",
  "team_id": "T…",
  "api_app_id": "A…",
  "event_id": "EvREPLAY1765250000000100",
  "event_time": 1765250000,
  "authorizations": [{ "team_id": "T…", "user_id": "U…the app’s user", "is_bot": true }],
  "event": { "type": "app_mention", "user": "U…the rep", "channel": "C0B7C6ZP19A", "text": "<@U…the app’s user> remote.com", "ts": "1765250000.000100", "event_ts": "1765250000.000100" }
}
```

`test/slack-relay.test.mjs` holds the target, the scope, the signature, the retries and the rebuilt mention. It opens no socket. The connection itself has only been reasoned through, so check it against the app once before relying on it.

### The earlier rehearsal

`lib/cards.mjs`, `lib/fixture-model.mjs` and `preview/` are what is left of the first Slack rehearsal, with its fictional Arcwell and Meridian packets. Its `research_sample` tool has been removed, so the agent has no tool that returns a sample, and the Slack channel reads none of what remains. `npm run preview` still writes the offline browser rehearsal, and the model stand-in in `lib/model.ts` still falls back to `lib/fixture-model.mjs` for a message that is not a research request. With the tool gone that fallback can only reply in text.

[Eve Slack setup](https://github.com/vercel/eve/blob/main/docs/channels/slack/index.mdx) · [Eve Slack reference](https://github.com/vercel/eve/blob/main/docs/channels/slack/reference.mdx)
