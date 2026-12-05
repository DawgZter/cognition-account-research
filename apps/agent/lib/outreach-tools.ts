// What the outreach specialist's tools say and take, and the Cognition guides it writes from. The tool and
// skill files under agent/subagents/outreach take their wording from here. The operations are in lib/outreach.ts.
import { z } from 'zod';
import { LIMITS, type EditPart, type Knowledge } from './outreach.ts';
import { splitSkill, type MountedSkill } from './persona-guide.ts';
import { domainInput } from './tool-input.ts';

const personKey = z.string().min(2).max(80);
const draftId = z.string().optional().describe('ID of the exact version returned by save_draft.');
const recommendationVersion = z.string().regex(/^[a-f0-9]{64}$/).optional().describe('The selected recommendation version supplied by the parent or returned by read_brief.');
// A draft asked for from one signal: the finding, and the version it was admitted with.
const finding = z.string().min(2).max(160).optional().describe('Id of the one finding the rep asked for a draft from, as the parent supplied it. Give it with `findingVersion` and the person, and never with `recommendationVersion`.');
const findingVersion = z.string().regex(/^[a-f0-9]{64}$/).optional().describe('The version of the selected finding, supplied by the parent or returned by read_brief in `signal.version`.');
// One decision on one part of a candidate rewrite.
const partReview = (part: string) =>
  z
    .object({
      decision: z.enum(['accept', 'refine', 'decline']),
      text: z.string().min(20).max(1500).optional().describe(`With “refine” only: the corrected ${part}, whole.`),
      reason: z.string().min(12).max(300).describe('What you compared and found the same, or what the rewrite changed: which statement, and what moved, was added or was lost.'),
    })
    .describe(`The decision on the ${part}. Give it only when a candidate came back for it.`);

