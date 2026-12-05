// What the signals tools say and take. The signals specialist and its scouts each have their own tool
// files, as eve requires, and those files take their wording and input from here, so two agents are told
// the same thing about the same operation. The operations themselves are in lib/signals.ts.
import { z } from 'zod';
import { OUTREACH_OPTIONS_MOST, POSTS_LINKED, REP_CHANGES, RELATIONS, TOOL_CATEGORIES, USEFUL_DAYS } from './signals.ts';
import { domainInput } from './tool-input.ts';

const personInput = z.object({
  name: z.string().min(3).describe('The person’s full name, as the source gives it.'),
  key: z.string().optional().describe('Their key on the account, when review_account lists them.'),
});
// One source, as it is cited. The server reads the page again before saving it, so every field has to be
// what the page itself shows.
export const sourceInput = z.object({
  url: z.string().min(12).describe('The https address of the public page, exactly as you read it.'),
  title: z.string().max(200).optional().describe('The page’s own title or headline.'),
  date: z
    .string()
    .optional()
    .describe('When the source was published or last changed, as the source states it: YYYY-MM-DD, YYYY-MM or YYYY. Leave it out when the source gives no date. Never the day you read it, and never a guess.'),
  passage: z
    .string()
    .min(20)
    .max(600)
    .describe('The page’s own words that the claim rests on, copied exactly: one to three sentences. It is checked against the page, and a paraphrase is refused.'),
  author: z
    .object({ name: z.string().min(3), role: z.string().max(120).optional().describe('Their title as the source gives it.') })
    .optional()
    .describe('Who wrote or said it, when the page names them. The author can be someone other than the person a rep would contact.'),
  relation: z
    .enum(RELATIONS)
    .describe(
      'How this source stands to the company. employee_statement: a named person at the company in their own words. company_engineering: the company’s engineering blog, docs, changelog or handbook. own_repository: a file or attributable engineering activity in a confirmed company repository. job_posting: the company’s own job description. vendor_claim: a vendor describing a specific internal workflow, including a testimonial on its site. press: a third party reporting on the company. product_integration: the company’s product works with, supports or resells the tool. marketing: marketing alone, including a logo or partner directory listing without workflow evidence. The last two say what the company sells and never show what its engineers use.',
    ),
  supports: z.string().min(12).max(300).describe('Who or what this passage supports, in one plain sentence: the person, team, project or tool, and what it shows about them.'),
});
const sourcesInput = z.array(sourceInput).min(1).max(6).describe('Every source this rests on, the most direct first. Each is read again by the server, and one that cannot be read or does not hold its passage is left out.');

