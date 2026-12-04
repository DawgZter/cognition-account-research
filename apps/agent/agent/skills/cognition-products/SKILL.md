---
description: "Use when describing or recommending any Devin product: Devin Cloud, Desktop (ex-Windsurf), CLI, Bots, Review, Security, Red Teaming, Oncall, Apps, GPU/game dev, models, pricing plans, compliance and deployment options."
metadata:
  snapshot: "2026-12-08"
  source-file: "products.md"
---
<!-- Snapshot 2026-12-08. Source of truth: cognition-knowledge/products.md. See sources.md for every URL. -->

# Cognition product map (snapshot 8 Dec 2026)

Mental model: **one platform, "Devin", with several surfaces and add-on agents**. Cognition sells Devin as an autonomous engineer ("agent lab", model-agnostic) and now as persistent **Bots** that own outcomes. When you write outreach, pick ONE product entry point that matches the account evidence. Do not list every product.

Naming rules:
- Say "Devin Desktop (formerly Windsurf)". Windsurf was renamed on 2026-06-02.
- "Cascade" is now "Devin Local".
- Say "Skills" rather than "Playbooks"; they were renamed per release notes, 2026-10-23.
- The Devin Core and legacy Team plans were retired 2026-04-14.

## 1. Product surfaces (what a buyer actually gets)