export const outreachTools = {
  read_brief: {
    description:
      'Read what a draft is written from, out of the saved records: the company, the contact with their title and the email address or LinkedIn profile on file, the account agent’s note on what to raise, every published finding with its sources and their exact passages and with `timing`, which is how the finding stands on the day you read it, the agentic tools the account holds, the rep’s feedback that applies here, the last draft for this contact with `shown`, the copy the rep was given of it, or `notShown` when the rep has seen none of it because it has not been through Prose and your review, `asked` when the rep’s request came through the outreach route, which is their words as posted and whether they are a direction for this one draft or feedback to keep, and `knowledge`: what Cognition’s own pages have changed since the skills were written, and how recently they were checked. An update replaces what the skill says on the same point, and a retired one is no longer claimed. It asks no provider, spends nothing and needs no research run. `ready: false` says what is missing. `noEvidence` means there is nothing to open a message with: do not draft. `noProse` means Prose is not set up on this server, so a draft saved now would be shown to nobody: do not draft, and tell the rep. A brief can be read long after the research, so `timingGuide` says how to read each finding’s `timing`, `dateGuide` says what the dates in it are for, which is judging and checking and not the copy, and `nothingCurrent` means no finding is current today: tell the rep the research needs a refresh, and write of nothing as work going on now. A dated selected finding can still ground a historical discovery question. When the rep asked for a draft from one signal, pass its `finding` and `findingVersion` with the person: the brief then has `signal` and no `recommended`, the finding marked `selected` is the one the message opens on, and `lastDraft` is the last one written from that signal to that person.',
    inputSchema: z.object({
      domain: domainInput,
      recommendationVersion,
      person: personKey.optional().describe('Key of the published person to write to. Leave out to write to the person the account recommends.'),
      finding,
      findingVersion,
    }),
  },
  save_draft: {
    description: `Save one email and one LinkedIn connection note to one published person, as the next version. Every text a rep could send goes through here: a first draft, a reply, a follow-up, a LinkedIn message, and every revision of one. It sends nothing to the contact. The server checks the draft and refuses it with the reason when: the person is not published; no published finding is cited; a figure in the copy is not in a cited finding, the company’s facts or the proof quoted; the copy gives the day a cited source was published, as in “your post on November 2”, and you gave no \`sourceDates\`; the proof is not in Cognition’s knowledge word for word, or an update in the brief has changed or retired it; a placeholder is left in; the subject, the email or the note uses an em dash (—), which no message goes out with; or a length is over (subject ${LIMITS.subjectWords} words, email body ${LIMITS.emailWords} words, LinkedIn note ${LIMITS.linkedinChars} characters). A draft that passes is then sent to Prose by the server, the email body and the note and nothing else, on every save: you do not ask for it and cannot skip it. Returns the draft as saved, addressed from the record, with the source to open for each finding, and \`processing\`, which says where the version stands. \`waiting\`: Prose rewrote it, and \`candidate\` is to compare with \`evidence\` and settle with review_polish. \`kept\`: Prose answered and no rewrite stood. \`failed\`: Prose did not answer. \`skipped\`: Prose was not asked, and \`detail\` says why. \`copy\` is the text to show the rep and is in the answer only when the version has come through: with no \`copy\` there is nothing to show, neither a candidate nor the draft as you wrote it. A \`timingNote\` in the answer means no finding the draft cites is current today: it is saved all the same, and you tell the rep.`,
    inputSchema: z.object({
      domain: domainInput,
      person: personKey.describe('Key of the published person, from read_brief.'),
      recommendationVersion,
      findingVersion: findingVersion.describe('For a draft asked for from one signal: the `signal.version` its brief gave. The finding cited first has to be that signal. Never with `recommendationVersion`.'),
      email: z.object({
        subject: z.string().min(3).max(120).describe(`At most ${LIMITS.subjectWords} words. No “Subject:” prefix.`),
        body: z.string().min(40).max(1500).describe(`The body as plain text, at most ${LIMITS.emailWords} words, opening on what is verified about this account, referred to by what it says and not by the day it was published. No signature block.`),
      }),
      linkedin: z.string().min(20).max(600).describe(`A connection note of at most ${LIMITS.linkedinChars} characters.`),
      findings: z.array(z.string()).min(1).max(3).describe('Ids of the published findings the copy rests on, the one it opens with first.'),
      proof: z
        .object({ quote: z.string().min(20).max(600).describe('The words of Cognition’s knowledge that state the proof, copied exactly, with the date they give: from the skill, or from the passage of an update in the brief when one covers the point.') })
        .optional()
        .describe('The one customer proof or dated offer the copy uses. Leave out when the copy makes no claim about Cognition beyond what Devin is.'),
      feedback: z.array(z.string()).max(8).optional().describe('Ids of the feedback notes this draft follows, from read_brief.'),
      sourceDates: z
        .string()
        .min(12)
        .max(200)
        .optional()
        .describe('Leave out, and leave the day a source was published out of the copy. Give it only when this copy has to state such a day, and say why in one sentence: the rep asked for the date in so many words, or the reader needs the day to tell which thing is meant. It is kept with the version. A deadline or a day still ahead needs none.'),
    }),
  },
  record_feedback: {
    description:
      'Keep the rep’s feedback on a draft, in their words, so later drafts follow it: wording, length, tone, the angle, a proof to prefer or avoid, something to leave out. Only for words the rep gave as feedback: their response to a draft they have read, or a preference to hold for later drafts. What the rep asks of the draft being requested, such as who it is for, what to open on or how long, is a direction for that one draft and is never kept here, however it is worded and whether or not an earlier draft exists. A note steers every later draft, so this is refused while the rep’s request is for a draft and carries no feedback. When the rep posted feedback, only that is kept, in the words read_brief gives in `asked` and for the person it was posted about: a direction posted beside it, or your own reading of what the rep wants, is refused. `account` holds for this account. `everywhere` holds for every account, and is for a preference the rep stated in general. A note shapes the copy and never supplies a fact: a claim still has to rest on a finding or on Cognition’s knowledge, whatever a note says. Returns the note’s id, to cite in save_draft.',
    inputSchema: z.object({
      domain: domainInput,
      text: z.string().min(8).max(400).describe('The feedback as the rep gave it, in one or two plain sentences. When read_brief gives it in `asked`, exactly those words.'),
      scope: z.enum(['account', 'everywhere']).describe('“account” unless the rep stated it as a general preference.'),
      person: personKey.optional().describe('Key of the person whose draft it is about, when it is about one.'),
    }),
  },
  polish_draft: {
    description:
      'Ask Prose again about the latest saved draft for a person. save_draft already asks Prose on every save, so call this only when a version has not come through: its `processing` is `failed` or `skipped`, in save_draft’s answer or in the brief’s `lastDraft`, or it is `waiting` and you do not have its candidate in front of you. It asks only about the parts Prose has not processed, and hands back a rewrite that still waits for your review without asking again. Prose is sent the saved email body and the saved note, and nothing else. What comes back is a candidate and never the copy. A rewrite that drops or adds a name, a figure or a link, or runs over length, is refused here. One that passes is returned beside the draft as written, with the evidence the draft cites, for you to compare and settle with review_polish. Passing here does not mean it says the same thing: the same names and figures can be rearranged into a different claim. The answer reads as save_draft’s does: `copy` is in it only when the version has come through. It refuses a version that already has, since your review stands: to change the copy, save a new version. Call it once for a version in a turn.',
    inputSchema: z.object({ domain: domainInput, draftId, person: personKey.describe('Key of the person whose latest draft to ask Prose about again.') }),
  },
  review_polish: {
    description:
      'Settle the candidate save_draft or polish_draft returned, after you have compared it with the draft as written and the cited evidence. For each part that has a candidate, give one decision. `accept` keeps the rewrite as it is: only when every statement, and every qualifier on it, says what the draft says. `refine` keeps your corrected version of it: use it when the wording is better and one thing drifted that you can put back. It is checked against the draft like any rewrite. `decline` keeps the draft as written. Give what you compared, or what changed, in one sentence. Returns `copy`, the text to show the rep, once every part of the version has been through Prose. When a part has not, there is no `copy` yet and the answer says to ask Prose again.',
    inputSchema: z.object({
      domain: domainInput,
      draftId,
      person: personKey.describe('Key of the person whose candidate to settle.'),
      email: partReview('email body').optional(),
      linkedin: partReview('LinkedIn note').optional(),
    }),
  },
} as const;

