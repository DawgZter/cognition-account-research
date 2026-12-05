// What the outreach specialist's tools say and take, and the Cognition guides it offers passages from and
// reviews against. It writes no copy: Prose does (lib/prose.ts). The tool and skill files under
// agent/subagents/outreach take their wording from here. The operations are in lib/outreach.ts.
import { z } from 'zod';
import { CORRESPONDENCE_KEPT, LIMITS, WORDS_KEPT, type Knowledge } from './outreach.ts';
import { splitSkill, type MountedSkill } from './persona-guide.ts';
import { domainInput } from './tool-input.ts';

const personKey = z.string().min(2).max(80);
const draftId = z.string().optional().describe('ID of the exact version write_draft returned, or the one read_brief gives in `lastDraft.awaitingReview`.');
const recommendationVersion = z.string().regex(/^[a-f0-9]{64}$/).optional().describe('The selected recommendation version supplied by the parent or returned by read_brief.');
// A draft asked for from one signal: the finding, and the version it was admitted with.
const finding = z.string().min(2).max(160).optional().describe('Id of the one finding the rep asked for a draft from, as the parent supplied it. Give it with `findingVersion` and the person, and never with `recommendationVersion`.');
const findingVersion = z.string().regex(/^[a-f0-9]{64}$/).optional().describe('The version of the selected finding, supplied by the parent or returned by read_brief in `signal.version`.');
// One decision on one part of what Prose wrote.
const partReview = (part: string) =>
  z.object({
    decision: z.enum(['approve', 'correct', 'reject']),
    text: z.string().min(20).max(1500).optional().describe(`With “correct” only: the ${part} as Prose wrote it, whole, with the one statement, hedge or attribution put right. Not a rewrite.`),
    reason: z.string().min(12).max(300).describe('What you checked it against and found supported, or which statement says what no source does and how: a claim, a qualifier, how sure it is, whose words, or when.'),
  });

