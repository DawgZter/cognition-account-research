// Prose, the rewrite every draft goes through after the model has written it and before a rep is shown it.
// API reference: https://labs.slashy.com/docs/api-reference/create-a-chat-completion
//
//   POST https://api.slashy.com/v1/chat/completions
//   Authorization: Bearer <PROSE_API_KEY>, Content-Type: application/json
//   { "model": "prose", "messages": [{ "role", "content" }] }  ->  choices[0].message.content
//
// It is called for one thing: a draft the outreach specialist has written and the server has checked, one
// piece of copy at a time (saveDraft in lib/outreach.ts). What is sent is the fixed line below and that
// copy. No account record, finding, contact detail, feedback note, agent instruction or anything about the
// rep is in the request, because nothing here can reach them: this module imports nothing.
//
// The address and the model are fixed here and no setting changes them. A redirect is not followed, so
// the key and the copy go to that one origin or nowhere. Copy that holds an address, a number to call, a
// key or working notes is not sent at all.
//
// The key alone turns it on. Every way it can fail is an answer, never a throw, and the answer says which
// way it was (`cause`): Prose is not set up, the copy was not sent, or Prose was asked and gave no
// rewrite. The caller records which, so a draft Prose never processed is not taken for one it did.
//
// One rule of style goes with every request and is checked on every answer: no em dash (NO_EM_DASH and
// emDashIn below).

export const PROSE = 'Prose';
export const PROSE_URL = 'https://api.slashy.com/v1/chat/completions';
export const PROSE_MODEL = 'prose';
const TIMEOUT_MS = 20_000;
const MAX_COPY = 2_000;
export type CopyKind = 'email' | 'linkedin';
//   not_set_up  there is no key, so nothing was asked
//   not_sent    the copy holds something that is not sent anywhere, so nothing was asked
//   no_answer   Prose was asked and gave no rewrite: an error, a redirect, a timeout or an empty answer
export type Unprocessed = 'not_set_up' | 'not_sent' | 'no_answer';
export type Rewrite = { ok: true; text: string } | { ok: false; cause: Unprocessed; reason: string };
export type ProseDeps = { http?: typeof fetch; signal?: AbortSignal; env?: NodeJS.ProcessEnv };

// The name of the setting only, never its value.
export function proseStatus(env: NodeJS.ProcessEnv = process.env): { ready: boolean; via: string } {
  return env.PROSE_API_KEY ? { ready: true, via: 'PROSE_API_KEY' } : { ready: false, via: 'PROSE_API_KEY is not set' };
}

