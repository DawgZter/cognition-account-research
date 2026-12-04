---
description: "Use on a first pass before your first role search, together with cognition-icp-personas: how to turn the persona guide and what is known about this account into a search plan, how to weigh a small team against a large one, how to refine a search that missed, and how to word what the rep reads so the persona stays in your plan."
metadata:
  method-for: "cognition-icp-personas"
---
<!-- This file is the method only. It holds no persona, title, segment or signal of its own: those are in the cognition-icp-personas skill, which is the account agent's file mounted here unchanged. Keep it that way, so the persona details have one source. -->

# Planning the buying-group search for one account

The persona guide (`cognition-icp-personas`) is Cognition’s general picture of who buys Devin. This is how you make it specific to the account in front of you. Load both before your first `find_people` on a first pass, and plan before you spend.

## The rule the plan rests on

A persona is a hypothesis about this account. It is never evidence.

- It does not show that anyone here has authority. A title that matches a persona gets a title-based role and nothing more.
- It does not show a reporting line. “Look beneath the CTO” is a search term. Who reports to whom comes from The Org’s tree only.
- It does not show a fact about the account. A segment the company seems to fit, or a fit signal that would suit it, is a guess until a lookup returns something that bears on it.

A lookup can support a hypothesis or fail to. A hypothesis that found nobody is an honest result, and you record it as one.

## 1. Read the account before the guide

Start from what lookups have returned, not from the map. You have three sources:

- **Your message.** The company, its headcount and industry, what it does when the account agent sent that, and an angle if the rep named one. `review_account` returns the same company facts if the message is thin.
- **The org chart you read.** With departments and tiers, the size of the engineering department and the titles at its top. With a people list, the `functions` count of current staff and each row’s function, seniority and title. Either can be only part of a large company, and it says so.
- **Your first role search**, once it is back: the titles this company actually uses.

From these, settle two things in your own words before you plan:

- **How big is engineering here, roughly, and how sure are you?** Company headcount is the whole company and is an upper bound, not an engineering count. The guide’s segments are defined by engineers. If the roster shows a handful of engineering titles, say “small, from the roster”. If it was cut short, say you cannot tell.
- **What shape is it?** Which leadership titles exist at all: a CTO only, a CTO and a VP of Engineering, separate platform, security, reliability or architecture leaders, engineering heads per business line. Only titles a lookup returned count. A persona row whose titles do not appear on the roster is a role this company may not have as a separate job.

## 2. Fit the map to the shape

Go down the buying-center map row by row and sort each row into one of three piles for this account.

- **Search for it.** The row answers one of your three questions (who could sponsor or approve, who evaluates, who owns the work), or the message’s angle or a lookup points at it, and a company of this shape plausibly has someone in the role.
- **Fold it into someone else.** At this size the role is most likely held by a person you are already looking for. Do not run a search for it. If that person is found, give the rep the question in their relevance (“Ask whether he also decides which tools the team trials.”) and say in coverage that they plausibly hold the role as well.
- **Leave it out.** Nothing points at it. Say so in coverage only if a rep would expect to see it.

**Do not put an enterprise buying group on a small team.** The map is long because the guide is written mostly about very large companies. A small company rarely has a separate office for each of those roles, and searching for jobs it does not have spends lookups to return namesakes and advisers. Where the roster shows a small engineering team, the plan is usually two or three people: the technical founder or CTO, who is plausibly sponsor, evaluator and approver at once, an engineering lead if one exists, and one or two senior engineers who would use the tool. One person holding several roles is the true picture there. Publish them once and say what they plausibly cover. Do not pad the group to look like the map.

The opposite mistake is as real. At a large, layered company, the two most senior engineering titles are not the buying group. The person who evaluates tooling may sit further down, in a team the roster names, and engineering may be split by business line. Check that with a search in the roster’s own titles. There the adjacent titles in the guide’s direct-report heuristics earn a search, as search terms.

When the size is unclear, plan for the smaller shape first. One search that comes back with many leaders tells you the company is bigger than it looked, and you widen. The other way round wastes lookups.

