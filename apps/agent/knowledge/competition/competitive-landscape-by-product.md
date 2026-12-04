---
title: Competitive landscape by Devin product (deep dive)
snapshot: 2026-12-09 (research cutoff 2026-12-08 UTC)
owner: Karim (Cognition GTM take-home)
companion_to: competitive-landscape.md (battlecards), products.md, intent-signals.md
raw_research: research/competitive-raw/ (full Exa research runs + HN extract, with every source URL)
---

# Competitive landscape by Devin product (snapshot 9 Dec 2026)

This file maps who competes with **each** Devin / Cognition product. `competitive-landscape.md` stays the short company-level battlecard. Use this file when an account signal points at one specific job, for example a review bot, an on-call pain, a pentest RFP, a COBOL estate or a Unity studio.

**Conventions**

- Every figure has a date and a link.
- **"Vendor-run"** means the vendor measured itself. Never repeat a vendor-run number as a fact; attribute it ("X says").
- **UNVERIFIED** means the claim came from one secondary source or from a research agent and was not re-checked against a primary page.
- Dates are UTC as published. A 2026 date without a year means 2026.
- The full research runs, with their source registers, are in `research/competitive-raw/`:
  - `exa_coding.md`: coding agents and Bots
  - `exa_review.md`: code review and codebase understanding
  - `exa_security.md`: security and pentest
  - `exa_sre.md`: on-call and QA
  - `exa_modern.md`: modernization, game development, build-your-own platforms and pricing
  - `exa_sentiment.md`: X, HN and Reddit
  - `hn_devin_out.txt`
  - `longtail_cloud.json`, `longtail_ide_cli.json` and `longtail_specialists.json`: the structured long-tail sweep (2026-12-09)
  - `longtail_hn_showlaunch.txt`: the Show/Launch HN sweep
- **The long list** of about 430 tools, one row each, is in `competitor-roster.md`. §16a below summarizes the ones that matter.
- **X caveat:** the X API daily read limit (1,000 reads) was hit during this research. It resets 2026-12-09 00:00 UTC, which is **11:00 AEDT**.
  - The X quotes below came from an Exa crawl of public posts and were **not re-fetched through the X API**. Treat the X links as "found via web index, re-check before quoting".
  - The HN quotes were re-verified against the HN API on 2026-12-09.

---

## 0. One-line answer: biggest threat per product

| Devin product | Biggest threat (Dec 2026) | Why, in one line |
|---|---|---|
| **Devin Cloud (async agent)** | **OpenAI Codex** (Cloud + app + CLI) | Codex Cloud got a browser/desktop VM with SSH on 2026-12-01. It is bundled into ChatGPT Business at $20/seat. It is the most-cited reason users leave Devin on HN and Reddit. |
| **Devin Bots** | **Shared Kiro Crew (AWS)** and **OpenAI dots**, then GitHub Copilot projects + automations; **Capy** in startups | Kiro Crew (2026-11-30) is a near feature-for-feature answer: persistent team memory, skills, schedules, budgets, own identity, deployable on customer infrastructure. OpenAI dots (2026-09-29) are always-on agents in ChatGPT, Slack and Teams that run Codex tasks; Fortune framed Bots as Cognition's answer to dots and Claude Duet. Copilot is "included" with GitHub Enterprise from 2026-11-03. Capy sells "Captains" with a "Needs you" card and $0 seats, with a "Switch from Devin" page. |
| **Devin Desktop** (ex-Windsurf) | **Grok Build** (ex-Cursor) | Rewritten app (2026-11-30), multiplayer Projects and cloud agents. Bundled with X subscriptions from $8/month. |
| **Devin CLI** | **Claude Code** | Developer default on HN. Its real-project quality is praised over other harnesses. Cloud scheduled tasks, Ship and Agent Teams are all on one subscription. |
| **Devin Review** | **GitHub Copilot code review** (incumbent), **Greptile / CodeRabbit** (specialists) | Copilot review is in more than 1 in 5 GitHub reviews, has multi-model tiers (2026-11-30) and approvals GA (2026-10-28). Greptile tops the Martian F1 snapshot; Devin is 11th of 13. |
| **DeepWiki / Ask Devin** | **Google Code Wiki** + **Sourcegraph Deep Search** + **Copilot Spaces** | DeepWiki-style wikis are commoditizing: Google's is free, and Sourcegraph is enterprise-permissioned. |
| **Devin Security** (scans, Swarm, Threats, Security Bot) | **GitHub Code Security agentic autofix** + **Claude Security** + **Codex Security** | Security agents are built into the platforms buyers already pay for (GitHub, Anthropic, OpenAI). AppSec incumbents are adding agents (Snyk, Semgrep, Aikido at $4B). |
| **Devin Red Teaming** (GA 2026-12-07) | **XBOW**, then **AWS Continuum** (GA continuous pentest 2026-12-01) and **Aikido** | XBOW owns "autonomous pentest" mindshare and raised a $120M Series C. AWS bundles per-deploy pentest into the cloud console. |
| **Devin Oncall** | **ResolveAI** (startup) and **Datadog Bits / PagerDuty Paige** (incumbents with the alert) | Resolve Primary On-call went GA 2026-11-18 with Salesforce and Coinbase as customers. Observability and paging vendors own the alert stream. |
| **GPU / game development** | **Unity AI** (in-engine), **Ramen Aura** (ex-Coplay) | The engine vendors own the editor. Epic and Roblox expose MCP so Claude Code or Codex can drive the engine. |
| **Modernization** (COBOL, .NET, Java, Databricks) | **AWS Transform** (also a Cognition partner), **IBM Bob for Z**, **Blitzy**, SIs | AWS Transform charges $0.035 per agent-minute and is the channel Devin now sells through. IBM owns the mainframe. |
| **Test generation / QA Bot** | **QA Wolf**, **Momentic**, **Ranger**, **CodeRabbit Verify** | Specialists bundle suite maintenance and humans. Review vendors are moving into "run the app" testing. |
| **API / platform / "build your own Devin"** | **Claude Agent SDK + Managed Agents**, **OpenAI Agents SDK/API**, **Open SWE**, plus sandboxes (Modal, E2B, Daytona) | Stripe, Shopify, Uber and Spotify publicly built internal Devins. |
| **SWE models** (SWE-2 / 2.1 / Flash) | **MAI Code 2** (Microsoft), **Amazon Ergo** (open weights) | Cheap first-party models are bundled into Copilot and Kiro, the same cost-tier play as SWE-2 Flash. |
| **Productivity Guarantee / pricing** | **Copilot included in GitHub Enterprise** (pay for AI credits) and outcome-priced specialists | "Free with a license I already have" beats a guarantee in procurement. Specialists price per merged change (Sourcegraph) or on proof (Mechanical Orchard). |

---

## 1. Devin Cloud: the autonomous async agent

**What Devin sells:**

