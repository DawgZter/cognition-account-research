// Prose, the writer of every outreach text a rep is shown. It is asked to write, not to reword: there is
// no draft before it. It is handed a brief of what is known and returns the email or the LinkedIn text,
// with the angle, the ask and the wording its own.
// API reference: https://labs.slashy.com/docs/api-reference/create-a-chat-completion
//
//   POST https://api.slashy.com/v1/chat/completions
//   Authorization: Bearer <PROSE_API_KEY>, Content-Type: application/json
//   { "model": "prose", "messages": [{ "role", "content" }] }  ->  choices[0].message.content
//
// It is called for one thing: one piece of copy for one person, from a brief the server put together out
// of the saved records (writeDraft in lib/outreach.ts, composed by lib/prose-brief.ts). What is sent is a
// fixed instruction for the channel and that brief. This module puts nothing else in the request, because
// nothing here can reach anything else: it imports nothing.
//
// The address and the model are fixed here and no setting changes them. A redirect is not followed, so
// the key and the brief go to that one origin or nowhere. A brief that holds an email address or what
// looks like a key is not sent at all: the composer leaves both out, and this is the second check.
//
// The key alone turns it on. Every way it can fail is an answer, never a throw, and the answer says which
// way it was (`cause`): Prose is not set up, the brief was not sent, or Prose was asked and wrote nothing.
// The caller records which, so a text Prose never wrote is not taken for one it did.
//
// One rule of style goes with every request and is checked on every answer: no em dash (NO_EM_DASH and
// emDashIn below).

export const PROSE = 'Prose';
export const PROSE_URL = 'https://api.slashy.com/v1/chat/completions';
export const PROSE_MODEL = 'prose';
// Writing takes longer than rewording did.
const TIMEOUT_MS = 45_000;
const MAX_COPY = 2_000;
export const MAX_BRIEF = 24_000;
export type CopyKind = 'email' | 'linkedin';
// What each part is for. An email is a first email or a reply in a conversation the rep already has. The
// LinkedIn text is the note sent with a request to connect, a message to a connection, or a comment under
// a post of the person's.
export type EmailForm = 'first' | 'reply';
export type LinkedinForm = 'note' | 'message' | 'comment';
export type Forms = { email: EmailForm; linkedin: LinkedinForm };
export type Lengths = { subjectWords: number; emailWords: number; linkedinChars: number };
// One request: which part, what it is for, the lengths it is held to, and, on a second ask, the text Prose
// returned before with why it could not be used.
export type Ask = { kind: CopyKind; forms: Forms; lengths: Lengths; again?: { text: string; problem: string } };
//   not_set_up  there is no key, so nothing was asked
//   not_sent    the brief holds something that is not sent anywhere, so nothing was asked
//   no_answer   Prose was asked and wrote nothing: an error, a redirect, a timeout or an empty answer
export type Unwritten = 'not_set_up' | 'not_sent' | 'no_answer';
export type Writing = { ok: true; text: string } | { ok: false; cause: Unwritten; reason: string };
export type ProseDeps = { http?: typeof fetch; signal?: AbortSignal; env?: NodeJS.ProcessEnv };

// The name of the setting only, never its value.
export function proseStatus(env: NodeJS.ProcessEnv = process.env): { ready: boolean; via: string } {
  return env.PROSE_API_KEY ? { ready: true, via: 'PROSE_API_KEY' } : { ready: false, via: 'PROSE_API_KEY is not set' };
}

const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const KEY = /\b(?:sk|pk|rk|ghp|gho|xox[abp]|dl)[-_][A-Za-z0-9_-]{12,}|\bBearer\s+\S{12,}|\b[A-Za-z0-9_-]{32,}\b|\b(?:api[ _-]?key|secret|password|token)\s*[:=]/i;
// Why a text is not a message to a prospect, or null when it may be one. A message has none of these in
// it, so a text Prose returned with one is not kept (writeDraft in lib/outreach.ts).
export function unsendable(copy: string): string | null {
  if (!copy.trim()) return 'there is no copy';
  if (copy.length > MAX_COPY) return 'the copy is longer than a message';
  if (ADDRESS.test(copy)) return 'the copy holds an email address';
  if ((copy.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []).some((run) => run.replace(/\D/g, '').length >= 9)) return 'the copy holds a phone number';
  if (KEY.test(copy)) return 'the copy holds what looks like a key';
  // A backtick is how a source marks a name from its code. It is said by name, so that a writer handed
  // the text back knows which mark to leave out: “working notes” does not say.
  if (copy.includes('`')) return 'the copy holds a backtick (`), which marks code';
  if (/[{}]|^\s*(?:note|notes|todo|internal|system|assistant|debug)\s*:/im.test(copy)) return 'the copy holds working notes';
  return null;
}
// Why a brief is not sent, or null when it may be. The brief is made of public sources and the records,
// with every address and anything shaped like a key already left out (lib/prose-brief.ts).
export function unsendableBrief(brief: string): string | null {
  if (!brief.trim()) return 'there is no brief';
  if (brief.length > MAX_BRIEF) return 'the brief is longer than what is sent';
  if (ADDRESS.test(brief)) return 'the brief holds an email address';
  if (KEY.test(brief)) return 'the brief holds what looks like a key';
  return null;
}

