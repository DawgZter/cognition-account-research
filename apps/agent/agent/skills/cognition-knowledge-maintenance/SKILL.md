---
description: "Use when asked how the Cognition knowledge is kept current or how fresh it is, when judging which sources count, when handling a user correction about Cognition, or when a positioning change touches earlier drafts."
deferred: true
metadata:
  snapshot: "2026-12-09"
---

# Keeping the Cognition knowledge current

## 1. What is installed

The knowledge has two layers.

- **The baseline** is the `cognition-*` skills and `instructions/cognition.md`. Each skill carries a `snapshot` date. They change only when a person edits them and deploys. No agent can edit them.
- **The updates** are what Cognition’s own pages have changed since that snapshot. A schedule starts a check once a day. The check is a task of its own, done by the `knowledge` specialist, which publishes each change it can support as a dated update with its source.

**`cognition_knowledge` is the one way to read the current state.** It returns the baseline’s date, every update with its source, quoted passage and date, the skill each update replaces on that point, and when Cognition’s own pages were last checked. An update replaces what a skill says on the same point. The call reads a saved record and spends nothing.

Nothing else exists. There is no script, no CI job, no claims registry and no store of user corrections.

## 2. What the daily check does

It runs at 07:00 Sydney time every day, before the working day there. You do not start it during account research.

1. It reads six pages and compares each with its last reading: the docs release notes, devin.ai/blog, cognition.ai/blog, the devin.ai home page, devin.ai/pricing and devin.ai/customers.
2. When none of them differs, it records that and stops. Nothing is read further and nothing is published.
3. When a page differs, the specialist reads the lines that were added and removed, follows a link to the post or story behind a headline, and publishes each real change to a **product**, to the **positioning** or to a **use case**.

How a check ended is recorded under its own name, and `cognition_knowledge` reports it the same way:

- **unchanged**: every page was read and none differed.
- **published** or **nothing supported**: pages differed, and updates were or were not published from them.
- **incomplete**: some pages could not be read. `cognition_knowledge` names them under `unread`.
- **failed**: no page could be read. It appears as `failedAttempt`, beside the last check that did read the pages and never in its place.

A failed or incomplete check is never a day without change, so do not describe it as one. Once a check has read every page on a Sydney day, a later trigger that day reads nothing and is recorded on that check. A failed or incomplete check does not count, so the next trigger tries again.

Four things hold whatever the specialist writes:

- **First party only.** A page is read and cited only on cognition.com, cognition.ai, devin.ai and their subdomains. The check never searches the web.
- **Quoted, then published.** An update is saved only with a passage the server read on the page it cites. A paraphrase publishes nothing.
- **A failure loses nothing.** A page that cannot be read keeps its last reading, and a check that stops part-way is compared again the next day. No update is removed by a failed check.
- **Removal is not retirement.** A customer story or a price that leaves a page, with no statement about it, is not published. It is recorded for a person to look at. Until then the skills still list it.

## 3. What the check does not cover

Say so when it matters:

- Company facts: funding, run-rate, headcount, leadership, offices, partners. These change only when a person edits `cognition-company`.
- Competitors. `cognition-competition` is a snapshot, and so is the research behind it that `competitive_reference` reads (the battlecards, the landscape by product and the roster, under `knowledge/competition`). The check reads none of another vendor's pages, so nothing refreshes them. `competitive_reference` says how old its snapshot is, marks it stale after 30 days, and names any day the text treats as ahead that has passed. Re-verify a competitor fact before you use it in a draft. When updating these references, set each document’s frontmatter `snapshot` to its evidence date and match the skill’s `snapshot` to the product guide.
- The ICP and persona guide.
- Anything said only on X, in the press, on a customer’s own site or on an earnings call. See section 4.

## 4. Which sources count (source hierarchy)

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

The daily check reads the web pages of Tier 1 and nothing below it. Tiers 2 to 4 reach the knowledge only when a person adds them to a skill. Use Tier 4 for leads only, never as a claim in a draft.

**Which use cases count:** only those with Tier 1–2 evidence of a named customer or an official Cognition use-case page. Cognition's internal examples (Android Bot, Jenny Xu's studio) count as "Cognition-reported", never as customer proof.

**How long a fact stays fresh:**

| Fact type | Freshness half-life | How it is kept current |
|---|---|---|
| Launches, product names, pricing | days | the daily check |
| Customer stories / metrics | 6–12 months | the daily check, for a new story; a person, for a story that was withdrawn |
| Run-rate, valuation, headcount, customer count | ~1 quarter | a person, on each funding or milestone post |
| Leadership / org | months | a person |
| Competitor facts | weeks | a person, who replaces the documents under `knowledge/competition` and the skill; always re-verify before using in a draft |

## 5. When you are asked how fresh the knowledge is

Call `cognition_knowledge` and report what it says: the snapshot date of the baseline, when Cognition’s own pages were last checked, and the updates published since. If it answers `stale`, `never_checked` or `unavailable`, say that the knowledge may be out of date. If it carries a `failedAttempt`, say that the latest check failed, and give the date of the last one that read the pages. Do not say a check ran when the answer does not show one.

When a person asks you to refresh the knowledge now, delegate to `knowledge` as the daily schedule does, and report its reply. If every page was already read today it will say so and read nothing again: the next check is at 07:00 Sydney time.

## 6. When a user corrects a Cognition fact

Restate the correction and follow it for the rest of the conversation. Tell the user that it is not stored: nothing logs a correction, and a new conversation starts from the skills and the published updates. A correction becomes lasting in one of two ways. If one of Cognition’s own pages states it, the daily check publishes it. Otherwise a person edits the skill.

A positioning preference, such as "don't lead with benchmarks for banks", is the same: it holds for the conversation, and a person adds it to `cognition-messaging` to keep it.

## 7. When a positioning claim changes: earlier drafts

Nothing tracks which draft used which claim, so an earlier draft is not revisited when an update is published. When a rep asks you to look at an earlier draft again, call `cognition_knowledge` first and check every Cognition fact in the draft against the updates. These kinds of change always warrant a second look:

- Price or plan changes
- Product renames or retirements
- Compliance status (e.g. Devin Cloud FedRAMP moving from In Process to Authorized)
- A customer story removed from devin.ai/customers (treat as withdrawn consent)
- A competitor acquisition or rebrand

## 8. Moving the baseline forward

This is a person’s work, and you cannot do it. They rewrite the skills from Cognition’s pages, set each skill’s `snapshot` to the new date, set the same date as the baseline in `lib/knowledge.ts`, and deploy. Updates confirmed before the new date then stop being returned, because the skills say them.

## 9. Known staleness risks as of 2026-12-08

- The Bots, Red Teaming and GPU launches are days or weeks old; expect pricing/plan details and customer stories to change fast.
- The SWE-2.1 "free for a period" end date is unknown.
- Devin Cloud FedRAMP High status could flip to Authorized at any time; check the FedRAMP Marketplace. The daily check does not read it.
- The Red Teaming free-test offer ends January 2027. Do not use it in a message after that.
- Jules shuts down 2026-12-31. Amazon Q Developer support ends 2027-04-30.
- Headcount estimates conflict: ~500 (CEO, 2026-11-24) vs ~640 (Tracxn, an estimate).