export const outreachTools = {
  read_brief: {
    description:
      'Read what a draft is written from, out of the saved records: the company, the contact with their title and the email address or LinkedIn profile on file, the account agent’s note on what to raise, with the posts of the person’s own that it links in `recommended.posts`, every published finding with its sources and their exact passages and with `timing`, which is how the finding stands on the day you read it, the agentic tools the account holds, the rep’s feedback that applies here, the last draft for this contact with `shown`, the copy the rep was given of it, which is the rep’s own text in the part they edited themselves, the email or the LinkedIn text, or `notShown` when the rep has seen none of it, with `awaitingReview` when it is a text Prose wrote that nobody has reviewed yet, `asked` when the rep’s request came through the outreach route, which is their words as posted and whether they are a direction for this one draft or feedback to keep, and `knowledge`: what Cognition’s own pages have changed since the skills were written, and how recently they were checked. An update replaces what the skill says on the same point, and a retired one is no longer claimed. It asks no provider, spends nothing and needs no research run. `ready: false` says what is missing. `noEvidence` means there is nothing to open a message with: do not draft. `noProse` means Prose is not set up on this server, so there is nobody to write a draft: do not call write_draft, write none yourself, and tell the rep. A brief can be read long after the research, so `timingGuide` says how to read each finding’s `timing`, `dateGuide` says what the dates in it are for, which is judging and checking and not the copy, and `nothingCurrent` means no finding is current today: tell the rep the research needs a refresh, and approve no text that writes of anything as work going on now. A dated selected finding can still ground a historical discovery question. When the rep asked for a draft from one signal, pass its `finding` and `findingVersion` with the person: the brief then has `signal` and no `recommended`, the finding marked `selected` is the one the message opens on, and `lastDraft` is the last one written from that signal to that person.',
    inputSchema: z.object({
      domain: domainInput,
      recommendationVersion,
      person: personKey.optional().describe('Key of the published person to write to. Leave out to write to the person the account recommends.'),
      finding,
      findingVersion,
    }),
  },
  write_draft: {
    description: `Have Prose write one email and one LinkedIn text to one published person, and save them as the next version. Every text a rep could send comes from here: a first email, a reply, a follow-up, a LinkedIn message, a connection note, a comment, and every revision of one. You pass no copy and there is nowhere to pass any: Prose is the writer, and the angle, the ask and the wording are its own. The server puts its brief together from the saved records: the person with their team, their part in a purchase and the others in the buying group, the company, the account agent’s recommendation where one stands, with the posts of the person’s own that it links, each finding with how it stands today and each source with whose words it is and its passage, the agentic tools on record, the rep’s feedback that applies, and with \`revise\` the copy the rep has now, which is the rep’s own text in the part they edited themselves, the email or the LinkedIn text. For a draft the rep asked for from one signal, pass \`finding\` and \`findingVersion\` and no \`recommendationVersion\`: the brief then holds that one finding with its own sources, no other finding and nothing of the recommendation, Prose opens on it, and the version is that signal’s own, started from no copy written for anything else. You add only what the records do not hold: \`capabilities\`, the passages of Cognition’s knowledge that could bear on this person’s work, several where several fit, so that the choice among them is Prose’s; everything the rep said that bears on the draft, in \`direction\`; earlier messages the rep gave, whole, in \`correspondence\`; and what each part is for. Who is writing is not yours to say: the rep’s name is in the brief only where the place they asked from verified it, and it comes back as \`sender\` when it was. No mailbox and no LinkedIn conversation is read for a brief, so an earlier message is in it only when the rep gave it. It sends nothing to the contact. It refuses with the reason when: the person is not published; the account holds no published finding; a finding you name is not published, or is not one the selected recommendation cites or the selected signal’s own; the signal named is not the one the account holds now, for this person, under that version; a passage is not in Cognition’s knowledge word for word, or an update in the brief has changed or retired it. What Prose writes is then held to the brief by the server: within the lengths (subject ${LIMITS.subjectWords} words, email body ${LIMITS.emailWords} words, LinkedIn text ${LIMITS.linkedinChars} characters), no figure the brief does not state, no name it does not hold, no link, no placeholder, no em dash (—), which no message goes out with, and no day a source was published unless you gave \`sourceDates\`. Prose is told what was wrong and asked once more. A version is saved only when both parts came back and passed: then \`written\` is true, \`processing\` is \`waiting\`, and \`email\`, \`linkedin\` and \`evidence\` are for your review. That text is not the copy and is never shown to the rep: check it and settle it with review_draft. When \`written\` is false nothing was saved, \`processing\` says whether Prose did not answer (\`failed\`), was not asked (\`skipped\`) or wrote what could not be kept (\`refused\`), and \`detail\` says why.`,
    inputSchema: z.object({
      domain: domainInput,
      person: personKey.describe('Key of the published person, from read_brief.'),
      recommendationVersion,
      finding: finding.describe('For a draft asked for from one signal: the id of that finding, as the parent supplied it or the brief gives it in `signal.finding`. Always with `findingVersion`, and never with `recommendationVersion`. The brief Prose writes from is then that finding’s and no other’s.'),
      findingVersion: findingVersion.describe('For a draft asked for from one signal: the `signal.version` its brief gave. Always with `finding`, and never with `recommendationVersion`.'),
      capabilities: z
        .array(z.string().min(20).max(600))
        .min(1)
        .max(8)
        .describe('Passages of Cognition’s knowledge to offer Prose, each copied exactly, with the date it gives: from a skill, or from the passage of an update in the brief when one covers the point. Give every passage that could fit this person’s work and the findings, not the one you would choose: what Devin is, the use cases that fit, the closest peers’ proof, a current offer. Prose is told nothing else about Devin.'),
      findings: z.array(z.string()).min(1).max(6).optional().describe('Leave out, and the brief holds the selected signal’s one finding, the findings the selected recommendation cites, or else every finding the page lists. Give ids only when the rep’s own words say which finding the message is about, and never for a selected signal.'),
      direction: z
        .string()
        .min(3)
        .max(WORDS_KEPT.draft)
        .optional()
        .describe('Everything the rep said that bears on this draft, in their own words, unchanged and whole: what they asked of it (who it is for, what to open on, the length, the tone, what to change) and what they told you that no record holds (how they know the person, where they met, what was said, what the person asked for). Leave out only what the brief already gives in `asked`, and leave the field out when the rep added nothing.'),
      correspondence: z
        .string()
        .min(10)
        .max(CORRESPONDENCE_KEPT)
        .optional()
        .describe('Earlier messages between the rep and this person, exactly as the rep gave them and whole, saying who wrote each. Only what the rep pasted or quoted to you. Never a summary, and never anything you recall or infer. Leave out when the brief gives them in `asked`: the server has them already.'),
      email: z.enum(['first', 'reply']).optional().describe('“first” is a first email and is the default. “reply” answers the person’s last message in `correspondence`.'),
      linkedin: z.enum(['note', 'message', 'comment']).optional().describe('“note” is the text sent with a request to connect and is the default. “message” is a follow-up to someone the rep is already connected with. “comment” is a public reply under a post of the person’s.'),
      revise: z.boolean().optional().describe('True when the rep has read the latest copy and asked for it to be changed, as feedback or as a direction about it. Prose is then handed that copy to change. Leave out for a new draft.'),
      sourceDates: z
        .string()
        .min(12)
        .max(200)
        .optional()
        .describe('Leave out. Give it only when this copy has to state the day a source was published, and say why in one sentence: the rep asked for the date in so many words, or the reader needs the day to tell which thing is meant. It is kept with the version. A deadline or a day still ahead needs none.'),
    }),
  },
  record_feedback: {
    description:
      'Keep the rep’s feedback on a draft, in their words, so later drafts follow it: wording, length, tone, the angle, a proof to prefer or avoid, something to leave out. Only for words the rep gave as feedback: their response to a draft they have read, or a preference to hold for later drafts. What the rep asks of the draft being requested, such as who it is for, what to open on or how long, is a direction for that one draft and is never kept here, however it is worded and whether or not an earlier draft exists. A note steers every later draft, so this is refused while the rep’s request is for a draft and carries no feedback. When the rep posted feedback, only that is kept, in the words read_brief gives in `asked` and for the person it was posted about: a direction posted beside it, or your own reading of what the rep wants, is refused. `account` holds for this account. `everywhere` holds for every account, and is for a preference the rep stated in general. A note shapes the copy and never supplies a fact: a claim still has to rest on a finding or on Cognition’s knowledge, whatever a note says. Returns the note’s id. Every note that applies is in the brief Prose writes from, so there is nothing to pass on to write_draft.',
    inputSchema: z.object({
      domain: domainInput,
      text: z.string().min(8).max(400).describe('The feedback as the rep gave it, in one or two plain sentences. When read_brief gives it in `asked`, exactly those words.'),
      scope: z.enum(['account', 'everywhere']).describe('“account” unless the rep stated it as a general preference.'),
      person: personKey.optional().describe('Key of the person whose draft it is about, when it is about one.'),
    }),
  },
  review_draft: {
    description:
      'Settle the text Prose wrote, which write_draft returned or read_brief gives in `lastDraft.awaitingReview`, after you have checked it against its evidence. It is the only way a text becomes the copy, and it is a check of fact and of attribution, not of style: the angle, the ask and the wording are Prose’s and are not yours to improve. Give one decision for the email and one for the LinkedIn text, both in the one call. `approve` keeps it as written: only when every statement is one a source in `evidence` states, as sure as that source is, about the same thing, and attributed to whoever said it. `correct` keeps your corrected text of it: when one statement, hedge or attribution is wrong and you can put it right in place. Give the text whole. It is held to what Prose wrote, so it cannot be a rewrite, and to the same checks as Prose’s own. `reject` when it says what no source says and no small correction mends it, or when in doubt: the version then has no copy, and the next write_draft hands Prose neither this text nor your reasons, and has it write from the passages alone. Your reason is kept on the version and is what the rep is told, so name in it the statement no source supports. That the rep works at Cognition, which makes Devin, is given in `evidence.from` and is never a reason to correct or reject. Unless you reject, name in `findings` the findings the copy rests on, by the ids in `evidence`, the one it opens with first: they become what the version cites. For a version written from one signal that is the signal’s own finding, and `evidence.signal` says what the text is held to. `evidence.posts`, when it is there, are the posts of the person’s own that the recommendation links: sources like any other, in their author’s words. Every figure in the final text has to be in one of the findings you name, in the company’s facts, in a tool on record, in a linked post, in a passage of `evidence.capabilities` or in the earlier messages the rep gave, and an approval that leaves out the finding a figure comes from is refused. Give in `proof` the one passage of `evidence.capabilities` the copy states, when it states one. Give what you checked, or what was wrong, in one sentence for each part. Returns `copy`, the text to show the rep, when both parts are approved or corrected, with the source to open for each finding. A `timingNote` means no finding the copy cites is current today: you tell the rep. A review that was made stands: to change the copy, call write_draft.',
    inputSchema: z.object({
      domain: domainInput,
      draftId,
      person: personKey.describe('Key of the person whose text to settle.'),
      findings: z.array(z.string()).min(1).max(3).optional().describe('Ids of the findings the copy rests on, from `evidence`, the one it opens with first. Needed unless a part is rejected.'),
      proof: z
        .object({ quote: z.string().min(20).max(600).describe('The passage as `evidence.capabilities` gives it, copied exactly.') })
        .optional()
        .describe('The one customer proof, product claim or dated offer the copy states. Leave out when the copy makes no claim about Cognition beyond what Devin is.'),
      email: partReview('email body')
        .extend({ subject: z.string().min(3).max(120).optional().describe(`With “correct” only, and only when the subject itself states something wrong: the corrected subject, at most ${LIMITS.subjectWords} words.`) })
        .describe('The decision on the email: its subject and its body.'),
      linkedin: partReview('LinkedIn text').describe('The decision on the LinkedIn text.'),
    }),
  },
} as const;

