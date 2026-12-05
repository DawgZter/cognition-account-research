// The brief Prose writes from (lib/prose.ts), as one text. It is put together here from what writeDraft in
// lib/outreach.ts read out of the saved records, and from nothing a model wrote but three things, each
// named for what it is: the rep's own words for this message, the earlier messages the rep gave, and the
// passages of Cognition's knowledge the outreach agent offered, which the server has already found in that
// knowledge word for word.
//
// It is a brief and not a draft: it says who is writing and to whom, what is known and who said it, and
// what was asked for. It proposes no angle, no ask and no sentence. Those are Prose's.
//
// Four things are kept through it, because a writer who is not told them cannot keep them:
//
//   Whose words.  A passage is a source's own words and is quoted. A finding's title, its summary, what
//     is "not known", a role in a purchase and a recommendation are the research's reading, and are named
//     as that. A reading says what a message is about. Only a passage says what is so, and the writer is
//     told to leave out whatever a reading holds that no passage states, a recommendation the rep chose
//     included: the rep's choice settles who the message is to, which work it is about and what is
//     asked, and makes none of the note's own claims true.
//
//   How far a source goes.  Each source says what it is: the company's own writing, one employee's words,
//     a vendor's claim, the press. A tool one person uses by themselves is marked as theirs alone. An
//     author who is not the person written to is named as somebody else.
//
//   Whose work.  Who wrote a passage is not who did what it describes. Each finding says how the record
//     ties it to the person written to: a source is their own words, the research names them in it, or
//     neither. None of those says the work is theirs, which only a passage can.
//
//   How it stands today.  Each finding says whether a rep can still raise it as it is, or whether it has
//     aged, was resolved or carries no date, in which case it is something to ask about. And the brief
//     says which a message opens on: one that is current or still falls due where there is one, unless
//     the rep chose a recommendation, whose own findings then lead, or asked from one finding, which is
//     then the only one in the brief.
//
// Who is writing is said too. The rep's name is in it only where the surface they asked from verified it,
// and is otherwise left out, with no place left for one.
//
// A version the review rejected is never placed in a later brief, and neither is what the review said of
// it. A text that failed its check is not evidence and is not a draft to repair: shown again, its claims,
// its names and its layout come back in the next one. The review's reasons do the same, since a reason
// names the claim it found no source for, and a claim that is named is written again.
//
// So the brief that follows a rejection is the evidence alone (`afterRejection`). It holds who is writing
// and to whom, each source with what it is, whose words it is and its passage, Cognition's own passages,
// and what the rep gave: their words, their standing feedback, the earlier messages and the copy they
// asked to have changed. It holds none of the research's readings: no title, no summary, nothing "not
// known", no recommendation and no reason to write now, no team, no part in a purchase, no account of
// why the person matters, no buying group and no description of the company. A writer cannot state a
// reading it was never shown, which is how the rejected claims got into a text: every one seen live came
// from a note, a title or a summary, and none from a passage. It is told that an earlier version did not
// pass in one sentence that is the same for every account, and `basis` is the brief without that
// sentence, so that a name is only ever looked up in what the sources and the rep gave (writeDraft in
// lib/outreach.ts).
//
// Nothing here is an address to reach anybody at. An email address, a phone number and anything shaped
// like a key are taken out of every text before it is placed, and no link is given: a source is named by
// where it was published. This module asks nobody and imports nothing.

// ---------------------------------------------------------------- What is left out of every text
const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// A number written the way a phone number is: with its country code, or in three groups.
const PHONE = /\+\d[\d\s().-]{7,}\d|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
const KEYS = /\b(?:sk|pk|rk|ghp|gho|xox[abp]|dl)[-_][A-Za-z0-9_-]{12,}|\bBearer\s+\S{12,}|\b[A-Za-z0-9_-]{32,}\b|\b(?:api[ _-]?key|secret|password|token)\s*[:=]\s*\S*/gi;
const without = (text: string) => text.replace(ADDRESS, '(an email address)').replace(PHONE, '(a phone number)').replace(KEYS, '(left out)');
// One line of text as it is placed in the brief, and a longer text that keeps its paragraphs.
export const briefLine = (value: unknown, max = 600) => (typeof value === 'string' ? without(value.replace(/\s+/g, ' ').trim()).slice(0, max) : '');
export const briefBlock = (value: unknown, max = 4_000) =>
  typeof value === 'string' ? without(value.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()).slice(0, max) : '';

