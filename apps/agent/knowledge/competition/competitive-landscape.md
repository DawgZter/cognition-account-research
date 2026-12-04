---
title: Competitive landscape: where Devin wins, loses and coexists
snapshot: 2026-12-08 (facts corrected 2026-12-09; see competitive-landscape-by-product.md §21)
relation-to-repo: Complements docs/competitive-landscape.md in DawgZter/cognition-gtm-research. That doc is about account evidence (how to read a prospect's tool stack). This file is about vendor facts and positioning. Where they disagree, the newest dated source wins.
freshness: This market moves weekly. Re-verify anything older than 30 days before putting it in outreach. Rebrands in the last 90 days: Cursor → Grok Build (2026-11-30); Windsurf → Devin Desktop (2026-06-02).
sources: Exa deep-research run (ultra), 2026-12-08, plus primary vendor pages cited inline. "Live" = an undated page checked 2026-12-08.
---

# Competitive landscape (snapshot 8 Dec 2026)

> **Per-product deep dive:** `competitive-landscape-by-product.md` (9 Dec 2026). It has a competitor table per Devin product, a top-10 watchlist, X/HN sentiment, detection signals and landmines. Use it when a signal points at one job (review, on-call, pentest, modernization, QA, game dev).

## 0. How Eve should use competition
- **Never trash a competitor in outreach.** Most target accounts already run Copilot, Claude Code, Grok Build/Cursor or Codex. Cognition's own position is "agent lab, model-agnostic, 'Switzerland of AI'". Devin Desktop even runs Claude Agent, Codex and OpenCode via ACP ([2026-06-02](https://devin.ai/blog/windsurf-is-now-devin-desktop)).
- **The incumbent tool is usually a signal, not a blocker.** Pick the wedge it does NOT cover:
  - Autonomous cloud execution at scale
  - Persistent outcome ownership (Bots)
  - Modernization with FDEs
  - Security remediation and red teaming
  - On-call
- **Benchmarks are vendor-run unless stated.** Don't cite benchmark wins in cold outreach. Use customer outcomes instead.

## 1. Market frame
- The category has converged. "Devin works in the background, others autocomplete" is no longer true:
  - GitHub dispatches competing agents (Agent HQ).
  - Cursor/Grok Build runs agents on customer infrastructure.
  - Factory offers persistent agent computers.
  - Source: Exa competitive run; [GitHub 2026-02-04](https://blog.github.com/news-insights/company-news/pick-your-agent-use-claude-and-codex-on-agent-hq/), [Cursor 2026-09-02](https://cursor.com/blog/self-hosted-machines), [Factory 2026-04-22](https://factory.com/news/droid-computers).
- **Gartner** (enterprise AI coding agents, 2026-05-20, as reported by Virtualization Review 2026-06-05) placed Anthropic, Cursor, GitHub and OpenAI in Leaders, and **Cognition/Windsurf in Challengers**. This is a weakness to know before a buyer raises it. Earlier, Gartner named Windsurf a Leader in the 2025 MQ for AI Code Assistants ([devin.ai/blog, 2025-09-17](https://devin.ai/blog/gartner-windsurf-cognition-magic-quadrant-ai-coding-assistants)). ([Virtualization Review](https://virtualizationreview.com/articles/2026/06/05/ai-firms-push-cloud-giants-from-leaders-quadrant-in-gartner-ai-coding-report.aspx))
- **Scale comparison** (company-reported run-rates; each figure is a different measure):

| Company | Revenue figure | Date | Source |
|---|---|---|---|
| Cognition | >$1.4B run-rate | 2026-12-03 | Cognition |
| Cursor | $4B annualized | Jun 2026 | Forbes |
| Claude Code | >$2.5B run-rate | Feb 2026 | Anthropic |
| Codex | ~$1B annualized | end-Jan 2026 | WIRED, single source |
| Replit | ~$1B run-rate | Nov 2026 | interview |
| Lovable | >$600M annualized | Sep 2026 | TechCrunch |
| CodeRabbit | $100M ARR | Nov 2026 | CodeRabbit |

## 2. Battlecards (direct competitors)

### GitHub Copilot (Microsoft)
- **What it is:** IDE completion plus an async coding agent (issue → PR). **Agent HQ** (2026-02-04) lets teams assign work to Copilot, Claude or Codex inside GitHub. **Copilot Fusion Max** (2026-12-07) routes models per task. GitHub claims 71.2% on Terminal-Bench 4.1 ([GitHub](https://blog.github.com/ai-and-ml/copilot-fusion-1-among-coding-agents-at-one-third-the-cost/)).
- **Scale:** 4.7M paid subscribers (Microsoft FY26 Q2 call, 2026-01-28).
- **Price:** Business $19/seat and Enterprise $39/seat, plus credits ([plans](https://docs.github.com/en/copilot/get-started/plans)). **Since 2026-11-03, Copilot access is included with GitHub Enterprise** (usage paid in AI credits at $0.01), or $10/user standalone ([GitHub](https://github.blog/jp/2026-11-03-github-enterprise-now-includes-access-to-github-copilot/)). Expect "it's already included" as an objection.
- **Code review:** Max tier + Copilot approvals GA (2026-10-28). Multi-model reviewer tiers: GitHub-reported medians $0.19 Lite / $1.18 Balanced / $7.90 Max ([Help Net Security, 2026-12-01](https://www.helpnetsecurity.com/2026/12/01/github-ai-code-review-agents/)). MAI Code 2 models are in Copilot (2026-11-17; promo pricing until 2027-05-17).
- **Its edge:** already in every enterprise; the repo is its control point; procurement is easy.
- **Devin angle:** Copilot is usually the in-IDE baseline. Lead with work Copilot seats don't own:
  - Multi-hour or multi-week autonomous sessions in isolated VMs
  - Large migrations with FDEs (Itaú, Nubank)
  - Bots owning outcomes
  - Oncall
  - Security remediation and Red Teaming
- **Watch:** Microsoft's own modernization tooling (GitHub Copilot app modernization, Azure Migrate) competes in .NET/Java upgrades.

### Grok Build (formerly Cursor / Anysphere, now SpaceX)
- **What it is:** the closest like-for-like to Devin + Desktop: editor, terminal, background/cloud agents, and customer-hosted agent machines (2026-09-02). **Bugbot** handles PR review at ~$1–1.50/review after its May 2026 move to usage billing (legacy Cursor plans). For new X-subscription customers, Bugbot, Cloud Agents and Automations are included in Premium and above ([docs, 2026-11-23](https://docs.grok.com/build/agents-window/help/account-and-billing/pricing)).
- **Corporate:** renamed **Grok Build on 2026-11-30** ([grok.com](https://grok.com/news/cursor-is-now-grok-build)). SpaceX closed the acquisition 2026-08-14 at a $60B implied equity value.
- **Price:** individual plans $0/$8/$30/$100/$200; Teams $30/$100/$200 per seat.
- **Its edge:** developer love, in-loop speed, NVIDIA (30k daily users, 2026-02-06). In the Pinna et al. study, Cursor had a 74.5% PR merge rate.
- **Devin angle:**
  - Async scale and enterprise-wide autonomous programs, backed by FDEs and the AI Productivity Guarantee.
  - Devin Review 2.0 costs $0.25–0.75 per review vs Bugbot's ~$1–1.50. Price claims come from each vendor; compare carefully.
  - In Cognition's own Security Swarm eval, Cursor Security scored 26% recall vs Devin's 72% (vendor-run).
- **Note:** prospects may still say "Cursor". Treat Cursor and Grok Build as the same vendor.

### Anthropic Claude Code
- **What it is:** terminal-led agent with remote/scheduled sessions, multi-agent PR review (2026-03-09; Code Review GA 2026-10-15) and enterprise controls (SSO, SCIM).
- **NEW: Claude Ship** (beta 2026-11-23, Team/Enterprise, GitHub only). It combines Code Review + PR Steward + Claude Approvals, where a policy file decides auto-approval. **Not available with ZDR/HIPAA/CMK.** Enterprise promo: at least $10k credits, claim by 2027-01-15 ([Claude](https://claude.com/resources/articles/introducing-claude-ship)).
- **Proof:** Stripe deployed it to 1,370 engineers ([case](https://claude.com/customers/stripe)).
- **Price:** Pro $20, Max $100, Ultra $200; Anthropic estimates $150–250 per developer-month on the API.
- **Scale:** >$2.5B run-rate (Feb 2026, stale). Anthropic IPO'd in Nov 2026.
- **Its edge:** model owner; developers love it; best-in-class models.
- **Devin angle:** complementary. Devin uses Claude models, including Claude Mythos for security, and Devin Desktop runs Claude Agent.
  - Latent Health: "30% more PRs merged per engineer vs using only Claude Code" ([devin.ai/customers/latent](https://devin.ai/customers/latent)). Use only with similar AI-native teams.
  - Position Devin as the **orchestration and cloud-execution layer**, not a model rival.

### OpenAI Codex
- **What it is:** cloud agent plus CLI/IDE/app, now with computer use, automations and PR review. Enterprise distribution includes Amazon Bedrock (2026-06-01).
- **Price:** bundled with ChatGPT paid plans; Business $20/seat/month (annual, 2-seat minimum); Pro $100/$200/$500.
- **Recent:** Codex Cloud added browser/desktop VMs with SSH (2026-12-01) ([OpenAI community](https://community.openai.com/t/icymi-codex-cloud-gets-a-browser-and-desktop/1423525)); GPT-6.2 Astra/Sol (2026-11-17).
- **Scale:** ~$1B annualized (WIRED, Jan 2026; single source).
- **Its edge:** ChatGPT Enterprise footprint; model owner. Codex had a 77.9% PR merge rate in Pinna et al.
- **Devin angle:** same complementary framing. Devin offers "Sign in with ChatGPT" (2026-09-29) and runs GPT models.

### Factory (Droids)
- **What it is:** model-agnostic Droids running in terminal, IDE, CI or cloud. Missions handle parallel milestones; Droid Computers keep persistent state.
- **Customers:** NVIDIA, Adobe, EY, Adyen.
- **Funding:** $200M at $5B (2026-09-15).
- **Price:** Teams $60/team + $40/user.
- **Its claim:** Factory's own test, Droid 65.2% vs Devin 59.6% on Terminal-Bench 4 with Opus 5.5 (2026-10-29). Vendor-run.
- **Devin angle:** the most direct enterprise substitute. Differentiate on:
  - Breadth: Security, Oncall, Review, Bots, Desktop
  - Public enterprise proof (Citi, Wayfair, Itaú)
  - FedRAMP
  - The Guarantee

### Google (Antigravity; Jules sunset)
- **Jules:** no new work after 2026-11-11, read-only now, **shuts down 2026-12-31**. Jules users are a displacement opportunity.
- **Gemini CLI:** the free/personal route ended 2026-06-18, with users pushed to Antigravity CLI.
- **Antigravity** (agentic editor) is Google's ongoing alternative to Devin Desktop. Enterprise is sold via Google Cloud (2026-08-21).
- **Gemini Code Assist:** Google stopped selling new Standard/Enterprise subscriptions 2026-10-09 and points buyers to Antigravity (renewals through year-end). The consumer GitHub review app stopped 2026-07-17 ([Google](https://developers.google.com/gemini-code-assist/docs/deprecations/consumer-code-review)).
- Devin runs Gemini 4 models and is on the Google Cloud marketplace.

### Amazon (Q Developer → Kiro; AWS Transform)
- **Q Developer:** new Free-tier IDE sign-ups ended 2026-05-15 (corrected 2026-12-09: this was not a stop to all new subscriptions). IDE plugins and paid subscriptions reach **end of support 2027-04-30** ([AWS](https://aws.amazon.com/blogs/devops/amazon-q-developer-end-of-support-announcement/)). Q Developer for GitHub stopped new installs 2026-11-18, with support ending 2027-01-30 (re:Invent-period coverage; re-verify). Q installs are a displacement opportunity.
- **NEW: Shared Kiro Crew for Teams** (2026-11-30): a shared persistent agent workspace with team memory, skills, schedules, budgets and its own identity, deployable on customer infrastructure. It is a **direct Devin Bots competitor** ([kiro.dev](https://kiro.dev/blog/crew-for-teams/)). Also Amazon Ergo open-weights model (2026-12-01) and AWS Continuum continuous pentest GA (2026-12-01).
- **Kiro:**
  - Spec-driven IDE/CLI. Kiro Web adds cloud execution.
  - Plans $20–$200.
  - FedRAMP High/IL4–5 in GovCloud (2026-06-25).
  - TUI reports 1,800 developers.
- **AWS Transform:** migration service at $0.035/agent-minute for custom transformations. **Also a Cognition partner:** Devin runs inside AWS Transform (2026-12-02), and there is an AWS SCA plus marketplace listing. In AWS-heavy accounts, position as "with AWS", not against it.

### Others to recognise (one line each)
- **Augment Code:** Harness bought selected assets and the team (2026-10-08); the product line continues as Harness Cosmos.
- **Amp:** independent since Dec 2025 (spun out of Sourcegraph). Orbs and Spaces. Westpac is a customer.
- **Poolside:** VPC/on-prem/air-gapped platform; public chat shut down 2026-10-31. Relevant where sovereign or air-gapped requirements apply.
- **Magic.dev:** research-stage; no GA product verified.
- **Tabnine:** acquired by Tricentis (2026-07-30); private and air-gapped deployment.
- **JetBrains Junie:** GA June 2026; strong in JetBrains-centric shops.
- **OpenHands, Hone, OpenRouter-based internal platforms:** see the repo's docs/competitive-landscape.md for the account-evidence treatment.
- **Ona (ex-Gitpod)** is now part of OpenAI Codex (acquisition closed 2026-08-10). Treat it as Codex.
- **Capy** (YC F24) markets directly against Devin, Bots and Devin Review: Captains, $0 seats, Lite $20 / Pro $100 / Max $200 per org. Rated M-H in startups and mid-market.
- **OpenAI dots** and **Claude Duet** are the labs' always-on agents and compete with Bots.
- **Long tail:** about 430 tools are in `competitor-roster.md`, with a summary in `competitive-landscape-by-product.md` §16a.
- **Internal agent platforms:** big banks and tech companies building their own. Wedge: Devin API, Plugins/Skills governance, Outposts.

## 3. Adjacent competitors (different job)
- **App builders: Replit, Lovable, Bolt.** These build new apps from prompts. Little overlap with Devin's enterprise "existing codebase" job. Overlap is growing with Devin Apps (internal tools, 2026-11-13).
  - Replit: $9B valuation (2026-03-11); ARR over $250M (Inc., 2026-08-11). Corrected 2026-12-09: the ~$1B year-end run-rate is a **target**, not achieved revenue. Replit Missions launched 2026-11-17.
  - Lovable: $13.3B valuation, >$600M annualized; Deutsche Telekom deployment.
- **AI code review: CodeRabbit, Qodo, Greptile, Bugbot.** These compete with Devin Review.
  - CodeRabbit: $1.5B valuation, $100M ARR (2026-11-12); v2 usage-based pricing launched 2026-12-07 (same day as Red Teaming).
  - Qodo: $70M Series B.
  - Greptile: $50M Series B at $750M (2026-10-19).
  - Devin Review 2.0 claims $0.25–0.75 per review.
  - **Independent quality check:** on Fireworks' 2026-12-03 mirror of Martian CodeReviewBench (online, 17,234 PRs, Oct 29–Nov 29), Devin scored **55.3 F1, 11th of 13**. Greptile led at 64.8, and Copilot scored 58.6 ([Fireworks](https://fireworks.ai/specialized-intelligence-index/benchmarks/code-review/martian-code-review-bench)). Don't lead on review accuracy.
  - Claude Ship and Copilot approvals now cover review → approval.
- **AppSec / pentest: Snyk, Checkmarx, Veracode, Semgrep, Wiz, Claude Security, Codex Security, and traditional pentest firms.** Devin positions as the **fix layer**: it ingests scanner findings in the Remediation Program. With Red Teaming it now competes with pentest services and PTaaS (live-system testing).
- **SRE/incident AI: PagerDuty, incident.io, Datadog Bits AI, Resolve.ai, Cleric, etc.** These compete with Devin Oncall. The closest direct rivals are **ResolveAI** (Primary On-call GA 2026-11-18) and **Traversal** ($120M at $1B, 2026-11-03); see the by-product file §9.

## 4. Legacy modernization specialists (where a specialist may beat a general agent)
- **Mainframe/COBOL:**
  - IBM Bob / watsonx Code Assistant for Z
  - Mechanical Orchard (Imogen; "priced on proof", 2026-10-22)
  - mLogica, Hypercubic, Rhino.ai, CoreStory (v3, 2026-11-17), CAST (estate analysis)
  - Global SIs
- **Java/.NET refactoring at scale:**
  - Moderne (OpenRewrite; Choice Hotels case)
  - Microsoft GitHub Copilot app modernization
- **Autonomous enterprise builders:**
  - Blitzy ($200M at $1.4B, 2026-05-05)
  - Code Metal ($125M Series B, 2026-02-19; verified code for mission-critical systems)
- **Devin angle:**
  - Proof at scale in regulated industries: Itaú, Nubank, Mercedes, MHI, Comarch.
  - Partner distribution: Infosys, Cognizant, LTM, MongoDB AMP, Databricks, AWS Transform, McKinsey.
  - FDEs.
  - Deterministic tools like OpenRewrite and CAST can be **complements**: Devin runs them.

## 5. Independent evidence (use to calibrate, not to pitch)

| Study | Finding | Caveat | Source |
|---|---|---|---|
| Pinna et al. (7,156 closed public PRs) | Merge rate: Devin 61.6%, Copilot 68.0%, Claude Code 71.9%, Cursor 74.5%, Codex 77.9% | Non-random repos/tasks; Claude Code n=139; merge ≠ correctness | [arXiv 2602.08915v2](https://arxiv.org/html/2602.08915v2) (2026-05-07) |
| OpenBench (same-model eval) | Cursor 36/42, Devin 34/42, Claude Code 32/42, Codex 31/42 | Small sample, overlapping uncertainty | [openbench.run](https://openbench.run/openbench/) (2026-07-21) |
| Answer.AI month-long trial | Devin: 3/20 succeeded, 14 failed, 3 inconclusive | **Jan 2025, pre-Devin 2.0**; stale but still circulates; expect it in objections | [answer.ai](https://www.answer.ai/posts/2025-01-08-devin.html) (2025-01-08) |
| Factory same-model test | Droid 65.2% vs Devin 59.6% | Competitor-run | [factory.com](https://factory.com/news/frontier-harness) (2026-10-29) |
| Cognition Security Swarm eval | Devin 72% recall vs Claude Security 68%, Codex 48%, Cursor 26% | Cognition-run | [cognition.ai](https://cognition.ai/blog/introducing-devin-security-swarm) (2026-07-01) |
| SWE-bench Verified | OpenAI stopped evaluating on it (2026-02-23) due to contamination | Don't cite SWE-bench Verified numbers | [OpenAI](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/) |
| Social anecdote (repo doc) | Moyai claims Devin spend $101,872 vs $21,700 for an alternative (X, 2026-10-07) | Single-customer anecdote; cost objection signal | see repo docs/competitive-landscape.md |

## 6. Objection → response map (fact-based)

| Objection | Response basis |
|---|---|
| "We already have Copilot/Claude Code/Cursor." | Complementary: Devin runs those models, Desktop hosts Claude Agent/Codex, and Devin targets async, parallel, multi-week work plus security/on-call. Proof: Latent Health (+30% vs Claude Code alone), Wayfair. |
| "Devin is expensive / ACUs are unpredictable." (live sentiment: a widely viewed X thread on 2026-12-07 called Devin expensive; Walden Yan replied that cloud agents are "extremely (think 10x) high ROI", [X](https://x.com/walden_yan/status/2130000139398091188)) | Hierarchical budgets (2026-11-02), efficiency-based controls (2026-10-19), "40% more cost-efficient" (2026-09-28), Fusion up to 60% lower cost (Cognition benchmark), Review 82% cheaper, **AI Productivity Guarantee up to $10M**. Citi: 30% vendor-spend reduction. |
| "Agents fail on real tasks" (Answer.AI) | That trial is from Jan 2025 and predates Devin 2.0–2.2, Fusion, SWE-2.x and Bots. Current proof: Wayfair 40k+ merged PRs; Itaú; Gartner placement is "Challenger", so be honest. |
| "Security/compliance won't allow it." | SOC 2 Type II; ZDR with model providers; Dedicated VPC; CMK; Outposts; FedRAMP High (Desktop/CLI) with the platform In Process; BAA. |
| "Gartner says Leaders are others." | Acknowledge it. Point to the customer base (6 of 8 US G-SIBs per Cognition) and outcome-based guarantees. |
| "We're an AWS/Microsoft/Google shop." | Buy via marketplace and co-sell; AWS SCA plus Devin in AWS Transform; MS Teams/M365 integration. |