export const signalTools = {
  read_source: {
    description:
      'Read one public web page and get its text: an engineering blog post, a changelog, a job post, a talk page, a file on GitHub, a post on X. Use it on addresses a search returned, to read what the page actually says before you rely on it. Only https pages on public sites are read. A page behind a sign-in, such as most of LinkedIn, comes back without its content, and what you cannot read you cannot cite. Each read counts against the run’s allowance, and a page read once in a run is not counted again. A page on the company’s own site that links to GitHub hands back the accounts it links. One that carries the company’s name is held as the company’s organisation (`githubOrganisations`). Any other is a candidate (`githubCandidates`): it may be a contributor’s profile, a dependency or somebody else’s sample, and the link confirms nothing about it.',
    inputSchema: z.object({ domain: domainInput, url: z.string().min(12).describe('The full https address of the page.') }),
  },
  read_github: {
    description:
      'Read a GitHub organisation’s public repositories, or one repository’s agent set-up files. With only `org` it returns the organisation’s profile and its repositories by latest push, and says whether the organisation is confirmed as this company’s: its profile lists the account’s domain, or it carries the company’s name and a page on the company’s site links to it. A link alone confirms nothing. With `repo` it lists the files that set a repository up for a coding agent (AGENTS.md, CLAUDE.md, .cursorrules, Copilot instructions and others), with when each was last changed. A set-up file shows the repository is prepared for a tool. It does not show which team uses it or how much. With `pullRequestTerm` it searches recent public PR titles and bodies in the confirmed organisation or repository and returns up to five links to read.',
    inputSchema: z.object({
      domain: domainInput,
      org: z.string().min(1).max(40).describe('The organisation’s name as it appears in its GitHub address, such as vercel.'),
      repo: z.string().max(100).optional().describe('A repository of that organisation, to read its agent set-up files or narrow a PR search.'),
      pullRequestTerm: z.string().trim().min(1).max(80).optional().describe('A literal product name, bot name or session marker to find in public pull requests.'),
    }),
  },
  publish_finding: {
    description:
      'Publish one finding to the account’s Signals. A finding is published for one reason: it changes who a rep should contact, what specifically they should bring up, or when. Say which in `forRep`, with whose pain or decision it is. What changes none of the three is not published, however well sourced and however recent: ordinary engineering work, the product, a tool in everyday use (which is `publish_tool`), and anything the team itself says is not a priority. Publishing nothing is a complete result. What passes is usually a migration under way, a deadline, a hiring freeze or a hiring push in engineering, an incident and its follow-up, a new engineering leader, a stated bottleneck, a decision being made, a public ask, or a named person’s concrete trouble with a tool they are working with. What a person on the account wrote in public reaches Signals here and nowhere else, on the same test and no easier one: a post that passes is a finding with its author in `people`, and a post is never published for having been returned by a search or for who wrote it. One event is one finding: give every source it rests on, and when the account already holds a finding about the same event, project or decision, update that one by its `id` instead of adding another. A person’s own post about work a finding already describes is one more source on that finding, added the same way. Refused when no source can be confirmed, when the only sources are about what the company sells, when a finding the account does not hold arrives already resolved, and when a finding the research retired is published again from the same sources without its `id`. Say how the finding stands in time, judged for this finding: `usefulDays` is how long after its source a rep could still raise it, and `state` says whether a source shows the work still open or says it is resolved. The answer hands back `timing`, which is how the finding stands today on the dates the server confirmed: `current` or `due` while a rep can raise it, `aged` once its days have run out, `resolved`, or `undated` when no source states a month or a day. `unjudged` there means you gave no `usefulDays`. It also names what the account already holds that shares a source or a person with this finding (`sameEvent`) and any agentic tool record that rests on the same source (`alsoATool`): check each before you go on.',
    inputSchema: z.object({
      domain: domainInput,
      id: z.string().max(64).optional().describe('The id of a finding the account holds, to update it, or of one listed under `retired`, to bring it back on purpose. Leave out for a new finding.'),
      title: z.string().min(12).max(140).describe('What happened, in a short plain line a rep can scan, such as “Platform team is retiring its Java 8 services by June”. No source name and no method.'),
      summary: z.string().min(30).max(420).describe('What the sources add up to, in one or two plain sentences: the fact, then what it means for the engineering work. State only what the sources say.'),
      unknown: z.string().max(240).optional().describe('The one thing the sources leave open that matters most.'),
      kind: z.enum(['Migration', 'Deadline', 'Hiring', 'Workload', 'Incident', 'Leadership', 'Public ask', 'Engineering work', 'Tooling', 'Funding']).describe('The kind of signal. “Tooling” is a change in how engineering works, or a named person’s dated, concrete trouble with a tool they work with. That a team or a person uses an agentic tool is not a signal: it belongs in publish_tool.'),
      strength: z.enum(['strong', 'moderate', 'weak']).describe('How far a rep can lean on it. strong: present work that could be handed off, stated plainly by a dated first-party source, still current, and a source says it presses or names who carries it. moderate: real and current, but the source is indirect, or nothing says it presses and nobody is named. weak: one indirect source, a third party only, or sources that disagree or have aged. Good sourcing alone does not make a finding strong.'),
      date: z.string().optional().describe('When it happened or falls due, when a source states it: YYYY-MM-DD, YYYY-MM or YYYY. Leave out otherwise, and the latest dated source stands for it. A day it falls due that is still ahead keeps the finding current until that day has passed, however old the source, when the passage you quote from one of its sources states that day as one date, such as “December 12” or “12 December 2026”, and looks ahead to it. A day no quoted passage states holds nothing up: not a number and a month that only share the passage, not a date written with another year, and not one the passage tells of as already over.'),
      state: z
        .enum(['open', 'resolved'])
        .optional()
        .describe(
          'How the work stands by its latest source. open: a source shows it still has to be carried. resolved: a source says it is finished, shipped, cancelled or decided, and you cite that source here. Use resolved for a finding the account already holds that a later source closes: it stays on the account as a record, never leads the page, cannot be named the strongest, and carries no reason to write now. A finding recorded as resolved stays resolved when you publish it again without `state`, and is open again only when you say open, with a source that shows it. Something that was already resolved when you first read about it is not a finding: leave it out.',
        ),
      usefulDays: z
        .number()
        .int()
        .min(1)
        .max(USEFUL_DAYS.most)
        .optional()
        .describe(
          `How many days after its source a rep could still raise this without sounding out of date, counted from the date of the latest source that shows it open. Judge it for this finding, from how fast this particular thing moves, and never from its kind: two migrations can differ by months. Something that moves fast is stale within one to three weeks: the follow-up to an incident, a new leader’s first weeks, a role being filled, a trial about to be decided, one person’s post about their week. Most things are worth about ${USEFUL_DAYS.unjudged} days. Only slow work that a source shows running for months with most of it left, such as a long migration, is worth 60 to ${USEFUL_DAYS.most}, and ${USEFUL_DAYS.most} is the most a source’s date alone carries. For longer, cite a later source that shows where the work stands, or give in \`date\` the day it falls due. Left out, ${USEFUL_DAYS.unjudged} stands. Leave it out for a resolved finding.`,
        ),
      forRep: z
        .object({
          changes: z
            .array(z.enum(REP_CHANGES))
            .min(1)
            .max(3)
            .describe(
              'Which of the three this finding changes, judged against what a rep would do without it. who: the person or team they should contact. what: the specific thing to bring up with them. when: the day or the week to do it, because something falls due, was just decided, or just began. Name only those it really changes. If it changes none, do not publish it.',
            ),
          whose: z
            .string()
            .min(3)
            .max(120)
            .describe('Whose pain or decision this is: the person or the team that carries the cost of it or has to make the call, as a source names them. Not the author of the source unless it is theirs, and not a senior title put in for an owner no source names. If you cannot say whose it is, it is not a signal yet.'),
          action: z.string().min(20).max(240).describe('What a rep would do differently because of it, in one plain sentence: who to write to, what to ask, or when. For a finding you are closing as resolved, what they should stop raising and what the outcome changes.'),
        })
        .describe('The test every finding is published by, answered for this finding and again each time you publish it. It is saved with the finding for the account agent, and is not shown on the page.'),
      people: z.array(personInput).max(6).optional().describe('The people the finding is about, by name. It may be about nobody in particular.'),
      team: z.string().max(80).optional().describe('The team it concerns, in the company’s own words, when a source names one.'),
      sources: sourcesInput,
    }),
  },
  retire_findings: {
    description:
      'Take findings off the account’s Signals, each with the reason. Use it for a finding that does not change who a rep contacts, what they bring up or when: ordinary engineering work, the product, a tool in everyday use (record the tool with `publish_tool` first, so its evidence stays), something the team itself said is not a priority, something that has aged with nothing left for a rep to do about it, or something no longer true. Use it with `into` for a finding that is the same event as another: publish the one that stays with the sources of both that matter, then retire the other into it. On a refresh, every finding the account already holds is either published again with its `id` or retired here. Never retire a finding only because its source could not be read or searched in this run: leave it and say so. Nothing changes on the page when you call this. The findings are retired when `finish_signals` records the outcome, and not at all if the run ends before that. A retired finding is not deleted: it is kept with its sources and your reason, `review_account` lists it under `retired`, and publishing it again with its `id` brings it back. A saved recommendation that cites a retired finding is withheld from the rep from then on, as it was saved, until the account agent records one again. One that cited a merged finding goes on standing, linked to the finding it was merged into. Publishing a finding again before you finish keeps it.',
    inputSchema: z.object({
      domain: domainInput,
      findings: z
        .array(
          z.object({
            id: z.string().min(1).max(64).describe('The id of a finding the account holds, as review_account lists it.'),
            reason: z.string().min(12).max(240).describe('Why it comes off the page, in one plain sentence that a later run can read: what it is and why it does not change who a rep contacts, what they bring up or when. For a duplicate, what makes it the same event.'),
            into: z.string().max(64).optional().describe('For a duplicate only: the id of the finding the account holds that is the same event and stays. Leave out otherwise.'),
          }),
        )
        .min(1)
        .max(30)
        .describe('The findings to retire. One call can carry all of them.'),
    }),
  },
  publish_tool: {
    description:
      'Publish one agentic tool to the account’s Agentic tools: a coding agent, a cloud agent, an AI code reviewer or an agent workflow that the company’s own engineers use, trial, assess, name or dropped. One record is one tool at one team, so the same tool at two teams is two records. What one person does with a tool by themselves is a record of its own, with `scope: "personal"`: it is a fact about that person, it says nothing about a team, and it is never recorded as a team’s. The level of adoption has to rest on a source that can show it. Use, a pilot, an evaluation or a decision against need the company’s own engineering voice: an employee, its engineering pages or its own repository. A job post supports “mentioned”. A vendor’s customer page or the press supports “reported” and no more. One person’s own use needs a source confirmed as that person’s own words. A page about the company’s product integrating with a tool, and the company’s marketing, support nothing here: that is what it sells. Publishing a record the account already holds, the same tool at the same team or in the same person’s hands, updates it and adds no duplicate. Ordinary use and a tool’s work on a single pull request belong here. A separate finding needs evidence that changes who the rep contacts, what they ask, or when. The answer names under `alsoAFinding` any finding the account holds that rests on the same source, to look at again.',
    inputSchema: z.object({
      domain: domainInput,
      name: z.string().min(2).max(60).describe('The tool’s name as the source gives it, such as “Claude Code” or “Cursor”.'),
      vendor: z.string().max(60).optional(),
      productSite: z.object({
        url: z.string().max(400).describe('Official product or vendor homepage, found from the observation context, an official repository, or the vendor itself.'),
        passage: z.string().min(12).max(320).describe('Quote at least four words from that homepage identifying the product by name.'),
      }).nullable().optional().describe('Brand identity only. Omit to reuse an exact known product and vendor. Set null for ambiguous or internal tools.'),
      category: z.enum(TOOL_CATEGORIES).describe('Cloud agent: works remotely on delegated tasks. Coding agent: works with an engineer in the editor or terminal. Code review: reviews changes. Workflow automation: agents running a workflow such as CI, triage or iterative optimization against a measured outcome.'),
      scope: z
        .enum(['team', 'personal'])
        .optional()
        .describe(
          'Leave out, or give team, for a tool at a team. personal: one named person’s own use, in their own words, where no source says a team shares it: what they run on a machine of their own, try for their own projects, or say they gave up on. Name that one person in `people` and nobody else, and cite their own post. It takes in_use, evaluating, mentioned or declined, and `team` is not used for it: give “Not stated”. A source that says the team or the company uses the tool is a record at that team, not this.',
        ),
      team: z.string().min(2).max(80).describe('The team the sources name, in the company’s own words. “Company-wide” only when a source says so. “Not stated” when no source names a team, and for one person’s own use.'),
      adoption: z
        .enum(['in_use', 'pilot', 'evaluating', 'mentioned', 'reported', 'declined'])
        .describe(
          'in_use: a first-party source shows current use. pilot: a team’s bounded trial. evaluating: the company says it is assessing it, or one person says they are trying it out. mentioned: named by an employee or a job post with no statement of use. reported: only a vendor or the press says so. declined: tried and dropped, or ruled out. Naming a tool, having an opinion of it or asking about it is “mentioned”, never use.',
        ),
      use: z.string().min(12).max(240).describe('What the team, or the one person, uses it for and how far, in one plain sentence, from the sources. No more than they say: never that they want help with it, are unhappy with it or are looking for something else, unless those are the source’s own words.'),
      people: z.array(personInput).max(4).optional().describe('People the sources name as using, running or assessing it. For one person’s own use, that one person.'),
      questions: z.array(z.string().min(8).max(160)).max(4).optional().describe('What a rep would still need to ask: scope, who owns it, what they think of it.'),
      sources: sourcesInput,
    }),
  },
  finish_signals: {
    description:
      'Record how the signals research ended: which published finding is the strongest current one, and why you stopped. It records and looks nothing up. Call it after your last publish, on a first pass and on a refresh, also when nothing was found or nothing qualified: an account with no finding is a complete result, and then you leave `top` out. This is also the moment the findings you staged with `retire_findings` come off the page, in the same step, and `retiredNow` lists them. On a refresh the answer names under `notJudgedInThisRun` every finding the account held that this run neither published again nor retired: decide each as its `note` says, and call this again. Its answer includes `buyingGroupOnX`: every published person, with three things kept apart. `handleLookup` is whether they have a verified X handle or a provider was asked for one. `discovery` is whether they have been through the separate professional profile lookup that `discover_x_profiles` makes, which every published person is owed, also one who already has a verified handle: a handle never stands in for it. `postsRead` is whether a survey of this run read their posts. The buying group is published while you work, so its lists can name people published after your last lookup or survey: `handleNotLookedUp`, `discoveryNotMade` (the next `discover_x_profiles` call makes it by itself), `discoveryRetryable` (it did not finish, and is tried again when you give the key in `retry`) and `postsNotRead`. When any of them names someone, reach them with the tool its `note` names, publish what their posts warrant, and call this again. `discoveryStillOpen` names people whose lookup cannot be finished in this run, because it has been tried as often as it will be or the run has no lookups left: report it as open, never as made and never as a sign that they have no profile. `postsUnconfirmed` names people a survey of this run asked for, where xAI answered with no post and nothing showed that X was searched: their posts are not confirmed as read, the answer is kept and is not asked for again in this run, so there is no tool to call for them. Report them by name as not confirmed, never as read and never as having posted nothing. `discoveryPass` says whether this server makes that lookup at all. Where it does not, nobody is owed it. When this run’s searches of X returned posts, the answer also carries `xPosts`: how many came back on handles verified for the account, how many a finding or a tool of the account now cites, how many you noted as left out, and `unplaced`, the ones with no answer yet, each with its address, date, author and first words. Settle each of those. A post is on the account page only as a source of a finding or of a tool record: publish what it shows with publish_tool, publish it as a finding with publish_finding when it changes who a rep contacts, what they bring up or when, or add it to the finding it bears on by publishing that finding again with its `id`. Otherwise give it in `postsLeftOut` with why, and call this again. Leaving a post out with a reason is a complete answer for that post, and most posts end that way, also ones that say what their author works on. Never publish something to shorten the list. Calling this again replaces what it recorded, and adds to the posts noted as left out.',
    inputSchema: z.object({
      domain: domainInput,
      postsLeftOut: z
        .array(z.object({ url: z.string().min(12).describe('The post’s address, as the search returned it.'), reason: z.string().min(8).max(160).describe('Why nothing was published from it, in a few words: “a product announcement”, “a reply with no bearing on the work”.') }))
        .max(60)
        .optional()
        .describe('Posts X returned in this run that you read and published nowhere, each with why: “thanks after a meetup”, “a product announcement”, “what she works on, with nothing left to carry”. It is your note on your own reading and is shown to no rep. A post noted here is no longer listed under `xPosts.unplaced`.'),
      top: z.string().max(64).optional().describe('The id of the strongest current finding: the one a rep should raise first, because it most changes who they contact, what they bring up or when. Present work that fits, the most firmly sourced, with a named owner when there is one, and among equals the most recent. Never one that is there only because it is new, and never the ordinary use of a tool. Between two current findings, compare how specific each is, whether it is first-person evidence, how recent it is, whether it names friction still unresolved, and whether its owner can be reached. A leader’s first-hand account of concrete friction usually leads over a general announcement, and a real deadline or a pain a whole team has can still lead. No kind of source and no word in a title ranks one above the other. It is your proposal: the account agent decides which finding leads when it records the recommended outreach, and the page follows that. One whose `timing` is `current` or `due` when there is such a finding, and never one recorded as resolved, which is refused. It leads the page only while it stands: once its days run out, the best finding that still stands leads in its place without a refresh, and `topNote` in the answer says when the one you named has already lapsed. Leave out when nothing was published.'),
      stopReason: z.string().min(12).max(400).describe('What you searched and why another search was unlikely to change the picture.'),
    }),
  },
  recommend_outreach: {
    description:
      'Record the recommended outreach on the account’s overview: one person and one or two plain sentences on what to raise with them, using the verified buying group, saved tool evidence and published findings. It is a note to the rep, never a message to send. Cite the findings it rests on by id. A reason to write now is optional, and a recommendation without one is complete. When you give one, it names the one source it rests on, and the server checks that source can carry it today and works out the day it stops carrying it. No reason lasts a fixed time: each stands for the days it was judged useful for, or until the event it names has passed. The answer hands back what it rests on as `whyNowRestsOn`, which is saved beside the reason, with `until`, the moment the page stops showing it. The person does not have to be the author of any source: a finding about a team’s migration can be the reason to write to the person who owns that team. When the person you recommend wrote a post that explains the recommendation, link it in `posts`, by its address as review_account lists it for them under `ownPosts`: it is shown beside the note, in their own words, and opens the post. Only their own verified posts are linked: the server refuses anybody else’s, an address the record does not hold, and one on a handle not verified for them, and then records nothing. The answer hands back the links saved as `posts`. This call is also the account’s one decision on which finding a rep raises first and who they start with: the Signals list, the overview, the Slack card and the drafting brief all read the lead finding and the first contact from what you record here. Say which finding leads in `lead`, chosen from `ranking.candidates` in review_account, whenever two or more findings stand. Which one leads is your judgement, and the server holds it to what the record shows. A first-hand finding, one a published person wrote about their own work (`ownWords`), leads over one that is not first-hand unless the record shows a deadline still ahead or the team’s own word that it is held up, which you give in `lead.setAside`. When the lead is first-hand, the person is one whose own words it is in, unless `lead.contactWhy` says why somebody else. A call that leaves this unsettled is refused with what is owed, and nothing is saved. The answer names the lead as `leads`. It works inside a research run, and inside a re-evaluation of a saved account, where it and the others `recommend_outreach_options` keeps beside it are the only things recorded. Calling it again replaces the recommendation.',
    inputSchema: z.object({
      domain: domainInput,
      person: z.string().describe('Key of a published person, from review_account’s buying group.'),
      message: z.string().min(30).max(360).describe('One or two plain sentences for the rep: who this is and what to raise with them, from what is verified. No greeting, no pitch, no persona, no method.'),
      whyNow: z
        .object({
          reason: z.string().min(12).max(200).describe('One sentence on why this is timely today, saying no more than the source’s passage does.'),
          finding: z.string().max(64).describe('The id of the one finding, among those you cite, that the reason rests on.'),
          source: z.string().min(12).describe('The address of the one source of that finding whose passage says it, as review_account lists it. A recent source of another finding does not carry the reason.'),
          usefulDays: z
            .number()
            .int()
            .min(1)
            .max(USEFUL_DAYS.most)
            .optional()
            .describe(
              `How many days from that source’s date this reason is still a reason, judged for this reason and not by the finding’s kind. review_account gives each finding’s \`timing\`, with the days the research judged the finding worth raising: a reason can stand for fewer days than its finding and never for more. Give fewer when the reason moves faster than the work behind it: “she wrote about it this week” is stale in a week or two, though the migration she wrote about runs for months. Left out, the finding’s own number stands, and ${USEFUL_DAYS.unjudged} where the research gave none. Not used with \`event\`.`,
            ),
          event: z
            .string()
            .optional()
            .describe(
              'When the reason is something the source’s passage states that falls today or is still ahead, such as a deadline or the day a decision is made: that date, as the passage’s own words give it and no finer. YYYY-MM-DD when it names the day, YYYY-MM when it names only the month, YYYY when only the year. The passage has to write it as one date and look ahead to it: a number and a month that only share the passage, a date written with another year, or one the passage tells of as already over is refused. The reason then stands until that date has passed, however old the source. Leave out when the reason rests on the source being recent.',
            ),
        })
        .optional()
        .describe(
          'Optional. Leave it out unless one source shows a reason to write today: most recommendations have none, and nothing is lost by that. It is accepted in two cases. The source you name is dated, to the month or the day, and today is still within the days this reason stays useful after that date: a week or two for something that moves fast, about a month for most things, up to three months for slow work. Or its passage states an event that has not passed, which you give in `event`. Anything else is refused: a source whose days have run out, an old source with no such event, such as a job post from an earlier year, a finding recorded as resolved, a date the passage does not state, or one that has passed. Put such a matter to the rep as something to ask.',
        ),
      findings: z.array(z.string()).max(4).optional().describe('Ids of the published findings this rests on. They are linked beside the recommendation.'),
      lead: z
        .object({
          finding: z.string().min(1).max(64).describe('The id of the one finding a rep should raise first, among those you cite. It has to be one a rep can raise today: `current` or `due`, as review_account lists it under `ranking.candidates`.'),
          why: z.string().min(12).max(240).optional().describe('One sentence on why this finding leads: what in its sources makes it the one to raise first with this person.'),
          setAside: z
            .array(
              z.object({
                finding: z.string().min(1).max(64).describe('The id of another finding a rep could raise today that you did not lead with.'),
                because: z.string().min(12).max(240).describe('Why it does not lead, in one sentence, from what its sources and the lead’s sources say.'),
                ground: z
                  .enum(['deadline', 'team_blocker'])
                  .optional()
                  .describe(
                    'Needed when this finding is first-hand (it lists somebody under `ownWords`) and your lead is not. What the record shows for leading with the other. deadline: your lead falls due on a day one of its own passages states that is still ahead, so its timing is `due`. team_blocker: one of your lead’s own sources is where the team says it is held up, and you name it in `source`. Nothing else is a ground: not that the work is larger, involves more people, names owners or is rated higher.',
                  ),
                source: z.string().min(12).optional().describe('With team_blocker: the address of the one source of your lead, in the company’s or an employee’s own voice, whose passage says the team is held up, as review_account lists it.'),
              }),
            )
            .max(8)
            .optional()
            .describe('The other findings you weighed, each with why it does not lead. Every first-hand finding has to be here with a `ground` when your lead is not first-hand.'),
          contactWhy: z
            .string()
            .min(12)
            .max(240)
            .optional()
            .describe('Needed when your lead is first-hand and the person you recommend is not one whose own words it is in: one sentence on why somebody else is the one to write to, such as the leader who owns the team the words are about.'),
        })
        .optional()
        .describe(
          'Which finding a rep raises first. Give it whenever two or more findings stand, and always when any of them is first-hand. Left out, the first finding you cite that stands is the lead. With no finding that stands, leave it out. Compare the candidates as “Recommended outreach” describes: how specific each is, whether it is first-person evidence, how recent it is, whether it names friction still unresolved, and whether its owner can be reached.',
        ),
      posts: z
        .array(z.string().min(12).max(300))
        .max(POSTS_LINKED)
        .optional()
        .describe(
          `Optional. Addresses of posts this person wrote that explain the recommendation: why they are the one to ask, or where the question in your note comes from. At most ${POSTS_LINKED}, the one that explains most first. Give each address as review_account lists it for this person under \`ownPosts\`: a source of a published finding or tool that is their own post, or a post a search of X returned under a handle verified for them. Link a post only when your note rests on what it says, and say in the note what they wrote about. Leave it out when none does: most recommendations rest on findings alone, and a post that merely shares a subject with one explains nothing. In a re-evaluation, leaving it out keeps the links already saved for the same person, and an empty list takes them off. A linked post shows what they wrote and nothing more: it is not a finding, carries no reason to write now, and is never grounds to say they want help, are unhappy with a tool or are looking to buy.`,
        ),
    }),
  },
} as const;