| Surface | What it is | Key facts (dated) | Source |
|---|---|---|---|
| **Devin Cloud** (the core product) | Autonomous agent. Each session runs in its own cloud VM with shell, editor and browser. It takes tasks from Slack, Teams, Linear, Jira, the web app, the API or the CLI, and opens PRs. | Linux VMs, plus Windows VMs (2026-05-21), macOS VMs (2026-09-15) and NVIDIA T4 GPU VMs (2026-12-02). Android emulator added 2026-05-13. Computer use/desktop testing came with Devin 2.2 (2026-02-24). | [devin.ai](https://devin.ai); [Windows](https://cognition.ai/blog/devin-is-getting-a-windows-pc); [Mac](https://devin.ai/blog/devin-gets-a-mac); [GPU](https://devin.ai/blog/devin-gets-a-gpu); [Android](https://cognition.ai/blog/android-emulator); [Devin 2.2](https://cognition.ai/blog/introducing-devin-2-2) |
| **Devin Desktop** (ex-Windsurf IDE) | Local agentic IDE: Tab completions, the local agent "Devin Local" (ex-Cascade), and an Agent Command Center to launch and track Cloud Devins. ACP support lets you run Codex, Claude Agent and OpenCode inside it. | Renamed 2026-06-02. Windsurf 2.0 (2026-04-15) brought Devin into the IDE. Fusion in Desktop/CLI shipped 2026-09-11. | [Windsurf is now Devin Desktop](https://devin.ai/blog/windsurf-is-now-devin-desktop); [Introducing Devin Desktop](https://cognition.ai/blog/introducing-devin-desktop); [Windsurf 2.0](https://devin.ai/blog/windsurf-2-0); [local-fusion](https://cognition.ai/blog/local-fusion) |
| **Devin CLI** | Terminal agent, local, with a handoff to Cloud. | Introduced with Mercedes-Benz on 2026-04-27 ([Mercedes post](https://cognition.ai/blog/mercedes-benz-cognition)). Devin Cloud became reachable from the terminal 2026-09-21. | [devin-for-terminal](https://cognition.ai/blog/devin-for-terminal); [Cloud in terminal](https://devin.ai/blog/devin-cloud-in-your-terminal) |
| **Devin Bots** (NEW, 2026-11-17) | "Engineering teammates that own your goals and lead teams of Devins." A Bot is a **persistent agent with its own memory and tools**. It leads multiple Devins in parallel, decides what to pursue next, and brings humans only the decisions in a **"Needs you" inbox**. You can reach it by Slack, text, call or group chat. | Templates (checked 2026-12-08) include Software Factory, Android Engineer, Chief of Staff, Latency Optimizer, Product Engineer and QA Engineer. Cognition calls Bots its "fastest-growing product yet" (2026-12-03). "Org Charts for Devin Bots" followed 2026-11-25 (X). Plans: Max, Teams and Enterprise only; **not on Pro**. | [Launch post](https://devin.ai/blog/introducing-devin-bots); [devin.ai/bots](https://devin.ai/bots); [templates](https://devin.ai/bots/templates); [$78B post](https://cognition.ai/blog/cognition-at-78b) |
| **Devin Review** | AI code review on GitHub, GitLab, Bitbucket and Azure DevOps PRs. Includes custom reviewers, Autofix of review comments, and security review. | Launched 2026-01-21. Autofix 2026-02-10. Security in Review 2026-06-18. **Review 2.0 (2026-11-05)**: review cost cut 82% since August; a typical review is "$0.25–$0.75"; ~80% of PRs cost <$1; average cost per bug fixed ≈ $2.25. Free for open source. | [Devin Review](https://cognition.ai/blog/devin-review); [Autofix](https://cognition.ai/blog/closing-the-agent-loop-devin-autofixes-review-comments); [Security in Review](https://devin.ai/blog/security-in-devin-review); [Review 2.0](https://devin.ai/blog/devin-review-2) |
| **Devin Security** (family) | Scans, Security Swarm, remediation, Threats, Security Bot, Red Teaming. See section 3. | About 20% of all Devin sessions involve security work, and security scans are up 5x in two months (2026-12-03). | [$78B post](https://cognition.ai/blog/cognition-at-78b) |
| **Devin Oncall** (2026-10-15) | Production-reliability agents with two responder types: **Alert Responders** and **Support + Bug Responders**. Grew out of Auto-Triage (2026-05-18) and the TierZero team (joined 2026-07-20). | Cognition claims 100% end-to-end success on SREGym, "saturated the benchmark". Responders skip ~60% of investigations by reusing previous work, which saves "more than half the cost". Customer stories: Modal investigates 80% of incidents before an engineer opens the thread; AngelList root-causes 70% of incidents; Reducto reports ~0 pages. | [Oncall](https://devin.ai/blog/introducing-devin-oncall); [devin.ai/oncall](https://devin.ai/oncall); [Auto-Triage](https://cognition.ai/blog/auto-triage); [TierZero](https://cognition.ai/blog/welcoming-tierzero) |
| **Devin Apps** (2026-11-13) | Private internal web apps that Devin builds and hosts on its cloud machine, behind Devin sign-in and never public. Billed on machine awake-time. Suited to internal tools and dashboards, "not for high-traffic production services". | Apps can use MCPs and integrations, call the Devin API, and run on a schedule. | [Devin Apps](https://devin.ai/blog/devin-apps) |
| **DeepWiki / Ask Devin / Codemaps** | DeepWiki auto-documents repos (free for public repos at deepwiki.com). Ask Devin answers codebase Q&A. Codemaps are visual code maps. | DeepWiki launched 2025-04-25; DeepWiki MCP 2025-05-22; Codemaps 2025-11-04. Since 2026-04-14, Deep Mode Ask and higher-quality DeepWiki generation are metered; basic Ask stays free. | [DeepWiki](https://cognition.ai/blog/deepwiki); [MCP](https://cognition.ai/blog/deepwiki-mcp-server); [Codemaps](https://cognition.ai/blog/codemaps); [self-serve plans](https://cognition.ai/blog/new-self-serve-plans-for-devin) |
| **DANA (data analyst)** | Devin as a data analyst that queries warehouses, analyses data and builds charts. | GA to all users 2025-12-05. Proof: Eight Sleep. | [AI data analyst](https://cognition.ai/blog/ai-data-analyst); [Eight Sleep](https://cognition.ai/blog/how-eight-sleep-uses-devin-as-a-data-analyst) |
| **Devin API / MCP / Plugins / Skills** | REST API for programmatic sessions; MCP Marketplace (2025-07-22); enterprise Plugins bundling skills, hooks, rules, agents and MCP servers, built with BlackRock (2026-09-09); Skills (ex-Playbooks). | On 2026-12-04, enterprise admins gained per-org plugin targeting. | [MCP Marketplace](https://cognition.ai/blog/mcp-marketplace); [BlackRock plugins](https://devin.ai/blog/governing-ai-agents-at-scale-with-blackrock); [release notes](https://docs.devin.ai/release-notes/overview) |
| **Devin Outposts** (2026-07-21) | Run Devin workers on customer-owned hardware or networks (e.g. on-prem, special hardware). The control plane stays hosted. | — | [Outposts](https://devin.ai/blog/introducing-devin-outposts); [devin.ai/outposts](https://devin.ai/outposts) |
| **Mobile / chat surfaces** | iOS app; Android app in open testing on Google Play (built by an Android Bot); Slack; Microsoft Teams + M365 (2026-09-23); Linear; Jira; Pylon (2026-10-13); iMessage/text and calls for Bots. | — | [Bots post](https://devin.ai/blog/introducing-devin-bots); [Teams/M365](https://devin.ai/blog/microsoft-teams-and-microsoft-365); [Pylon](https://devin.ai/blog/devin-in-pylon) |

Platform features that matter in enterprise deals:
- Memory & Dreaming: Devin learns from working with you (2026-10-05).
- Manage Devins: one Devin can delegate to child Devins (2026-03-19).
- Schedule Devins: recurring work (2026-03-20).
- PR Stacks (2026-07-30).
- Cost controls:
  - Efficiency-based cost controls (2026-10-19)
  - Hierarchical budgets mirroring the org chart (2026-11-02)
  - "Up to 40% more cost-efficient" (2026-09-28)

Sources: [memory-and-dreaming](https://devin.ai/blog/memory-and-dreaming), [manage](https://cognition.ai/blog/devin-can-now-manage-devins), [schedule](https://cognition.ai/blog/devin-can-now-schedule-devins), [PR stacks](https://devin.ai/blog/introducing-pr-stacks), [efficiency](https://devin.ai/blog/efficiency-based-cost-controls), [budgets](https://devin.ai/blog/hierarchical-budgets), [40%](https://devin.ai/blog/more-efficient-devin).

## 2. New in the last ~60 days. Highest outreach relevance; most prospects have NOT heard of these yet

### Devin Bots (2026-11-17), the headline launch
- **Positioning:** "from tasks to outcomes". You give a Bot a goal ("keep Android at parity with iOS", "manage releases", "optimize server inference", "maintain your OSS repo"). It investigates, files tickets, runs Devins in parallel, merges PRs that pass CI and Devin Review, and posts daily reports.
- **Internal proof (Cognition's own):**
  - **Android Bot** built Devin's Android app in 44 days: 1,134 PRs merged, 344,651 lines of Kotlin, 2,841 screenshot tests and 1,217 tickets closed. The human sent 183 messages, "about one for every six pull requests", and sent none on 22 of the days.
  - **Layout Bot** finds and fixes UI layout shifts every 3 hours: 159 PRs in 3 weeks, lag cut 70%. Cognition says it merges "more than 2,000 PRs a week".
  - Source: [launch post](https://devin.ai/blog/introducing-devin-bots).
- **Customer quotes on the launch page (2026-11-17):**
  - Tommy Yu, Fireworks AI: "Devin Bots has tripled my productivity overnight."
  - Raunak Chowdhuri, Reducto CTO: "by far the most effective persistent agent I've used… defaults to real engineering work."
  - Ergün Açıköz, Decagon: "feels like having my own technical lead."
  - Will Laughlin, Bilt VP Eng: "Last week, our Devin Bots merged about 1,600 PRs."
  - Robert Sun, OpenRouter: beta praise.
- **Who it fits:** orgs with a standing backlog of "keep X healthy" outcomes, such as platform parity, latency and perf budgets, flaky tests, dependency and CVE hygiene, release management, or support-ticket bugs. It also fits orgs already running Devin that want fewer humans in the loop.
- **Signals to look for in an account:** an engineering leader talking publicly about "agents owning outcomes", or about OKRs on latency, reliability or parity. Teams with a large ratio of mobile or web platforms to engineers. Heavy Slack or Teams culture.

### Devin Red Teaming (GA 2026-12-07), the newest launch
- "An orchestration of agents that test your live systems like an attacker would." It is powered by frontier cyber models (Claude Mythos, SWE-2.1 Cyber).
- It tests from three positions: unauthenticated, with accounts at different privilege levels, and **from inside the network** via a foothold (an IoT device, a new laptop, a bare-metal server).
- Findings tie back to the codebase and come with **ready-to-merge fixes**.
- **Ownership verification is required before scanning**; scans can reach only verified hosts.
- **Offer:** "Through January 2027, every organization gets one free comprehensive red team test", as part of "$100M+ in free scans".
- **Launch customers quoted:** Pylon ("Every finding… was valid. We didn't see a single false positive"), Parallel ("In a single day, Devin Red Teaming gave us validated results") and Gumloop.
- **Framing hook:** CISA and the UK NCSC warned about agentic attack frameworks ("ARTEX").
- Cognition says it disclosed "hundreds of high-severity vulnerabilities" to bug bounty programs while building the product.
- Source: [devin.ai/blog/red-teaming](https://devin.ai/blog/red-teaming), 2026-12-07.
- **Who it fits:** CISOs, AppSec and offensive security leads, and companies with a pentest cadence (SOC 2, PCI and similar). It is a good "free" door-opener into security buyers through January 2027.

### GPU VMs and game development (2026-12-02)
- Devin Cloud VMs can now attach a dedicated **NVIDIA T4** through PCI passthrough, one card per session, "more GPU support rolling out soon".
- Use cases named: graphics, **game development**, ML and scientific workloads. Devin can now playtest games with real rendering and visually debug them. The demo was a Minecraft mod.
- **Indie game dev program** ([devin.ai/gaming-credits](https://devin.ai/gaming-credits), checked 2026-12-08):
  - $1,337 in credits to start.
  - $7,500 for posting a clip tagged @devinai ("over $9,000" total).
  - Up to $65K for fast-growing games: 10,000 Steam wishlists or Discord members, 100K downloads, $100K game revenue, or raising a VC round.
  - The page pitches a "game dev crew" of Build, Playtest and Release Bots.
- **Devin for Gaming:** Jenny Xu, CEO of Talofa Games (fitness game Monster Walk), **sold Talofa to Cognition and now leads "Devin for Gaming"**, a program recruiting indie game developers (GamesBeat exclusive, 2026-12-02: [gamesbeat.com](https://gamesbeat.com/how-jenny-xu-became-an-ai-believer-sold-talofa-games-and-now-runs-devin-for-gaming-exclusive/)).
  - Before joining, Talofa ran a first "Devin for Gaming" cohort, announced 2026-10-26 ([Talofa](https://www.talofagames.com/blog/devin-for-gaming-cohort-1/)). Its terms were $15K approved credits plus up to $50K matched.
  - Keeno says it was selected from 18 venture-backed startups for that cohort ([keeno.dev, 2026-11-04](https://keeno.dev/blog/devin-for-gaming/)).
  - Hidden Door is an early-access game developer on Devin (GamesBeat, 2026-12-02).
  - Cognition's own indie credits page (above) is the current offer. Treat the cohort terms as historical.
- Bots launch post (2026-11-17), verified: Cognition colleague Jenny Xu runs a mobile game studio as its only human, with ~20 Bots (development, Unity, releases, UI, iOS, Android, real-device testing) under a "Super Jenny Bot". It went from ~50 to 1,900 PRs/week and ships weekly; she then joined Cognition full time. Note that it is an insider example, not an arm's-length customer.
- **Who it fits:** game studios (Unity, Unreal, Godot), graphics, simulation and ML teams. For enterprise accounts, frame GPU as "Devin can now test what it builds on GPU workloads", not as "gaming".

### Devin Security 2.0 (2026-10-26) and the security family
| Date | Item | What it is |
|---|---|---|
| 2026-06-18 | Security in Devin Review | Security findings on PRs |
| 2026-07-01 | **Security Swarm** | Repo-wide vulnerability discovery by agent swarm. Cognition's eval: recall 72% at $90.23/run vs Claude Security 68% at $131.87, Codex Security 48% at $118.20, Cursor Security 26% (lower cost). "30% lower cost than the nearest comparable alternative." Vendor-run eval; caveat it. |
| 2026-07-02 | **Vulnerability Remediation Program** | Services-led engagement, typically ~6 weeks. Ingests findings from scanners (e.g. Snyk, SonarQube, Checkmarx, Semgrep, Wiz, Veracode) and burns the backlog down with Devin. |
| 2026-09-16 | Code Scans | Scheduled scanning |
| 2026-10-26 | **Security 2.0** | Environment-aware prioritisation (threat model), deep scans with Claude Mythos, repair; **$100M+ in credits** for enterprises |
| 2026-10-28 | Corridor team joins | Corridor is an AI-native security company |
| 2026-11-18 | **Threats** | Checks for named emergent threats such as "NGINX2Root" and "Java4Shell" |
| 2026-11-24 | SWE-2.1 | 80% on ExploitBench; the "Cyber" variant powers Red Teaming |
| 2026-12-03 | Post-quantum crypto guidance | From CSO Alex Stamos |
| 2026-12-04 | **Security Bot** | Persistent Bot that owns security posture (X announcement) |
| 2026-12-07 | **Red Teaming GA** | Live-system pentest swarm (see above) |

Sources: [Security Swarm](https://cognition.ai/blog/introducing-devin-security-swarm); [remediation](https://cognition.ai/blog/devin-security-vulnerability-remediation-program); [code scans](https://devin.ai/blog/introducing-code-scans); [Security 2.0](https://devin.ai/blog/devin-security-2); [Threats](https://devin.ai/blog/nginx2root-java4shell-threats); [SWE-2.1](https://cognition.ai/blog/swe-2-1); [crypto](https://devin.ai/blog/preparing-for-the-cryptographic-future); [Security Bot X post](https://x.com/cognition/status/2128964649962156146); [Red Teaming](https://devin.ai/blog/red-teaming). Partner channel: LTM BlueVerse RightLogic managed remediation for banks ([2026-07-28](https://cognition.ai/blog/ltm-cognition-partnership)).

### Other recent launches worth knowing
- Devin Teams plan revamp, 2026-11-12. [post](https://devin.ai/blog/devin-teams-plan)
- Devin Apps, 2026-11-13.
- SWE-2 Flash, 2026-11-04. SWE-2.1, 2026-11-24, "free for a period" on paid plans.
- Devin for Databricks Migrations, 2026-11-19.
- Devin in AWS Transform, 2026-12-02: start Devin from AWS Transform modernization jobs. [post](https://devin.ai/blog/devin-in-aws-transform)
- DevinDash, 2026-11-19: a DoorDash MCP consumer promo. Not enterprise-relevant.

## 3. Models (Cognition's own SWE series and third-party)

Cognition trains its own agentic coding models and also routes to frontier models. It is "model-agnostic" and calls itself the "Switzerland of AI".

| Model | Date | Claim |
|---|---|---|
| SWE-1 / SWE-1.5 | 2025-05 / 2025-10-29 | Fast agent model, "near-frontier" at high speed ([SWE-1.5](https://cognition.ai/blog/swe-1-5)) |
| SWE-grep | 2025-10-16 | Fast context retrieval subagent ([post](https://cognition.ai/blog/swe-grep)) |
| SWE-1.6 | 2026-04-07 | ([post](https://cognition.ai/blog/swe-1-6)) |
| SWE-check | 2026-04-14 | "10x faster" bug check ([post](https://cognition.ai/blog/swe-check-10x-faster)) |
| SWE-1.7 | 2026-07-08 | ([post](https://cognition.ai/blog/swe-1-7)) |
| SWE-2 | 2026-09-10 | ([post](https://cognition.ai/blog/swe-2)) |
| SWE-2 Flash | 2026-11-04 | ([post](https://cognition.ai/blog/swe-2-flash)) |
| SWE-2.1 (+ Cyber variant) | 2026-11-24 | ExploitBench 80%; ExploitGym 27.3% flags ([post](https://cognition.ai/blog/swe-2-1)) |
| **Devin Fusion** | 2026-06-29 | Multi-model harness. "Frontier… performance at up to 60% lower cost" on FrontierCode (initially reported 35%, updated 2026-08-07) ([post](https://cognition.ai/blog/devin-fusion)) |
| FrontierCode / FrontierCode 2.0 | 2026-06-08 / 2026-10-27 | Cognition's own coding benchmark ([post](https://cognition.ai/blog/frontier-code)). Note: a vendor-authored benchmark. |

Third-party models are available in Devin per devin.ai/blog posts, Sep–Nov 2026: Claude (Opus/Sonnet/Haiku 5.5, Fable 5.x, Mythos for security), GPT-6 Sol/Luna/6.1 Sol, Gemini 4 family, Grok 4.6/4.7, Kimi/GLM. "Sign in with ChatGPT" arrived 2026-09-29.

## 4. Pricing (public list, checked 2026-12-08 at [devin.ai/pricing](https://devin.ai/pricing))

| Plan | Price | Key inclusions |
|---|---|---|
| Free | $0 | Light quota, limited models, unlimited Tab |
| Pro | $20/mo | Individual allowance across Cloud, Desktop and CLI. **No Bots** |
| Max | $200/mo | Larger allowance, **Bots**, more concurrency |
| Teams | **$80/mo flat for up to 100 members** (not per seat) | Shared credit pool, Desktop + Bots, SSO, spend controls; BAA announced 2026-11-12 |
| Enterprise | Custom (ACU-based contracts) | SCIM, RBAC, multi-org, hierarchical budgets, dedicated/VPC deployment, customer-managed keys option, Outposts, FDE support, Bots |

- **AI Productivity Guarantee** (launched 2026-06-04): Cognition "guarantees that Devin will deliver at least as much engineering value as you consume". It measures equivalent engineering hours and issues credits for any shortfall, **up to $10M**.
  - Covers Devin Cloud sessions on Enterprise "at meaningful scale".
  - The estimator was validated on 126 engineers across 8 enterprise customers.
  - Sources: [devin.ai/guarantee](https://devin.ai/guarantee); [blog](https://cognition.ai/blog/ai-guarantee).
  - Strong CFO/procurement hook.
- **Startup program:** up to $65K in credits ([Teams post](https://devin.ai/blog/devin-teams-plan)).
- **History, to avoid quoting stale prices:**
  - Devin GA at $500/mo Team (2024-12-10).
  - Core at $20 pay-as-you-go (2025-04-03).
  - Windsurf seat pricing ($15/$30/$60; then $20/$40/$200 in Mar 2026).
  - None of these are current. Never convert Windsurf credits to ACUs.

## 5. Security, compliance and deployment (for regulated accounts)

- **SOC 2 Type II** since Sep 2024 (Trust Center: [trust.cognition.ai](https://trust.cognition.ai/)).
- **ISO 27001:** Cognition says it is "compliant" (Windows VM post, 2026-05-21), but no public certificate scope was found. Say "Cognition states ISO 27001 compliance"; do not say "certified".
- **Data:** encrypted. Paid customers can opt out of training, which gives zero retention with model providers. Enterprise data is not used for training without written consent. Isolated VM per session. ([docs.devin.ai/admin/security](https://docs.devin.ai/admin/security))
- **Deployment options:**
  - Enterprise Cloud (multi-tenant).
  - **Dedicated** (single-tenant execution VPC, PrivateLink/IPSec).
  - Outposts (workers on customer hardware).
  - Customer-managed AWS KMS keys (Enterprise Assured).
  - **Not** fully self-hosted Devin Cloud. Commercial Windsurf self-hosted went into maintenance mode 2025-05-12.
- **Government:**
  - Devin Desktop & CLI: **FedRAMP High Authorized** (ITAR, IL4–IL6).
  - The full Cognition Platform including Devin Cloud: **FedRAMP High In Process** (marketplace "Agency Auth In Process", updated 2026-12-04).
  - Devin is available in AWS GovCloud.
  - Sources: [FedRAMP post 2026-07-13](https://cognition.ai/blog/devin-fedramp-high-in-process); [Gov 2026-02-25](https://cognition.ai/blog/cognition-for-government).
- **Healthcare:** a BAA is available (Teams, 2026-11-12). Elevance is named as a customer (2026-12-03).

## 6. What NOT to claim (common errors)

- Do not say Devin is "fully autonomous with no human review". Cognition's own Android Bot story shows a human set direction and approved security-sensitive PRs.
- Do not say "on-prem Devin Cloud" or "Devin Cloud is FedRAMP authorized".
- Do not call Bots, Red Teaming or GPU "beta". They launched GA per their posts. Do not call the Android app GA either: it is in "open testing".
- Do not quote Windsurf seat prices as current. Do not call the Teams plan "$80 per seat".
- Do not present FrontierCode or the Security Swarm eval as independent benchmarks. Both are Cognition-run.
- Do not mix the earlier Talofa cohort terms ($15K + $50K match) with Cognition's current indie credits ($1,337 + $7,500 + up to $65K).
