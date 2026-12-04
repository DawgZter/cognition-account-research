// What the signals tools say and take. The signals specialist and its scouts each have their own tool
// files, as eve requires, and those files take their wording and input from here, so two agents are told
// the same thing about the same operation. The operations themselves are in lib/signals.ts.
import { z } from 'zod';
import { RELATIONS, TOOL_CATEGORIES } from './signals.ts';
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
      'How this source stands to the company. employee_statement: a named person at the company in their own words. company_engineering: the company’s engineering blog, docs, changelog or handbook. own_repository: a file in a repository of a GitHub organisation confirmed as the company’s. job_posting: the company’s own job description. vendor_claim: a tool vendor naming the company as a customer. press: a third party reporting on the company. product_integration: the company’s product works with, supports or resells the tool. marketing: the company’s marketing or sales page. The last two say what the company sells and never show what its engineers use.',
    ),
  supports: z.string().min(12).max(300).describe('Who or what this passage supports, in one plain sentence: the person, team, project or tool, and what it shows about them.'),
});
const sourcesInput = z.array(sourceInput).min(1).max(6).describe('Every source this rests on, the most direct first. Each is read again by the server, and one that cannot be read or does not hold its passage is left out.');

export const signalTools = {
  read_source: {
    description:
      'Read one public web page and get its text: an engineering blog post, a changelog, a job post, a talk page, a file on GitHub, a post on X. Use it on addresses a search returned, to read what the page actually says before you rely on it. Only https pages on public sites are read. A page behind a sign-in, such as most of LinkedIn, comes back without its content, and what you cannot read you cannot cite. Each read counts against the run’s allowance, and a page read once in a run is not counted again. Reading a page on the company’s own site that links to its GitHub organisation confirms that organisation as the company’s.',
    inputSchema: z.object({ domain: domainInput, url: z.string().min(12).describe('The full https address of the page.') }),
  },
  read_github: {
    description:
      'Read a GitHub organisation’s public repositories, or one repository’s agent set-up files. With only `org` it returns the organisation’s profile and its repositories by latest push, and says whether the organisation is confirmed as this company’s: its profile lists the account’s domain, or a page on the company’s site links to it. With `repo` it lists the files that set a repository up for a coding agent (AGENTS.md, CLAUDE.md, .cursorrules, Copilot instructions and others), with when each was last changed. A set-up file shows the repository is prepared for a tool. It does not show which team uses it or how much.',
    inputSchema: z.object({
      domain: domainInput,
      org: z.string().min(1).max(40).describe('The organisation’s name as it appears in its GitHub address, such as vercel.'),
      repo: z.string().max(100).optional().describe('A repository of that organisation, to read its agent set-up files.'),
    }),
  },
  publish_finding: {
    description:
      'Publish one finding to the account’s Signals: something public sources show about the company’s engineering work that bears on whether and when a rep should reach out. A migration under way, a deadline, a hiring freeze or a hiring push in engineering, an incident and its follow-up, a new engineering leader, a stated bottleneck, a public ask. Give every source it rests on. One finding can have several sources, and a source can support more than one finding. Publishing a finding the account already holds updates it and adds no duplicate: pass its `id` to be sure. Refused when no source can be confirmed, and when the only sources are about what the company sells.',
    inputSchema: z.object({
      domain: domainInput,
      id: z.string().max(64).optional().describe('The id of a finding already published, to update it. Leave out for a new finding.'),
      title: z.string().min(12).max(140).describe('What happened, in a short plain line a rep can scan, such as “Platform team is retiring its Java 8 services by June”. No source name and no method.'),
      summary: z.string().min(30).max(420).describe('What the sources add up to, in one or two plain sentences: the fact, then what it means for the engineering work. State only what the sources say.'),
      unknown: z.string().max(240).optional().describe('The one thing the sources leave open that matters most.'),
      kind: z.enum(['Migration', 'Deadline', 'Hiring', 'Workload', 'Incident', 'Leadership', 'Public ask', 'Engineering work', 'Tooling', 'Funding']).describe('The kind of signal. “Tooling” is a change in how engineering works that is not one team’s use of an agentic tool, which belongs in publish_tool.'),
      strength: z.enum(['strong', 'moderate', 'weak']).describe('How far a rep can lean on it. strong: present work that could be handed off, stated plainly by a dated first-party source, still current, and a source says it presses or names who carries it. moderate: real and current, but the source is indirect, or nothing says it presses and nobody is named. weak: one indirect source, a third party only, or sources that disagree or have aged. Good sourcing alone does not make a finding strong.'),
      date: z.string().optional().describe('When it happened or falls due, when a source states it: YYYY-MM-DD, YYYY-MM or YYYY. Leave out otherwise, and the latest dated source stands for it.'),
      people: z.array(personInput).max(6).optional().describe('The people the finding is about, by name. It may be about nobody in particular.'),
      team: z.string().max(80).optional().describe('The team it concerns, in the company’s own words, when a source names one.'),
      sources: sourcesInput,
    }),
  },
  publish_tool: {
    description:
      'Publish one agentic tool at one team to the account’s Agentic tools: a coding agent, a cloud agent, an AI code reviewer or an agent workflow that the company’s own engineers use, trial, assess or dropped. One record is one tool at one team, so the same tool at two teams is two records. The level of adoption has to rest on a source that can show it. Use, a pilot, an evaluation or a decision against need the company’s own engineering voice: an employee, its engineering pages or its own repository. A job post supports “mentioned”. A vendor’s customer page or the press supports “reported” and no more. A page about the company’s product integrating with a tool, and the company’s marketing, support nothing here: that is what it sells.',
    inputSchema: z.object({
      domain: domainInput,
      name: z.string().min(2).max(60).describe('The tool’s name as the source gives it, such as “Claude Code” or “Cursor”.'),
      vendor: z.string().max(60).optional(),
      category: z.enum(TOOL_CATEGORIES).describe('Cloud agent: works remotely on delegated tasks. Coding agent: works with an engineer in the editor or terminal. Code review: reviews changes. Workflow automation: agents wired into CI, triage or on-call.'),
      team: z.string().min(2).max(80).describe('The team the sources name, in the company’s own words. “Company-wide” only when a source says so. “Not stated” when no source names a team.'),
      adoption: z.enum(['in_use', 'pilot', 'evaluating', 'mentioned', 'reported', 'declined']).describe('in_use: a first-party source shows current use. pilot: a bounded trial. evaluating: the company says it is assessing it. mentioned: named by an employee or a job post with no statement of use. reported: only a vendor or the press says so. declined: tried and dropped, or ruled out.'),
      use: z.string().min(12).max(240).describe('What the team uses it for and how far, in one plain sentence, from the sources. No more than they say.'),
      people: z.array(personInput).max(4).optional().describe('People the sources name as using, running or assessing it.'),
      questions: z.array(z.string().min(8).max(160)).max(4).optional().describe('What a rep would still need to ask: scope, who owns it, what they think of it.'),
      sources: sourcesInput,
    }),
  },
  finish_signals: {
    description:
      'Record how the signals research ended: which published finding is the strongest current one, and why you stopped. It records and looks nothing up. Call it after your last publish, on a first pass and on a refresh, also when nothing was found. Its answer includes `buyingGroupOnX`: every published person, with three things kept apart. `handleLookup` is whether they have a verified X handle or a provider was asked for one. `discovery` is whether they have been through the separate professional profile lookup that `discover_x_profiles` makes, which every published person is owed, also one who already has a verified handle: a handle never stands in for it. `postsRead` is whether a survey of this run read their posts. The buying group is published while you work, so its lists can name people published after your last lookup or survey: `handleNotLookedUp`, `discoveryNotMade` (the next `discover_x_profiles` call makes it by itself), `discoveryRetryable` (it did not finish, and is tried again when you give the key in `retry`) and `postsNotRead`. When any of them names someone, reach them with the tool its `note` names, publish what their posts warrant, and call this again. `discoveryStillOpen` names people whose lookup cannot be finished in this run, because it has been tried as often as it will be or the run has no lookups left: report it as open, never as made and never as a sign that they have no profile. `discoveryPass` says whether this server makes that lookup at all. Where it does not, nobody is owed it. Calling this again replaces what it recorded.',
    inputSchema: z.object({
      domain: domainInput,
      top: z.string().max(64).optional().describe('The id of the strongest current finding: the one a rep should raise first. Present work that fits, the most firmly sourced, with a named owner when there is one, and among equals the most recent. Leave out when nothing was published.'),
      stopReason: z.string().min(12).max(400).describe('What you searched and why another search was unlikely to change the picture.'),
    }),
  },
  recommend_outreach: {
    description:
      'Record the recommended outreach on the account’s overview: one person and one or two plain sentences on what to raise with them, put together from the verified buying group and the published findings. It is a note to the rep, never a message to send. Cite the findings it rests on by id. A reason to write now is optional, and a recommendation without one is complete. When you give one, it names the one source it rests on, and the server checks that source can carry it today. The answer hands back what it rests on as `whyNowRestsOn`, which is saved beside the reason. The person does not have to be the author of any source: a finding about a team’s migration can be the reason to write to the person who owns that team. Calling it again replaces the recommendation.',
    inputSchema: z.object({
      domain: domainInput,
      person: z.string().describe('Key of a published person, from review_account’s buying group.'),
      message: z.string().min(30).max(360).describe('One or two plain sentences for the rep: who this is and what to raise with them, from what is verified. No greeting, no pitch, no persona, no method.'),
      whyNow: z
        .object({
          reason: z.string().min(12).max(200).describe('One sentence on why this is timely today, saying no more than the source’s passage does.'),
          finding: z.string().max(64).describe('The id of the one finding, among those you cite, that the reason rests on.'),
          source: z.string().min(12).describe('The address of the one source of that finding whose passage says it, as review_account lists it. A recent source of another finding does not carry the reason.'),
          event: z
            .string()
            .optional()
            .describe(
              'Only when the source is older than three months and its passage states something that falls today or is still ahead, such as a deadline: that date, as the passage’s own words give it and no finer. YYYY-MM-DD when it names the day, YYYY-MM when it names only the month, YYYY when only the year. Leave out when the source itself is recent.',
            ),
        })
        .optional()
        .describe(
          'Optional. Leave it out unless one source shows a reason to write today: most recommendations have none, and nothing is lost by that. It is accepted in two cases. The source you name is dated, to the month or the day, within the last three months. Or the source is older and its passage states an event that has not passed, which you give in `event`. Anything else is refused: an old source with no such event, such as a job post from an earlier year, a date the passage does not state, or one that has passed. Put such a matter to the rep as something to ask.',
        ),
      findings: z.array(z.string()).max(4).optional().describe('Ids of the published findings this rests on. They are linked beside the recommendation.'),
    }),
  },
} as const;
