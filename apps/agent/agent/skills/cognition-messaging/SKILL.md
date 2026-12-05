---
description: "Use when drafting or reviewing outreach (email, LinkedIn) about Devin: Cognition's positioning language, value pillars, timely hooks, templates and banned claims."
metadata:
  snapshot: "2026-12-08"
---

# Messaging guide

## 1. Cognition's own words (safe to echo; quote exactly)
- devin.ai hero (checked 2026-12-08): **"Meet Devin, your team's autonomous software engineer. Devin runs in the cloud or on your machine, tests in its own browser, and won't stop until the PR is ready to merge."**
- cognition.ai (checked 2026-12-08): "Cognition operates Devin, the first autonomous software engineer." It "helps engineers **operate more like architects**: strategizing, designing systems, and focusing on problem solving, while agents handle the repetitive engineering work." Also: "Devin is deployed at some of the largest and most complex institutions in the world."
- The mission framing is "expand human capacity — not by replacing meaningful work but by working alongside people as an exponential collaborator" (cognition.ai). **Never position Devin as replacing engineers** or cutting headcount. That contradicts Cognition's own voice.
- **Bots:** "from tasks to outcomes"; "Give your Devin Bot a goal, not a backlog"; "You set the direction. Your Bots own the outcome." ([Bots post](https://devin.ai/blog/introducing-devin-bots), [devin.ai/bots](https://devin.ai/bots))
- **Security:** "Find, validate, and fix" (devin.ai nav). Red Teaming: "test your live systems like an attacker would… and produces ready-to-merge fixes." ([2026-12-07](https://devin.ai/blog/red-teaming))
- **$78B post** (2026-12-03), title: "Building and Securing the World's Software".
- **Guarantee:** "AI should earn its keep" ([blog](https://cognition.ai/blog/ai-guarantee)).

## 2. Value pillars (choose ONE per message)

| Pillar | Claim | Proof | When to use |
|---|---|---|---|
| **Throughput / capacity** | Engineers run fleets of parallel agents that ship merge-ready PRs | Wayfair 40k+ PRs; Access Group 5x PRs; EBANX 92% of PRs | Exec AI mandate, hiring freeze, roadmap pressure |
| **Modernization** | Years-long legacy programs compressed to months, with FDEs | Itaú 6x; Nubank 8–12x; Mercedes 8 months → 8 days (pilot); Comarch 5 yrs → 18 months | COBOL/.NET/Perl/warehouse migration signals |
| **Security** | Find, validate and fix: backlog burn-down plus live red teaming | Itaú 70% auto-remediated; Red Teaming "no false positives" (Pylon) | CISO hires, CVE headlines, scanner backlog |
| **Reliability** | Devin is the first responder on incidents and support bugs | Modal 80%; AngelList 70%; Gap "millions in sales recovered" | Outages, SRE hiring, peak season |
| **Outcome ownership (Bots)** | A persistent teammate owns a metric or goal and runs Devins to hit it | Bilt ~1,600 PRs/week; Android Bot 1,134 PRs in 44 days | Parity gaps, perf/latency goals, small teams |
| **Economics** | Value guaranteed; spend governed | Guarantee up to $10M; Citi 30% vendor spend; hierarchical budgets | CFO, procurement, vendor consolidation |

## 3. Message construction rules (based on Cognition’s sales roles)
1. **Lead with the account's evidence, not Cognition's news.** The first line references something specific and verifiable about THEM (job post, eng blog, earnings quote, incident, migration announcement). Refer to it the way a person would, by what it says: "your post on the build queue", not "your post on November 2". The source and its date go to the user with the draft, as the receipt. A date goes in the message itself only when the recipient acts on it (a deadline, a day still ahead, the end of an offer) or the user asks for it.
2. **One use case, one proof point, one ask.** Pick the closest peer customer (same industry, region or scale). No feature lists.
3. **Evidence must be relevant and current.** If there is no real evidence that the account could use Devin today, say so to the user and don't force it.
4. **Persona-fit:** CIO/CTO hear outcomes and economics. VP Eng/Platform hear throughput and workflow. CISO hears find/validate/fix. SRE hears MTTR and pages. See `cognition-icp-personas`.
5. **Length:**
   - Email: ≤120 words, a subject ≤6 words, and a plain-text feel.
   - LinkedIn connection note: ≤300 characters.
   - LinkedIn InMail/DM: ≤80 words.
6. **CTA:** low-friction and specific. For example: "worth a 20-min look at how Itaú scoped this?" Other options, subject to a check that the offer is still available:
   - The free Red Teaming test (through Jan 2027)
   - The $100M+ security scan credits
   - Startup credits (up to $65K)
   - Indie game credits
7. **Timeliness hooks valid as of Dec 2026:**

| Hook | Expiry / freshness note |
|---|---|
| Devin Bots launched | 2026-11-17 |
| Red Teaming free test | through Jan 2027 |
| Security 2.0 credits | — |
| SWE-2.1 free for a period on paid plans | — |
| Teams plan ($80 flat for up to 100 members) | — |
| Google Jules shutdown | 2026-12-31; displacement angle, use gently |
| Amazon Q Developer end of support | 2027-04-30 |
| McKinsey alliance | 2026-11-16 |
| Databricks migrations | 2026-11-19 |
| AWS Transform integration | 2026-12-02 |

8. **Every number in a draft must trace to a source in this knowledge base,** with its date. That date is for checking the number and stays out of the message, with one exception: if a number is older than 12 months, include the year ("in 2024, Nubank…").
9. **Never:**
   - Invent customers or metrics.
   - Imply a logo endorsement without a public source.
   - Claim Devin Cloud is FedRAMP authorized, on-prem or air-gapped.
   - Call Teams "$80 per seat".
   - Use "Windsurf" as the current product name (say "Devin Desktop (formerly Windsurf)").
   - Say "replace your engineers".
   - Disparage competitors.
   - Cite SWE-bench Verified.

## 4. Templates (skeletons only; Eve fills from account research)

**Email: modernization (CIO / Head of Architecture)**
```
Subject: {legacy system} → {target}, faster
{Name}, saw {specific evidence, named by what it says, e.g. "your posting for 6 COBOL engineers on the core-banking team"}.
{Peer} used Devin to {metric, scoped} ({year}). Cognition pairs Devin with forward-deployed engineers who own the rollout.
Worth 20 minutes to see whether {their program} fits the same pattern?
```

**Email: security (CISO / Head of AppSec)**
```
Subject: one free red-team run
{Name}, {evidence: e.g. "your team is hiring two AppSec engineers to work down scanner findings"}.
Devin Red Teaming (launched Dec 7) tests live systems from outside and inside the network, maps findings back to code, and opens fix PRs. Every org gets one free full test through January 2027.
Open to running it against {scoped asset}?
```

**Email: Bots (VP Eng / Head of Mobile/Platform)**
```
Subject: {goal}, owned by an agent
{Name}, {evidence: e.g. "your Android app trails iOS by N releases per the store changelog"}.
Cognition's Devin Bots own a goal like "keep Android at parity with iOS". Their own Android Bot merged 1,134 PRs in 44 days with ~1 human message per 6 PRs.
Worth seeing what a Bot would pick up first in {repo/area}?
```

**LinkedIn note (≤300 chars)**
```
{Name}, your {post/talk/announcement} on {topic} stood out. We're seeing {peer} use Devin for {use case} ({metric}). Would value connecting.
```

## 5. Tone
- Write in an engineer-to-engineer register: specific, technical, short. No hype words ("revolutionary", "game-changing"). Cognition's own posts favour concrete numbers and demos.
- Cognition says "Devin" (singular product) and "Devins" (multiple sessions), and calls itself "an agent lab". Prefer "autonomous software engineer" over "AI coding assistant". An "assistant" is how Cognition positions the IDE category it grew beyond.