// ---------------------------------------------------------------- What it is made from
// What a source is, which says how far its passage goes.
const RELATION: Record<string, string> = {
  employee_statement: 'one employee’s own words, which are theirs and not the company’s',
  company_engineering: 'the company’s own engineering writing',
  own_repository: 'the company’s own repository',
  job_posting: 'the company’s own job posting',
  vendor_claim: 'a vendor’s claim about the company, which is not the company’s word',
  press: 'a third party reporting on the company',
  product_integration: 'the company’s product working with a tool, which is not the company using it',
  marketing: 'the company’s own marketing page',
};
// How far the sources of a tool go.
const ADOPTION: Record<string, string> = {
  in_use: 'in use, by a first-party source',
  pilot: 'a bounded trial',
  evaluating: 'being assessed, not adopted',
  mentioned: 'named, with no statement of use',
  reported: 'reported only by a vendor or the press',
  declined: 'tried and dropped, or ruled out',
};
export type BriefSource = { where: string; relation?: string; author?: string; authorIs?: 'recipient' | 'other'; date?: string; passage: string };
// `stands` is how the finding stands on the day the brief is made, as findingTiming reads it. `named` is
// whether the record names the person written to in the finding. Whether a source is their own words is
// read off the sources. Left out, the brief says how the finding ties to them only where a source is theirs.
export type BriefFinding = { title: string; kind?: string; strength?: string; team?: string; people: string[]; named?: boolean; stands: 'resolved' | 'due' | 'current' | 'aged' | 'undated'; until?: string; summary: string; unknown?: string; sources: BriefSource[] };
export type BriefTool = { name: string; category?: string; personal?: boolean; team?: string; adoption: string; use: string; people: string[]; sources: BriefSource[] };
export type BriefPerson = { name: string; title: string; team?: string; role?: string };
export type BriefText = { subject: string; body: string; linkedin: string };
export type BriefInput = {
  today: string;
  // The rep who is writing, by the name the surface they asked from verified. Left out where it is not
  // known: a name a model supplies is never placed here.
  sender?: { name: string };
  recipient: { name: string; firstName?: string; title: string; team?: string; role?: string; roleBasis?: 'title' | 'evidence'; roleWhy?: string; relevance?: string };
  company: { name?: string; industry?: string; headcount?: number; does?: string };
  group: BriefPerson[];
  // The account agent's saved note on what to raise, and its reason to write now while that still stands.
  // `selected` says the rep chose this recommendation, and the findings below are the ones it cites.
  // `posts` are the posts the recommendation links: what the person it is for wrote themselves, from the
  // record's verified copy. Each is a source like a finding's, in its author's own words.
  recommended?: { message: string; whyNow?: string; selected?: boolean; posts?: { author: string; authorIs: 'recipient' | 'other'; date?: string; passage: string }[] };
  // Set when the rep asked for a message from one finding, which is then the only finding below, and no
  // recommendation is given. `repChose` says the record ties the person written to to none of it: it does
  // not name them, and none of its sources is theirs.
  signal?: { repChose: boolean };
  findings: BriefFinding[];
  tools: BriefTool[];
  // Cognition's knowledge, each passage as the skill or Cognition's own page states it.
  capabilities: { quote: string; source: string; date?: string }[];
  knowledgeNote?: string;
  // The rep's words for this message, their standing feedback, and the earlier messages they gave.
  asked: string[];
  preferences: string[];
  correspondence?: string;
  // The copy the rep has read and wants changed.
  previous?: BriefText;
  // Set when the review rejected the version or versions written just before this one. The brief is then
  // the evidence alone: the passages, and none of the research's readings above. Nothing of a rejected
  // version is given, its text or the review's words on it: there is no field to give either in.
  afterRejection?: boolean;
  // With `afterRejection`: the tools a recommendation the rep chose asks to compare with, where a passage
  // names them. Each part is held to that comparison (problemIn in lib/outreach.ts), so these tools are
  // in the evidence with their own passages, and no other tool is.
  compare?: string[];
};