// The recommendations kept beside the first one have a tool of their own, so the first stays exactly what
// recommend_outreach made it. Each takes the person, the note, the reason to write now and the posts as
// that tool words them, and nothing else of it. Unlike the first, each has to rest on evidence: a finding
// that stands, or a verified post of that person's own, which the server checks.
const outreachOption = signalTools.recommend_outreach.inputSchema.pick({ person: true, message: true, whyNow: true, posts: true }).extend({
  findings: z
    .array(z.string())
    .max(4)
    .optional()
    .describe('Ids of the published findings this one rests on, at least one of them a finding whose `timing` is `current` or `due`. They are linked beside it. Leave it out only when the recommendation rests on a post this person wrote, which you give in `posts`.'),
});
export const outreachOptionsTool = {
  description:
    'Record the other recommendations kept beside the first one: up to four more people a rep could write to, each with a note of their own, the strongest first. Call it once in every research run, right after `recommend_outreach`, and once in a re-evaluation of a saved account, right after `recommend_outreach` there, from the saved record alone. The overview shows the first recommendation and then these, one at a time, in the order you give. Each is for a different published person, never the one `recommend_outreach` named, and cites at least one published finding whose `timing` is `current` or `due`, or links in `posts` a verified post that person wrote in the last three months that explains why they are the one to write to. A post is linked only for its own author, by its address as review_account lists it under `ownPosts`. In a re-evaluation, an entry for a person the list already held keeps the posts saved with theirs when you leave `posts` out, while they still stand as that person’s, and an empty list takes them off. It is a real choice only when it is a different conversation: another finding, or another part in the same one, such as the engineer who wrote about a migration beside the leader who owns it. The same question put to a second person is not one, and neither is a person with only a title to go on. None is a complete answer, and the usual one for an account with a single finding: call it with an empty list, which also clears whatever an earlier run kept. Never add one to fill the list. Each is written as a recommendation is: a note to the rep in one or two sentences, never a message to send, with an optional reason to write now tied to one source and checked the same way. The call replaces the whole list. When one is refused nothing is recorded, and the answer says which and why. It never changes the first recommendation, and it is refused until that one is recorded in this run, or in this re-evaluation, where an empty list is refused until then too.',
  inputSchema: z.object({
    domain: domainInput,
    options: z
      .array(outreachOption)
      .max(OUTREACH_OPTIONS_MOST)
      .describe('The other recommendations, the strongest first, each for a different person. An empty list when there is none worth a rep’s time.'),
  }),
} as const;