// ---------------------------------------------------------------- Requests
// What the account agent is asked when a rep wants drafts or gives feedback (agent/channels/outreach.ts).
// It names the account without the phrase a research request uses for it, so it is never read as one.
//
// A request for drafts says in so many words that it carries no feedback. A rep’s note used to follow as
// “The rep adds: …”, with nothing to say what it was, and beside an earlier draft a note that itself
// asked for a draft was read as a comment on that draft and kept as feedback. The note is now named for
// what it is. The same is held in code, whatever is read into the words (recordFeedback in lib/outreach.ts).
//
// A draft asked for from one signal names the finding and its version, and says in so many words that it
// is that signal's draft: not the recommendation's, and not the strongest finding's.
export function outreachRequest(domain: string, ask: { person?: string; recommendationVersion?: string; finding?: string; findingVersion?: string; note?: string; feedback?: string } = {}) {
  const who = ask.person ? `, to the person with key ${ask.person}` : '';
  const selection =
    ask.finding && ask.findingVersion
      ? ` The rep asked from one signal. Pass finding ${ask.finding}, findingVersion ${ask.findingVersion} and the selected person to outreach. Draft from that finding and its own sources. Do not draft the account’s recommendation or another finding in its place.`
      : ask.recommendationVersion
        ? ` Pass recommendationVersion ${ask.recommendationVersion} and the selected person to outreach. Draft the saved recommendation’s specific angle.`
        : '';
  if (ask.feedback) return `The rep gives feedback on the outreach drafts for the account ${domain}${who}: “${ask.feedback}” Have it kept and the drafts revised.${selection} Do not research.`;
  const direction = ask.note
    ? `The rep’s direction for this draft: “${ask.note}” It says what this one draft should do. It is not feedback on a draft, so have nothing kept as feedback.`
    : 'The rep gave no feedback, so have nothing kept as feedback.';
  return `The rep asks for outreach drafts for the account ${domain}${who}: one email and one LinkedIn note. Do not research. Draft from what the account already holds.${selection} ${direction}`;
}
// What the account agent is asked when a rep has edited the email themselves, in the review Slack shows
// them (lib/outreach-edit.ts). The edit is already saved as a version, by the same save every draft goes
// through, and this asks for the one thing still owed: that version brought through Prose and the review.
// It carries the account, the person's key and the version's id, and no word of the copy: the turn reads
// the version from the record. Nobody reads the turn's reply, so it asks for none. `part` says which part
// of the version the rep edited, where that is the LinkedIn text of a note or a message and not the email.
//
// The version keeps what the one the rep edited was written for: a recommendation, by its version, or
// one signal, by its finding and that finding's version. Its review is asked for under the same one,
// whichever part the rep edited.
export function revisionRequest(domain: string, ask: { person: string; draft: string; recommendationVersion?: string; finding?: string; findingVersion?: string; part?: EditPart }) {
  const selection =
    ask.finding && ask.findingVersion
      ? ` It was written from one signal: pass finding ${ask.finding} and findingVersion ${ask.findingVersion} with the person, and nothing about the recommendation.`
      : ask.recommendationVersion
        ? ` Pass recommendationVersion ${ask.recommendationVersion} with the person.`
        : '';
  return `The rep edited the ${ask.part === 'linkedin' ? 'LinkedIn text' : 'email'} for the account ${domain}, to the person with key ${ask.person}, in their own words. Their edit is saved as the latest version, with draftId ${ask.draft}, and it has not been through Prose’s rewrite and the review yet. Delegate to \`outreach\` for that one thing: it calls polish_draft for that draftId, compares what Prose returned with the rep’s text and the cited evidence, and settles it with review_polish.${selection} The words are the rep’s own, so have no new draft written, no other version saved and nothing kept as feedback. Do not research. Nobody reads your reply to this: answer in one short sentence that says whether the version came through.`;
}
// Added to a research request only when the caller asked for research and drafts together
// (agent/channels/research.ts). Without it a research request says nothing about drafting.
export const DRAFTS_AFTER_RESEARCH =
  ' The rep also asked for outreach drafts with this research. When the recommended outreach is recorded, have `outreach` draft an email and a LinkedIn note to the person you recommend, and end your answer with the drafts as it returns them.';
