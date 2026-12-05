// Input pieces the research tools share.
import { z } from 'zod';
import { normalizeDomain } from './domain.ts';
import { roleLabels } from './roles.ts';

// Every tool takes the account's domain and writes to that account's page.
export const domainInput = z
  .string()
  .describe('The account’s website domain, such as vercel.com.')
  .transform((value, ctx) => {
    const result = normalizeDomain(value);
    if (result.ok) return result.domain;
    ctx.addIssue({ code: 'custom', message: result.error });
    return z.NEVER;
  });

export const roleInput = z.object({
  label: z.enum(roleLabels),
  basis: z.enum(['title', 'evidence']).describe('“title” when only the job title supports the role. “evidence” when a source shows it.'),
  rationale: z.string().min(10).describe('Why this role fits, in plain words the rep reads. For “evidence”, name the source and what it says. For “title”, say that only the title supports it.'),
});

// The fields of a published person's contact card. A lookup is made for a field only when it is named, so
// the caller always says which ones it wants: there is no default that buys something unasked.
export const cardFieldsInput = z
  .array(z.enum(['email', 'phone', 'photo']))
  .min(1)
  .describe('Which fields to look up: “email” (work email), “phone” and “photo” (the portrait from the person’s own LinkedIn profile). Name every field you want. A field you leave out is not looked up.');

// Activity text for the two tools whose result says how far something got. They read the value as it
// comes, so a snapshot that is not the shape expected leaves the label as it was instead of failing.
export function roundLabel(value: unknown, finished = false) {
  const round = (value ?? {}) as { found?: number; fields?: number; progress?: { done?: number; of?: number } };
  if (finished) return typeof round.found === 'number' && typeof round.fields === 'number' ? `Contact details: ${round.found} of ${round.fields} email and phone fields found` : 'Contact lookups finished';
  return typeof round.progress?.done === 'number' && typeof round.progress.of === 'number' ? `Contact details: ${round.progress.done} of ${round.progress.of} people` : '';
}
export const launchLabel = (value: unknown) => ((value as { launched?: boolean } | null)?.launched ? 'Photo pass started' : 'Photo pass checked');

// The enrichment tools that both the account agent and the buying-group specialist can call. Each agent
// has its own tool file, as eve requires, and both files take their wording and input from here, so the
// two agents are told the same thing about the same operation.
export const enrichmentTools = {
  review_account: {
    description:
      'Read where the account stands, from the saved record. It asks no provider and spends nothing, so call it whenever you need to know: before choosing lookups on a refresh or after picking up a run that stopped, after a play to see what it settled, and before you answer. Returns the company, the published buying group with the state of each person’s email, phone and portrait, how the contact fields stand and what allowance the run has left, the org chart and its photo pass, whether a reporting tree is saved and whether this run asked for one, this run’s searches, the recorded outcome, and `outstanding`: what an enrichment tool could still do in this run. `outstanding` lists options. Nothing acts on it unless you call the tool. Under `signals` it lists the published findings, each with how it stands today and, as `forRep`, what the research judged it changes for a rep, then the agentic tools, and under `retired` what the research took off the page, with the reason for each. A retired finding is account context: it is not published, and it cannot be cited or recommended on. `ranking` says which finding leads and who the first contact is as the page and the Slack card show them today, lists under `candidates` the findings a rep can raise today with the published people each is first-hand from (`ownWords`), and hands back under `recorded` the comparison the saved recommendation was recorded with. It is what `lead` in recommend_outreach is chosen from. While a run is open it also returns `buyingGroupOnX`: for each published person, whether they have a verified X handle or were asked about for one, whether they have been through the separate professional profile lookup (which a verified handle does not stand in for), and whether their public posts were read in this run. `handleNotLookedUp`, `discoveryNotMade`, `discoveryRetryable` and `postsNotRead` name anyone the signals research can still reach, and `discoveryStillOpen` anyone whose profile lookup cannot be finished in this run. Under `signals`, a tool marked `scope: "personal"` is one named person’s own use and says nothing about a team, and a person’s own post that bears on what a rep does is a finding, or one of a finding’s sources, with that person named. `keptPosts`, when it is there, lists posts an earlier run kept for a person’s page that no finding or tool cites. No page shows them: they are context for what to ask that person, never a finding to cite, and a refresh judges each as its `note` says.',
    inputSchema: z.object({ domain: domainInput }),
  },
  read_reporting_tree: {
    description:
      'Ask The Org for the company’s reporting tree and save it beside the org chart. This is the only lookup that returns who reports to whom, and nothing else makes it: reading the org chart does not, and neither does finishing. One request is made in a run, however many times this is called, and a failed or empty read is the run’s answer until a refresh. Returns whether a tree is saved, how many positions it holds and when it was read, never the positions themselves. The account page draws the tree exactly as The Org states it. It is not a list of people to publish, and you cannot add to it or infer a line from it. A server with no key for The Org says so and keeps any tree already saved.',
    inputSchema: z.object({ domain: domainInput }),
  },
  enrich_buying_group: {
    description:
      'Look up contact-card fields for everyone published, as one fixed play: three people at a time, in the order a rep would call them, each lookup saved to the page as it settles. Nothing else looks these fields up. Finishing the pass does not, and neither does the end of the turn, so a field nobody asks for is shown as not looked up. Name the fields you want in `fields`. A value already found is reused and a field already asked about in this run is not bought again, so calling this twice in a run costs nothing the second time, and calling it on a refresh retries what earlier runs missed. The run allows a set number of email, phone and portrait lookups. When an allowance runs out, the fields it did not reach say so. Put the people who matter most in `priority` so they are reached first. Returns how the group stands after the last round, with the fields still open and the allowance left.',
    inputSchema: z.object({
      domain: domainInput,
      fields: cardFieldsInput,
      priority: z.array(z.string()).max(12).optional().describe('Keys of published people to look up first, most important first. The rest follow by buying role.'),
    }),
  },
  enrich_roster_photos: {
    description:
      'Launch the photo pass over the org chart: profile photos for the people on the saved roster, looked up by name in batches of 25, the most senior first. Nothing else starts it: reading the org chart does not, and neither does the end of the run. It needs an org chart to have been read. It returns at once with where the rows stand (how many have a photo, how many are waiting, whether a pass is at work, and what the run has left to spend on it). The pass carries on by itself after this call and after the run ends, and the page fills in as each batch is saved. Call it again to read how far it has got: a second call joins a pass that is at work and never starts another. Rows settled once are not looked up again. No contact details are looked up for these rows, and a photo is kept only when the profile is provably that person’s.',
    inputSchema: z.object({ domain: domainInput }),
  },
} as const;