- Cloud VMs: Linux, Windows, macOS and T4 GPU.
- Parallel sessions, Fusion multi-model, memory, schedules, Outposts, and the Slack, Teams, Jira and Linear surfaces.
- Pricing: Free / Pro $20 / Max $200 / Teams $80 flat (up to 100 members) / Enterprise ([devin.ai/pricing](https://devin.ai/pricing), checked 2026-12-08).
- Cognition reported a revenue run-rate above **$1.4B** at a **$78B** valuation ([cognition.com, 2026-12-03](https://cognition.com/blog/cognition-at-78b)).

| Competitor | Latest dated move | Price signal | Traction (as reported) | Threat |
|---|---|---|---|---|
| **OpenAI Codex** (Cloud, app, CLI) | GPT-6.2 Astra/Sol in Codex, 2026-11-17 ([OpenAI](https://openai.com/index/introducing-gpt-6-2-astra-sol/)). Cloud VM with browser/desktop + SSH, 2026-12-01 ([OpenAI community](https://community.openai.com/t/icymi-codex-cloud-gets-a-browser-and-desktop/1423525)). CLI `--cloud` handoff and Agent Command Center, CLI 0.174.0, 2026-12-04 (UNVERIFIED primary link; from Context.dev news) | Business $20/seat/month (annual, 2-seat minimum); Pro from $100 ([OpenAI](https://openai.com/codex/)). New pay-as-you-go Business seats stopped 2026-06-24 | WIRED: over $1B annualized by Jan 2026 (unnamed source) ([WIRED, 2026-03-11](https://www.wired.com/story/openai-codex-race-claude-code/)). Perplexity named 2026-12-08 ([OpenAI](https://openai.com/business/customer-stories/perplexity-builds-and-secures-codex/)). iFood: 15,000 repos ([OpenAI](https://openai.com/business/customer-stories/ifood/)) | **Very high** |
| **Claude Code** (cloud sessions, scheduled tasks, Agent Teams) | Cloud sessions GA 2026-09-23. Projects beta 2026-11-30. Claude Ship beta 2026-11-23 ([changelog](https://code.claude.com/docs/en/changelog)). Managed Agents on Bedrock 2026-12-02 | Pro $20, Max $100, Ultra $200 (2026-10-30). Team $25/$125 per member ([claude.com/pricing](https://claude.com/pricing)) | Run-rate above $2.5B (2026-02-12). JPMorganChase expansion 2026-11-09 ([Anthropic](https://claude.com/resources/articles/jpmorganchase-expands-claude-code)). Stripe: 1,370 engineers (vendor case). Anthropic IPO closed 2026-11-20 | **Very high** |
| **GitHub Copilot cloud agent** + Agent HQ | Universe 2026-10-28: Copilot app, Projects (multi-repo, parallel), session continuity, Automations ([GitHub](https://github.blog/news-insights/company-news/github-universe-2026-evolving-every-layer-of-the-stack/)). Copilot Fusion GA 2026-12-07; 71.2% on Terminal-Bench 4.1 (submission) ([GitHub](https://blog.github.com/ai-and-ml/copilot-fusion-1-among-coding-agents-at-one-third-the-cost/)) | Included with GitHub Enterprise, or $10/user standalone; usage billed in AI credits at $0.01 ([GitHub, 2026-11-03](https://github.blog/jp/2026-11-03-github-enterprise-now-includes-access-to-github-copilot/)) | `copilot-swe-agent[bot]` authored ~2.12M public PRs (GitHub search, 2026-12-08) | **Very high** (distribution) |
| **Grok Build cloud agents** (ex-Cursor) | Rebrand + rewrite 2026-11-30 ([grok.com](https://grok.com/news/cursor-is-now-grok-build)). Multiplayer cloud agents under service accounts; `@Build` replaces `@Cursor` from 2026-12-07 ([changelog](https://grok.com/product/build/changelog)) | X tiers $8–$200; Teams $30/$100/$200; cloud agents on Premium and above ([docs](https://docs.grok.com/build/agents-window/help/account-and-billing/pricing)) | Post-close Cursor revenue $608M through 2026-09-30 (SEC). Forbes: over $4B annualized (2026-06-08) | **High** |
| **Factory** (Droids, Missions, Droid Computers, Automations) | Droid 1.0 2026-10-29. Microsoft/Azure collaboration 2026-11-18. FEII vendor-run benchmark 2026-12-08 ([Factory](https://factory.com/news/factory-enterprise-intelligence-index)) | Teams $60/team + $40/user; Enterprise custom ([factory.com/pricing](https://factory.com/pricing)) | $200M at $5B (2026-09-15). Customers named by TechCrunch: Nvidia, Blackstone, RBC, Palo Alto Networks, Adobe, T-Mobile ([TechCrunch, 2026-09-30](https://techcrunch.com/2026/09/30/factory-ceo-just-accused-his-vc-board-advisor-of-spying-for-cognition/)) | **High**; the most hostile direct rival (see §16) |
| **Google Antigravity** (+ CLI; Jules dead) | `/swarm` 2026-11-10; Gemini 4 Neon 2026-11-18 ([Antigravity](https://antigravity.google/blog/gemini-4-neon-in-google-antigravity/)). Jules read-only, shuts 2026-12-31 ([Jules](https://jules.google/docs/changelog/2026-10-29/)) | Business from $30/seat + pay-as-you-go ([pricing](https://antigravity.google/pricing/)) | AirAsia Next, Nextory (Google case pages) | Medium–high |
| **AWS Kiro** autonomous agent / Crew | See §5 (Bots) | Pro $20 to Power $200; Team $20/seat with 500 credits ([kiro.dev/pricing](https://kiro.dev/pricing/)) | Rackspace, Socure, TUI | High in AWS shops |
| **Replit** (Cloud Agents, Missions) | Cloud Agents for any repo, 2026-10-27 (X post by @amasad, via web index). Missions 2026-11-17 ([Replit](https://replit.com/blog/introducing-replit-missions)) | Core $20, Pro $100; effort-based | $400M at $9B (2026-03-11); ARR over $250M (Inc., 2026-08) | Medium (PM / non-engineer buyers) |
| **Amp** (Sourcegraph spin-out) | Spaces 2026-11-06; Boxes from $18/30 days, 2026-11-10; Threads API 2026-12-02 ([Amp](https://ampcode.com/news/thread-creation-api)) | Free tier; BYOK free | Westpac (2026-07-29) | Medium (developer mindshare) |
| **OpenHands Teams** (open source) | Launched 2026-11-17; private automations 2026-11-26 ([OpenHands](https://www.openhands.dev/blog/introducing-openhands-teams)) | $500/month for 10 users | MSCI, C3 AI | Medium (VPC/OSS buyers) |
| **Warp Factories**, **Harness Cosmos** (ex-Augment), **Islo** (Incredibuild), **Mistral Vibe**, **Poolside** | Warp Blueprints 2026-12-02. Harness bought Augment assets 2026-10-08. Islo $15M 2026-11-17. Mistral Vibe/Studio 2026-11-05. Poolside sovereign deployments | Various | Mistral: ABANCA, BNP Paribas. Poolside: NVIDIA $1B (Newcomer) | Low–medium, situational |
| **Capy** (YC F24), **Tembo**, **Twill**, **Hoplite**, **Runtime**, **Omnara** (long-tail cloud agents; see §16a) | Capy 0.11.0 2026-12-04; Tembo changelog 2026-12-04 | Capy Lite $20 / Pro $100 / Max $200 per org, $0 seats; Tembo Pro $60 / Max $200 incl. usage | Capy: vendor says "tens of thousands of PRs to production every month"; `capy-ai[bot]` on 1.9k authored PRs. `tembo[bot]` on 3.3k | Low–Medium (Capy M-H in startups) |
| **OpenComputer** and other "open-source alternative to Devin" projects | Show HN 2026-11-20, 131 points ([HN](https://news.ycombinator.com/item?id=50581403)) | Free | Claims PRs open 3.3x faster than Devin (vendor claim) ([HN](https://news.ycombinator.com/item?id=50584957)) | Low (noise, but shapes developer opinion) |

**Where Devin wins**

- **Team-owned async work across many repos.** Use Devin for multi-day, parallel tasks that should not depend on one developer's laptop or subscription. Paying customers on HN say this directly: "coming from a different starting place than Claude Code or Codex… individually controlled single-developer tools" ([deet, HN 2026-09-10](https://news.ycombinator.com/item?id=49651549)).
- **Breadth of VMs and enterprise controls.** Windows, macOS and GPU VMs; Outposts; VPC; hierarchical budgets; SCIM.
- **Model-agnostic Fusion.** Claude, GPT and Gemini all run in one harness.

**Where Devin loses**

- **Individual developer preference.** Claude Code and Codex win on raw harness quality for one developer at a keyboard. An enterprise Devin customer said: "I'm now using all three, Devin, Claude, Codex. I'm finding Claude and Codex to be much better" ([hightrix, HN 2026-09-10](https://news.ycombinator.com/item?id=49649457)).
- **Price perception and quota opacity.** See §15.

**Rep guidance**

- **Never pitch "replace Claude Code or Codex."** Pitch "the team layer above them". Devin Desktop runs Claude Agent and Codex over ACP.
- **Ask:** "Which work today needs a human to babysit a terminal session?"
- **For OpenAI-heavy accounts:** run a same-backlog bake-off scored on **cost per merged, tested PR**. This is the metric Greyhound and Gartner-style analysts now recommend ([InfoWorld, 2026-11-18](https://www.infoworld.com/article/4250152/microsoft-launches-mai-code-2-models-to-challenge-openai-and-anthropic-in-ai-coding.html)).

---

## 2. Devin Desktop (ex-Windsurf IDE)

**What Devin sells:**

- A local agentic IDE with Tab, Devin Local and an Agent Command Center.
- A refreshed Desktop app shipped 2026-10-23 (@cognition on X, via web index).
- ACP hosting for Claude Agent, Codex and OpenCode.

| Competitor | Latest dated move | Price | Notes |
|---|---|---|---|
| **Grok Build** (ex-Cursor) | 2026-11-30 rewrite: "3–10x faster" (vendor claim). Agents Window, Projects multiplayer, Apps (2026-11-05), Agents SDK, computer use ([grok.com](https://grok.com/news/cursor-is-now-grok-build)) | X tiers $8–$200. Legacy Cursor plans kept; switching is optional and permanent | Salesforce, NVIDIA (40k engineers per Cursor), Uber, Adobe. SpaceX closed the acquisition 2026-08-14 at ~$60B ([SEC](https://www.sec.gov/Archives/edgar/data/1181412/000162828026056945/spcx-20260814.htm)) |
| **VS Code + Copilot** (+ Copilot app) | Copilot app 2026-10-28 | Included with GitHub Enterprise | The default for "no new vendor" buyers. An ex-Windsurf user said "I'm back to VsCode plus Copilot Pro" ([HN 2026-09-11](https://news.ycombinator.com/item?id=49652815)) |
| **Codex app** (desktop) | Parallel worktrees + automations (2026-02-02); continuous updates | ChatGPT plans | Displaced the Windsurf agent for some users: "haven't touched the agent… due to the rise of Codex" ([HN](https://news.ycombinator.com/item?id=49646735)) |
| **Antigravity IDE** | Gemini 4 Carbon/Neon (Nov) | Google AI plans / Business $30 | Free individual tier |
| **Kiro IDE** | Spec-driven; Crew (2026-11-30) | $20–$200 | AWS shops; Reddit users dislike its approval prompts ([Reddit](https://www.reddit.com/r/windsurf/comments/1y4ibf8/anyone_else_still_on_the_original_10_windsurf/19t4q7q827da8/)) |
| **JetBrains Air / Junie** | The legacy Junie plugin stopped working on IDE 2026.2 (2026-12-03); Air orchestrates ACP agents | Air Business $20/AI seat | Java and Kotlin shops |
| **Amp for Windows**, **Zed**, **Cline / Kilo / Roo** (VS Code extensions) | Amp for Windows 2026-11-18 (X, @sqs). Zed not researched (UNVERIFIED) | Mostly BYOK | Developer niche |

**Devin's position**

- **Win:** the Desktop + Cloud handoff in one product, ACP hosting of rival agents, and the UI liked for review. One user said "I really like Devin Desktop's UI when I am making code changes and doing code reviews" ([Reddit, 2026-11-30](https://www.reddit.com/r/windsurf/comments/1y4ibf8/anyone_else_still_on_the_original_10_windsurf/19tevmrhpv6ro/)).
- **Lose:** stability complaints after the refresh ("crashed more in the past two days than in the entire year", [Reddit, 2026-11-09](https://www.reddit.com/r/windsurf/comments/1xrl2kn/the_latest_versions_of_devin_are_full_of_bugs/)) and the "feature lag vs Cursor" narrative.

**Rep guidance**

- **Don't lead with Desktop at Cursor/Grok Build accounts.** Lead with Cloud, Bots and Security, which run beside their IDE.
- **Lead with Desktop only in two cases:**
  - Legacy Windsurf seats (expansion).
  - Accounts that want one vendor for IDE + async + review.

---

## 3. Devin CLI

**What Devin sells:** a terminal agent (2026-04-27) with `/handoff` to Cloud. Cloud became reachable from the terminal on 2026-09-21.

| Competitor | Latest dated move | Notes |
|---|---|---|
| **Claude Code** | Cloud scheduled tasks (ex-routines); Agent Teams (experimental); Ship `/ship` (2026-11-23) | The HN benchmark for "best harness": "Claude Code has produced vastly better results than I was getting via Cursor or OpenCode" ([HN 2026-11-19](https://news.ycombinator.com/item?id=50555471)) |
| **Codex CLI** | `--cloud` + Agent Command Center (0.174.0, 2026-12-04; UNVERIFIED primary) | Same idea as Devin `/handoff` |
| **Antigravity CLI** | Replaced consumer Gemini CLI 2026-06-18 ([Google](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)) | "It is crushing my backlog" ([HN 2026-12-07](https://news.ycombinator.com/item?id=50792651)) |
| **Grok Build TUI 2.0** | `/import-claude`, `/resume-codex` and cloud send ([changelog](https://grok.com/product/build/changelog)) | Built explicitly to poach Claude Code and Codex sessions |
| **Copilot CLI**, **Kiro CLI**, **Factory Droid**, **Amp**, **OpenCode**, **Kimi Code 2.9**, **Mistral Vibe** | Continuous releases | Launch fatigue: "How many coding agents do we need?" ([HN 2026-12-05](https://news.ycombinator.com/item?id=50776039)) |

**Weakness to know**

- A Devin CLI user (2026-09-10) called it "easily the worst-in-class coding harness I've ever been subjected to using, rife with bugs" ([HN](https://news.ycombinator.com/item?id=49650669)).
- A Pro customer (2026-09-19) described a good workflow: "start locally from Devin CLI … then use /handoff" ([Reddit](https://www.reddit.com/r/CognitionLabs/comments/1wkir7w/20_devin_pro_free_swe2_my_experience_with_the/)).

**Rep guidance:** don't sell the CLI standalone against Claude Code. Sell **CLI → Cloud handoff** as the on-ramp to async work.

---

## 4. Devin Review (AI code review)

**What Devin sells:**

- Review on GitHub, GitLab, Bitbucket and Azure DevOps, with Autofix and security review.
- **Review 2.0 (2026-11-05):** a typical review costs "$0.25–$0.75" and is "up to 5x cheaper" (vendor) ([devin.ai](https://devin.ai/blog/devin-review-2)).

| Competitor | Latest dated move | Price | Traction | Threat |
|---|---|---|---|---|
| **GitHub Copilot code review** | Max tier + approvals GA, 2026-10-28 ([changelog](https://blog.github.com/changelog/2026-10-28-copilot-code-review-merge-with-confidence-with-max-and-approvals/)). Multi-model rebuild of the tiers: Max runs 8 reviewers across 3 models, ~12 min ([Help Net Security, 2026-12-01](https://www.helpnetsecurity.com/2026/12/01/github-ai-code-review-agents/)). Dependency scans 2026-12-03 | GitHub-reported medians: Lite $0.19, Balanced $1.18, Max $7.90 per review | 60M+ reviews; more than 1 in 5 GitHub reviews ([GitHub](https://github.blog/ai-and-ml/github-copilot/60-million-copilot-code-reviews-and-counting/)). `copilot-pull-request-reviewer[bot]` commented on ~7.4M public PRs (GitHub search 2026-12-09) | **Very high** |
| **CodeRabbit** | v2 harness + "Carrots" usage pricing, 2026-12-07 ([CodeRabbit](https://www.coderabbit.ai/blog/v2-review-harness-usage-based-pricing-model)). Verify beta (runs the app), 2026-11-18 | Usage-based ("Carrots", $1 each) | $100M ARR, 20k customers (2026-11-12) ([CodeRabbit](https://www.coderabbit.ai/blog/coderabbit-100-million-arr)). $143M at $1.5B (2026-08-12) ([BusinessWire](https://www.businesswire.com/news/home/20260812311754/en/CodeRabbit-Raises-%24143-Million-at-%241.5-Billion-Valuation-and-Introduces-Agentic-Change-Management)). ~11.3M public PRs with `coderabbitai[bot]` comments | **High** |
| **Greptile** | Cloud Environments (TREX runs the whole app), 2026-11-30. Codex partner plugin ([OpenAI](https://openai.com/index/greptile-code-review-codex-astra/)) | Credits $1/$3/$10 per review | $50M Series B at $750M (2026-10-19) ([Greptile](https://www.greptile.com/blog/series-b)). Reviews more than 1% of GitHub PRs daily (vendor). Nvidia, Coinbase. Martian F1 #1 | **High** |
| **Claude Code Review → Claude Ship** | Review GA 2026-10-15 ([Claude](https://claude.com/resources/articles/code-review-is-now-generally-available)). **Ship beta 2026-11-23**: Review + PR Steward + Claude Approvals (a policy file auto-approves) ([Claude](https://claude.com/resources/articles/introducing-claude-ship)) | Token-billed. Launched at ~$15–25 per review (per `exa_review.md`). Enterprise promo: at least $10k credits, claim by 2027-01-15 | `claude[bot]` commented on ~1.16M public PRs. **Not available under ZDR/HIPAA/CMK**; criticized on HN ([HN](https://news.ycombinator.com/item?id=50626520)) | **High** at Anthropic-standardized accounts |
| **Codex review** (connector) | Custom review rules; Codex Security Review | ChatGPT plans | Datadog: 1,000+ engineers. `chatgpt-codex-connector[bot]` commented on ~7.3M public PRs | High |
| **Grok Build Bugbot** | Usage billing since 2026-05-11 (~$1–1.50/run). Included in Premium and above for new X-subscription customers ([docs](https://docs.grok.com/build/agents-window/bugbot)). Graphite acquired (agreement 2025-12-19) | Bundled | 2M+ PRs/month (Jan 2026). `cursor[bot]` ~1.26M PRs | Medium–high |
| **Qodo** | Auto-approval workflows + Agent Session Review, 2026-11-18 ([Qodo](https://www.qodo.ai/blog/introducing-auto-approval-workflows-and-agent-session-review/)) | $30 for 2,000 credits (~19 reviews) | $70M Series B. Walmart, NVIDIA, Red Hat, Packsize | Medium |
| **cubic → Cohere** (2026-11-13), **Gitar → Sonar** (2026-05-21), **Macroscope**, **Kody** (Kodus), **Baz**, **Sourcery**, **Graphite**, **Ellipsis** (pivoted), **Gemini Code Assist** (new sales stopped 2026-10-09) | Consolidation wave | Various | cubic F1 #2 on Martian | Low–medium |

**Independent benchmark: be honest**

- **Fireworks' 2026-12-03 mirror of Martian CodeReviewBench (online track, 17,234 PRs, Oct 29–Nov 29).** F1 scores:
  - Greptile 64.8, cubic 63.3, Kody 60.8, CodeRabbit 60.6, Claude 60.0
  - Macroscope 59.3, Qodo 59.2, Copilot 58.6, Cursor 57.9, Codex 56.2
  - **Devin 55.3**, Gitar 54.8, Gemini 50.8
  - Source: [Fireworks](https://fireworks.ai/specialized-intelligence-index/benchmarks/code-review/martian-code-review-bench).
- **How to read it:**
  - The window is mostly **after** Review 2.0 (2026-11-05), so "that was the old version" is not a valid rebuttal.
  - It also predates CodeRabbit v2.
  - The "recall" metric means coverage of issues developers actually addressed, not all bugs.
  - Martian funded the work, and co-authors include Greptile- and Augment-affiliated people ([paper](https://doi.org/10.48550/arxiv.2611.26942)).
- **Vendor benchmarks to discount:** Greptile's 82% (July 2025), Qodo's 60.1% F1, Signal65 (CodeRabbit-sponsored) and GitHub's ReviewBench.

**Where Devin wins**

- Price per review. Vendor numbers: Devin $0.25–0.75 vs Copilot Balanced $1.18, Bugbot $1–1.50 and Claude Code Review ~$15–25 at launch.
- Review is attached to an agent that **fixes** (Autofix → Devin session).
- Multi-SCM support (GitLab, Bitbucket, ADO). Claude Ship is GitHub-only.
- A user reviews Claude-written PRs with Devin: "it does a great job" ([Reddit](https://www.reddit.com/r/windsurf/comments/1y4ibf8/anyone_else_still_on_the_original_10_windsurf/19tdrjr6l6cck/)).

**Where Devin loses**

- Independent detection quality (the Martian rank above).
- GitHub-native approvals and policy.
- Incumbency: Copilot review is "free" inside GitHub Enterprise.

**Rep guidance**

- **Never lead on review accuracy.** Lead on **review → fix loop + cost + non-GitHub SCMs**.
- Where CodeRabbit or Greptile is already installed, position Devin as the agent that **acts on** their comments, not as a replacement (TOOL-REVIEW-BOT).
- For Anthropic shops with ZDR/HIPAA: Claude Ship is excluded there. That is a real opening.

---

## 5. Devin Bots (persistent, outcome-owning teammates, 2026-11-17)

**What Devin sells:**

- Bots with their own memory, tools and a "Needs you" inbox. A Bot leads many Devins.
- Templates: Software Factory, QA Engineer, Android Engineer, Chief of Staff, Latency Optimizer, Product Engineer.
- Available on Max, Teams and Enterprise ([devin.ai](https://devin.ai/blog/introducing-devin-bots)).

| Competitor | Dated move | Closest overlap | Gap vs Bots |
|---|---|---|---|
| **Shared Kiro Crew** (AWS) | Kiro bots 2026-11-05 ([kiro.dev](https://kiro.dev/blog/crew-bots/)). **Crew for Teams 2026-11-30** ([kiro.dev](https://kiro.dev/blog/crew-for-teams/)): shared workspace, team memory/skills/schedules, own identity and budget, customer-infrastructure deploy | Near-identical concept | AWS-centric; spec-driven UX. Kiro says monthly users are ~9x YoY and names Delta, Ericsson, Nissan, Siemens, SmugMug (re:Invent claims; UNVERIFIED primary) |
| **GitHub Copilot projects + automations** | 2026-10-28: "give Copilot a goal", multi-repo parallel work, event/schedule automations that improve themselves | Goal-owning + recurring | Lives in GitHub; no cross-tool "teammate" identity |
| **Claude Code** cloud scheduled tasks + Agent Teams + Claude Tag (Slack) | Agent Teams are experimental and interactive only | Recurring jobs | Account-owned, not a team-owned persistent agent |
| **Grok Build** Automations + Projects | Automations with memory across runs (2026-03-05); multiplayer Projects (Nov) | Recurring + shared context | — |
| **Factory** Missions + Droid Computers + Automations | Missions (2026-02-26) run for hours or days; Computers persist state | Long missions | No single "owner" bot persona |
| **Replit Missions** | 2026-11-17: swarms with capped budgets + AI judge | Outcome + budget | App-builder audience |
| **OpenHands Teams**, **Warp Factories / Blueprints**, **Harness Cosmos**, **Islo**, **Amp Spaces/Boxes**, **Zencoder Zenflow Work** | Nov–Dec 2026 | "Software factory" framing | Mostly schedule/event-triggered, not persistent ownership (per `exa_coding.md`) |
| **OpenAI dots** (+ specialist dots) | Launched 2026-09-29 at DevDay; GPT-6.1 Terra added 2026-11-03 ([OpenAI](https://openai.com/index/introducing-dots/)). Always-on, own cloud computer, Slack/Teams, can start and manage Codex tasks. Specialist dots get their own identity; Microsoft Agent 365 integration planned | Persistent teammate that drives coding agents | General-purpose (not SWE-specific). One dot per user today; first dot included in Pro / Business Premium. Fortune (2026-11-17) frames Bots as competing with dots and Duet ([Fortune](https://fortune.com/2026/11/17/exclusive-cognition-bets-on-devin-bots-coding-agents-in-challenge-to-anthropics-duet-and-openais-dots)) |
| **Claude Duet** (Anthropic) | Research preview 2026-10-21, waitlist ([Claude](https://claude.com/resources/articles/claude-duet)) | Proactive agent with VM + browser | Consumer/SMB; Pro/Max/Ultra only, Team/Enterprise not included yet |
| **Capy Captains** | "One Captain orchestrates hundreds of agents… only tells you what needs you"; unified "Needs you" card 2026-12-04 ([capy.ai](https://capy.ai)) | Closest startup copy of Bots | Tiny team (~6, Aventure); targets Devin by name ([capy.ai/compare/capy-vs-devin](https://capy.ai/compare/capy-vs-devin)) |
| **Viktor**, **Manus 2.0** (general "AI employees") | Viktor $100M Series B at $2B, 2026-12-07 ([Viktor](https://viktor.com/press/viktor-series-b)); Manus 2.0 2026-09-28 (Exa run) | Slack/Teams teammate budget | Not software engineers |
| **Internal builds**: Stripe Minions, Shopify River, Uber Minion, Spotify Honk | Stripe: 1,300+ agent-written merged PRs/week (2026-02-19). Shopify River: 61% of merged mobile PRs (2026-10-22) | The "we built our own" objection | High maintenance cost, not disclosed |

**Sentiment**

- Positive (customer, self-reported): Talofa/Jenny Xu went from "50 PRs a week" to "1,900" ([X, 2026-11-17](https://x.com/xujennyc/status/2122736068072198168)). She now works at Cognition, so treat it as affiliated.
- Negative: "Devin bots are weird. They can't pick up tasks, decide who is in charge, decide what to escalate" ([X, 2026-11-19](https://x.com/vhailors/status/2123462856624779692)).
- Cognition's reply: the "Needs you" inbox ([X, Walden Yan, 2026-11-25](https://x.com/walden_yan/status/2125737130735575078)).

**Rep guidance**

- Bots are Devin's most differentiated launch, but **AWS shipped the same concept 13 days later**.
- At AWS-committed accounts, expect "Kiro Crew is included in our EDP".
- Counter with: model-agnostic Fusion, the multi-surface teammate (Slack, Teams, text, calls) and non-AWS repos.
- Also note that Devin is itself available inside AWS Transform (2026-12-02), so it is an AWS partner, not an enemy.
- **At ChatGPT Enterprise accounts, expect "we'll just use dots".** Counter: dots are general-purpose and per-user today (specialist dots are in pilots). Bots are SWE-specific, team-owned and model-agnostic, with budgets per Bot. Devin also runs GPT models.

---

## 6. DeepWiki / Ask Devin / Codemaps (codebase understanding)

| Competitor | Dated move | Notes |
|---|---|---|
| **Google Code Wiki** | Preview 2025-11-13 ([Google](https://developers.googleblog.com/en/introducing-code-wiki-accelerating-your-code-understanding/)) | Free public wikis; the direct DeepWiki clone |
| **Sourcegraph Deep Search** | GA with role-based permissions ([Sourcegraph](https://sourcegraph.com/blog/deep-search-goes-ga-now-with-role-based-permissions)). Cody ends 2027-01-31 | Enterprise, permission-aware code Q&A |
| **GitHub Copilot Spaces** | GA 2025-09-24; API GA 2026-05-18 | Bundled |
| **Moderne Moddy / Code Search** | 2026-11-05. Morgan Stanley: 5,000 users ([Moderne](https://moderne.ai/blog/moderne-code-search-launch)) | Multi-repo, large estates |
| **Swimm 2.0** | Understanding platform for modernization ([Swimm](https://swimm.io/blog/swimm-2-0-the-understanding-platform-for-ai-modernization)) | Legacy-focused |
| **Context7** (Upstash) | 170k libraries; source tools 2026-12-02 | Docs for agents (MCP) |
| **Mintlify Autopilot**, **Glean code search**, **Greptile API**, **CoreStory V3** | Various | Adjacent |
| Open source: **deepwiki-open** (~18.6k stars), **OpenDeepWiki** (~3.7k) | — | Self-hosted clones |

**Rep guidance**

- DeepWiki is a **top-of-funnel asset**, not a revenue battle. 12,800 READMEs carry the DeepWiki badge (`intent-signals.md`).
- Use a prospect's public DeepWiki page as an opener, then sell Ask Devin Deep Mode or Devin sessions grounded in it.

---

## 7. Devin Security (Review security, Swarm, Code Scans, Security 2.0, Threats, Security Bot)

**What Devin sells:**

- Security Swarm (2026-07-01). Cognition's vendor-run eval: recall 72% at $90/run vs Claude Security 68% and Codex Security 48%.
- Security 2.0 (2026-10-26), with $100M+ in credits.
- The Corridor team joined (2026-10-28).
- Threats (2026-11-18) and Security Bot (2026-12-04).
- About 20% of Devin sessions involve security work (2026-12-03).

| Competitor | Dated move | Price / traction | Threat |
|---|---|---|---|
| **GitHub Code Security** (CodeQL + Copilot Autofix) | Agentic autofix GA 2026-10-15 ([changelog](https://blog.github.com/changelog/2026-10-15-agentic-autofix-for-code-scanning-alerts-general-availability/)) | $30/active committer | **Very high** (incumbent) |
| **Claude Security** | Public beta 2026-04-30. Mythos 5 in Claude Security. Plugin triage 2026-11-24 ([Claude](https://claude.com/resources/articles/claude-security-public-beta)) | Token-billed | High |
| **OpenAI Codex Security** (ex-Aardvark) + **Daybreak** | Codex Security research preview. Daybreak Red Team early access 2026-11-12 ([OpenAI](https://developers.openai.com/blog/scaling-cyber-defenders-with-daybreak)). GPT-6 Cyber $20/$100 per M tokens | — | High |
| **AWS Continuum** (code vulnerabilities, supply chain, threats, agents) | Expanded at re:Invent 2026-12-01 ([AWS](https://aws.amazon.com/blogs/aws/aws-is-making-a-higher-standard-of-security-possible/)) | IBM, Infor named | High in AWS shops |
| **Google**: CodeMender (managed preview 2026-11-04), Big Sleep, Wiz (closed 2026-03-11, $32B), Wiz Green agent (GA 2026-11-30) | — | — | Medium–high |
| **Microsoft MAI Cyber 2 Flash** / Security Copilot agents | Ignite 2026-11-17 | — | Medium |
| **AppSec incumbents adding agents**: Snyk (Agent Fix, Evo), Semgrep (Agentic AppSec, 2026-11-12), Checkmarx Assist, Veracode Fix Patch Agent (2026-12-04), Endor AURI, Socket Zero (2026-12-03), Cycode | — | These are also **Devin's input sources** in the Vulnerability Remediation Program | Medium (and partners) |
| **Aikido** (Infinite + AutoFix) | $370M at $4B, 2026-12-03 ([TechCrunch](https://techcrunch.com/2026/12/03/aikido-quadruples-its-valuation-to-4b-becoming-europes-most-valuable-cybersecurity-startup/)) | Mid-market AppSec + pentest | High (mid-market) |
| Remediation specialists: **Corgea**, **Pixee**, **DryRun**, **Arnica**; **Mobb** (shutdown announced 2026-09-25) | — | — | Low |

**Rep guidance**

- Security is Cognition's fastest-growing use case. The opening is **backlog burn-down**: Devin ingests Snyk, Semgrep, Wiz or Checkmarx findings and opens fixes. Pitch "make your scanner's backlog go to zero", not "replace your scanner".
- Against GitHub Code Security, say: "Autofix fixes CodeQL alerts in GitHub. Devin fixes findings from every scanner, across GitLab and ADO, with environment-aware prioritization."
- Treat the Swarm eval as vendor-run. Offer a bake-off on the customer's repo.

---

## 8. Devin Red Teaming (GA 2026-12-07)

**What Devin sells:** an agent swarm that attacks running apps, proves each finding and opens fix PRs. One free test per org through Jan 2027. Pilots: Parallel, Pylon, Gumloop ([devin.ai](https://devin.ai/blog/red-teaming)). Cognition says Pylon saw "0 false positives" (vendor, [X](https://x.com/cognition/status/2129981633893970014)).

| Competitor | Dated move | Price / funding | Notes |
|---|---|---|---|
| **XBOW** | Autonomous Exposure Management 2026-09-24 ([XBOW](https://xbow.com/blog/introducing-autonomous-exposure-management)). $250k Chrome full-chain bounty (X, 2026-10-13) | From ~$4k/test. $120M Series C + $35M extension, valued over $1B ([XBOW](https://xbow.com/news/xbow-raises-120m-to-scale)) | Category leader in mindshare. Doyensec (Aikido-sponsored) found Aikido 49 TP / 2 FP vs XBOW 31 / 1 ([Doyensec, 2026-05-27](https://blog.doyensec.com/2026/05/27/aikido-xbow.html)) |
| **AWS Continuum for penetration testing** | Continuous per-deploy pentest + threat modeling **GA 2026-12-01** ([AWS](https://aws.amazon.com/about-aws/whats-new/2026/12/continuum-continuous-pentest-ga/)) | AWS metered | A CI/CD gate in the customer's AWS account. Very sticky |
| **Horizon3 NodeZero WebApp** | 2026-07-29 ([Horizon3](https://horizon3.ai/news/press-release/nodezero-webapp-launch/)) | $250M at over $2B ([Horizon3](https://horizon3.ai/news/press-release/horizon3-raises-250m-series-e-at-2b-valuation-to-lead-the-ai-vs-ai-cybersecurity-era/)) | Infrastructure pentest incumbent |
| **Pentera Apps** | 2026-11-18 ([Pentera](https://pentera.io/press-release/pentera-apps-unveiled-for-agentic-web-app-and-api-pentesting/)) | $100M ARR | Enterprise validation |
| **RunSybil** | Continuous Coverage 2026-10-29 ([RunSybil](https://www.runsybil.com/blog/introducing-continuous-coverage-test-every-change-with-sybil)) | $40M (Khosla) | Customers include **Cursor**, Notion, Baseten |
| **Aikido** agentic pentest | Included in Infinite | $4B | Mid-market |
| **OpenAI Daybreak Red Team** | Early access 2026-11-12 | — | A lab-native rival |
| Others: Escape (continuous, 2026-11-19), Novee (infra, 2026-12-02), Hadrian ($40M), depthfirst ($80M at $580M), Bugcrowd Pathseeker GA (2026-11-17), HackerOne Agentic PTaaS, Synack + NetSPI (merged 2026-10-05), Terra (Palo Alto Networks reportedly in talks, 2026-11-22, UNVERIFIED), Strix / Shannon (OSS), Method Security ($140M at $1.4B, 2026-12-03), Armadin ($255.5M) | — | — | Crowded and well-funded |

**X reactions to the launch**

- "Any benchmarks comparing it to other vendors in the field?" ([X](https://x.com/kfirgollan/status/2129995907168911623))
- "I really want to see how you solve for large architecture risk" ([X](https://x.com/efree_security/status/2129997717883793608))
- "it should be blackbox not red teaming" ([X](https://x.com/theaanuragg/status/2130163872627826910))

**Rep guidance**

- **Lead with "finds AND fixes".** Opening the PR is the differentiator; XBOW, Horizon3 and Pentera report findings.
- Use the **free test** as the wedge.
- Expect CISOs to ask for an XBOW head-to-head and a scope/rules-of-engagement document.
- Don't call it a replacement for a human red team; a practitioner already pushed back on the name.

---

## 9. Devin Oncall (GA 2026-10-15)

**What Devin sells:**

- Alert Responders and Support + Bug Responders. Customers: Reducto, RV Tech, AngelList, Modal.
- The 100% claim was on the **17-fault SREGym-Lite** set, vendor-run. CloudThinker also reached 100% ([devin.ai](https://devin.ai/blog/introducing-devin-oncall); `exa_sre.md`).
- The TierZero team joined 2026-07-20.

| Competitor | Dated move | Price | Traction |
|---|---|---|---|
| **ResolveAI** | SRE-1 (27B) + **Primary On-call GA 2026-11-18** ([Resolve](https://resolve.ai/news/introduces-SRE-1-model-and-primary-on-call)). CloudWatch Omni 2026-11-30 | Token-based ($4/$20 per M); 1 Resolve Unit = $1 | $40M at $1.5B (Apr). Coinbase, DoorDash, Figma, MSCI, Nasdaq, Salesforce (70%+ closed in a dark launch), SAP, Zscaler |
| **Traversal** | Workers extended to pre-merge review + rollback, 2026-12-01 ([BusinessWire](https://www.businesswire.com/news/home/20261201181913/en/Traversal-Expands-AI-SRE-Workers-to-Cover-the-Full-Outer-Loop-of-Software-Development)) | Unknown | $120M at $1B (2026-11-03). Nubank, Harvey, DigitalOcean, PepsiCo |
| **Datadog Bits AI SRE / Autonomous Ops** | Scout 1.0 model 2026-10-15. Autonomous Ops GA 2026-11-30 (remediation in preview) ([Datadog](https://www.datadoghq.com/blog/bits-ai-autonomous-ops/)) | ~$2.50 per investigation (Datadog-reported) | Owns the telemetry |
| **PagerDuty Paige** + PD Reliability Platform | GA 2026-11-03 ([PagerDuty](https://www.pagerduty.com/newsroom/pagerduty-2026-fall-launch/)). MCP server GA 2026-12-08 | Platform $2.8k–$48k/yr | Owns the page. TELUS, LiveRamp |
| **AWS Ops Agent** (ex-DevOps Agent) | Renamed and expanded 2026-12-02 ([AWS](https://aws.amazon.com/blogs/mt/aws-ops-agent-evolution-of-aws-devops-agent/)) | $0.0083/active agent-second | Audible, Nubank |
| **Azure SRE Agent** | AWS + GCP support 2026-11-18 | 4 AAU/agent-hour + tokens | InEight, Ecolab |
| **incident.io** Investigations, **Rootly**, **Cleric** ($5/investigation), **NeuBird**, **Komodor Klaudia**, **Causely**, Grafana / New Relic / Dynatrace / Splunk agents | Various 2026 | — | — |
| **Claude Tag** / Claude Managed Agents (Splunk, PagerDuty MCP); **Codex** (Datadog, LogicMonitor MCP) | — | — | Labs are partnering into SRE rather than building a product |

**Sentiment**

- Positive: Reducto's CTO said it "Dramatically reduced the amount of late night pages" ([X, 2026-10-15](https://x.com/raunakdoesdev/status/2110831299527070065)). He is a customer.
- Skeptical: "How do you keep 'recovered' separate from 'explained'?" ([X](https://x.com/alexkoumpas/status/2110821820509409393)).

**Rep guidance**

- Devin's edge is that **it can write and ship the code fix**. Resolve, Traversal and Datadog diagnose and mitigate; their code fixes are previews or handoffs.
- Pitch: **"Keep Datadog/PagerDuty as the alert source. Devin closes the loop into a PR."**
- Don't cite the SREGym 100% without "Lite, 17 faults, vendor-run".

---

## 10. GPU VMs and game development (2026-12-02)

**What Devin sells:**

- A 16 GB NVIDIA T4 per VM, so Devin can build, render, playtest and fix.
- Credits: over $9k for indie studios, up to $65k for fast-growing games (these are promos, not the GPU price).
- Cognition acquired Talofa Games; Jenny Xu leads Devin for Gaming ([devin.ai](https://devin.ai/blog/devin-gets-a-gpu); [GamesBeat](https://gamesbeat.com/how-jenny-xu-became-an-ai-believer-sold-talofa-games-and-now-runs-devin-for-gaming-exclusive/)).

| Competitor | Dated move | Price | Notes |
|---|---|---|---|
| **Unity AI** (Ask/Plan/Agent in Unity 6) | Open beta 2026-05-05. Asset Store generators + CLI 2026-11-23 ([Unity](https://unity.com/blog/unity-asset-store-ai-generators-coding-agents)) | $10/mo for 1,000 credits (Personal); included in Pro/Enterprise | In-editor incumbent. Unity Spark is closed beta |
| **Epic / Unreal** | UE 5.9 Preview 2: experimental Assistant + MCP. Fortnite v44.00: bring your own coding agent | Allowance or BYO key | Lets Claude Code or Codex drive the engine |
| **Roblox Assistant + Studio MCP**, Cube 4D | Feb–Sep 2026 | — | Platform-native |
| **Ramen Aura** (ex-Coplay) | Aura 1.0 2026-09-09 (Unity + Unreal, verification agent) | $10 / $40 / $200 | The closest startup analog |
| Asset tools (not code): Scenario, Ludo.ai, Layer.ai; runtime: NVIDIA ACE, Inworld; world models: Genie 4, Microsoft Muse | — | — | Adjacent; don't position against these |

**X reaction:** "does it actually playtest or just check that the game doesn't crash?" ([X, 2026-12-02](https://x.com/toriodev/status/2128180763715596438)).

**Rep guidance**

- Target studios with Unity, Unreal or Godot hiring for gameplay/tools engineers plus CI pain.
- **Buyer test:** reproduce a rendering bug in *their* build, submit a diff, replay the scene.
- Don't over-claim "playtesting".

---

## 11. Modernization (COBOL / mainframe, .NET, Java, Databricks migrations)

**What Devin sells:**

- Devin in AWS Transform (2026-12-02). Mercedes-Benz: 200k COBOL lines; "8 months of work in 8 days" (Cognition/AWS-reported) ([Amazon](https://press.aboutamazon.com/aws/2026/12/cognition-launches-devin-in-aws-transform-to-help-enterprises-modernize-more-software-at-scale)).
- Devin for Databricks Migrations (2026-11-19).
- SI partners: Infosys, Cognizant, LTM.

| Competitor | Dated move | Pricing model | Notes |
|---|---|---|---|
| **AWS Transform** (also a partner) | Mainframe build agent preview 2026-11-29 ([AWS](https://aws.amazon.com/about-aws/whats-new/2026/11/aws-transform-mainframe-build-agent/)). .NET 11 | $0.035/agent-minute (custom) | Channel **and** competitor |
| **IBM Bob Premium Package for Z** | GA 2026-07-09; self-hosted 2026-09-30 | Bobcoins | Owns the mainframe relationship |
| **Google MAT + Dual Run** | Intesa Sanpaolo | — | — |
| **Microsoft GitHub Copilot app modernization** + Azure Migrate | — | Copilot credits | .NET / Java upgrades |
| **Blitzy** | Microsoft collaboration 2026-11-05 ([Blitzy](https://blitzy.com/blog/blitzy-announces-collaboration-with-microsoft)) | $500k–$10M+ projects | $200M at $1.4B (2026-05-05) |
| **Mechanical Orchard Imogen** | "Priced on proof" 2026-10-22 ([MO](https://www.mechanical-orchard.com/insights/priced-on-proof)) | Pays on verified equivalence | SulAmérica |
| **Moderne** (OpenRewrite, Moddy) | 2026-11-05 | — | Allstate, Choice, Walmart; Morgan Stanley |
| **CoreStory V3** | 2026-11-17. NTT DATA: 11M COBOL lines ([BusinessWire](https://www.businesswire.com/news/home/20261117234089/en/CoreStory-V3-Opens-the-Enterprises-Most-Critical-Systems-to-AI-Coding-Agents)) | — | Code intelligence |
| **Code Metal** | $125M; $80M Pentagon contract ([Fortune](https://fortune.com/2026/08/14/code-metal-lands-80-million-defense-tech-deal-with-pentagon-modernize-military-wargaming/)) | — | Defense / embedded |
| **Datafold** (Databricks migrations) | Databricks delivery partner | Fixed price by object volume | Direct rival to Devin for Databricks |
| **Sourcegraph Agentic Batch Changes** | GA 2026-09-14; **pay only for merged changesets** ([Sourcegraph](https://sourcegraph.com/blog/agentic-batch-changes-pricing)) | Per merged change | Canva |
| Hypercubic ($5.3M), mLogica ($2.75/line), Rhino.ai, Kodesage, Swimm, Mistral Vibe (40k-line Fortran) | — | — | Niche |
| SIs: Accenture, Infosys Topaz, TCS, Wipro, Cognizant (Claude on AgentCore), HCLTech (watsonx), Thoughtworks CodeConcise | — | Fixed-bid / value-based (CI&T: 40% of new Q3 engagements value-based) | Partners and competitors |

**Rep guidance**

- Lead with the **AWS Transform + Devin** co-sell and the Mercedes proof.
- Against IBM, be candid: Devin is strongest where the target is Java/cloud and the team wants an agent, not a services project.
- Against outcome-priced specialists, use the **Productivity Guarantee** (§15).
- Ask procurement to price every supplier against the same acceptance test.

---

## 12. Test generation / QA (QA Engineer Bot)

**What Devin sells:** the QA Engineer Bot **template** (2026-11-17). It tests each PR in a real browser and posts a video. It does not promise to maintain a regression suite.

| Competitor | Dated move | Price | Notes |
|---|---|---|---|
| **QA Wolf** | AI failure investigation (2026-10-20); real-iPhone Apple Pay tests (2026-12-03) | From $50/month; managed service quoted | Vendor-run eval: 93% vs Claude Code 78% and Codex 74%. $57M raised |
| **Momentic (Mo)** | Exploratory QA launch 2026-09-28; Launch HN 2026-11-02, 168 points ([HN](https://news.ycombinator.com/item?id=50339913)) | Free with $50 usage; Scale $500/month | Notion, Xero, Webflow, Retool. The Launch HN post compared its cost per bug against Codex, Claude Code and Devin (vendor claim; see `hn_devin_out.txt`) |
| **Ranger** | PR-diff browser checks + humans | Quoted | Suno, Clay, Dust. The closest to the Devin QA Bot |
| **CodeRabbit Verify** / **Greptile Cloud Environments** | 2026-11-18 / 2026-11-30 | — | Review vendors moving into "run the app" |
| **Meticulous** ($15M A), **Spur**, **Checksum**, **mabl** (Jira → agent 2026-12-07), **Diffblue** (Java/Python unit tests), **Antithesis** (deterministic simulation; $105M), **TestMu KaneAI** (Kane Exploration 2026-11-30), **BrowserStack**, **Applitools**, **Datadog Bits Testing** (ex-Propolis), **Kerno** | — | — | Octomind **closed** (mid-2026) |

**Rep guidance:** position the QA Bot as **verification of agent-written PRs**, not as a QA-team replacement. Where QA Wolf or mabl own the suite, Devin fixes what their suites catch.

---

## 13. API, integrations and "build your own Devin"

**What Devin sells:**

- REST API, MCP Marketplace, enterprise Plugins (with BlackRock).
- Per-org plugin targeting (2026-12-04).
- Surfaces: Slack, Teams/M365, Jira, Linear, Pylon. Outposts.

| Alternative | Dated move | Pricing | Note |
|---|---|---|---|
| **Claude Agent SDK + Managed Agents** | Managed Agents beta 2026-04-08; Bedrock 2026-12-02 | Tokens + $0.08/session-hour | Spotify Honk and Xcode 26.3 embed it |
| **OpenAI Agents SDK / Agents API** | Agents API beta 2026-09-10. AgentKit Agent Builder ended 2026-11-30 | Tokens + tools | CVS Health |
| **AWS Bedrock AgentCore** | New Runtime default 2026-11-12; evaluator price cut 10x 2026-12-01 | Metered | Devin in AWS Transform runs on it |
| **Microsoft Foundry Agent Service**, **Google ADK / Gemini Enterprise Agent Platform**, **Cloudflare Agents** | Ignite 2026-11-18; ADK 2.0 2026-11-19 | Metered | — |
| **LangChain Open SWE** (MIT) | 2026-03-17. LangChain $300M at $3B (2026-11-13) | Free + your inference | The internal-agent starter kit |
| **Sandboxes**: Modal (VM sandboxes GA 2026-10-01; $750M at $15.75B; **Cognition is a customer**), E2B, Daytona ($60M at $1B), Hoplite ($5.5M), RWX, Blacksmith | — | Per second | Suppliers to both Devin and DIY builders |
| **Warp Oz/Factories**, **OpenHands**, **Grok Build Agents SDK**, **Harness Cosmos** | — | — | Orchestration layers |

**Internal-build proof points to expect in objections:**

- Stripe Minions: 1,300+ merged agent PRs/week, 2026-02-19 ([Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2)).
- Shopify River ([Shopify](https://shopify.engineering/under-the-river)).
- Uber: over 70% of PRs from agents, local and cloud combined ([Uber](https://www.uber.com/us/en/blog/efficient-software-factory/)).

**Rep guidance:**

- Sell **build vs buy on fully loaded cost**: credentials, images, test infrastructure, failure recovery and on-call for the agent platform.
- Cite Cognition's partnerships with Modal and AWS AgentCore: "we're built on the same primitives you'd buy, already integrated."

---

## 14. SWE models (SWE-1.x → SWE-2, SWE-2 Flash, SWE-2.1 + Cyber)

| Model | Date | Claim (by whom) | Relevance |
|---|---|---|---|
| **SWE-2 Flash** (Cognition) | 2026-11-04 | 3x speed at 1/5 the price of SWE-2. Terminal-Bench 4.0 20.0 vs SWE-2 27.3 (vendor-run) | The cost tier |
| **SWE-2.1 / Cyber** | 2026-11-24 | ExploitBench 80% (vendor-run) | Powers Red Teaming |
| **MAI Code 2 / Code 2 Flash** (Microsoft) | 2026-11-17 | Microsoft says 98% of GPT-6.1 Sol's performance at 40% of the cost, measured at a **50% promo price until 2027-05-17**. Greyhound: "the gap narrows sharply once the promotion ends" ([InfoWorld](https://www.infoworld.com/article/4250152/microsoft-launches-mai-code-2-models-to-challenge-openai-and-anthropic-in-ai-coding.html); [Microsoft AI](https://microsoft.ai/news/introducing-mai-code-2-and-mai-code-2-flash/)) | Default-on in Copilot. Also coming to OpenCode, Kilo and OpenRouter |
| **Amazon Ergo** (open weights) | 2026-12-01 ([kiro.dev](https://kiro.dev/blog/ergo/)) | — | Bundled into Kiro |
| **GPT-6.2 Astra/Sol** | 2026-11-17 | METR: GPT-6 Astra horizon ~40h (CI 13–2,645) ([METR](https://metr.org/blog/2026-11-20-q4-2026-capability-update/)) | Also available inside Devin |
| **Claude Opus 5.5 / Fable 5.2 / Mythos 5.2** | Nov 2026 | Terminal-Bench 4.0: Opus 5.5 + Claude Code 64.8% | Also available inside Devin |
| **Gemini 4 Neon/Carbon**, **Kimi K3.1**, **Devstral 2**, **Poolside Laguna**, **Qwen** | Oct–Nov | — | Open/cheap tier |

**Benchmark harness controversy:**

- On 2026-11-09 an HN commenter complained that Cognition's **FrontierCode 2.0** is "the only model forced to use Devin CLI" for Gemini, while other models get their preferred harness ([HN](https://news.ycombinator.com/item?id=50430137)).
- Expect this objection whenever FrontierCode is cited. FrontierCode is Cognition-authored, so always label it vendor-run.
- **Correction:** a separate 2026-10-28 claim that the Artificial Analysis Index runs models through Devin's harness was **retracted by its author**: "AA runs using their own harness" ([HN](https://news.ycombinator.com/item?id=50269895)). Don't repeat it.

**Rep guidance:**

- Don't sell SWE models as a standalone product. Sell **Fusion routing** (cheap model for routine work, frontier for hard work) as the answer to MAI Code 2 economics.
- Never compare SWE-2 Flash to MAI Code 2 numerically; the harnesses differ.

---

## 15. Productivity Guarantee and pricing

**Devin:**

- The AI Productivity Guarantee (2026-06-04) is a **credit remedy capped at $10M**, estimated by Cognition's own value estimator, for Enterprise at scale. It is not cash back ([cognition.com](https://cognition.com/blog/ai-guarantee)).
- Self-serve plans: Free / Pro $20 / Max $200 / Teams $80 flat.

| Rival pricing / risk-transfer | Detail |
|---|---|
| **GitHub Copilot included in GitHub Enterprise** (2026-11-03) | Seat access included; usage paid in AI credits ($0.01). $10 standalone for non-GHE users. Fusion 30% off through 2026-12-31 |
| **Claude Code** | Pro $20 / Max $100 / Ultra $200 (no five-hour limit for verified accounts). Team $25/$125 |
| **Codex** | Business $20/seat. Enterprise token rate cards |
| **Grok Build** | X subscription $8–$200. Teams $30/$100/$200 |
| **Kiro** | $20–$200; Team $20/seat with 500 credits; overage $0.04/credit |
| **Factory** | $60/team + $40/user |
| **Warp Factories** | $3–3.50/agent-hour |
| **Sourcegraph Agentic Batch Changes** | Pay per **merged changeset** |
| **Mechanical Orchard** | Billed on **verified behavioral equivalence** |
| **Datafold** | Fixed price + guaranteed timeline |
| **EXEKOVA / Koduo** | $19 per accepted task / bounty refund (small scale) |

No public competitor matches an annual engineering-value test with a $10M credit cap (per `exa_modern.md` §4). That is a real differentiator, but competitors will call it "credits, not cash".

**Pricing pain (public, recent)**

- "I cancelled my subscription of max ($200) … ran through close to 25–30% weekly quota in just 3–4 prompts" ([Reddit, 2026-11-13](https://www.reddit.com/r/CognitionLabs/comments/1xv4krb/they_have_removed_auto_refresh_of_limit_usage_on/)).
- "We have retired our org account due to the quotas, migrated all to Claude" ([Reddit, 2026-11-24](https://www.reddit.com/r/windsurf/comments/1y0w1or/what_happened_with_the_quota/19t4v723k2dts/)).
- "Devin charges a premium markup and has switched their default model to a very cheap, low quality model" ([HN, 2026-11-20](https://news.ycombinator.com/item?id=50583225)). Cognition staff replied that this is not true: Normal mode uses Opus 5.5 / GPT-6.2 Sol, SWE-2 only in Lite, and overage is at API pricing ([HN](https://news.ycombinator.com/item?id=50585090), [HN](https://news.ycombinator.com/item?id=50585181)).

**Rep guidance**

- At enterprise level, lead with **hierarchical budgets + efficiency cost controls + the Guarantee**.
- Proactively show the usage dashboard; quota opacity is the #1 self-serve complaint.
- Never quote old Windsurf or ACU prices.

---

## 16. Newer / other products and their rivals

| Devin product | Rivals |
|---|---|
| **Devin Apps** (2026-11-13; private internal apps) | Grok Build Apps (2026-11-05), Replit, Lovable (run-rate above $600M, 2026-09-24, [TechCrunch](https://techcrunch.com/2026/09/24/lovables-annualized-revenue-crosses-600m-as-vibe-coding-takes-off)), Bolt, Retool. Low priority for enterprise reps |
| **DANA** (data analyst) | Hex, Databricks Genie, Snowflake Cortex (**not researched this pass; UNVERIFIED**) |
| **Databricks migrations** | Datafold (fixed price), Databricks partners, SIs |
| **Outposts** (customer hardware) | Factory BYOM Droid Computers, Grok Build customer-hosted agent machines (2026-09-02), OpenHands self-hosted, Kiro Crew on customer infrastructure |
| **Mobile / Teams / text surfaces** | Copilot (Teams/GitHub Mobile), Claude Tag (Slack), Kiro Crew (Slack/Teams), Codex Team Tasks |

**The Factory vs Cognition dispute (know it, never raise it)**

- On 2026-09-30 Factory CEO Matan Grinberg alleged that adviser Chris Degnan shared information with Cognition. Degnan became Cognition's CRO the same day.
- Degnan, Scott Wu and Cognition CLO Paul Grewal all denied wrongdoing. Vinod Khosla called Factory a "struggling second tier competitor" ([TechCrunch](https://techcrunch.com/2026/09/30/factory-ceo-just-accused-his-vc-board-advisor-of-spying-for-cognition/); [Business Insider](https://www.businessinsider.com/ai-coding-rivals-factory-and-cognition-feud-over-top-hire-2026-9); [TNW/Bloomberg](https://thenextweb.com/news/factory-cognition-ceos-feud-degnan)).
- **If a prospect raises it,** say only: "Both sides have commented publicly; I'd rather show you a bake-off on your tickets." Never forward the drama.

---

## 16a. Long-tail and emerging agents (added 2026-12-09)

**Why this section exists**

- The first pass over-indexed on incumbents. It missed Capy, which markets itself directly against Devin, and it missed the lab "general agents" (OpenAI dots, Claude Duet).
- This pass enumerated tools first, then verified them:
  - YC 2024–F26 lists, Show/Launch HN, Product Hunt, VC maps and awesome-lists.
  - Funding news and three structured Exa sweeps.
- The result is about 430 tools. **Full list: `competitor-roster.md`.** Below are the ones worth a rep's attention, all hand-checked on 2026-12-09.

| Tool | Devin product hit | What's new (dated) | Price / funding (sourced) | Threat | Detect |
|---|---|---|---|---|---|
| **OpenAI dots** | Bots | Always-on agents with own cloud computer; Slack/Teams; start and manage Codex tasks; launched 2026-09-29 ([OpenAI](https://openai.com/index/introducing-dots/)) | First dot included in Pro / Business Premium | **H**: bundled into ChatGPT seats; Fortune frames Bots vs dots | ChatGPT Business Premium/Enterprise rollouts |
| **Capy** (YC F24, ex-Scrapybara) | Cloud, Bots, Review | Captains orchestrate many agents; "Needs you" card (0.11.0, 2026-12-04); cloud phones for mobile testing (2026-10-28); "Switch from Devin" and "Switch from Devin Review" pages | Free / Lite $20 / Pro $100 / Max $200 **per org, $0 seats**; BYO Codex/Copilot/SuperGrok at zero markup ([pricing](https://capy.ai/pricing)). ~$500K seed (Tracxn/Fundup); ~6 staff (Aventure) | **M-H**: names Devin and copies Bots at a lower price; tiny team | `capy-ai[bot]` (1,870 authored / 35,242 commented PRs) |
| **Claude Duet** | Bots (partial) | Proactive agent with VM + browser; research preview 2026-10-21 ([Claude](https://claude.com/resources/articles/claude-duet)) | In Pro/Max/Ultra; not Team/Enterprise yet | **M**: watch for an Enterprise or Claude Code tie-in | Claude seats |
| **Meta Muse Code** | CLI, Cloud | Terminal agent on Muse Spark 1.2, 2026-08-05 ([Meta](https://research.meta.ai/blog/introducing-muse-code-and-muse-spark-1-2)); Meta bought Conductor 2026-11-04 | Not verified | **M**: fourth lab harness; distribution unclear | JD mentions |
| **Tembo** | Cloud, Bots, Review | Runs Claude Code, Codex, Cursor, Amp and OpenCode in cloud VMs from issues, alerts and Slack; changelog 2026-12-04 | Pro $60 (incl. $90 usage) / Max $200 (incl. $400); $20M raised ([about](https://www.tembo.io/about)) | **M**: harness-agnostic, cheap, platform buyers | `tembo[bot]` (3,296 / 3,482) |
| **Paradev** (ex-Superset, YC P26) | Desktop | OSS parallel-agent desktop; renamed + $11.5M seed (USV) 2026-10-26 ([blog](https://paradev.com/blog/superset-is-now-paradev)) | CEO claims 100k+ devs, "1 in 8 Fortune 500" (vendor) | **M**: neutral "home screen" for all agents | Developer-level only |
| **Kilo Code** | Desktop, CLI, Cloud, Review | 3M+ downloads (vendor, 2026-05-29); cloud agents + review bot | $8M seed 2025-12-10 | **M**: large OSS base; review bot at volume | `kilo-code-bot[bot]` (7,556 / 148,622) |
| **OpenCode** (Anomaly) | CLI, build-your-own | 2.0 turns it into a background service (~2026-10-17) | Free OSS; 650k monthly users within 5 months (TFN, 2026-01-13) | **M**: default base for in-house Devins | `opencode.json` |
| **GitLab Duo Agent Platform** | Cloud, Review, Security | GA 2026-01-15 for Premium/Ultimate ([GitLab](https://about.gitlab.com/blog/gitlab-duo-agent-platform-is-generally-available/)) | GitLab Credits (usage) | **M**: "already in my license" at GitLab shops | GitLab SCM |
| **Sentry Seer** | Oncall | Debugging agent expanded to local dev + review, flat price, 2026-01-27 ([Sentry](https://sentry.io/about/press-releases/sentry-expands-seer-ai-debugging-agent/)); review part deprecated 2026-12-08 (Exa run) | Paid Sentry plans | **M**: owns the error stream | Sentry SDK |
| **Entire** (ex-GitHub CEO) | Review surface | Agent-native Git forge; "Trails" replace PRs; launched 2026-10-26 ([Entire](https://entire.com/blog/the-git-forge-for-agent-human-collaboration)) | $60M seed at $300M (2026-02-10) | **M**: could move review off GitHub PRs; partner or rival | Repos on Entire |
| **Cosine** (Genie / Lumen) | Cloud, Modernization | UK Sovereign AI programme cohort (2026-04-17); own Lumen models; air-gapped | $8M raised (Tech.eu) | **L-M**: UK public sector and regulated, air-gapped deals | UK procurement |
| **DeepSeek Super-Agent** | Cloud, Bots | Open-source autonomous coding prototype, 2026-11-01 ([Bloomberg](https://www.bloomberg.com/news/articles/2026-11-01/deepseek-drops-enhanced-coding-agent-with-aim-to-rival-anthropic)) | Free | **L-M**: price pressure; APAC | Self-hosted |
| **Viktor** | Bots (adjacent) | "AI employee" in Slack/Teams; $100M Series B at $2B, 2026-12-07 | — | **L-M**: same Slack-teammate budget, not SWE | Slack apps |
| **Twill** (YC S25), **Hoplite** (YC S26), **Runtime** (YC P26), **Omnara** (YC S25), **Bullet** (YC S26) | Cloud / CLI | Launch HN 2026-04 to 2026-10 | YC seed | **L**: early; watch Twill | `hoplite-sh[bot]`, `omnara[bot]` (≈0 PRs) |
| **TRAE Work** (ByteDance), **Qoder** (Alibaba) | Desktop, Cloud | TRAE SOLO → TRAE Work (2026-06); Alibaba says it was a Challenger in the 2026 Gartner MQ for Enterprise AI Coding Agents | Free/low cost | **L** in US/EU; **M** in APAC | Cloud provider |

**Who has already exited (displacement windows):**

- Terragon shut down 2026-02-09.
- Codegen: acquired by ClickUp 2025-12-23; the standalone product ended 2026-01-09.
- Bloop (Vibe Kanban) shut down 2026-04-10; Vibe Kanban continues as community OSS.
- Roo Code suite shut 2026-05-15 (the team now builds Roomote).
- Continue was acquired by Cursor (June 2026).
- Ona (ex-Gitpod) was acquired by OpenAI and folded into Codex (announced 2026-06-11, closed 2026-08-10).
- Charlie Labs shut down; service ended 2026-10-05.
- Conductor was acquired by Meta 2026-11-04.
- Sources for each are in `research/competitor-roster-full.md`, Table B.

**Rep guidance**

- **If a prospect sends Capy's "Switch from Devin" page:**
  - Don't argue seat math. Capy's $0-seat Max is $200 per org.
  - Compare enterprise controls side by side instead:
    - Capy lists SOC 2 Type II, SSO/MFA, ZDR on request and runs on your own machines.
    - Devin lists Outposts/VPC, Windows/macOS/GPU VMs, SCIM and hierarchical budgets.
  - Also ask who supports it at 3am. Capy has about 6 people.
  - Then offer a two-week bake-off on cost per merged PR.
- **Orchestrators and OSS harnesses are complements more often than rivals.** Paradev, Tembo, OpenCode and Vibe Kanban all run Claude Code and Codex, and Devin Desktop hosts the same via ACP. Position Devin as the team-owned layer, not another harness.

---

## 17. Agentic tools to watch, ranked by threat to Cognition

Ranking blends four things: product overlap, distribution, momentum in the last 60 days, and how often the tool shows up in switching stories. This is an analyst judgement (INFERENCE); the facts behind it are cited above.

| # | Tool | Why it's a threat | What to monitor (and where) |
|---|---|---|---|
| 1 | **OpenAI Codex** (Cloud / app / CLI / Security / Daybreak) **+ dots** (+ Ona, acquired) | Same async-cloud-agent shape, $20 ChatGPT Business seats, and the most-cited switching destination. Its own security and red-team stack. **dots** (2026-09-29) are always-on agents in Slack/Teams that drive Codex: the lab version of Bots. Ona gives Codex customer-VPC execution | openai.com/index, developers.openai.com/blog, `github.com/openai/codex` releases; `chatgpt-codex-connector[bot]` on prospect PRs |
| 2 | **Anthropic Claude Code + Claude Ship + Claude Security** | Best-loved harness. Ship (2026-11-23) bundles review, fix and approval. Enterprise credit promo until 2027-01-15. Post-IPO war chest | code.claude.com changelog, claude.com/resources; `claude[bot]` comments, `Co-authored-by: Claude` trailers, `CLAUDE.md` |
| 3 | **GitHub Copilot** (agent, projects, automations, code review, Code Security, MAI Code 2) | Included with GitHub Enterprise from 2026-11-03. Owns the PR surface. Multi-model review tiers | github.blog/changelog; `copilot-swe-agent[bot]`, `copilot-pull-request-reviewer[bot]`, `.github/copilot-instructions.md` |
| 4 | **AWS Kiro Crew + Continuum + Ops Agent + Transform** | Copies Bots, Red Teaming and Oncall in one EDP-funded bundle. Also Devin's channel partner | kiro.dev/blog, aws.amazon.com/about-aws/whats-new; `.kiro/` steering/spec files; job posts naming Kiro |
| 5 | **Grok Build** (ex-Cursor) | IDE and cloud-agent mindshare, Bugbot, consumer bundle pricing, fast cadence | grok.com/product/build/changelog; `cursor[bot]`, `.cursor/rules`, `.cursorrules` |
| 6 | **Factory** | Enterprise-focused direct rival ($5B). Hostile. Same buyers (Nvidia, RBC, Palo Alto Networks). Microsoft/Azure distribution | factory.com/news; `factory-droid[bot]`; X @matanSF |
| 7 | **ResolveAI** (and Traversal) | Best-funded AI SRE startups. Primary On-call GA with marquee logos. They will claim "agents on the critical path" | resolve.ai/news, traversal.com/blog; SRE job posts naming them |
| 8 | **XBOW** (and Aikido / Horizon3) | Owns autonomous pentest. Aikido now $4B with agentic pentest bundled | xbow.com/news, aikido.dev/blog; CISO posts |
| 9 | **Greptile / CodeRabbit** | Top independent review quality (Greptile) and $100M ARR scale (CodeRabbit). Both moving into running apps (testing) | Blogs; `greptile-apps[bot]` (~1.35M PRs), `coderabbitai[bot]` (~11.3M PRs) |
| 10 | **Google Antigravity** (+ Code Wiki, CodeMender, Wiz) | Free individual tier; Gemini 4. Jules users must move by 2026-12-31; Code Assist sales stopped 2026-10-09 | antigravity.google/blog; `gemini-code-assist[bot]` (~1.68M PRs), `GEMINI.md` |
| 11 | **Capy** (YC F24) | The only startup that markets directly against Devin ("Switch from Devin", "Switch from Devin Review"). Its Captains copy Bots, and $0-seat org pricing undercuts Teams. Small (~6 people, ~$500K seed), so this is a narrative threat in startups and mid-market, not in enterprise | capy.ai/changelog, capy.ai/compare; `capy-ai[bot]` on prospect PRs |
| — | Rising long tail (see §16a): **Claude Duet**, **Meta Muse Code**, **Tembo**, **Paradev**, **Kilo Code**, **OpenCode**, **GitLab Duo Agent Platform**, **Sentry Seer**, **Entire** | | |
| — | Also watch: **Replit Missions**, **Amp**, **OpenHands Teams**, **Harness Cosmos**, **Warp Factories**, **Microsoft MAI Code 2** pricing after 2027-05-17, **Meta** (acquired Conductor 2026-11-04, [TechCrunch](https://techcrunch.com/2026/11/04/meta-acquires-ai-coding-startup-conductor/)), **Mistral Vibe** (EU sovereign), **Blitzy**, **IBM Bob**, **QA Wolf / Momentic** | | |

---

## 18. X / HN / Reddit sentiment (Sep 10 – Dec 8, 2026)

**Source and method**

- The Exa sentiment run (`research/competitive-raw/exa_sentiment.md`) collected 85 posts: 46 X, 22 HN, 17 Reddit.
- I added my own HN Algolia pull (`hn_devin_out.txt`, 298 lines).
- HN items below were re-checked via the HN API on 2026-12-09.
- **X posts were not re-fetched** because of the daily X read limit. Re-check before quoting.

**Devin launches (reaction)**

- Oncall:
  - "Dramatically reduced the amount of late night pages" ([@raunakdoesdev, Reducto CTO, customer, 2026-10-15](https://x.com/raunakdoesdev/status/2110831299527070065)).
  - Counterpoint: "The bad case is a plausible root cause followed by a successful rollback" ([@alexkoumpas, 2026-10-15](https://x.com/alexkoumpas/status/2110821820509409393)).
- Review 2.0:
  - "5× cheaper reviews don't help much if checking false positives takes longer than reviewing the code" ([@sebuzdugan, 2026-11-06](https://x.com/sebuzdugan/status/2118654212737212828)).
  - Feature request: "any commit it pushes after a person approved [should] reset that approval" ([@nemoyangdev, 2026-11-05](https://x.com/nemoyangdev/status/2118392211352297781)). Copilot already does this, which is a gap to note.
- Bots:
  - Vendor: "if a coding agent goes from doing 98% of your work to doing 99%…" ([@ScottWu46](https://x.com/ScottWu46/status/2122776629995049377)).
  - Skeptic: "Devin bots are weird…" ([@vhailors, 2026-11-19](https://x.com/vhailors/status/2123462856624779692)).
- GPU: "does it actually playtest or just check that the game doesn't crash?" ([@toriodev](https://x.com/toriodev/status/2128180763715596438)).
- Red Teaming:
  - "Any benchmarks comparing it to other vendors?" ([@kfirgollan](https://x.com/kfirgollan/status/2129995907168911623)).
  - "it should be blackbox not red teaming" ([@theaanuragg](https://x.com/theaanuragg/status/2130163872627826910)).
- Secondhand positive: "Devin is the best harness he's ever used… his whole team switched" ([@myles_snider, 2026-10-15](https://x.com/myles_snider/status/2110772119856398646)).

**Switching stories (HN, verified)**

- **To Devin:** fishtoaster "compared against cursor's cloud agents, ampcode, and hoplite, and came out surprisingly enjoying devin" ([2026-09-11](https://news.ycombinator.com/item?id=49653534)). Two months later: "devin for the last few months, ampcode now" ([2026-11-17, item 50535778](https://news.ycombinator.com/item?id=50535778)).
- **Away from Devin:**
  - "I still use it as my editor but haven't touched the agent… due to the rise of Codex" ([2026-09-10](https://news.ycombinator.com/item?id=49646735)).
  - "I'm back to VsCode plus Copilot Pro" ([2026-09-11](https://news.ycombinator.com/item?id=49652815)).
  - "all of the skilled engineers use Claude Code and the bad ones use Devin" ([2026-11-20](https://news.ycombinator.com/item?id=50583225)).
- **Mixed:**
  - An enterprise customer finds "Claude and Codex to be much better" but Devin "a great product compared to Copilot" ([2026-09-10](https://news.ycombinator.com/item?id=49649457)).
  - A paying customer: "Devin has some of the better UX" ([item 49652706](https://news.ycombinator.com/item?id=49652706)).
- Marketing noticed: "Their ads in SF are pretty funny. 'Remember Devin? It's good now'. Okay, very self-aware" ([arjie, HN 2026-09-10](https://news.ycombinator.com/item?id=49650323)).

**Competitor launches on X (vendor posts)**

- Claude Ship: "Shipping PRs hasn't caught up" ([@bcherny, 2026-11-23](https://x.com/bcherny/status/2124961485801836573)).
- Grok Build: "Cursor becomes Grok Build… 3-10x faster" ([@build, 2026-11-30](https://x.com/build/status/2127470300136964424)).
- Factory: "Droid 1.0 On Terminal-Bench, @FactoryAI outperforms all others" ([@matanSF, 2026-10-29](https://x.com/matanSF/status/2115939630227038372)).
- Resolve: "agents on the critical path" ([@spirosx, 2026-11-19](https://x.com/spirosx/status/2123469999537057894)).
- CodeRabbit Verify ([@harjotsgill, 2026-11-23](https://x.com/harjotsgill/status/2124970901284556819)).
- Greptile Cloud Environments ([@greptile, 2026-11-30](https://x.com/greptile/status/2127440017949917598)).
- Replit Cloud Agents ([@amasad, 2026-10-27](https://x.com/amasad/status/2115129060267262190)).
- Entire, a Git forge for agents from ex-GitHub CEO Thomas Dohmke ([@ashtom, 2026-10-26](https://x.com/ashtom/status/2114763996691562540)). **New player to watch.**

**Patterns**

1. Users endorse a **specific job** (on-call pages, reviewing Claude's PRs) more readily than an "autonomous teammate".
2. **Quota and pricing opacity** is the dominant negative theme for Devin self-serve (Nov 2026).
3. **Launch fatigue / sameness**: "they are all the same exact product under the skin" ([HN 2026-10-06](https://news.ycombinator.com/item?id=49983772)). Differentiation must be proven on the customer's own work.
4. Benchmark skepticism is high, so always qualify (METR: agents show "worse judgment… on tasks without clear, fast feedback", [X 2026-11-20](https://x.com/METR_Evals/status/2123865012917985387)).

---

## 19. How to detect each competitor at a prospect (feeds `intent-signals.md` TOOL-* / GH-AI-*)

**GitHub search conventions**

- Counts are global public counts from unauthenticated GitHub search on 2026-12-08/09 (`is:pr author:` for agents, `is:pr commenter:` for review bots).
- Use `org:{org}` per prospect.
- Rule from the existing pack: require **≥3 PRs in ≥1 active repo in 90 days**, and logo ≠ adoption.

| Competitor | GitHub bot / trailer | Config files committed | Other signals |
|---|---|---|---|
| Devin (existing customer → expansion) | `devin-ai-integration[bot]` (390k authored PRs; 819k PRs commented) | `.devin/`, `.windsurfrules` (legacy) | DeepWiki badge in README |
| GitHub Copilot | `copilot-swe-agent[bot]` (2.12M authored); `copilot-pull-request-reviewer[bot]` (7.4M commented) | `.github/copilot-instructions.md`, `AGENTS.md` | JD: "GitHub Copilot", "Copilot Enterprise" |
| Claude Code / Ship | `claude[bot]` (1.16M commented); trailer `Co-authored-by: Claude` / `noreply@anthropic.com`; "Generated with [Claude Code]" | `CLAUDE.md`, `.claude/`, a Claude Approvals policy file (name not yet verified) | JD: "Claude Code"; Anthropic case studies |
| OpenAI Codex | `chatgpt-codex-connector[bot]` (7.3M commented; authored PRs often carry the user, UNVERIFIED) | `AGENTS.md` (Codex convention; also used by others) | ChatGPT Enterprise announcements |
| Grok Build / Cursor | `cursor[bot]` (Bugbot; 1.26M commented, 214k authored); agent trailer `cursoragent@cursor.com` (UNVERIFIED post-rebrand) | `.cursor/rules`, `.cursorrules` | `@Build` mentions replacing `@Cursor` in Slack/GitHub after 2026-12-07 |
| Google | `google-labs-jules[bot]` (329k authored; **Jules dies 2026-12-31 → displacement**); `gemini-code-assist[bot]` (1.68M commented; new sales stopped) | `GEMINI.md` | Antigravity in JDs |
| AWS | `amazon-q-developer[bot]` (130k commented; **Q for GitHub support ends 2027-01-30**) | `.kiro/steering/`, `.kiro/specs/` (Kiro convention) | JD "Kiro", "AWS Transform"; EDP announcements |
| Factory | `factory-droid[bot]` (835 authored) | `.factory/` (UNVERIFIED) | Factory case studies (MongoDB, Wipro) |
| CodeRabbit | `coderabbitai[bot]` (11.3M commented) | `.coderabbit.yaml` | — |
| Greptile | `greptile-apps[bot]` (1.35M commented) | `greptile.json` (UNVERIFIED) | — |
| cubic / Graphite / Qodo | `cubic-dev-ai[bot]` (471k), `graphite-app[bot]` (95k), Qodo bots (names vary; UNVERIFIED) | `.pr_agent.toml` (Qodo Merge OSS) | cubic is now Cohere: watch for churn |
| SRE (Resolve, Traversal, Datadog Bits, PagerDuty Paige) | n/a | n/a | SRE JDs naming the tool; vendor case studies; on-call blog posts |
| Long tail (2026-12-09 counts) | `capy-ai[bot]` (1,870 authored / 35,242 commented), `tembo[bot]` (3,296 / 3,482), `kilo-code-bot[bot]` (7,556 / 148,622), `macroscopeapp[bot]` (413 / 75,632), `openhands-ai[bot]` (0 / 13,001), `mesa-dot-dev[bot]` (0 / 5,600); `hoplite-sh[bot]` and `omnara[bot]` exist with ≈0 | `.clinerules` (Cline), `opencode.json` (OpenCode), `.agents/daemons/` (Charlie Daemons, defunct) | `@tembo` / `@Capy` mentions in issues; Capy "Switch from Devin" page shared in evals |
| Pentest (XBOW, Horizon3, Pentera) | n/a | n/a | Security trust pages ("tested by XBOW"); HackerOne leaderboard; CISO posts |

**Displacement triggers with dates (high-priority outreach windows)**

- **Jules shutdown** (2026-12-31).
- **Amazon Q Developer for GitHub** support end (2027-01-30) and Q IDE end of support (2027-04-30).
- **Gemini Code Assist** new-sales stop (2026-10-09; renewals through year-end).
- **Sourcegraph Cody** end (2027-01-31).
- **Conductor** cloud shutdown (2026-11-20, after Meta's acquisition).
- **Octomind** closure (mid-2026).
- **Mobb** shutdown (announced 2026-09-25).
- **cubic → Cohere** (2026-11-13) and **Gitar → Sonar**: acquired tools often change roadmap or pricing.
- **Claude Ship excluded under ZDR/HIPAA/CMK.**
- **MAI Code 2 promo price ends** 2027-05-17.
- **Long-tail exits:**
  - Charlie Labs (service ended 2026-10-05).
  - Terragon (2026-02-09).
  - Roo Code (2026-05-15).
  - Bloop (2026-04-10).
  - Codegen standalone (2026-01-09).
  - Continue (acquired by Cursor, June 2026).
  - Sweep JetBrains plugin reported unavailable from 2026-10-16 (UNVERIFIED).
- **Ona → OpenAI** (closed 2026-08-10): former Gitpod/Ona enterprise customers are being moved to Codex.

---

## 20. Landmines and objection responses

| Objection / landmine | Response (factual, fair) |
|---|---|
| "Devin ranked near the bottom on the Martian code-review benchmark." | True for the Oct 29–Nov 29 window (55.3 F1, 11th of 13). Most of that window is after Review 2.0, so don't blame the version. Say: "Detection F1 is one axis. Devin Review is built to *fix*: comments flow into Autofix and a Devin session. Run it beside your current reviewer for two weeks and measure merged fixes and cost per review." |
| "Copilot is now included in our GitHub Enterprise license." | "Great: keep it for in-IDE and GitHub-native review. Devin targets multi-repo, multi-week async work, Windows/macOS/GPU VMs, Jira/Linear/Slack-driven tasks and security backlogs. It also runs alongside Copilot." Then ask what Copilot's AI-credit spend looks like after June's usage billing. |
| "We standardized on Claude Code (or Codex)." | "Devin runs Claude and GPT models (Fusion) and hosts Claude Agent and Codex in Desktop via ACP. Keep your developers' favorite harness. Devin adds team-owned, persistent work (Bots), security and on-call that a per-developer subscription doesn't own." Also: Claude Ship isn't available under ZDR/HIPAA/CMK. |
| "Kiro Crew does the same thing as Bots, and it's in our AWS EDP." | "Devin is also inside AWS Transform (2026-12-02) and runs on AgentCore. The difference is model choice (Fusion vs AWS-routed), non-AWS repos and SCMs, and Bots reachable from Slack, Teams, text and calls. Run both on the same goal for two weeks." |
| "I read Devin quietly switched to a cheap model and marks up usage" (HN 2026-11-20). | Cognition staff replied publicly ([HN](https://news.ycombinator.com/item?id=50585181)): extra usage beyond the plan is billed at API pricing; Normal routes to Opus 5.5 / GPT-6.2 Sol; SWE-2 is used only in Lite mode; Devin got 30–40% cheaper in September ([HN](https://news.ycombinator.com/item?id=50585090)). Offer the usage dashboard, budgets and model pinning. Don't argue about the anecdote. |
| "Quotas ran out fast; we moved to Claude." | Acknowledge it. Show efficiency cost controls (2026-10-19), hierarchical budgets (2026-11-02) and the Enterprise Guarantee. Never promise "unlimited". |
| "Gartner put Cognition in Challengers, not Leaders." | True (2026-05-20). It predates Bots, Fusion GA and the security family. Point to customers and the Guarantee. |
| "Factory says Cognition fell behind on cost, quality, security" (and the Degnan dispute). | Don't engage. "Let's run both on your backlog and compare cost per merged PR." |
| "AI pentest? We already have XBOW / Horizon3." | "Keep them. Devin Red Teaming's difference is that it opens the fix PR. Use the free test on one app." |
| "Resolve/Datadog already handles our on-call." | "Keep them as the investigator. Devin turns the diagnosis into a merged fix and a regression test." |
| "Open-source alternatives (OpenComputer, OpenHands) are free." | "So is the model API. The cost is the platform team running sandboxes, credentials, images and failures. Stripe, Shopify and Uber built theirs with dedicated teams." |
| "PR merge-rate study says Devin 43% vs Claude 84%." | That arXiv preprint (2607.21832, 2026-07-23) uses the 2025 AIDev Python dataset: stale, non-random repos, and merge ≠ correctness. The newer Pinna et al. preprint (2026-05-07) shows Devin at 61.6%. Both are pre-SWE-2. |
| "Your SREGym 100%." | Say "on the 17-fault Lite set, our own run". Don't claim full-suite or production. |

---

## 21. What changed vs earlier claims in this pack

- **Added Claude Ship** (2026-11-23) as the most important new review/approval competitor. `competitive-landscape.md` previously listed only Claude Code Review.
- **GitHub Copilot is included with GitHub Enterprise** (2026-11-03). The earlier battlecard said "Business $19 / Enterprise $39 plus credits", which is still listed, but inclusion changes the procurement objection.
- **Amazon Q Developer:** IDE end of support 2027-04-30 is confirmed. Separately, **Q Developer for GitHub** stopped new installs 2026-11-18, with support ending 2027-01-30. Also, 2026-05-15 was the end of **new Free-tier IDE sign-ups**, which is narrower than "new subscriptions stopped".
- **Gemini Code Assist:** Google stopped selling new Standard/Enterprise subscriptions 2026-10-09 and points buyers to Antigravity. The consumer review app had stopped 2026-07-17.
- **Bugbot:** still ~$1–1.50/run usage billing for legacy Cursor plans. For new X-subscription customers it is **included in Premium and above** (docs 2026-11-23).
- **Devin Review independent quality:** the Martian snapshot (Devin 55.3 F1, 11th of 13) is new and should temper "best review" language.
- **Kiro Crew for Teams** (2026-11-30) is a direct Bots competitor. It was not in the earlier battlecard.
- **AWS Continuum pentest GA** (2026-12-01) and **XBOW / Aikido** funding make Red Teaming a crowded category.
- **Gartner placement** unchanged ("Challenger", 2026-05-20). The Forrester coding-platform Wave was still unpublished as of 2026-12-08.
- **Long-tail sweep (2026-12-09):** added §16a and `competitor-roster.md`, about 430 tools.
  - Newly covered: Capy, OpenAI dots, Claude Duet, Meta Muse Code, Tembo, Paradev, Kilo Code, GitLab Duo Agent Platform, Sentry Seer and others.
  - **Ona (ex-Gitpod) is no longer independent.** OpenAI closed the acquisition 2026-08-10. Earlier text listing Ona as an "other" competitor is superseded.
- **Terminal-Bench:** the current leaderboard version is 4.1 (2026-11-09). The top submission is Copilot Fusion at 71.2%. Factory's "outperforms all others" (2026-10-29) was a vendor claim on an earlier version.

---

## 22. Method and gaps

**Sources used**

- Six Exa deep-research runs (ultra), ~$43 total; raw outputs are in `research/competitive-raw/`.
- Context.dev news/answers (Nov–Dec 2026).
- HN Algolia + the HN API.
- Unauthenticated GitHub search counts.
- Spot fetches of primary pages: Kiro, Resolve, Replit, OpenHands, Amp, Factory, Devin, Harness, Warp and Claude Ship pages all returned 200 on 2026-12-09.

**Long-tail pass (2026-12-09)**

- Three Exa ultra runs with structured output, about $37 total. They returned 435 rows, 391 after de-duplication.
- HN Algolia Show/Launch HN sweep (12 queries).
- Context.dev news search.
- About 40 primary-page checks and 10 GitHub bot-login probes.
- Method notes and why the first pass missed Capy are at the top of `competitor-roster.md`.

**Not covered or unverified**

- An X API deep dive: the read limit was hit, and it resets 2026-12-09 11:00 AEDT.
- DANA (data analyst) competitors.
- Zed.
- Exact Qodo, Factory and Greptile config-file names.
- Kiro customer and 9x claims (re:Invent coverage only).
- The primary link for Codex CLI 0.174.0.
- The Terra / Palo Alto Networks talks (reported, not closed).