const STANDS: Record<BriefFinding['stands'], (until?: string) => string> = {
  current: () => 'current. It can be raised as it stands.',
  due: (until) => `it falls due ${until ? 'on ' + until.slice(0, 10) : 'on a date still ahead'}, and is current until then.`,
  aged: () => 'aged. The time it was worth raising has run out, or the date it fell due on has passed, and no later source says where it stands. It is not work going on now: at most ask whether it still stands.',
  resolved: () => 'resolved. A source says the work is finished or decided. It is not work going on now.',
  undated: () => 'undated. No source says when it was true. It is not work going on now: at most ask whether it still stands.',
};
const quoted = (text: string) => `“${text}”`;
const listed = (label: string, value?: string) => (value ? `${label}: ${value}.` : '');
function source(entry: BriefSource, indent: string) {
  const who = entry.author ? ` Written by ${briefLine(entry.author, 80)}, who is ${entry.authorIs === 'recipient' ? 'the person you are writing to' : 'not the person you are writing to'}.` : '';
  const what = entry.relation && RELATION[entry.relation] ? `, ${RELATION[entry.relation]}` : '';
  const when = entry.date ? ` Published ${entry.date}.` : ' It carries no date.';
  return [`${indent}Source: ${briefLine(entry.where, 120)}${what}.${who}${when}`, `${indent}Passage: ${quoted(briefLine(entry.passage, 700))}`];
}
const text = (copy: BriefText) => ['Subject: ' + briefLine(copy.subject, 200), briefBlock(copy.body, 2_000), 'LinkedIn: ' + briefBlock(copy.linkedin, 800)];
// What a writer is told of a recommendation the rep chose. The choice settles three things: who the
// message is to, which work it is about and what is asked. It makes nothing the note says a fact. A note
// can name a status, a count, an issue or a second question that no passage states, and a writer told to
// keep what the note names writes them, and the check against the sources then rejects the text. So the
// writer is told which part of the note is the rep's choice and which is the research's reading, to leave
// out what no passage states, and to ask the open question where the note's own takes something for granted.
const CHOSEN =
  'This is the research’s own note to the rep and not a source. The rep chose it, so it settles who the message is to, which work it is about and what to ask: write to that, and to nothing else about the account. It is not a fact to state. What it says of the person, of the work and of where the work stands is the research’s reading: state only what a passage below says, as the passage says it. Keep what a passage does state of it: the work, and a tool it asks to compare with. Leave out whatever it names that no passage states, such as a status, a count, the number of an issue or a ticket, a tool, a measure or a second question. Nothing is owed to its wording: a message that rests on one passage and asks one question is what is wanted. Where its question takes for granted what no passage says, such as that work is still left to do, that something is done by hand or that this person owns it, ask the open question in its place: whether it is so, or how they go about it.';
// How the record ties a finding to the person written to. Who wrote a source and whose work it describes
// are two things, and neither a source of theirs nor the research naming them says the work is theirs.
const TIE = {
  wrote: 'a source below is their own words. That says what they wrote, and not that they did the work, measured it, decided it, own it or lead it: say that of them only where a passage does.',
  named: 'the research names them in it, and no source below is their own words. Say that they did the work, own it or lead it only where a passage says so of them.',
  none: 'the record does not name them in it, and no source below is theirs. It is something at their company: do not write that they said it, own it, lead it or work on it, and ask nothing that assumes they do.',
  // In the evidence alone. That the research names a person in a finding is its reading, and is left out
  // with its other readings: whether the work is theirs is then for a passage to say, or it is not said.
  unsourced: 'no source below is their own words. Write that they did the work, own it or lead it only where a passage says so of them, and otherwise ask nothing that assumes they do.',
} as const;
// What the evidence alone is, said once above its passages.
const EVIDENCE =
  'Each numbered item is one finding, given by its sources alone: what each source is, who wrote it and its passage. A passage is the source’s own words, and the passages are all that is known of the account here. The research’s titles and summaries, its recommendation and its reading of this person’s part in the work are left out, since none of them is a source. Only what a passage says is stated in the message, and a question takes for granted only what a passage says. The day a source was published is for judging how fresh it is, and is never given in the message.';
// What a writer is told of a recommendation the rep chose when its note is not given. The choice still
// settles who the message is to and which work it is about. What to ask is then the writer's, from the passages.
const CHOSEN_EVIDENCE =
  'The rep chose a recommendation recorded on these findings. Its note is the research’s reading and is not given here. The choice settles who the message is to and which work it is about, so the message opens on one of these findings, also where it has aged, and what it asks is yours to choose from what the passages say.';