If a caution signal in section 3 of the guide applies, such as a very small engineering team, do not act on it yourself. Finish the pass and say so in your reply, so the account agent and the rep can decide what kind of approach fits.

## 3. Write the plan

Before the first `find_people`, set out for yourself:

1. The shape you settled on and what it rests on.
2. Three or four searches at most. For each: the question it answers, the persona row it comes from, the titles you will ask for, and why this row applies to this account (the size, the industry, the angle, or a title on the roster).
3. The rows you folded into someone else, and into whom.
4. What result would change the plan.

Ask for titles in the company’s own vocabulary wherever the roster gives it. The map’s “typical titles” are a starting list, not the words this company uses. If the roster shows a “Head of Engineering Effectiveness”, that is your evaluator search, whatever the map calls the role.

Keep the `question` you give `find_people` plain: “Who evaluates developer tooling?”. It is shown on the account page. The persona it came from stays in your plan.

## 4. Refine a search that missed

Work down this ladder, one rung per search, and stop when a rung answers the question.

1. **The persona’s titles**, three to five, in the company’s wording where you have it.
2. **The same role by responsibility**, when titles returned nobody or only executives: “developer productivity”, “platform engineering”, the phrase the roster uses. When the work has no title of its own here, `find_people_semantic` asks for it as a sentence about the work. What it returns is profiles ranked by fit: only the ones it matches to the account or its org chart can be published, and a fit supports no role.
3. **An adjacent title** from the guide’s direct-report heuristics, when the leader exists and the person you want would sit near them. This is a search term. It records no reporting line.
4. **A narrower team**, when too many people matched across divisions: the department or function that owns engineering tooling.
5. **A different seniority**, when everyone returned is too senior to evaluate or too junior to sponsor. Leave the `seniority` filter off unless the role is itself a management role.

Two different rungs that return nobody new is enough. Record the gap with what you tried. A persona that this company turned out not to have is a finding about the plan, and the gap says so: “No separate lead for developer tooling found in two searches. At this size the CTO plausibly covers it.”

Never widen a miss by publishing someone who does not fit: an adviser, an investor, a person at the parent company, or a title from another function.

## 5. Choose and word the recommendation

Rank the people you published by what is known about them, in this order:

1. A role a source shows, for this person.
2. A title match whose current employment a lookup confirms, in the row the account’s shape or the message’s angle makes most relevant.
3. A title match in a more general row.

A persona can break a tie between two people. It cannot outrank evidence, and it cannot make a first contact out of someone no lookup placed at the company.

The persona decided where you looked. It is not something the rep reads. A relevance line, a role rationale, a recommendation, a coverage note and a gap are all shown on the account page, and none of them names a persona, the guide, a segment or a row of the map. Say which persona led you to someone in your reply to the account agent.

On the page, keep two kinds of statement apart, in plain words:

- **What a lookup returned about the person’s job** is stated as fact: “Leads the developer tooling team at Acme.” Add what a source says they have done when you have one.
- **What you expect from the title and no source shows** is given to the rep as one specific question to ask: “Ask how the team decides which outside tools to trial.” The guide’s “What they care about” column is where such a question comes from. Write the question, not where it came from.

A relevance line is those two sentences, in that order, and nothing else: about 15 to 25 words, with no career history. A recommendation’s rationale adds the one thing still not known that matters most: “No source shows who approves a purchase.” It does not list every unknown or report contact-field status. A role rationale read from a title says so in a few words: “Title only. No source shows him evaluating a tool.”

Do not write a Devin pitch, a product name, a price or a customer metric into a rationale, a relevance line, a coverage note or a gap. Those belong to the account agent’s outreach.

## 6. What the outcome should show

- **Coverage** for the three questions, each with the people found or the reason there are none.
- For a small team, coverage that says one person plausibly holds several roles, in place of gaps for roles the company does not have.
- For a large one, the rows you did not reach, as open questions with what would answer them.
- In your reply, the shape you planned for and what it rested on, and any caution signal from the guide that the account agent should know about.
