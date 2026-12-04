---
description: "Use when an account uses, mentions or evaluates a competing tool, when a signal points at one Devin product job (coding or cloud agent, code review, security or pentest, on-call, QA, modernization, build-your-own), when a rep asks about a rival, the agentic-tools landscape or how Devin differs, or when a buyer raises an objection. Names Copilot, Grok Build/Cursor, Claude Code, Codex, Factory, Kiro, Antigravity, Capy, CodeRabbit, Greptile, XBOW, ResolveAI and the long tail."
metadata:
  snapshot: "2026-12-09"
  source-file: "knowledge/competition/competitive-landscape.md + competitive-landscape-by-product.md + competitor-roster.md"
---
<!-- Snapshot 2026-12-09. The condensed playbook. The research it is condensed from is kept whole under knowledge/competition and is read a part at a time with the competitive_reference tool. -->

# Competition: condensed playbook (snapshot 9 Dec 2026)

## 0. How to read this

- **It is dated research, not the present.** A vendor fact here is true as of its own date. Give the date with the fact. Re-verify anything older than 30 days before it goes into outreach. A day written here as ahead (a shutdown, an end of support, an offer's last day) may have passed: check it against today before you say it is coming.
- **It is about vendors, never about an account.** Nothing here shows that a company uses, trials or dropped a tool. That comes only from the account's own record: the agentic tools published there, each with its source and the level of adoption the source carries. A vendor's customer page that names the account is the vendor's claim.
- **Keep three things apart when you answer.**
  - Evidence: what the account's record shows, with its source.
  - Reference: what this research says about a vendor, with its date and who measured it.
  - Inference: what follows for Devin. Every wedge, "where Devin wins" line, ranking and threat level below is the authors' judgement. Say it as a judgement.
- **A label stays on its claim.** "Vendor-run" or "vendor-reported" means the vendor measured itself: say "X says". "Unverified" means one secondary source: leave it out, or say it is unverified. Posts on X were found through a web index and not read again.
- **The detail is on demand.** This skill is the short version. `competitive_reference` reads the full research: call it with no input for the contents, with `section` for one section and its sources, with `query` for everything that names one tool, or with `category` and `threat` for the roster of about 450 tools. It reads saved text. It is never a search and never a check of what a vendor offers today. A tool that is not named there is not thereby "not a competitor": the roster lists its own gaps.

## 1. Rules of engagement

- **Never trash a competitor.** Cognition is "model-agnostic, the Switzerland of AI". Devin runs Claude, GPT and Gemini (Fusion), and Desktop hosts Claude Agent, Codex and OpenCode via ACP.
- **The incumbent tool is a signal, not a blocker.** Most target accounts already run Copilot, Claude Code, Grok Build/Cursor or Codex. Pick the wedge it does not cover:
  - async multi-repo work in cloud VMs (Linux, Windows, macOS, GPU)
  - Bots that own outcomes
  - security backlog burn-down and Red Teaming
  - on-call fixes
  - modernization with FDEs
- **Never pitch "replace Claude Code or Codex".** Pitch the team layer above them.
- **Benchmarks:** say who ran them. Do not cite a benchmark win in cold outreach. Use customer outcomes.
- **A logo is not adoption, and a mention is not use.** A replacement opportunity needs overlap on the same workflow, shown by the account's own sources.
- **Never bring up the Factory–Cognition dispute** (2026-09-30). If a prospect raises it: "both sides have commented publicly; I'd rather show you a bake-off on your tickets."

## 2. Market frame

- The category has converged. "Devin works in the background, others autocomplete" is no longer true: GitHub dispatches competing agents (Agent HQ), Grok Build runs agents on customer infrastructure, Factory offers persistent agent computers.
- **Gartner** (enterprise AI coding agents, 2026-05-20, as reported by Virtualization Review) placed Anthropic, Cursor, GitHub and OpenAI in Leaders and **Cognition/Windsurf in Challengers**. Know it before a buyer raises it.
- Revenue figures for each vendor are company-reported and each is a different measure. They are in `landscape/1`. Do not compare them as like for like.

## 3. Biggest rival for each Devin product

| Devin product | Main rival(s) | Devin wedge (judgement) | Detail |
|---|---|---|---|
| Cloud agent | **Codex** (Cloud VM + browser/SSH 2026-12-01; ChatGPT Business $20/seat), **Claude Code** (cloud sessions, scheduled tasks), **Copilot** cloud agent | Team-owned async work; VMs; enterprise controls; runs their models | `by-product/1` |
| Bots (2026-11-17) | **Shared Kiro Crew** (AWS, 2026-11-30: team memory, skills, schedules, budgets, own identity); **OpenAI dots** (2026-09-29, always-on in Slack/Teams, drives Codex); **Copilot projects + automations** (2026-10-28); **Capy** Captains (startups) | Model choice, non-AWS repos, Slack/Teams/text/calls, "Needs you" inbox; team-owned, per-Bot budgets | `by-product/5` |
| Desktop | **Grok Build** (ex-Cursor, rewrite 2026-11-30), VS Code + Copilot | Desktop↔Cloud in one product; ACP hosting | `by-product/2` |
| CLI | **Claude Code**, Codex CLI (`--cloud`), Antigravity CLI, Grok Build TUI | Sell CLI → Cloud handoff, not the CLI alone | `by-product/3` |
| Review | **Copilot code review** (approvals GA 2026-10-28; included with GitHub Enterprise), **Greptile**, **CodeRabbit** ($100M ARR), **Claude Ship** (beta 2026-11-23) | Review → Autofix → Devin fixes; $0.25–0.75 per review (vendor); GitLab/Bitbucket/ADO; Claude Ship is excluded under ZDR/HIPAA/CMK | `by-product/4` |
| DeepWiki / Ask | Google Code Wiki, Sourcegraph Deep Search, Copilot Spaces | A top-of-funnel opener | `by-product/6` |
| Security | **GitHub Code Security** agentic autofix (GA 2026-10-15), Claude Security, Codex Security, AWS Continuum, Snyk/Semgrep/Aikido | The fix layer: every scanner's backlog, across SCMs | `by-product/7` |
| Red Teaming (GA 2026-12-07) | **XBOW**, **AWS Continuum** per-deploy pentest (GA 2026-12-01), Aikido, Horizon3, Pentera | Finds **and opens the fix PR**; one free test per org through Jan 2027 | `by-product/8` |
| Oncall (GA 2026-10-15) | **ResolveAI** (Primary On-call GA 2026-11-18), **Traversal**, Datadog Bits, PagerDuty Paige, AWS Ops Agent | Keep their alert source; Devin ships the code fix and a regression test | `by-product/9` |
| GPU / games (2026-12-02) | Unity AI, Ramen Aura, Unreal/Roblox MCP with Claude or Codex | Build, render, playtest and fix in a VM | `by-product/10` |
| Modernization | AWS Transform (**also a partner**: Devin in Transform 2026-12-02), IBM Bob for Z, Blitzy, Mechanical Orchard, Moderne, SIs | Proof in regulated industries; FDEs; the Guarantee | `by-product/11`, `landscape/4` |
| QA Bot | QA Wolf, Momentic, Ranger, CodeRabbit Verify | Verify agent-written PRs, not replace the QA team | `by-product/12` |
| API / build-your-own | Claude Agent SDK + Managed Agents, OpenAI Agents SDK, Open SWE, Modal/E2B/Daytona | Fully loaded build-versus-buy: the platform team is the cost | `by-product/13` |
| SWE models | MAI Code 2 in Copilot (promo price until 2027-05-17), Amazon Ergo | Sell Fusion routing, not model against model | `by-product/14` |
| Pricing / Guarantee | **Copilot included with GitHub Enterprise** (2026-11-03); outcome-priced specialists | An annual value test with a credit cap of $10M (credits, not cash) | `by-product/15` |

## 4. The direct rivals, one line each

The full battlecard for each (price, scale, its edge, the Devin angle, sources) is a part of `landscape/2`.

- **GitHub Copilot** (`landscape/2/github-copilot`): in every enterprise, owns the repo and the PR, easy to procure, and included with GitHub Enterprise since 2026-11-03. Usually the in-IDE baseline. Lead with work its seats do not own: long autonomous sessions in isolated VMs, large migrations with FDEs, Bots, on-call, security remediation.
- **Grok Build** (`landscape/2/grok-build`): formerly Cursor, renamed 2026-11-30, owned by SpaceX. The closest like for like to Devin with Desktop. Prospects still say "Cursor": it is the same vendor. Its edge is developer love and in-loop speed.
- **Claude Code** (`landscape/2/anthropic-claude-code`): the best-loved harness, from the model owner. Complementary: Devin runs Claude models and Desktop hosts Claude Agent. Position Devin as the orchestration and cloud-execution layer, not a model rival.
- **OpenAI Codex** (`landscape/2/openai-codex`): the same async cloud-agent shape, bundled into ChatGPT seats, and the destination most cited by people who left Devin. Same complementary framing: Devin runs GPT models.
- **Factory** (`landscape/2/factory-droids`): the most direct enterprise substitute. Differentiate on breadth (Security, Oncall, Review, Bots, Desktop), public enterprise proof, FedRAMP and the Guarantee.
- **Google** (`landscape/2/google`): Jules is read-only and shuts down 2026-12-31. Antigravity is the continuing product. Devin runs Gemini models and is on the Google Cloud marketplace.
- **Amazon** (`landscape/2/amazon`): Q Developer is ending, Kiro continues, and Shared Kiro Crew (2026-11-30) is a direct answer to Bots. AWS Transform is **also a Cognition partner**: in AWS-heavy accounts position "with AWS", not against it.
- **Internal agent platforms:** large banks and tech companies build their own. The wedge is the Devin API, Plugins and Skills governance, and Outposts.

## 5. Watchlist, in threat order (judgement)

1. Codex, with dots
2. Claude Code, with Ship and Security
3. GitHub Copilot
4. AWS (Kiro Crew, Continuum, Ops Agent)
5. Grok Build
6. Factory
7. ResolveAI / Traversal
8. XBOW / Aikido
9. Greptile / CodeRabbit
10. Google Antigravity
11. **Capy** (YC F24): the only startup that markets against Devin by name, with "Switch from Devin" and "Switch from Devin Review" pages, Captains and a "Needs you" card (0.11.0, 2026-12-04), and pricing per org with $0 seats. Small (about 6 staff). Rated M-H in startups and mid-market, low in enterprise. Do not argue seat math: compare enterprise controls side by side and offer a bake-off on cost per merged PR.

The reasons and what to monitor are in `by-product/17`.

**Long tail worth recognising** (`by-product/16a`, and the roster through `query`):

- **OpenAI dots** (rated H for Bots) and **Claude Duet** (research preview 2026-10-21): the labs' always-on agents. Expect "we'll just use dots".
- **Tembo**: runs Claude Code, Codex, Cursor and Amp in cloud VMs.
- **Kilo Code** and **OpenCode**: open source, and OpenCode is the usual base for an in-house Devin.
- **Paradev** (ex-Superset): an open-source desktop for parallel agents.
- **GitLab Duo Agent Platform**: "already in my license" at GitLab shops. Devin is multi-SCM.
- **Sentry Seer**: owns the error stream before Devin Oncall.
- **Meta Muse Code**, **Entire** (an agent-native Git forge, 2026-10-26).
- Also Replit Missions, Amp, OpenHands Teams, Harness Cosmos (ex-Augment), Warp Factories, Mistral Vibe, Poolside, Tabnine, JetBrains Junie.
- Orchestrators and open-source harnesses (Paradev, Tembo, OpenCode) are complements more often than rivals: Devin is the team-owned layer above them.

**Adjacent, a different job** (`landscape/3`): app builders (Replit, Lovable, Bolt) build new apps from prompts and overlap little with work on an existing codebase. AppSec scanners (Snyk, Checkmarx, Veracode, Semgrep, Wiz) find what Devin fixes. **Modernization specialists** (`landscape/4`) may beat a general agent on one estate: IBM Bob for Z, Mechanical Orchard, Moderne (OpenRewrite), Blitzy, Code Metal, CAST. Deterministic tools such as OpenRewrite and CAST can be complements, since Devin runs them.

## 6. How a tool shows up in a company's own sources

These are places to look. Finding one shows what the source shows and no more. The counts and the unverified markers are in `by-product/19`.

**Bot accounts on pull requests** (as author or commenter):

- `devin-ai-integration[bot]`: Devin itself, so an existing customer and an expansion conversation
- `copilot-swe-agent[bot]`, `copilot-pull-request-reviewer[bot]`
- `claude[bot]`, and the commit trailer `Co-authored-by: Claude`
- `chatgpt-codex-connector[bot]`
- `cursor[bot]` (Bugbot)
- `google-labs-jules[bot]`, `gemini-code-assist[bot]`
- `amazon-q-developer[bot]`
- `factory-droid[bot]`
- `capy-ai[bot]`, `tembo[bot]`, `kilo-code-bot[bot]`
- `coderabbitai[bot]`, `greptile-apps[bot]`, `cubic-dev-ai[bot]`, `graphite-app[bot]`

**Set-up files in a repository:** `AGENTS.md` (Codex's convention, read by others too), `CLAUDE.md`, `.claude/`, `.cursor/rules`, `.cursorrules`, `.github/copilot-instructions.md`, `GEMINI.md`, `.kiro/`, `.devin/`, `.windsurfrules` (legacy), `.coderabbit.yaml`, `.pr_agent.toml` (Qodo Merge), `opencode.json`, `.clinerules`.

**Elsewhere:** a job post that names the tool, a vendor's case-study page, an engineer's own post, `@Capy` or `@tembo` in issues, `@Build` in place of `@Cursor` after 2026-12-07. For on-call and pentest tools there is no bot and no file: look in SRE and security job posts, the trust page and what the team's own people wrote.

**What each can carry.** A set-up file shows the repository is prepared for the tool. A job post shows the tool is mentioned. A vendor page is the vendor's claim. One pull request from a bot is not adoption: the research's own bar is three or more in an active repository within 90 days. On the account page, the level of adoption follows the research rules and the source, never this list.

**Dated windows** (true on the snapshot day; check each against today):

- Jules shuts down 2026-12-31.
- Amazon Q Developer for GitHub: support ends 2027-01-30. Q in the IDE: end of support 2027-04-30.
- Gemini Code Assist: new sales stopped 2026-10-09.
- Sourcegraph Cody ends 2027-01-31.
- Acquired, so the roadmap or the price may change: cubic (Cohere), Gitar (Sonar), Ona (now part of OpenAI Codex, closed 2026-08-10), Continue (Cursor), Conductor (Meta; its cloud shut 2026-11-20).
- Already gone: Terragon (2026-02-09), Roo Code (2026-05-15), Bloop (2026-04-10), Charlie Labs (2026-10-05), Codegen standalone (2026-01-09).

## 7. Landmines and objections (answer honestly)

The fuller wording and the sources are in `by-product/20` and `landscape/6`.

| They say | Answer basis |
|---|---|
| "We already have Copilot / Claude Code / Cursor." | Complementary: Devin runs those models and Desktop hosts Claude Agent and Codex. Devin targets async, parallel, multi-week work, plus security and on-call. |
| "Copilot is included in our GitHub Enterprise." | Keep it for in-IDE work and GitHub review. Devin owns async multi-repo work, VMs, Jira and Slack tasks, security and on-call. |
| "We standardized on Claude Code / Codex." | Devin runs their models and hosts their agents. It adds the team layer: Bots, security, on-call. Claude Ship is unavailable under ZDR/HIPAA/CMK. |
| "Kiro Crew does Bots, and it's in our EDP." | Devin is in AWS Transform and on the AWS marketplace. The difference is model choice, non-AWS SCMs and surfaces. Run both on one goal. |
| "Devin was 11th of 13 on the Martian review benchmark." | True: 55.3 F1 for the Oct 29–Nov 29 window, mostly after Review 2.0. Detection is one axis, and Devin's review loops into fixes. Offer a two-week side by side on merged fixes and cost per review. Do not lead on review accuracy. |
| "Devin is expensive / usage is unpredictable." | Hierarchical budgets (2026-11-02), efficiency-based controls (2026-10-19), and the AI Productivity Guarantee. Acknowledge quota complaints. Never promise unlimited. |
| "Devin marks up usage / switched to a cheap model" (HN 2026-11-20) | Cognition staff replied in public: extra usage at API pricing, Normal mode on Opus 5.5 / GPT-6.2 Sol, SWE-2 only in Lite. Do not argue the anecdote. |
| "Gartner: Cognition is a Challenger." | True (2026-05-20), and it predates Bots, Fusion and the security family. Point to customers and the Guarantee. |
| "Agents fail on real tasks" (Answer.AI) | That trial is from January 2025, before Devin 2.0. Use current customer proof from `cognition-proof`. |
| "Merge-rate study: Devin 43%." | arXiv 2607.21832 uses 2025 data: stale. Pinna et al. (2026-05-07) has Devin at 61.6%. Both predate SWE-2, and a merge is not correctness. |
| "Your SREGym 100%." | Always say "on the 17-fault Lite set, Cognition's own run". |
| "Security or compliance won't allow it." | The trust facts in `cognition-products`. The full platform's FedRAMP status is In Process: never say authorized. |
| "We're an AWS / Microsoft / Google shop." | Marketplace purchase and co-sell; Devin in AWS Transform; Teams and M365 integration. |
| "We'll build our own." | Price the platform team: sandboxes, credentials, images, failures. |
| "We have XBOW for pentest." / "Resolve or Datadog does on-call." | Keep them. Devin's difference is the fix PR, and turning the diagnosis into a merged fix. |

## 8. Independent evidence (to calibrate, never to pitch)

All of it, with links, is in `landscape/5`.

- **Pinna et al.** (2026-05-07; 7,156 closed public PRs): merge rate Devin 61.6%, Copilot 68.0%, Claude Code 71.9%, Cursor 74.5%, Codex 77.9%. Non-random repositories, and a merge is not correctness.
- **Martian CodeReviewBench** (Fireworks mirror, 2026-12-03): Devin 55.3 F1, 11th of 13. Greptile led.
- **OpenBench** (2026-07-21): a small same-model sample with overlapping uncertainty.
- **Answer.AI** (2025-01-08): 3 of 20 tasks. Before Devin 2.0, and it still circulates.
- **Vendor-run, in both directions:** Factory's test puts Droid ahead of Devin (2026-10-29). Cognition's Security Swarm eval puts Devin ahead (2026-07-01). Say who ran each.
- **SWE-bench Verified:** OpenAI stopped evaluating on it (2026-02-23) over contamination. Do not cite its numbers.

## 9. Facts that changed recently (do not use the earlier version)

- Amazon Q Developer: 2026-05-15 ended **Free-tier IDE sign-ups** only, not all new subscriptions.
- Replit's ~$1B run-rate is a **target**. Reported ARR was over $250M (2026-08).
- Bugbot is included in Grok Build Premium and above for new customers. Legacy Cursor plans pay about $1–1.50 a run.
- Copilot is included with GitHub Enterprise from 2026-11-03, which changes the procurement objection.
- Ona (ex-Gitpod) is no longer independent: OpenAI closed the acquisition 2026-08-10.
- Terminal-Bench is at version 4.1. The top submission is Copilot Fusion at 71.2% (a vendor submission).
- The claim that Artificial Analysis "runs models through Devin's harness" was retracted by its author. Do not repeat it.
- Everything corrected against earlier claims is listed in `by-product/21`.