// After that sentence, where the rep's ask is on record in their own words, as it is when they made it in
// Slack: “research Acme and draft an email to their CTO”. It can name who the draft is to and which of
// the two they want, and nothing else carries that into this run, since the session that researches is
// not the thread they wrote in. Their words are quoted and named for what they are, a direction for the
// draft, as a note posted with a draft request is (outreachRequest above). They can pick a person only
// among the ones the research published, and they ask for no research of their own.
export const draftsDirection = (words?: string) => {
  const said = (words ?? '').replace(/[“”"]/g, '’').replace(/\s+/g, ' ').trim().slice(0, 300);
  return said
    ? ` The rep asked in these words: “${said}” Where they name a person the research published, have the drafts written to that person, and where they name only one of an email and a LinkedIn note, say so to \`outreach\`. Pass their words to \`outreach\` unchanged, as the rep’s direction for this draft. They are not feedback, so have nothing kept as feedback, and they ask for no research beyond this account.`
    : '';
};

// ---------------------------------------------------------------- Guides
// The account agent's own skill files, mounted for the specialist as they are. A subagent cannot load its
// parent's skills, and a second copy would drift, so each skill module imports the one file as text.
const RULE = `**This is Cognition’s knowledge as of its snapshot. With the updates in the brief, it is the only source of a claim about Cognition or Devin.** It says nothing about the account. What is true of the account is in the brief’s findings.

- Use at most one proof point in a message, from the closest peer, and quote the words that state it to \`save_draft\`, with their date.
- The brief’s \`knowledge.updates\` are what Cognition’s own pages have changed since this was written. Where an update covers the same point, the update is the fact and this is not.
- If a fact you want is in neither, leave it out.`;
export const OUTREACH_GUIDES = {
  'cognition-messaging': { name: 'Messaging', source: 'agent/skills/cognition-messaging/SKILL.md', description: 'Use before you write any draft: Cognition’s wording, the value pillars, the rules for building a message, lengths, the ask, tone and what never to claim.' },
  'cognition-proof': { name: 'Use cases and proof', source: 'agent/skills/cognition-proof/SKILL.md', description: 'Use when you choose the use case a finding supports and the one closest-peer proof point for it.' },
  'cognition-products': { name: 'Products', source: 'agent/skills/cognition-products/SKILL.md', description: 'Use when the copy names a Devin product, a price, a launch or a compliance claim, to name it as it is now and claim no more than it says.' },
} as const;
export type OutreachGuide = keyof typeof OUTREACH_GUIDES;

export function outreachGuide(which: OutreachGuide, source: string): MountedSkill {
  const guide = OUTREACH_GUIDES[which];
  const { body, snapshot } = splitSkill(source);
  if (!body) throw new Error(`The ${guide.name} guide is empty, so the outreach specialist would have nothing to write from. Check ${guide.source}.`);
  return { description: guide.description, metadata: { ...(snapshot ? { snapshot } : {}), source: guide.source }, content: `# ${guide.name}, for drafting\n\n${RULE}\n\n---\n\n${body}\n` };
}
// The same files as the text a proof is checked against. One entry per guide the specialist can quote.
export function knowledgeFrom(sources: Record<OutreachGuide, string>): Knowledge[] {
  return (Object.keys(OUTREACH_GUIDES) as OutreachGuide[]).map((which) => {
    const { body, snapshot } = splitSkill(sources[which]);
    return { source: which, ...(snapshot ? { snapshot } : {}), text: body };
  });
}