// ---------------------------------------------------------------- Who is writing
// The rep's name, for the brief Prose writes from, when the turn that asked carries one that was verified:
// the full name Slack gives for the person whose signed message started the turn, as Eve records it on
// the turn's identity. A turn started any other way has none: the account page and the outreach route
// reach the agent as this project's own server, which is nobody's name. Nothing a model passes is read
// here, and nothing else of the identity is: not the address Slack holds for them, and not their handle.
// What comes back is a name or nothing: a value that holds an address, a link or a digit is not one.
export function repName(auth: { readonly authenticator?: string; readonly attributes?: Readonly<Record<string, unknown>> } | null | undefined): { name: string } | undefined {
  const given = auth?.authenticator === 'slack-webhook' ? auth.attributes?.full_name : undefined;
  const name = typeof given === 'string' ? given.replace(/\s+/g, ' ').trim() : '';
  return name.length >= 2 && name.length <= 80 && /^\p{L}[\p{L}\p{M} .'’-]*$/u.test(name) ? { name } : undefined;
}

// ---------------------------------------------------------------- Requests
// What the account agent is asked when a rep wants drafts or gives feedback (agent/channels/outreach.ts).
// It names the account without the phrase a research request uses for it, so it is never read as one.
//
// A request for drafts says in so many words that it carries no feedback. A rep’s note used to follow as
// “The rep adds: …”, with nothing to say what it was, and beside an earlier draft a note that itself
// asked for a draft was read as a comment on that draft and kept as feedback. The note is now named for
// what it is. The same is held in code, whatever is read into the words (recordFeedback in lib/outreach.ts).
//
// Earlier messages the rep posted with the request are not in this message. The route records them with
// the request and the server places them in Prose's brief itself (writeDraft in lib/outreach.ts), so they
// reach Prose whole, whatever a model passes on. The agent is told only that they are there.
//
// A draft asked for from one signal names the finding and its version, and says in so many words that it
// is that signal's draft: not the recommendation's, and not the strongest finding's.
export function outreachRequest(domain: string, ask: { person?: string; recommendationVersion?: string; finding?: string; findingVersion?: string; note?: string; feedback?: string; correspondence?: boolean } = {}) {
  const who = ask.person ? `, to the person with key ${ask.person}` : '';
  const selection =
    ask.finding && ask.findingVersion
      ? ` The rep asked from one signal. Pass finding ${ask.finding}, findingVersion ${ask.findingVersion} and the selected person to outreach. Draft from that finding and its own sources. Do not draft the account’s recommendation or another finding in its place.`
      : ask.recommendationVersion
        ? ` Pass recommendationVersion ${ask.recommendationVersion} and the selected person to outreach. Draft the saved recommendation’s specific angle.`
        : '';
  const earlier = ask.correspondence ? ' The rep gave earlier messages with this person along with this. The record holds them and outreach is handed them: pass none on yourself.' : '';
  if (ask.feedback) return `The rep gives feedback on the outreach drafts for the account ${domain}${who}: “${ask.feedback}” Have it kept and the drafts revised.${selection}${earlier} Do not research.`;
  const direction = ask.note
    ? `The rep’s direction for this draft: “${ask.note}” It says what this one draft should do. It is not feedback on a draft, so have nothing kept as feedback.`
    : 'The rep gave no feedback, so have nothing kept as feedback.';
  return `The rep asks for outreach drafts for the account ${domain}${who}: one email and one LinkedIn note. Do not research. Draft from what the account already holds.${selection}${earlier} ${direction}`;
}
// A rep's own edit of an email, or of the LinkedIn text of a note or a message, made in the review Slack
// shows them (lib/outreach-edit.ts), asks the agent for nothing: it is saved word for word by the server
// (saveRevision in lib/outreach.ts), with no turn and no message. There is no request for one here.
//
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

- You write no message from this. Prose writes it, and is told about Devin only what you pass to \`write_draft\` as \`capabilities\`: the passages here that could bear on this person’s work, each copied exactly, with its date. Offer the ones that fit, several where several do. A message uses at most one, and which one is Prose’s choice.
- When you review what Prose wrote, this is what a claim about Cognition or Devin is checked against: it says what one of those passages says, and no more.
- The brief’s \`knowledge.updates\` are what Cognition’s own pages have changed since this was written. Where an update covers the same point, the update is the fact and this is not.
- A fact that is in neither is in no message.`;
export const OUTREACH_GUIDES = {
  'cognition-messaging': { name: 'Messaging', source: 'agent/skills/cognition-messaging/SKILL.md', description: 'Use before you have a draft written, and when you review one: Cognition’s own wording, the value pillars, the lengths, the current offers and what is never claimed.' },
  'cognition-proof': { name: 'Use cases and proof', source: 'agent/skills/cognition-proof/SKILL.md', description: 'Use to find the use cases the account’s findings could support and the closest peers’ proof for each, as passages to offer Prose.' },
  'cognition-products': { name: 'Products', source: 'agent/skills/cognition-products/SKILL.md', description: 'Use when a finding or the rep’s words point at a Devin product, a price, a launch or a compliance claim: to offer the passage that states it as it is now, and to check that the copy claims no more.' },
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
