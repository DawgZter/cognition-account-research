# Research agent

The Eve agent behind the account pages. It researches one company account per durable session and saves what it verifies to the account store the pages read. Setup and the credential-free local run are in the [root README](../../README.md#run-it-locally).

## How it works

The account agent decides every lookup ([agent/instructions.md](agent/instructions.md)). The research channel starts a turn and records how it ends, and does nothing else: no lookup runs as a side effect, and a step the agent did not ask for is saved as not looked up.

| Agent | Code | What it does |
| --- | --- | --- |
| Account agent | `agent/tools/` | Resolves the company, delegates to the specialists, reads the saved record back, and records one recommended contact with the finding that leads. That record is the account’s one decision on both, and the page, the Slack card and the drafting brief read it. It can also ask for contact details, the reporting tree and org chart photos itself. |
| `buying_group` | `agent/subagents/buying_group/` | Finds and publishes who to approach, with evidence, and chooses its own enrichment. |
| `signals`, with `scout` | `agent/subagents/signals/` | Reads public sources and publishes only findings it can quote from a source it read, and only those that change who a rep should contact, what to bring up or when. On a refresh it puts the findings the account holds to the same test and retires the rest, which are kept with the reason. Scouts search in parallel and publish nothing. |
| `outreach` | `agent/subagents/outreach/` | Gets one email and one LinkedIn text written, only when a rep asks. Prose writes every version, from a brief the server makes out of the saved records, and the specialist checks what Prose wrote against the sources before a rep is shown anything. No model writes a draft for Prose to reword. It has no tool that sends. A rep sends a saved draft themselves, from a private review in Slack, and only one that has come through that check. |
| `knowledge` | `agent/subagents/knowledge/` | Checks Cognition's own pages for product, positioning and customer story changes, and publishes dated updates with the passage quoted. |

`buying_group` and `signals` run at the same time. The research tools work only inside a run that `POST /eve/v1/research` opened. With no model configured the agent runs `scripted_account_pass` instead: a fixed sequence with no model call and no judgment. A deployed server refuses to research in that mode.

## Entry points

| Route | Use |
| --- | --- |
| `GET /eve/v1/health` | Liveness. |
| `GET /eve/v1/research` | What this server will run: whether it is ready and why not, the mode and model, the store, providers and limits. Names and numbers, never a credential. |
| `GET /eve/v1/research?domain=…` | The readback for one saved account: which finding leads and who is first, the comparison that was recorded, and what each place a rep reads would show today. It reads the record and nothing else. |
| `POST /eve/v1/research` | `{"domain": "example.com"}` starts or refreshes research. 202 when a run starts, 200 when it joins one already open. `"outreach": true` asks for drafts after the research. With `"session"`, a rep's browser session, the rep it names is shown the review of the draft on the account's page when the run has closed. A session that does not stand starts nothing (401). |
| `POST /eve/v1/research` | `{"domain": "example.com", "reevaluate": true}` has the account agent record the recommended outreach again from the saved record, with the others kept beside it. It opens no research run and looks nothing up. Needs a model. See [deciding again for a saved account](../../docs/account-research.md#deciding-again-for-a-saved-account). |
| `GET /eve/v1/outreach?domain=…` | The drafts and feedback saved for an account. |
| `POST /eve/v1/outreach` | `{"domain", "person"?, "note"?, "feedback"?}` drafts for an account that is already researched. Needs a model. Starts no research run. With `"finding"` and `"person"` the draft is written from that one signal and no other. |
| `POST /eve/v1/outreach/rep` | Whose browser this is. `{"step": "redeem", "code"}` takes the code from a rep's link once and answers with a session. `check`, `who` and `end` read a code, read a session and end one. See [research and drafts in one ask](#research-and-drafts-in-one-ask). |
| `POST /eve/v1/outreach/review` | The send review on an account page, for the rep `"session"` names: `status`, `prepare` and `act`. Runs no model. Only `act` can write to a provider, and only what that review showed. |
| `POST /eve/v1/slack` | Slack's events and button clicks, signed by Slack. See [Slack](#slack). |

A local dev server accepts calls from the machine itself. A deployed server accepts only the project's own server code, proved by its Vercel OIDC token, so on the review deployment the agent is reached through the account pages and not with curl. The account overview requests and displays reviewed drafts for the selected recommendation through the outreach route. Slack reaches the agent on its own route, which takes only requests that carry Slack's signature. All of these ship as one production release: the pages, the research route and the Slack route are one deployment of one project.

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

## Competitive reference

What Cognition knows about other vendors is in two layers, and neither is ever evidence about an account.

| Layer | Where | How an agent reads it |
| --- | --- | --- |
| The condensed playbook | `agent/skills/cognition-competition/SKILL.md` | Loaded whole as a skill by the account agent, and mounted for `signals` as search terms (`lib/signal-guides.ts`). |
| The research behind it | `knowledge/competition/`: `competitive-landscape.md`, `competitive-landscape-by-product.md`, `competitor-roster.md` | A part at a time through the `competitive_reference` tool (`lib/competition.ts`). The account agent and `signals` have it. Scouts, drafting, the buying group and the daily check do not. |

The three documents are embedded at build time with `?raw` imports. A build fails when one is missing, empty or has lost its frontmatter `snapshot`. The tool never returns them whole. With no input it returns the contents. Then it takes one of:

| Input | Returns |
| --- | --- |
| `section` | One section's own text with its sources, such as `by-product/9` or `landscape/2/factory-droids`. At most 16,000 characters to a call, with an `offset` for the rest. |
| `query` | The roster rows and the lines that name one tool or vendor, matched as a name. |
| `category`, `threat` | The roster's rows for a category or a threat level, 30 to a call. |

Every answer carries the snapshot date and its age, and says the reference is stale once the snapshot is more than 30 days old. It lists any day the text treats as ahead that has since passed, such as a shutdown date, and the cautions the returned text is marked with: unverified, a vendor's own figure, or the authors' judgement. It reads text held on the server, so a call asks no page and is never a search.

Nothing refreshes these documents: the daily check reads Cognition's own pages only. To move them forward, update each document’s frontmatter `snapshot` to its evidence date and match the skill’s `snapshot` to the product guide. The skill points into the reference by section id, and `test/competition.test.mjs` fails when an id it names no longer exists.

## Settings

Names only. `GET /eve/v1/research` reports which are in effect.

| Setting | Effect |
| --- | --- |
| `RESEARCH_MODEL` | `scripted`, `anthropic[:id]`, `openai[:id]`, `chatgpt[:id]` or an AI Gateway model id. `openai:gpt-6.2-sol` asks OpenAI directly, on `OPENAI_API_KEY`, for the research model at the same reasoning and service tier. Unset, the first of `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and AI Gateway decides, and none of them means the scripted pass. |
| `DEEPLINE_BIN` | The binary run as the Deepline CLI, such as `test/fixtures/deepline-stub.mjs`. Unset, a local server uses the installed `deepline` and its sign-in. |
| `DEEPLINE_API_KEY`, `COMPANY_PROFILE_PLAY`, `COMPANY_PEOPLE_PLAY`, `COMPANY_PHOTOS_PLAY`, `PROFILE_PHOTO_PLAY` | Deployed servers only. They run saved Deepline plays by name and never upload play code. |
| `ACCOUNT_STORE_DIR` | The local store. Default `work/accounts`. |
| `BLOB_READ_WRITE_TOKEN`, `ACCOUNT_STORE_PREFIX` | The private Vercel Blob store a deployed agent writes and the pages read. |
| `ORG_CHART_SOURCE`, `ZOOMINFO_ORG_CHART=off` | Where the people of a company are read from: `zoominfo` (local sign-in only), `deepline` or `off`. |
| `THE_ORG_API_KEY`, `XAI_API_KEY`, `GITHUB_TOKEN` | Optional: reporting lines, X search and a higher GitHub request limit. Research runs without them. |
| `PROSE_API_KEY` | Prose, which writes every draft, before the outreach agent checks it and a rep is shown it. Research runs without it. Drafting does not: without it no draft is written. |
| `RESEARCH_MAX_RUNS_PER_DAY` | Runs this server starts in 24 hours across all accounts. Default 25, and 0 turns research off. |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Lets the pages reach the agent on a deployment behind Deployment Protection. |
| `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` | The Slack app. The secret verifies what arrives on the Slack route, and is what the [Slack ingress](../slack-ingress/README.md) signs with as `SLACK_UPSTREAM_SIGNING_SECRET`. The token posts the account card and, outside a request, keeps it current. On the review project both are set for Production: the ingress forwards to the production release. |
| `SLACK_CHANNEL_MODE` | Set to `CHANNELS` on both hosted services to listen in public and private channels the app has joined. Existing explicit conversation IDs still apply. |
| `SLACK_ALLOWED_CHANNELS` | The Slack conversations the app answers in: conversation ids (`C…`, `G…`, `D…`), never channel names, separated by commas or spaces. The word `CHANNELS` in the list is every channel (`C…` or `G…`) the app has been added to and no direct message: a `D…` conversation is answered only when its own id is listed beside it. The [Slack ingress](../slack-ingress/README.md#settings) needs the same word to forward from those channels. `*` is every conversation. Unset, a local server answers everywhere and a deployed server answers nowhere, and says nothing in Slack about it. Set for Production on the review project. |
| `ACCOUNT_PAGE_ORIGIN` | Where the account pages are served, for the link on every Slack card. Default `https://cognition-gtm-review.vercel.app`. |
| `GMAIL_CONNECTOR` | The Vercel Connect connector each rep signs in to Google through, by its UID (`accounts.google.com/account-research-gmail`). It needs the scopes `gmail.readonly` and `gmail.compose`. Unset, the email review says Gmail is not set up. |
| `GMAIL_SEND_ENABLED` | `true` lets a rep send an email or a reply from their review. Unset, a review can only save the draft to the rep's own Gmail. |
| `UNIPILE_API_KEY` | This server's own UniPile service key, for `https://api.unipile.com/v2`. Unset, LinkedIn is not set up. |
| `LINKEDIN_ACCOUNTS` | Which UniPile account is which rep's LinkedIn: `<Slack user id>=<UniPile account id>`, such as `U0123ABCD=acc_x1y2z3`, separated by commas. A pin may end in `=<public name or name on the profile>`, and then holds only while UniPile says the account is that member's. A rep with no pin has no LinkedIn here. |
| `LINKEDIN_SEND_ENABLED` | `true` lets a rep send an invite or a message from their review. Unset, there is no LinkedIn review at all. |
| `LINKEDIN_MCP_CONNECTOR` | The Vercel Connect connector each rep signs in to the linkedin-automation MCP server through, by its UID. The server is `https://unipile-hosted-auth-callback.vercel.app/api/linkedin-automation-mcp/mcp`, its issuer `https://unipile-hosted-auth-callback.vercel.app` and its scope `linkedin-automation`. Unset, LinkedIn lookups are not set up. |
| `LINKEDIN_MCP_IDENTITY_TOOL` | The server's tool that says which LinkedIn account a sign-in opens: `linkedin_connection_status`. Its `account_id` has to be the rep's pin in `LINKEDIN_ACCOUNTS`. Unset, LinkedIn lookups are not set up. |
| `LINKEDIN_MCP_READ_TOOLS` | The server's tools the agent may call for a rep in their direct message, separated by commas or spaces, such as `linkedin_search_people, linkedin_latest_messages`. A name is callable only while the server lists it and marks it read-only. Unset, none is. |
| `OUTREACH_SENDER_DOMAINS` | Optional. The mailbox domains a rep may send from, separated by commas. Unset, any mailbox the rep signed in to. |
| `OUTREACH_SANDBOX_EMAIL`, `OUTREACH_SANDBOX_LINKEDIN` | Optional, for trying the flow without writing to a prospect. Every email goes to that address, and every LinkedIn note to that profile, whoever the draft is for. The review says so. |

## Scripts

Run these in `apps/agent`.

| Command | Does |
| --- | --- |
| `npm test` | Checks the embedded plays, then runs the tests against stand-ins. Integration tests start `eve dev` on loopback. |
| `npm run typecheck`, `npm run build` | `tsc --noEmit` and `eve build`. |
| `npm run plays` | Rewrites `lib/play-sources.ts` after a play in `plays/` changes. `npm test` fails when it is out of date. |
| `npm run org-tree` | Adds a reporting tree to one saved account. See [reporting lines](../../docs/account-research.md#reporting-lines). |
| `npm run ranking -- <domain>` | Prints which finding leads one saved account and who is first, the recorded comparison, and what each place a rep reads would show. Read-only. See [reading the decision back](../../docs/account-research.md#reading-the-decision-back). |
| `npm run seed:hosted` | Copies local accounts to the hosted store. It only reports what it would copy unless given `--write`. |
| `npm run slack:socket` | The Socket Mode relay, and `--replay` for a missed mention. Hosted events arrive through the [Slack ingress](../slack-ingress/README.md). See [the relay](#the-socket-mode-relay). |

## Slack

A rep mentions the app with a company domain. The thread under that message becomes the account's, and one card in it shows the account from then on.

1. **Name the account.** `@app example.com` posts the card in the thread. For a domain nobody has researched it offers to research it. For a saved account it shows what the record holds to act on. No model runs and nothing is looked up.
2. **Confirm.** Research, or Refresh on a saved account, starts the run the account page's own button starts: `startResearch` in `lib/research-start.ts` admits it for both, and the request goes to the account's own session through the research channel. A second click joins the run at work.
3. **Watch one message.** The card is rewritten in place from the saved record. While the run is open it shows the run's parts as a progress block, and the first finding appears as soon as it is saved. It links to `/accounts/<domain>` throughout. A durable follower does this (`lib/slack-follow.ts`), so it outlives the request that started it, and it stops when the run has closed.
4. **Ask in the thread.** A later message in the thread goes to the account agent with the account named, with a mention of the app or without one. It answers from the saved record (`review_account`) and can draft through `outreach`: the drafts are its reply in the thread, and nothing is sent to anyone outside it. For what the record does not hold it may make one fast public search, and says which part of its answer is which. It cannot start research: that is the card's button. A private review lets the rep save the email in Gmail or send from their own Gmail or LinkedIn account. See [Sending from a thread](#sending-from-a-thread).

**A mention or a direct message with no domain.** In a thread that has no account, a message put to the app that names no domain goes to the account agent (`WITHOUT_DOMAIN` in `agent/channels/slack.ts`). It is how a rep asks about a competing tool or the tools market: the agent answers from the `cognition-competition` skill and `competitive_reference`, with the research's date, and says nothing about any company's tools. It is also how a rep asks for a company whose domain they do not know, which the next paragraph describes. It starts no research. The same check on `SLACK_ALLOWED_CHANNELS` comes first, so outside the allowed conversations nothing is answered, and a direct message is answered only when its own `D…` id is on the list. Each such message costs one model call. A server with no model replies, to the rep alone, with how an account is opened. A message that names more than one domain still gets “One account to a thread”. A vendor's own domain in a question, such as `capy.ai`, is read as an account to open: ask by the tool's name.

**A company named without its domain.** `@app research acme`, the same in a direct message, or the same with no mention. The agent does not ask for the domain. One authored text says what it does on every way in (`FIND_COMPANY` in `lib/slack-ambient.ts`, carried by `WITHOUT_DOMAIN` and `WITHOUT_ACCOUNT` alike):

| Step | What happens |
| --- | --- |
| Search | One `public_search` with the name and whatever the rep said that tells the company apart. |
| Offer | Up to three companies, numbered, each with its name, its domain and one fact from the results that tells it apart. A domain is one the results show, never one from memory. Offering opens no card. |
| Correction | “No, the insurtech one” is a new `public_search` with that detail, and a new offer. |
| Pick | “Yes”, “the first one”, the name or the domain. The agent calls `open_account_card` with the domain it offered, and the card is posted in that same thread. It is the offer a domain opens: Research on the card still starts the run. |
| The search fell short | `searched: false` is said as “could not search just now”, and a search that found nothing fitting as that. Either way the agent asks for the domain and guesses none. |

The rep's pick is a later message in the thread. With a mention it arrives as one, and without one it is heard as a message that mentions nobody, so a plain “yes” needs no tag. Both carry the message's own `ts` to the tool, so the card is on record under the message that picked. A message that gives a domain is handled as before: a mention opens the card with no model, and a message without one gets it from `open_account_card`. Which domain the agent passes is its instruction and the tools' own text, not a check in code: a wrong one costs a card the rep can dismiss, and never a run.

**A draft asked for before the thread has its account.** “Draft an email to someone at modal” asks for the company and then for the draft. The agent used to answer the rep's “yes” with the card and stop, and the rep had to ask for the draft again. The pick now carries the request, once (`CARRIED_DRAFT` in `lib/slack-ambient.ts`, on every way in): the agent calls `open_account_card` with `then: "draft"`, which is a choice of one and holds no text, and the tool decides from the saved record what becomes of it.

| The account | What happens |
| --- | --- |
| Has research to draft from | The card is posted and the same turn goes on: `review_account`, then `outreach`, and the draft is the reply in the thread. It is the turn the rep's own message started, so whatever follows a draft in an account's thread follows this one. |
| Has none yet, and no run is at work | One message, the card: “*domain* has not been researched yet. I can research it and then write the draft you asked for.”, with **Research and draft outreach**, **Research only** and **Not now**. Nothing is posted under it and the turn ends there (`research-first` on the thread's record). The press starts the combined run of [Research and drafts in one ask](#research-and-drafts-in-one-ask), with the rep's own words as the direction for the draft, and the rep who pressed is shown its review. |
| Its first run, started by someone else, is still open | The card has no button to offer. It is posted, and under it one message keeps the request: who asked, that it is written from research, and **Write the draft**. The turn ends there. The request is kept on the thread's record (`pending`). |
| The rep presses **Write the draft** | A signed click (`pressDraft`). Before research has finished it takes nothing and tells that rep so, to them alone. After, it takes the request in one write, redraws its message with no button, and starts the turn that writes the draft with `ctx.send`, which Eve runs as the rep who pressed, in the thread's own session, with the guidance every message in an account's thread carries. |
| The draft was written some other way first | The press takes the request, says a draft has been written since, and starts nothing. |

One press delivered twice finds the request already taken, and the turn's message is sent under the request's own key, so it is written once. Neither the pick nor the press is a request to send: the tool takes no text and shows no review, the button is not one of a review's controls, and sending stays the rep's own press on a review (see [Sending from a thread](#sending-from-a-thread)). A mention that gives the domain itself still opens the card with no model. There the ask is read from the words (`askIn` in `lib/slack-account.ts`): for a company with nothing to draft from it is the same one card with the same button, and the message's own words go with the run. For an account that already has research no model runs to write the draft, so the card is the one it always was and the rep asks for the draft in the thread.

Where the company had to be found first, the rep's words are kept for them in that thread as they are written (`keepAsk`), so “draft a LinkedIn note to their CTO” still reaches the drafting after “the first one”. The tool takes no text: when no words are on record for that rep, the run drafts to the person the research recommends.

In a direct message the app answers in a thread under the rep's message, and that thread is the conversation. A “yes” written there is a pick. A “yes” written as a new message outside it starts a conversation with nothing to pick from, and the agent says so and asks for the name or the domain again.

**Messages without a mention.** The app hears what people write in the channel without tagging it, in the channel itself and in any thread (`lib/slack-ambient.ts`). Who a message is for is the agent's own call:

| Message | What happens |
| --- | --- |
| An app wrote it, or it mentions a colleague, a group or everyone | No turn. `overheard` decides this without a model. A message that mentions the app arrives as a mention as well and is answered once, as the mention. An edit is never heard. |
| Anything else a person wrote | A quiet turn: `status: "deferred"`, so the thread shows no status, with authored guidance to decide who the message is for before calling any tool. |
| Not for the agent, or unclear | The agent calls `no_reply`. Nothing appears in the thread. |
| Clearly for the agent, in an account's thread | Answered as a mention there is. |
| Clearly asks for a company by its domain, in a thread with no account | The agent calls `open_account_card`. The card a mention opens is posted under the message, the thread is bound to the account, and the turn ends with the card as its whole answer. The tool researches nothing: Research on the card still starts the run. |
| Clearly asks for a company by name, or answers which company was meant | The search, the offer and the pick described above. It never guesses a domain. |
| Clearly for the agent, about anything else | A sentence or two. |

Every such message costs one model call, also the ones that end in `no_reply`, and each message in the channel itself gets a session of its own. A server with no model hears none of them. Each turn in a thread carries the thread's replies since the agent last answered (`threadContext: { since: 'last-agent-reply' }`), so the agent reads a message beside the talk between people that came before it, including messages that got no turn. That needs the conversation's history scope, which the pilot's app has. If Slack cannot be read, the history is empty or stale and the turn still runs on the saved record and its own session.

**The search in a thread.** The account agent searches the web with one tool of its own, `public_search` (`lib/public-search.ts`), and Eve's hosted `web_search` is off for it (`agent/tools/web_search.ts`). It has two uses, both in a turn a Slack message started: a question in an account's thread that the saved record cannot answer, and finding which company a rep means when they name one without its domain.

| | |
| --- | --- |
| What runs | Parallel's `turbo` search through AI Gateway, with the project's own identity. The Gateway runs a search only inside a model call, and Deepline has no Parallel tool, so the tool makes one small step with the agent's own model, at its own reasoning and service tier: one tool, `gateway.tools.parallelSearch({ mode: 'turbo' })`, and a tool choice that forces it. |
| On an OpenAI key | The same search. With `RESEARCH_MODEL=openai:gpt-6.2-sol` every other model call goes to OpenAI on the key, and this one step still goes through AI Gateway, asked of the same model under Gateway's id for it (`openai/gpt-6.2-sol`) at the same reasoning and service tier. It needs a server that can reach Gateway: a Vercel deployment, or `AI_GATEWAY_API_KEY`. |
| What is used | The tool's own output. A result's `url` is kept only when it is an http or https address, and no address is built or taken from text. Nothing the step's model writes is used. |
| When it counts as a search | Only when the step holds a call to that tool and that call's own result carries Parallel's `search_id`, a list of results and no error. A step with no call, a call with no result of its own, a result that carries an error whatever else it holds, a failed request and a server with no model Gateway can be asked for all answer `searched: false` with the reason. That last one is an OpenAI key with no way to reach Gateway or with no model named, another provider's key, or no model. |
| The receipt | `public-search {"backend":"parallel","mode":"turbo","ok":true,"results":3}`: one log line for each use, and the same four fields in the tool's result. Never the question, a query, an address or an excerpt. `mode` is what the call asked for. |
| What the agent may say | That it searched, only after `searched: true` in that turn, and then only links that are a result's `url`. This part is the agent's instruction and the tool's own note, not a check on what it writes: nothing reads the reply. A reply that claims a search can be held against the session's tool calls and the log. |

A search saves nothing to the account. The signals specialist and its scouts keep Eve's `web_search` and publish only what `read_source` has read. Eve chooses that search from the model: Parallel for a model reached through AI Gateway, and OpenAI's own web search for a model on an OpenAI key, where `provider: 'parallel'` does not apply. `ai`, which the tool imports, is a dependency of this app at the version Eve's peer dependency already locked.

The card is drawn from the account record and from nothing else (`lib/slack-report.ts`), and it holds only what a rep acts on:

| Part | What it shows |
| --- | --- |
| Header | The company's name, or the domain until the company is resolved. |
| Progress | Only while a run is open: company, buying group, public signals and first contact, each read from the record. |
| Signal | The finding that leads: its title, its summary, and one link to its first source with the publisher and the source's date. It is the finding the recommended outreach was recorded to lead with while that stands, and otherwise the one the signals research named. |
| Contact | The one person to start with, their title, what to raise with them, and the reason to write now while it stands. The signal and the contact come from the one saved recommendation, so the card never leads with one finding and recommends somebody for another. Before the record names anyone, one line of the buying group stands in its place. |
| Buttons | Open account, and Refresh once the run has closed. Slack asks before a refresh is sent, and says when the account was last researched. A company that was never identified gets Research again instead, with no second question. |

It carries no grey context lines. The company's facts, the rest of the buying group, the other findings, the tools, the counts and the run's times stay on the account page, and so does every contact detail. A run that failed, was stopped or found nothing says so in the card's body. A domain with no record shows that it has none.

A run still marked open that has saved nothing for twenty minutes has stopped, and the card reads it as the account page does: “Research stopped responding” in place of the progress, and the button back. It is the same number as the page's (`STALLED_MS`), and longer than the fifteen minutes after which `startResearch` lets a new request replace the run, so that button always starts one. The follower draws this at its next look while it still holds the card. A card whose follower has ended keeps what it last showed, and a new mention of the domain draws the account as it stands.

| File | Responsibility |
| --- | --- |
| `agent/channels/slack.ts` | Which messages open a card, which go to the agent, and what a click does |
| `lib/slack-account.ts` | The thread's record, and the three operations on a card: open, confirm, sync |
| `lib/slack-ambient.ts` | Messages that mention nobody: which are heard, what the agent is told, and the card its tool opens. Also the one text for a company named without its domain, on every way in |
| `agent/tools/open_account_card.ts`, `agent/tools/no_reply.ts` | The card for a domain given without a mention or for a company the rep picked, and the end of a turn with no reply |
| `lib/slack-report.ts` | The card's Block Kit, from an account record |
| `lib/slack-progress.ts` | What a turn shows of its work: Eve's task card and thread status in authored words, with no task's brief, ids, result, prompt or error. The status is sparse: no line for a read of the saved account, none of the model's reasoning or narration, and a task's own title in place of “Waiting on outreach...” and “Reviewing outreach's results...” |
| `lib/slack-follow.ts`, `lib/slack-follow-start.ts` | The durable follower and the one place it is started |
| `lib/slack-api.ts` | Slack's Web API with the bot token, for the follower |
| `lib/research-start.ts` | Admission, the daily limit and the request, shared with the research route |
| `test/slack-account.test.mjs` | The card and its operations against a recorded Slack, with retries, refusals and a deleted card |
| `test/slack.test.mjs` | Signed events and clicks through `eve dev` against a stand-in Slack API on loopback |
| `test/slack-progress.test.mjs` | The task card and the status for a task handed to outreach, against what Eve draws for the same call |

### Sending from a thread

A draft leaves only by the press of the rep it was shown to. The agent has no tool that sends.

| Step | What happens |
| --- | --- |
| The rep asks | “send it”, “reply with that”, “put it in my drafts”, “send the LinkedIn note”, “connect with him, no note”, “comment on her post”, in the account's thread. The agent calls `review_outreach` with the account, `email` or `linkedin`, and who. It passes no text and no address. |
| The review is made | From the saved records (`prepareOffer` in `lib/outreach-delivery.ts`): the latest saved copy for the person, the work address or LinkedIn profile the account record holds, and the sender read from the rep's own Gmail or pinned LinkedIn account. A draft is offered only once the outreach agent’s review has approved what Prose wrote. A note-free invitation needs no draft. The review is saved as `outreach-offers/<id>`, naming the one Slack user who may act on it. Nothing is written to a provider. |
| The rep sees it, alone | In a channel as a message only they can see. In their direct conversation with the app as an ordinary message. It shows who it goes to, which mailbox or LinkedIn account it goes from, the subject and the exact text. An email is a reply where the mailbox already has a conversation with the person, and the review names that conversation and offers “New email instead”. The review is the whole answer: the agent's turn ends when it is shown (`endsTurn` on `review_outreach`), so the thread carries no line about a review that would still be there once it has been sent. Only when no review could be shown does the agent say why. |
| The rep presses | Send, Save as Gmail draft, Send invite, Send message or Post comment. Slack asks once more before a send that carries words. An invitation with no note carries none and its review already says who, from which account and that there is no note, so it goes on that one press. The click arrives signed at `onInteraction`, not at the agent, and `actOnOffer` holds it against the review's rep and conversation and against the records as they stand: a newer or unapproved draft, another address on file, another mailbox, or a conversation with a newer message closes the review instead of sending. |
| It is written once | The review is taken in one step with the check that it may be, and remembers each click by Slack's id for it. Then the target is taken in a ledger, `outreach-targets/<hash>`: the same text to the same address, or one invite from one LinkedIn account to one profile. Only the press that holds both makes the one request. |
| The review says how it ended | In its own place, where it replaces the controls, so there is one message to read and it is current. Sent or saved, when the provider confirmed it. Refused, with the provider's reason, when nothing was written: the rep can press again. Not confirmed, for a timeout, a server error or an answer that confirms nothing: the rep is told to check Gmail or LinkedIn, and it is never sent again from Slack. |

**Whose account.** There is no shared sender. Gmail is each rep's own sign-in through Vercel Connect, kept under their Slack user (`slack:<team>:<user>`): a rep with none is shown a private sign-in link, and the mailbox is read from Gmail before every write. LinkedIn is the UniPile account pinned to the rep's Slack id in `LINKEDIN_ACCOUNTS`, read from UniPile before every use: it has to be that account, a LinkedIn one, working and not locked, and the name shown as the sender is the one UniPile reads for its owner. On LinkedIn the member at the profile address is read as the rep's account when the review is made, so the review offers a way to send only where what it is of can go, and again at the press. The write goes to the id that read returned, and only when the read names the same profile. An invite is not sent to someone already connected or already invited, and a message goes only to a first-degree connection: no InMail.

**On LinkedIn a review is one of four things** (`kind` in `review_outreach`), and it stays the one the rep asked for. Only a caller with no word of the rep's on which it is, the account page and the review after research where they named neither, leaves it open: it is then a message to a connection and the note to anyone else, settled once when the review is made, and it stays that. Words, where there are any, are always the saved copy of the `outreach` writer: the agent passes none, and nothing in delivery writes any.

| Kind | What it is | What it needs |
| --- | --- | --- |
| `connect` | An invitation to connect with no note. The review shows the person, their title and profile, and the rep's account, and no text. The request to UniPile carries the member's id and no `message` field. | A published person with a LinkedIn profile on file. No draft: “connect with him, no note” works on an account nothing was drafted for, and shows nothing of a note that was. |
| `note` (the default) | The saved LinkedIn copy as a connection note. It goes as an invitation with that note and as nothing else. To a connection, or to someone an invitation is already waiting with, it cannot go: the review is shown all the same, says why, and offers Edit draft and Discard and no way to send. It is never turned into a message. | The latest saved draft for the person. |
| `message` | The saved LinkedIn copy as a message to a connection, in the conversation the two already have or as the first of a new one. It goes as a message and as nothing else. To someone the rep is not connected with it cannot go: the review is shown all the same, says why, and offers Edit draft and Discard and no way to send. It is never turned into an invitation. | The latest saved draft for the person. A follow-up is a draft whose direction told `outreach` that the LinkedIn text is a message to a connection. |
| `comment` | The saved LinkedIn copy as a comment under a post, or as a reply under the one comment the link names. The review shows whose post it is, how it opens, and that it is public. | The latest saved draft, and the link to a post **by that person**. A link that does not say which post, or names a comment of another post, is refused. A reply never falls back to the top of the post. |

**Who.** `person` is a key or a name the rep used (`outreachContact` in `lib/outreach.ts`). It has to name exactly one published person: “Ada” with two Adas on the record is answered with who it could be, and the agent asks. With nobody named it is the person the latest draft is to, then the first contact the record recommends, then the only published person. The agent is told to give the key of the person a rep means by “him” or “her”, and the review always shows the name, title and profile it resolved to.

**How they stand.** `check_relationship` shows the rep, alone, what their own LinkedIn account holds about one person: connected, an invitation waiting or neither, and the last messages between them (`GET {account}/users/{user}/chat`, then `GET {account}/chats/{chat}/messages`). It writes nothing. The agent is told whether they are connected and nothing of the messages. The `outreach` writer is not shown them either, so a follow-up is written from the account record and the rep's direction, not from the earlier exchange.

One invitation goes from one LinkedIn account to one profile, with a note or without: the ledger does not tell the two apart. A comment is the same words under the same post, or under the same comment, once.

**Connecting.** `@app connect gmail`, `reconnect gmail` or `connect linkedin`, as a mention or a direct message, is answered with no model: the rep is shown how their own account stands, with a Gmail sign-in link where one is needed. In a thread the agent does the same through `connect_account`. LinkedIn is connected in UniPile and pinned by the operator, so for LinkedIn it only reports. `connect web` shows the rep a link that makes one browser theirs, described next.

#### Research and drafts in one ask

A rep can ask for research and outreach drafts together and then only review and approve the send. Both ways in start the same run, the research request with `outreach: true`, and both end in the same review, made and held by `lib/outreach-delivery.ts`.

| | Slack | Account pages |
| --- | --- | --- |
| The ask | “research ramp.com and draft outreach”: the words ask for research and for a draft (`draftWords` in `lib/slack-account.ts`). The card offers **Research and draft outreach** beside **Research only**. | **Research and draft** beside **Research** on the entry page. |
| Through finding the company | When the rep gave a name and the agent has to ask which company, what their words said about drafts is kept for that rep in that thread (`keepAsk` in `lib/slack-account.ts`). The card reads it when the domain arrives, as a mention that is only the domain or as the agent's `open_account_card` on “the first one”. “Research only” said since takes it back. It lasts half an hour, is used up by the card it reaches, and no other rep or thread inherits it. The agent's own `outreach: true` is asked last. | Not needed: the form takes a domain. |
| Who and which channel | The ask as the rep wrote it is kept with the card and goes with the run as their direction for the draft (`draftsDirection` in `lib/outreach-tools.ts`): “draft an email to their CTO” reaches the drafting, which writes to the person they name where the research published that person. Where their words name only one of an email and LinkedIn, the review is of that one. Where they say which it is on LinkedIn, a connection note or a message (`kindAsked` in `lib/slack-account.ts`), a LinkedIn review is of that one however the two stand, and a message they asked for is never shown as a note. | The form takes no words, so the draft is to the person the research recommends. |
| What starts it | The rep's press on the card, a signed click. No message starts research. | The rep's press on the form, from a browser linked to them. |
| When the drafts are ready | The rep who pressed is shown the review in the card's thread, where only they see it, by a durable step that waits for the run to close (`lib/slack-review.ts`). | That rep's account page opens the review (`lib/web-review.ts`, and `components/review-client.tsx` in the web app). |
| The review | Recipient, the rep's own connected sender, channel and the exact saved copy. Email where one can go, otherwise the LinkedIn copy: the note or the message the rep asked for, and where they said neither, the one that can go as the two stand, settled when the review is made (`either` on `Ask`). It is of the version that run's own turn saved, named by its id, and has the controls of any such review, Edit draft among them. | The same version, with its id. The page names a channel and no more, so its LinkedIn review is settled the same way and then says which it is. The page has no editor: it offers the one press that sends what the review is of, Save for an email, and Discard. Where a note or a message cannot go as what it is, it offers Discard and says why. |
| Approving | The rep's signed click on the review. | The rep's press, under their browser session. |

Nobody is asked a second time whether to draft or whether to review, and the press on the review is the one thing that sends. A run that saved no draft, failed or was stopped shows no review: in Slack the rep is told so in one private line. Research alone is unchanged on both.

**Which version the review is of.** A version says for itself which research run's turn had it written. `write_draft` passes the session of the turn it runs in, read from Eve and never from the model, and `writeDraft` marks the version Prose wrote with the account's open run when that session is the run's (`run` on the draft, which is in no answer to the agent). The version still has no copy until the specialist's review has approved it, so the review after research is shown only for one that came through. The review after research is of that version (`draftOfRun` in `lib/outreach-delivery.ts`), handed to `prepareOffer` by its id exactly as a turn hands over the email `outreach` just returned. It is never chosen by which draft is newest or when one was saved: another thread drafting for the same account while the run is open, for the same person or another, does not change which version it is. Where another request has saved a newer version for that person since, no review is made of either and the rep is told, as for a turn. Two reps can each hold a review of the same version, each from their own mailbox and pressable by them alone, and the ledger still lets the same words reach the same address once. On the account pages a rep's edit in Slack saves a new version, word for word as they wrote it, so a press on the page's earlier review writes nothing and the next review is of that edit.

**One ask, one answer.** A rep can ask for a draft in two ways before a thread has its account, and the tool answers each one way, whatever the agent passes it (`carryFor` in `lib/slack-ambient.ts`), so a draft is never offered twice or written twice. The rep's own words in the thread decide where they are on record, and the agent's `outreach` and `then` otherwise.

| The rep asked for | The account | What happens |
| --- | --- | --- |
| Research and drafts together | Nothing to draft from, and no run at work | The card with **Research and draft outreach**. Nothing waits under it, nothing is written in the turn, and the turn ends on the card. Their press runs both, and the review follows. |
| Research and drafts together | Has research to draft from | The plain card, and the turn goes on and writes the draft now, as for a draft asked for alone. |
| Research and drafts together | A first run someone else started is still filling it | The card has no button to offer, so the draft waits as **Write the draft**. |
| A draft, with nothing said of research | Nothing to draft from, and no run at work | The same card, which also says that the research comes first: one message, one press, and the review follows. Nothing waits under it. |
| A draft, with nothing said of research | Has research to draft from | As [above](#slack): written now, in the turn. |
| A draft, with nothing said of research | A first run someone else started is still filling it | **Write the draft** under the card, as for both. |
| Either, then “research only” | Any | The plain card and no draft. |

A mention that gives the domain is answered with no model, so there the card is all there is: for an account that already has research and an ask for both, it offers **Refresh and draft outreach** beside **Refresh**.

**Who a browser is.** The account pages sit behind the deployment's password, which every reviewer shares, so it is never what a send is approved under. A browser is one rep's only when that rep linked it: they send the app `connect web` in Slack, where every request is signed as them, and are shown a link nobody else sees. The link's code is behind the `#`, works once and for ten minutes, and is taken when the rep presses **Link this browser** on `/link`. The agent answers with a session, kept in an `HttpOnly` cookie for a week or until the rep unlinks the browser there (`lib/rep-session.ts`). The web app never names a rep: it hands the agent the session, and the agent reads the rep from its own record. So the rep is the same Slack member on both ways in, with the Gmail sign-in and LinkedIn pin they already have. A review made in Slack cannot be pressed from the web or the other way round, a press carries an id of its own so a request sent twice writes once, and the ledger keeps the same words from reaching the same address twice whichever way asks.

**An email the rep asked for is handed over as its review.** When `outreach` returns an email in a Slack turn, the agent calls `review_outreach` in that same turn with the person and `draft`, the id of the version `outreach` returned, which its answer opens with. The review is made of that version or is not made (`prepareOffer`): a draft another thread saved for somebody else at the same moment is not it, and where another request has saved a newer version for the same person, no review is made and the agent says so. So the rep has the email in front of them with its controls from the start, and never a text in the thread they have to ask about again. The review is bound to that version from the moment it is made, and every press on it is held to it. An id can pick a saved version and cannot supply one. With `more` the turn goes on for what the review does not show, such as the review of a LinkedIn note asked for in the same message. A rep whose Gmail is not connected yet is shown the sign-in link and given the email as text. Asked later to see the email again, the agent calls the tool with the person and no id, for the latest version saved for them.

**A LinkedIn note or message the rep asked for is handed over the same way.** The agent calls `review_outreach` with `linkedin`, kind `note` or `message` as the rep asked, the person and `draft`. The kind is never chosen from whether the two are connected. The review is private, shows the saved text, and has Edit draft and Discard, and a way to send where that kind can go. Where no review can be shown, because the rep has no LinkedIn account here or sending on LinkedIn is off, the agent gives the text in its reply. A comment asked for by itself is still given as text.

**Editing an email.** The review of an email has an Edit draft control. No dialog opens by itself.

| Step | What happens |
| --- | --- |
| The rep presses Edit draft | A Slack modal opens for that rep alone, on the saved subject and text, with who it goes to and from fixed and in view. A reply keeps its conversation's subject, so only its text is a field. Slack allows about three seconds from the press, so the review's record is read, which is one read of the store, and the modal is opened: no provider and no model is asked first (`openEditor` in `lib/slack-outreach.ts`). Opening it writes nothing. |
| They press Review changes | The submission is a `view_submission`, signed by Slack. Eve 1.6.1 answers 200 to any modal submission that is not its own and hands it to no hook, so the Slack route reads it first (`lib/slack-view.ts`, and the end of `agent/channels/slack.ts`). A modal's payload names no conversation: whose submission it is, in which workspace and conversation, and from which version are read from the review's own record. Slack is answered from one read and one write of that record. A text with something wrong on its face (no text, over the length the messaging guide sets, a placeholder, an em dash in the subject or the text, an address or a number to call) stays in the editor with the reason under its field. Nothing the rep typed is ever replaced for them. Where an em dash sits in a part the editor has no field for, the LinkedIn copy or a reply's own draft subject in a version saved before that rule, the edit is not saved and the rep is told to ask for a new draft. |
| The text is checked | After the answer. The text is the rep's own words, and it is saved as the next version exactly as they wrote it (`saveRevision` in `lib/outreach.ts`). It is not sent to Prose, no model rewords it and no turn of the agent is started: Prose writes what the agent is asked for, and a rep's edit is not that. Before the save it is held to what the account lets the server check: no figure that neither the email they were shown nor anything that version cites states, no day a cited source was published, and a comparison the selected recommendation asks for. Only the email's words are the rep's. The person, what the version was written for, the findings, the proof and the LinkedIn copy are the version they edited from. An edit is not saved over a newer version, or once the recommendation or the signal it was written for has changed. |
| The review shows the checked text | In both places a rep may be looking: the modal, if it is still open, and the review in the thread, which is rewritten in one step to that version (`finishEdit` in `lib/outreach-edit.ts`). It is word for word what they typed, and says so. A text that was not taken comes back in the editor with the reason, and is kept on the record, so it is never lost. |
| They press Save to Gmail drafts | The modal's one button. It closes the modal and becomes the same press as Save as Gmail draft on the review, held and written once in the same way, and the review in the thread says how it ended. The modal sends nothing. Send stays on the review, with Slack's question before it. |

**Editing a LinkedIn note or message.** The same control, the same modal and the same road (`part` in `saveRevision`). The modal has one field, named Note or Message, on the saved LinkedIn text, which is held to 300 characters. The text is the rep's own words: it is held to the same checks and saved as the next version exactly as they wrote it, with the email the rep was shown carried over as it is. It is not sent to Prose, no model rewords it and no turn of the agent is started. The review in the thread then shows that text, still as the kind it was, with Discard. The modal shows the same text, and its one button is Discard, since LinkedIn has no drafts to save to: it closes the review of that text, as Discard on the review does, and sends nothing. Drafting, editing and discarding write nothing to LinkedIn: the only LinkedIn request before a press is the read of how the two stand, made once when the review is made.

The modal's Discard reuses the two view ids the ingress already forwards, and cannot be read as anything else. The view of the checked text carries what its one button does, written by the server when the view is made and returned by Slack inside what it signed: nothing for an email, whose button saves to Gmail drafts, and `a: "discard"` for a LinkedIn note or message. A submission is then held to the record as well (`editSubmitted` in `lib/slack-outreach.ts`): a discard is taken only for a LinkedIn note's or message's review, and a save only for an email's, so neither can become the other, and neither is a send. A discard is the same press as Discard on the review, for the review's own rep, workspace and conversation, and only where the review still shows the version and the text that view showed. Where it has moved on, nothing is discarded and the review is drawn as it stands. Discard on the review in the thread is as it was.

While an edit is being checked, and when one was saved and the review could not be moved on to it, the review's earlier text is no longer the latest version. No press writes it, and the review says how the edit stands instead. The Socket Mode relay does not carry modal submissions, so the editor works through the Slack ingress and not through `npm run slack:socket`.

| File | Responsibility |
| --- | --- |
| `lib/outreach-intent.ts` | Who asked for drafts with a run, and where their review is shown |
| `lib/rep-session.ts` | The link a rep is shown in Slack, and the browser session it opens |
| `lib/web-review.ts` | The account pages' review and press, as the rep a session names |
| `lib/slack-review.ts`, `lib/slack-review-start.ts` | The durable step that shows the Slack review once the run has closed |
| `test/outreach-intent.test.mjs` | Both ways in, from a new domain to the approved send, against stand-ins and a sandbox address |
| `lib/outreach-delivery.ts` | The review as a record, the one press, the ledger, and what is known of the outcome |
| `lib/outreach-edit.ts` | A rep's own edit of the words in a review, an email or a LinkedIn note or message: what the editor opens on, what becomes of a submission, the check, and the review rewritten to the checked version |
| `lib/outreach-accounts.ts` | The settings, the rep's mailbox through Vercel Connect, the rep's pinned LinkedIn account |
| `lib/gmail.ts`, `lib/unipile.ts` | The requests to Gmail and to UniPile v2, and how each answer is read |
| `lib/slack-outreach.ts` | The review's Block Kit, showing it to one person, the click, the editor's views and its submissions, and the entry points from a turn, one of which hands over an email the agent was asked to draft |
| `lib/slack-view.ts` | A signed submission of the app's own modal, read from the request before Eve's handler |
| `agent/tools/review_outreach.ts`, `agent/tools/check_relationship.ts`, `agent/tools/connect_account.ts` | The agent's three tools: show the review, show how the rep stands to a person on LinkedIn, show the rep's own connection |
| `test/outreach-delivery.test.mjs`, `test/outreach-providers.test.mjs` | The flow and the provider requests, against stand-ins. Nothing in them reaches Slack, Google, UniPile or LinkedIn |
| `test/slack-draft-editor.test.mjs` | The editor against stand-ins: opening, what is refused and kept, the check and the save of the rep's text word for word, saving to Gmail drafts, whose submission is taken, and the signed route. And the handoff of a drafted email as the review of that very version |
| `test/slack-linkedin-editor.test.mjs` | The same for a LinkedIn message and a connection note: the handoff as the kind asked for, the review where that kind cannot go, the editor, the check and the save of the rep's text word for word, Discard, and that nothing is written to LinkedIn |

Provider tests use stand-ins. To verify a connected account, use a controlled recipient in the sandbox settings and check the resulting Gmail draft or LinkedIn action. LinkedIn member lookup uses the public name in the profile URL. Post lookup uses `activity:<number>`. If UniPile cannot confirm the target, the review cannot send.

The ledger has no account in its key, on purpose: one person can be on two accounts' records, and the same words still reach their address or profile once. A test that sends from several stand-in accounts gives each its own address and profile (`test/outreach-delivery.test.mjs`).

### LinkedIn lookups, as the rep

A rep can have the agent read LinkedIn as their own account, through their own sign-in to the linkedin-automation MCP server. It reads and never writes: every write stays with the press on a review, above.

| Rule | How it is held |
| --- | --- |
| Whose sign-in | The token is asked of Vercel Connect as the Slack user whose message started the turn (`slack:<team>:<user>`), for the scope `linkedin-automation`. It goes to the server's one address and nowhere else, and no redirect is followed. |
| Whose account | The rep needs a pin in `LINKEDIN_ACCOUNTS`. Before anything is offered the server's identity tool is called, and its answer has to be `{ ok: true, status: "connected", provider: "linkedin", account_id }` with the pinned account id. Another id is refused, and so is any other answer. |
| Which tools | Named in `LINKEDIN_MCP_READ_TOOLS`, in the catalog the server lists at that moment, and marked `readOnlyHint` there. All three, each time. The input is held to the schema the server lists: its required fields, no field it does not name, and each field's type. |
| Where | Only in the rep's direct message with the app. In a channel, a private channel or a group conversation `network_read` stops before Connect or the server is asked anything, so nothing the server returns is ever in a session other people write to. |
| What stays with the rep | The sign-in link and how the connection stands are shown to the rep alone and are not returned to the model. What a lookup returns is not logged and not saved to an account. |

**Connecting.** `connect LinkedIn lookups` or `reconnect LinkedIn lookups`, as a direct message or a mention, is answered with no model: the rep is shown how their sign-in stands, which read actions they have, and a sign-in link where one is needed. The agent does the same through `network_connect`. `connect LinkedIn` alone is still the account a note is sent from.

| File | Responsibility |
| --- | --- |
| `lib/linkedin-mcp.ts` | The settings, the exchange with the server, the account and catalog checks, and the two entry points from a turn |
| `agent/tools/network_connect.ts`, `agent/tools/network_read.ts` | The agent's two tools: show the connection, make one read |
| `test/linkedin-mcp.test.mjs` | The exchange and the Slack side against stand-ins. Nothing in it reaches the server, Vercel, LinkedIn or Slack |

In a direct message, `connect LinkedIn lookups` checks the server’s tool list against the configuration. The rep’s `D…` conversation must be in `SLACK_ALLOWED_CHANNELS`.

### The Slack app

The Slack app (Account Research Agent) needs the bot scopes `app_mentions:read` and `chat:write`, the `app_mention` event, and Interactivity switched on. Direct messages work the same way and need `message.im` and `im:history`. The app must be a member of the channel it is mentioned in.

A message that mentions nobody reaches the app only when it is subscribed to the channel's messages: the bot event `message.channels` with the scope `channels:history` for a public channel, and `message.groups` with `groups:history` for a private one. The ingress logs `forwarded message C… <ts> → 200` for each such message. Without them Slack sends nothing, and no log anywhere shows it. A new scope takes effect once the app is reinstalled in the workspace.

Slack reaches `/eve/v1/slack` through the [Slack ingress](../slack-ingress/README.md), a small Vercel project of its own. The review project is password-protected, so Slack cannot call this route itself. The app's Request URLs, for both Event Subscriptions and Interactivity, are the ingress. It verifies Slack's signature and forwards the same bytes here, signed with this project's `SLACK_SIGNING_SECRET`, with no machine of ours running. The Socket Mode relay is available locally. Use it for local development or to replay a missed mention while Socket Mode is enabled.

For the deployment target, signing setup and behavior across releases, see the [ingress operating guide](../slack-ingress/README.md#the-target-is-production).


The token and secret are the two settings above: the app is installed in one workspace, and an install through Vercel Connect would change how `lib/slack-api.ts` finds its token.

The loopback test exercises a signed mention, confirmation and admission to the shared research session. A workspace that refuses the progress block gets the card once more with progress as text, which then stays that way for the thread.

To revise a draft, ask the agent in the account thread. To connect a LinkedIn sender, pin the rep’s UniPile account in the server settings. A rep can connect read-only LinkedIn lookups separately in a direct message.

### The Socket Mode relay

Hosted Slack traffic uses the [HTTP ingress](../slack-ingress/README.md). For local Socket Mode or replaying a missed mention, run the [relay](scripts/slack-socket.mjs) from `apps/agent`. Set `SLACK_RELAY_TARGET`, `SLACK_ALLOWED_CHANNELS` and `SLACK_SIGNING_SECRET`. A protected target also needs `VERCEL_AUTOMATION_BYPASS_SECRET`.

| Command | Purpose |
| --- | --- |
| `npm run slack:socket -- --check` | Send a signed handshake to verify the target. |
| `npm run slack:socket` | Forward events while Socket Mode is enabled. Run one relay and set `SLACK_APP_TOKEN` with the `connections:write` scope. |
| `npm run slack:socket -- --replay --channel "$channel_id" --ts "$message_ts"` | Replay a missed mention using its original channel and timestamp. Set `SLACK_BOT_TOKEN` with the channel’s history scope. For a threaded mention, add `--thread-ts "$parent_ts"`. |

Replay only a mention that went unanswered. A replayed follow-up may receive a second answer. To retry a missed button click, press the button again.