// Why a piece of copy is not sent, or null when it may be. A message to a prospect has none of these in
// it, so one that does is not what this module is for.
export function unsendable(copy: string): string | null {
  if (!copy.trim()) return 'there is no copy';
  if (copy.length > MAX_COPY) return 'the copy is longer than a message';
  if (/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(copy)) return 'the copy holds an email address';
  if ((copy.match(/\+?\d[\d\s().-]{7,}\d/g) ?? []).some((run) => run.replace(/\D/g, '').length >= 9)) return 'the copy holds a phone number';
  if (/\b(?:sk|pk|rk|ghp|gho|xox[abp]|dl)[-_][A-Za-z0-9_-]{12,}|\bBearer\s+\S{12,}|\b[A-Za-z0-9_-]{32,}\b|\b(?:api[ _-]?key|secret|password|token)\s*[:=]/i.test(copy)) return 'the copy holds what looks like a key';
  if (/[`{}]|^\s*(?:note|notes|todo|internal|system|assistant|debug)\s*:/im.test(copy)) return 'the copy holds working notes';
  return null;
}

const BRIEF = {
  email: 'Rewrite this email body so it reads as one person writing to another.',
  linkedin: 'Rewrite this LinkedIn connection note so it reads as one person writing to another.',
} as const;
// A rewrite says when something happened only where the copy does. The copy is written without the day a
// source was published (saveDraft in lib/outreach.ts), and a rewrite that adds one, or a “recently” the
// copy did not have, has added a claim.
const KEEP = ' Keep every name, number, date, link and claim exactly as written. Add nothing and remove nothing: say when something happened only where the text already does, and in its words.';
// No message that goes out holds an em dash. Prose is told so in the one place its documented request
// takes an instruction, the system message, and the same line goes with every piece of copy: an email
// body, which is also what a reply is sent as, a LinkedIn note, message or comment, and every revision
// of one, since each is asked about through proseRequest and nothing else.
//
// Being told is not the rule. Nothing in the request can make Prose obey, so what it returns is read
// (emDashIn), as the draft is before it is sent to Prose and the copy is before it is sent to anyone
// (lib/outreach.ts). Text that holds one is refused. Nothing is ever replaced in a text, here or there.
const NO_EM_DASH = ' Never use an em dash (—). Where the text has one, or a sentence would take one, write a comma, a full stop or the words the sentence needs.';
const END = ' Do not make it longer. Return only the rewritten text.';
// The em dash, and the longer dashes set in its place: the horizontal bar and the two-em and three-em
// dashes. A hyphen, and the en dash of a range such as 2019–2021, are other marks and are not these.
// They are given by number, since three of the four cannot be told apart by eye.
const EM_DASH = new RegExp('[' + String.fromCodePoint(0x2014, 0x2015, 0x2e3a, 0x2e3b) + ']');
// A link or an email address is not prose: it is copied as it is, whatever characters it is made of. So
// each is left out before the text is read, as far as it runs, which is to the next space or closing
// bracket, the same end a link is given where rewrites are compared (linksIn in lib/outreach.ts).
const NOT_PROSE = /https?:\/\/[^\s)>\]]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
// Whether a text holds an em dash in its own words. It reads and changes nothing.
export const emDashIn = (text: string) => EM_DASH.test(text.replace(NOT_PROSE, ' '));

// The whole request. `copy` is the only thing in it that is not fixed here.
export function proseRequest(copy: string, kind: CopyKind) {
  return {
    model: PROSE_MODEL,
    messages: [
      { role: 'system', content: BRIEF[kind] + KEEP + NO_EM_DASH + END },
      { role: 'user', content: copy },
    ],
  };
}
// The rewritten text in a response, or nothing when the response does not hold one.
export function proseText(body: unknown): string | undefined {
  const content = (body as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') return undefined;
  const text = content.trim().replace(/^["“]([\s\S]*)["”]$/, '$1').trim();
  return text || undefined;
}

export async function proseRewrite(copy: string, kind: CopyKind, deps: ProseDeps = {}): Promise<Rewrite> {
  const env = deps.env ?? process.env;
  const status = proseStatus(env);
  if (!status.ready) return { ok: false, cause: 'not_set_up', reason: `${PROSE} is not set up: ${status.via}.` };
  const held = unsendable(copy);
  if (held) return { ok: false, cause: 'not_sent', reason: `Not sent to ${PROSE}: ${held}.` };
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const none = (reason: string): Rewrite => ({ ok: false, cause: 'no_answer', reason });
  try {
    const response = await (deps.http ?? fetch)(PROSE_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.PROSE_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(proseRequest(copy, kind)),
      // The key and the copy are for this origin only.
      redirect: 'manual',
      signal: deps.signal ? AbortSignal.any([deps.signal, timeout]) : timeout,
    });
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) return none(`${PROSE} answered with a redirect, and a redirect is not followed.`);
    if (!response.ok) return none(`${PROSE} answered ${response.status}.`);
    const text = proseText(await response.json().catch(() => null));
    return text ? { ok: true, text } : none(`${PROSE} answered without a rewrite.`);
  } catch (error) {
    // A cancelled turn stops here like any other work. Anything else is the provider being unavailable.
    if (deps.signal?.aborted) throw error;
    return none(timeout.aborted ? `${PROSE} gave no answer within ${TIMEOUT_MS / 1000} seconds.` : `${PROSE} could not be reached.`);
  }
}