// The one thing a writer is told of a version the review rejected. It is the same for every account and
// names nothing that version said: no claim, no name and no figure is in it to be written again.
const EARLIER = [
  'AN EARLIER VERSION DID NOT PASS ITS CHECK',
  'It was checked against the sources and not used: it stated, or a question in it took for granted, what no passage says. None of its text is given here, and none of what the check said of it, since a claim that is named again is written again. That is why this brief holds passages and no reading of them. Write a new message from the passages alone, and do not try to mend that one.',
];

// The sections, in the order a writer needs them. `findings` says how many of the findings are placed.
// After a rejection it is the evidence alone (`bare`): the same sections with every reading of the
// research left out. `basis` is the same text without the sentence that says an earlier version did not pass.
function compose(input: BriefInput, findings: number): { text: string; basis: string } {
  const to = input.recipient;
  const company = input.company.name || 'their company';
  const bare = Boolean(input.afterRejection);
  const role = to.role ? `Part in a purchase, as the research reads it: ${briefLine(to.role, 80)} (${to.roleBasis === 'evidence' ? 'a source supports it' : 'inferred from the job title alone'}${to.roleWhy ? ': ' + briefLine(to.roleWhy, 300) : ''}).` : '';
  const name = briefLine(input.sender?.name, 80);
  const placed = input.findings.slice(0, findings);
  // The posts a recommendation links, each as a source. They are placed beside the note, or among the
  // passages where the note is not given.
  const posts = input.recommended?.posts ?? [];
  const linked = posts.flatMap((post) => source({ where: 'a post of their own', relation: 'employee_statement', author: post.author, authorIs: post.authorIs, date: post.date, passage: post.passage }, '  '));
  const sections: string[][] = [
    ['TODAY', input.today],
    [
      'WHO IS WRITING',
      'A sales rep at Cognition, the company that makes Devin. They write in the first person.',
      name
        ? `Their name is ${name}. Use it where the message needs one, such as saying who is writing or a sign-off the rep asked for, and write no other name for them.`
        : 'Their name is not given here. Write none for them and leave no place for one, unless the rep’s own words below give it.',
      'Add no signature block: where the rep’s mailbox has a signature it is put under an email when it is sent.',
    ],
    [
      'WHO IT IS TO',
      `${briefLine(to.name, 80)}, ${briefLine(to.title, 120)} at ${briefLine(company, 120)}.${to.firstName ? ` Address them as ${briefLine(to.firstName, 40)}.` : ''}`,
      // Their team, their part in a purchase and why they matter are the research's reading of them.
      ...(bare ? [] : [listed('Team', briefLine(to.team, 120)), role, to.relevance ? `Why they matter here, as the research reads it: ${briefLine(to.relevance, 500)}` : '']),
    ],
  ];
  if (!bare)
    sections.push([
      'THEIR COMPANY',
      [briefLine(company, 120) + '.', listed('Industry', briefLine(input.company.industry, 80)), input.company.headcount ? `About ${input.company.headcount} people.` : ''].filter(Boolean).join(' '),
      input.company.does ? `What it does: ${briefLine(input.company.does, 600)}` : '',
    ]);
  if (!bare && input.group.length)
    sections.push([
      'OTHERS IN THE BUYING GROUP',
      'For context only. Name none of them unless a source below does.',
      ...input.group.map((person) => `- ${briefLine(person.name, 80)}, ${briefLine(person.title, 120)}.${person.team ? ` Team: ${briefLine(person.team, 80)}.` : ''}${person.role ? ` Part in a purchase, as the research reads it: ${briefLine(person.role, 80)}.` : ''}`),
    ]);
  if (!bare && input.recommended)
    sections.push([
      'WHAT THE ACCOUNT RESEARCH RECOMMENDS RAISING',
      input.recommended.selected ? CHOSEN : 'This is the research’s own note to the rep and not a source. It says who the research would start with and why. State as fact only what the sources below say.',
      briefLine(input.recommended.message, 900),
      input.recommended.whyNow ? `A reason to write now, which still stands today: ${briefLine(input.recommended.whyNow, 400)}` : '',
      // The posts the note links. The note is the research's reading of them, and these are the words.
      ...(posts.length
        ? ['The recommendation links these posts. Each is a source: its author’s own words, which are theirs and not their team’s or their company’s. The day one was published is for judging how fresh it is, and is never given in the message.', ...linked]
        : []),
    ]);
  // Which finding a message may open on is a matter of how each stands today, and is said here because
  // the writer is the one who chooses. One finding the rep asked from is the one it opens on, and a
  // recommendation the rep chose leads with its own finding, each also where it has aged. Otherwise a
  // finding that is current or still falls due leads where there is one.
  const current = placed.some((finding) => finding.stands === 'current' || finding.stands === 'due');
  const past = 'A finding that is aged, resolved or undated is not work going on now: it can support what was said or done, and a question about where that stands today.';
  // How a finding ties to the person written to, where the caller said whether the record names them or a
  // source is theirs. A signal the rep chose them for says so once, above the findings.
  const tie = (finding: BriefFinding) => {
    if (input.signal?.repChose) return '';
    const how = finding.sources.some((entry) => entry.authorIs === 'recipient') ? TIE.wrote : bare ? TIE.unsourced : finding.named === undefined ? '' : finding.named ? TIE.named : TIE.none;
    return how ? `   How it ties to the person you are writing to: ${how}` : '';
  };
  sections.push([
    bare ? 'WHAT THE SOURCES SAY, IN THEIR OWN WORDS' : 'WHAT PUBLIC SOURCES SAY ABOUT THE ACCOUNT',
    bare
      ? EVIDENCE
      : 'Each numbered item is one finding. Its title, its summary and what is “not known” are the research’s reading, and can say more than its sources do. Only a passage is the source’s own words, and only what a passage says is stated in the message. The day a source was published is for judging how fresh it is, and is never given in the message.',
    input.signal
      ? `The rep asked for a message from this one finding, so the message opens on it, also where it has aged: on what its own sources say, in the company’s terms, to this person. Write no general pitch in its place. ${past}`
      : input.recommended?.selected
        ? `${bare ? CHOSEN_EVIDENCE : 'These are the findings the recommendation above was recorded on, so the message opens on one of them, also where it has aged.'} ${past}`
        : `Open the message on a finding that is current or still falls due, where there is one. ${past}`,
    input.signal?.repChose
      ? 'The record does not name this person in the finding, and none of its sources is theirs: the rep chose them for it. Write to them about it as something at their company, and say whose words a source is. Do not write that they said it, own it, lead it or work on it, and ask no question that assumes they do.'
      : '',
    current ? '' : 'No finding here is current today. Write of nothing as work going on now, and give no reason why this is the moment: say what was said or done, and ask whether it still stands.',
    ...placed.flatMap((finding, index) =>
      bare
        ? // The evidence alone: how it stands, whose words its sources are, and the passages. No title,
          // no team, nobody the research names, no summary and nothing "not known".
          [`${index + 1}. How it stands today: ${STANDS[finding.stands](finding.until)}`, tie(finding), ...finding.sources.flatMap((entry) => source(entry, '   '))]
        : [
            `${index + 1}. ${briefLine(finding.title, 200)}`,
            [listed('Kind', briefLine(finding.kind, 40)), listed('Strength of the evidence', finding.strength), listed('Team', briefLine(finding.team, 80)), listed('People named', finding.people.map((entry) => briefLine(entry, 80)).filter(Boolean).join(', '))].filter(Boolean).join(' ').replace(/^(?=.)/, '   '),
            `   How it stands today: ${STANDS[finding.stands](finding.until)}`,
            tie(finding),
            `   The research’s summary: ${briefLine(finding.summary, 600)}`,
            finding.unknown ? `   Not known: ${briefLine(finding.unknown, 400)}` : '',
            ...finding.sources.flatMap((entry) => source(entry, '   ')),
          ],
    ),
    // The posts a recommendation links are sources whether or not its note is given.
    ...(bare && posts.length ? ['These posts are sources too. Each is its author’s own words, which are theirs and not their team’s or their company’s.', ...linked] : []),
  ]);
  // The evidence alone holds a tool only where the rep's choice asks to compare with it and a passage
  // names it: each part is held to that comparison, so the writer is told of it, with the tool's own
  // passages and none of the research's account of what it is used for.
  const compare = bare ? input.tools.filter((tool) => (input.compare ?? []).includes(tool.name)) : [];
  if (compare.length)
    sections.push([
      'A COMPARISON THE REP’S CHOICE ASKS FOR',
      `The recommendation the rep chose asks to compare with ${compare.map((tool) => briefLine(tool.name, 80)).join(' and ')}, which a passage names. Keep that comparison in the message, as a question to test and never as a result, and say of a tool only what a passage says of it.`,
      ...compare.flatMap((tool) => [
        `- ${briefLine(tool.name, 80)}.${tool.personal ? ` One person’s own use${tool.people.length ? ', ' + briefLine(tool.people.join(', '), 120) : ''}: theirs alone.` : ''} How far the sources go: ${ADOPTION[tool.adoption] ?? briefLine(tool.adoption, 40)}.`,
        ...tool.sources.flatMap((entry) => source(entry, '  ')),
      ]),
    ]);
  if (!bare && input.tools.length)
    sections.push([
      'AGENTIC TOOLS THE ACCOUNT IS RECORDED WITH',
      'Each is true of the team named and of no other. A tool marked as one person’s own is theirs alone: write of it only as theirs, to them, and never as what their team or the company uses.',
      ...input.tools.flatMap((tool) => [
        `- ${briefLine(tool.name, 80)}${tool.category ? ` (${briefLine(tool.category, 60)})` : ''}. ${tool.personal ? `One person’s own use${tool.people.length ? ', ' + briefLine(tool.people.join(', '), 120) : ''}: theirs alone.` : listed('Team', briefLine(tool.team, 80))} How far the sources go: ${ADOPTION[tool.adoption] ?? briefLine(tool.adoption, 40)}. ${briefLine(tool.use, 300)}`,
        ...tool.sources.flatMap((entry) => source(entry, '  ')),
      ]),
    ]);
  sections.push([
    'WHAT DEVIN DOES, IN COGNITION’S OWN WORDS',
    'These passages are the only source of any claim about Cognition or Devin. Use at most one, and say no more than it says. A message may make no claim about Devin at all. None of these passages is about this person’s work, so do not write that Devin fits it, does it or would help with it.',
    ...input.capabilities.map((entry, index) => `${index + 1}. ${quoted(briefLine(entry.quote, 600))} (${briefLine(entry.source, 80)}${entry.date ? ', as of ' + entry.date : ''})`),
    input.knowledgeNote ? briefLine(input.knowledgeNote, 400) : '',
  ]);
  // The rep's words are placed whole: what they asked of the message, and what they said that no record
  // holds, such as how they know the person. The caller has already held them to the length it keeps.
  if (input.asked.length) sections.push(['WHAT THE REP ASKED FOR', 'In the rep’s own words. It shapes this message and is not a fact about the account.', ...input.asked.map((words) => '- ' + quoted(briefLine(words, 1_600)))]);
  if (input.preferences.length)
    sections.push(['THE REP’S STANDING PREFERENCES', 'From their feedback on earlier drafts. They shape wording, length, angle and what to leave out, and supply no fact.', ...input.preferences.map((words) => '- ' + quoted(briefLine(words, 400)))]);
  if (input.correspondence) sections.push(['EARLIER MESSAGES WITH THIS PERSON', 'As the rep gave them. What the person wrote there is theirs, and nothing else here is known of the conversation.', briefBlock(input.correspondence)]);
  if (input.previous) sections.push(['THE TEXT THE REP HAS NOW', 'The rep has read this version and asked for it to be changed. Change what they asked for and keep what they did not.', ...text(input.previous)]);
  const joined = (parts: string[][]) => parts.map((lines) => lines.filter(Boolean).join('\n')).join('\n\n');
  const basis = joined(sections);
  // That an earlier version did not pass, and nothing of it or of what the check said. It comes last, and
  // is the one section that is left out of `basis`.
  return bare ? { text: joined([...sections, EARLIER]), basis } : { text: basis, basis };
}

// The brief as text, within `max` characters. A brief that would be longer gives up its last findings
// first, down to one, and says nothing of the ones it left out. `placed` is how many it kept, so the
// caller cites only what Prose was shown. `basis` is the same brief without the sentence that says an
// earlier version did not pass: the text a name in the copy is looked up in.
export function proseBrief(input: BriefInput, max: number): { text: string; placed: number; basis: string } {
  for (let placed = input.findings.length; placed > 1; placed--) {
    const made = compose(input, placed);
    if (made.text.length <= max) return { ...made, placed };
  }
  const placed = Math.min(1, input.findings.length);
  return { ...compose(input, placed), placed };
}