// What Prose is told, whatever the brief holds. The choices are its own. The facts are the brief's.
//
// Which part of a brief is a fact is said here too, because the review that follows holds the text to it
// (reviewDraft in lib/outreach.ts): a passage is the source's own words, and a recommendation, a finding's
// title and its summary are the research's reading of them. A writer who takes a reading for a fact, or
// who asks a question that takes one for granted, writes a text the review rejects, however well it
// reads. So the instruction names four things the review checks and a figure or a name cannot show:
//   what is so is what a passage says, and a reading only says what the message is about
//   a question is held to the sources like a statement
//   who wrote a passage is not who did the work it describes
//   no passage says Devin fits this person's work
// This text names no channel. Only the format lines below do, and the tests' stand-in for Prose tells
// the two parts of a version apart by that.
const AUTHOR = [
  'You are the writer. A sales rep at Cognition, the company that makes Devin, sends what you write under their own name, to one person. The brief that follows is everything that is known: who is writing and who it is to, their team, their company and the people around them, what public sources say and who said it, what Devin does in Cognition’s own words, what the rep asked for, and what the two have written to each other where the rep gave it.',
  'The angle, the ask and the wording are yours. Choose the one thing in the brief that gives this person a reason to answer, and write to that, within what the brief says of which finding a message may open on. Where the brief gives what the rep asked for, follow it. Where it says the rep chose a recommendation, write to the person, the work and the question it sets, and leave out what it says that no passage does. Where it says the rep asked for a message from one finding, write from that finding.',
  'The facts are not yours. State nothing about the person, their company, Cognition or Devin that the brief does not state. Use a name, a number, a product or a customer only if the brief gives it, and as it gives it. What is so about the account is what a passage says. A recommendation, a finding’s title and its summary are the research’s reading: they say what a message is about, and a count, a status or the number of an issue, a ticket or a pull request that only they give is left out. Make at most one claim about Devin, from one passage of Cognition’s own words, and none about how Devin fits this person’s own work, which no passage states.',
  'Keep every fact as sure as its source. What the brief marks as not known, aged, undated, one person’s own, or the research’s reading and not a source’s words stays that: ask about it and do not assert it. A question is held to the sources as a statement is. It takes for granted nothing a passage does not say, such as that work is unfinished, that something is done by hand, that a thing happens often or that this person owns it: ask whether it is so, or how they go about it. What a passage says might be so, or says of one occasion, is not written as so or as the usual way of things. What one person wrote is theirs and not their team’s or their company’s. When the author of a source is not the person you are writing to, say whose words they are. Whose words a passage is and whose work it describes are two things: that a person wrote about work, or opened or merged a change, does not say they did it, measured it, decided it, own it or lead it. Say what they wrote, as theirs, and who did a thing only as a passage says it. Never write that someone asked for help, is unhappy with a tool or is looking for another unless a passage says so in its own words. What you only expect, such as how Devin would compare with something they use, is a question to test and never a result.',
  'Refer to what someone wrote by what it says, never by the day it was published. Give a date only when the reader acts on it: a deadline, or a day still ahead. The rep’s preferences and what the rep asked for shape the message and are never a fact about the account.',
  'Write as one engineer to another: plain, specific, short, no hype and one ask. The ask can be a plain question about their work, one they could answer in a line: it need not be a meeting, a trial or a pitch. Write the one message asked for and nothing beside it: no second version and no text for another channel. No link unless the rep’s own words give one. No placeholder, no signature block, no note to the rep, no backticks or braces around a name taken from code, and no markdown.',
].join(' ');
const FORMAT = {
  email: {
    first: (lengths: Lengths) =>
      `Write a first email to this person. Return the subject on the first line, at most ${lengths.subjectWords} words, with no label. Then an empty line. Then the body as plain text, at most ${lengths.emailWords} words, ending on the ask. Return nothing else.`,
    reply: (lengths: Lengths) =>
      `Write a reply in the conversation the brief gives under “Earlier messages with this person”, answering what they last wrote. Return a subject on the first line, at most ${lengths.subjectWords} words, with no label: it is used only if the reply goes as a new email. Then an empty line. Then the body as plain text, at most ${lengths.emailWords} words, ending on the ask. Return nothing else.`,
  },
  linkedin: {
    note: (lengths: Lengths) => `Write a LinkedIn connection note to this person: the short text sent with a request to connect. At most ${lengths.linkedinChars} characters, spaces included. Return only the note.`,
    message: (lengths: Lengths) =>
      `Write a LinkedIn message to this person, whom the rep is already connected with: a follow-up, with no request to connect and nothing that reads as a first approach. At most ${lengths.linkedinChars} characters, spaces included. Return only the message.`,
    comment: (lengths: Lengths) =>
      `Write a public comment under a LinkedIn post of this person’s: a short reply to what the post says, with no pitch and no ask for a meeting, and nothing a reader other than that person should not see. At most ${lengths.linkedinChars} characters, spaces included. Return only the comment.`,
  },
} as const;
const AGAIN = (again: NonNullable<Ask['again']>) => `\n\nYOUR LAST TEXT COULD NOT BE USED\n${again.text}\n\nWhy: ${again.problem} Write it again from the brief, without that.`;
// No message that goes out holds an em dash. Prose is told so in the one place its documented request
// takes an instruction, the system message, and the same line goes with every piece of copy: an email,
// which is also what a reply is sent as, a LinkedIn note, message or comment, and every revision of one,
// since each is asked for through proseRequest and nothing else.
//
// Being told is not the rule. Nothing in the request can make Prose obey, so what it returns is read
// (emDashIn), as a correction is before it is kept, a rep's edit is before it is saved and the copy is
// before it is sent to anyone (lib/outreach.ts). Text that holds one is refused. Nothing is ever replaced
// in a text, here or there.
const NO_EM_DASH = ' Never use an em dash (—). Where a sentence would take one, write a comma, a full stop or the words the sentence needs.';
// The em dash, and the longer dashes set in its place: the horizontal bar and the two-em and three-em
// dashes. A hyphen, and the en dash of a range such as 2019–2021, are other marks and are not these.
// They are given by number, since three of the four cannot be told apart by eye.
const EM_DASH = new RegExp('[' + String.fromCodePoint(0x2014, 0x2015, 0x2e3a, 0x2e3b) + ']');
// A link or an email address is not prose: it is copied as it is, whatever characters it is made of. So
// each is left out before the text is read, as far as it runs, which is to the next space or closing
// bracket.
const NOT_PROSE = /https?:\/\/[^\s)>\]]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
// Whether a text holds an em dash in its own words. It reads and changes nothing.
export const emDashIn = (text: string) => EM_DASH.test(text.replace(NOT_PROSE, ' '));

