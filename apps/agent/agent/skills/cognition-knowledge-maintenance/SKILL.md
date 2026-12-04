---
description: "Use when refreshing or correcting Cognition knowledge, judging which sources count, handling a user correction about Cognition, or revisiting drafts after a positioning change."
deferred: true
metadata:
  snapshot: "2026-12-08"
  source-file: "keeping-current.md"
---
<!-- Snapshot 2026-12-08. Source of truth: cognition-knowledge/keeping-current.md. See sources.md for every URL. -->

# Keeping the Cognition knowledge current

## 0. Status in this agent: a procedure for people, with nothing switched on

Read this before the rest. Sections 3 to 7 describe a refresh process that is **proposed and not installed**. In this agent:

- **No schedule, script, CI job, claims registry or feedback store exists.** `scripts/refresh-cognition-knowledge.mjs`, `claims.json`, the `eve-dropin/` files and `reports/` are named below as a design. None of them is in this repository. Do not try to run, create or schedule any of them.
- **The knowledge is the files in `agent/skills/cognition-*` and `agent/instructions/cognition.md`.** They change only when a person edits them and deploys. You cannot edit them, and you do not write to any memory or store. The `cognition-knowledge/*.md` paths in the comments at the top of each skill are the archive the skills were made from. It is not in this repository.
- **No second copy exists.** The buying-group specialist reads `cognition-icp-personas` from the same file: `agent/subagents/buying_group/skills/cognition-icp-personas.ts` imports its text at build time. Edit the personas skill once and both agents have the change. The specialist's `cognition-buying-center` skill is its search method and holds no persona details.
- **A correction lasts for the session.** When a user corrects a Cognition fact, restate it and follow it for the rest of the conversation, and tell the user that it will not be remembered afterwards unless someone updates the knowledge files. Nothing is logged.
- **When you are asked to refresh or check the knowledge,** use this skill to say which sources count and what would need to change, and report that to the user. If you have a tool that can read a public page, you may check a Tier 1 source and report what differs, with its URL and date. You do not apply the change.

## 1. Why a weekly refresh is required
Cognition ships constantly. In the 30 days before this snapshot it launched:
- Devin Bots
- Devin Apps
- Review 2.0
- a new Teams plan
- SWE-2 Flash and SWE-2.1
- GPU VMs and an indie game program
- Red Teaming
- Security Bot
- AWS Transform and Databricks integrations
- a McKinsey alliance
- a $78B round

It also changed headline metrics: run-rate went from $1B to over $1.4B. The docs release notes post several times a week. Competitors rebrand too: Cursor became Grok Build on 2026-11-30.

**Facts and how long they stay fresh:**

| Fact type | Freshness half-life | Check cadence |
|---|---|---|
| Launches, product names, pricing | days | weekly (automated diff) + on demand |
| Run-rate, valuation, headcount, customer count | ~1 quarter | weekly diff; update on each funding/milestone post |
| Customer stories / metrics | 6–12 months | monthly; new stories appear in the devin.ai sitemap under /customers/ |
| Leadership / org | months | monthly (LinkedIn/X/press) |
| Competitor facts | weeks | bi-weekly; always re-verify before using in a draft |

## 2. Which sources count (source hierarchy)
1. **Tier 1, authoritative for Cognition facts:**
   - cognition.com/blog (cognition.ai redirects there)
   - devin.ai/blog, devin.ai product pages, devin.ai/pricing, devin.ai/customers/*
   - docs.devin.ai (incl. release notes)
   - trust.cognition.ai
   - the Cognition Ashby job board
   - official X accounts: @cognition, @devinai
   - X accounts of named executives (Scott Wu, Walden Yan, Russell Kaplan, Silas Alberti)
2. **Tier 2, needs attribution:**
   - Customer-owned statements (earnings calls such as Citi's; customer press releases such as Mercedes-Benz)
   - Partner releases (AWS, McKinsey, Infosys)
   - Government records (FedRAMP Marketplace)
3. **Tier 3, label "reported":** reputable press (Bloomberg, Reuters, CNBC, TechCrunch, The Information, Axios).
4. **Tier 4, label "estimate/unverified":**
   - Data vendors (Tracxn, Sacra, Crunchbase; Context.dev company profiles were stale on 2026-12-08)
   - Social anecdotes
   - Analyst summaries seen second-hand

Use Tier 4 for leads only, never as a claim in a draft.

**Which use cases count:** only those with Tier 1–2 evidence of a named customer or an official Cognition use-case page. Cognition's internal examples (Android Bot, Jenny Xu's studio) count as "Cognition-reported", never as customer proof.

## 3. The refresh loop (weekly, Mondays 08:00 America/Los_Angeles)
1. **Detect.** Run `scripts/refresh-cognition-knowledge.mjs`. With no deps (Node ≥18), it:
   - snapshots the cognition.com and devin.ai sitemaps plus blog index pages (the sitemaps lag new posts);
   - snapshots the docs.devin.ai release notes (markdown) and the pricing page fingerprint;
   - snapshots the Ashby jobs;
   - diffs against the last snapshot and writes `reports/cognition-changes-<date>.md`.
   - It never edits knowledge files.
2. **Read and extract.** For each new or updated Tier 1 URL, an agent or human reads the page and extracts only facts with dates. Use `prompts/refresh-extract.md` below.
3. **Supplement.** Check what the diff can't see:
   - X search for the last 7 days: `from:cognition OR from:devinai OR from:walden_yan OR from:ScottWu46`
   - One Exa query, "Cognition Devin news past 7 days"
   - One competitor sweep: GitHub Copilot, Grok Build, Claude Code, Codex, Factory, Kiro/AWS, Google Antigravity
4. **Update.** Edit the affected knowledge files:
   - Add the fact, date and URL. Add the URL to sources.md.
   - Mark superseded facts `~~old~~ (superseded <date>)` for one cycle, then delete them.
   - Bump `snapshot:` in the frontmatter.
   - Update the "Company in one breath" and "Product surfaces" lines in `instructions/cognition.md` if a headline fact changed.
5. **Review gate.** A human approves the diff before merge. Never auto-merge prompt changes, because a wrong fact here propagates into every draft.
6. **Revisit affected outputs** (see §4).

## 4. When a positioning claim changes: revisiting earlier drafts
- Keep a small **claims registry** (`claims.json`; suggested location `apps/agent/agent/lib/`) mapping claim IDs to text and source. Example:
  - `pricing.teams` → "$80/mo flat up to 100 members", devin.ai/pricing, 2026-12-08
  - `metric.runrate` → ">$1.4B", 2026-12-03
- Have Eve tag every research brief and draft with the claim IDs it used (one line at the bottom, e.g. `claims: pricing.teams, proof.wayfair`).
- When a refresh changes or retires a claim ID, list every unsent draft and open recommendation that cites it. Notify the owner in Slack: "Claim X changed on <date>; these N drafts use it." Re-draft only on request.
- Classes of change that **must** trigger a revisit:
  - Price or plan changes
  - Product renames or retirements
  - Compliance status (e.g. Devin Cloud FedRAMP moving from In Process to Authorized)
  - A customer story removed from devin.ai/customers (treat as withdrawn consent)
  - A competitor acquisition or rebrand

## 5. Learning from user feedback (ties into the take-home's feedback loop)
- When a user corrects a Cognition fact, Eve restates it and uses it for the rest of the session. In the proposed design it would also log `{date, user, claim, correction, source?}` to a feedback store. No such store is installed (see section 0), so today the correction ends with the session.
- The weekly refresh reviews the feedback log first. Corrections with a Tier 1–2 source are applied; the rest stay "user-asserted" until verified.
- Positioning preferences (e.g. "don't lead with benchmarks for banks") go into messaging.md under a "Team preferences" heading, with date and owner.

## 6. Prompt for the extraction step (`prompts/refresh-extract.md`)
```
You are updating Eve's Cognition knowledge base. Input: one change report and the current knowledge files.
For each new or updated URL in the report:
1. Fetch it. Extract ONLY facts that are explicitly stated: launches (name, date, what it does, who it's for, plan availability),
   prices, metrics (with scope), customer names + metrics, executive hires, partnerships, compliance status.
2. For each fact output: {file, section, fact, date_published, url, supersedes?: "<old text>"}.
3. Do not infer numbers, do not merge facts across pages, do not paraphrase quotes. Mark anything ambiguous "UNVERIFIED".
4. List claims in the current files that this page contradicts.
5. Output a proposed markdown patch per file + a 5-line summary for the human reviewer.
Never edit competitor facts from Cognition's own pages without labeling them "Cognition-reported".
```

## 7. Eve wiring (proposed; not installed)
- `apps/agent/agent/schedules/refresh-cognition-knowledge.md`: a weekly markdown schedule. See `eve-dropin/schedules/refresh-cognition-knowledge.md`. Markdown schedules have no channel, so the run writes its report and you review it.
  - If Eve has no sandbox or fetch tool, run the script in CI instead: `eve-dropin/ci/refresh-cognition-knowledge.yml` is a GitHub Actions cron that commits the report to a branch.
  - The workflow is left disabled; enabling it, and any push/PR, is the repo owner's decision.
- Each knowledge file carries `snapshot:` frontmatter. The system prompt tells Eve to flag staleness when a snapshot is older than 14 days.

## 8. Known staleness risks as of 2026-12-08
- The Bots, Red Teaming and GPU launches are days or weeks old; expect pricing/plan details and customer stories to change fast.
- The SWE-2.1 "free for a period" end date is unknown.
- Devin Cloud FedRAMP High status could flip to Authorized at any time; check the FedRAMP Marketplace.
- The Red Teaming free-test offer ends January 2027. Remove it from messaging.md after that.
- Jules shuts down 2026-12-31. Amazon Q Developer support ends 2027-04-30.
- Headcount estimates conflict: ~500 (CEO, 2026-11-24) vs ~640 (Tracxn, an estimate).