// The whole request. `brief` is the only thing in it that is not fixed here, apart from the lengths and,
// on a second ask, the text returned before with the reason it was not kept.
export function proseRequest(brief: string, ask: Ask) {
  const format = ask.kind === 'email' ? FORMAT.email[ask.forms.email](ask.lengths) : FORMAT.linkedin[ask.forms.linkedin](ask.lengths);
  return {
    model: PROSE_MODEL,
    messages: [
      { role: 'system', content: AUTHOR + NO_EM_DASH + ' ' + format },
      { role: 'user', content: brief + (ask.again ? AGAIN(ask.again) : '') },
    ],
  };
}
// The text in a response, or nothing when the response does not hold one.
export function proseText(body: unknown): string | undefined {
  const content = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return undefined;
  const text = content.trim().replace(/^["“]([\s\S]*)["”]$/, '$1').trim();
  return text || undefined;
}
// An email as Prose returns it: the subject on the first line and the body after it. A label on either is
// dropped. Nothing when there is no body under the subject.
export function proseEmail(text: string): { subject: string; body: string } | undefined {
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n');
  const subject = (lines.shift() ?? '').replace(/^\s*subject\s*:\s*/i, '').replace(/^[*_"“]+|[*_"”]+$/g, '').trim();
  const body = lines.join('\n').trim().replace(/^body\s*:\s*/i, '').trim();
  return subject && body ? { subject, body } : undefined;
}

export async function proseWrite(brief: string, ask: Ask, deps: ProseDeps = {}): Promise<Writing> {
  const env = deps.env ?? process.env;
  const status = proseStatus(env);
  if (!status.ready) return { ok: false, cause: 'not_set_up', reason: `${PROSE} is not set up: ${status.via}.` };
  const held = unsendableBrief(brief);
  if (held) return { ok: false, cause: 'not_sent', reason: `Not sent to ${PROSE}: ${held}.` };
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const none = (reason: string): Writing => ({ ok: false, cause: 'no_answer', reason });
  try {
    const response = await (deps.http ?? fetch)(PROSE_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.PROSE_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(proseRequest(brief, ask)),
      // The key and the brief are for this origin only.
      redirect: 'manual',
      signal: deps.signal ? AbortSignal.any([deps.signal, timeout]) : timeout,
    });
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) return none(`${PROSE} answered with a redirect, and a redirect is not followed.`);
    if (!response.ok) return none(`${PROSE} answered ${response.status}.`);
    const text = proseText(await response.json().catch(() => null));
    return text ? { ok: true, text } : none(`${PROSE} answered without a text.`);
  } catch (error) {
    // A cancelled turn stops here like any other work. Anything else is the provider being unavailable.
    if (deps.signal?.aborted) throw error;
    return none(timeout.aborted ? `${PROSE} gave no answer within ${TIMEOUT_MS / 1000} seconds.` : `${PROSE} could not be reached.`);
  }
}
