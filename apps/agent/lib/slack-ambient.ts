// Hearing a message that mentions nobody.
//
// Slack sends the app every message in a channel it has joined: a message in the channel itself, and a
// reply in any thread. Most are people talking to each other. Some are put to the agent without a tag, as
// one would ask a colleague: a question about the account in its thread, or "research ramp.com" in the
// channel. Who a message is for is the agent's own call, as it is for the Adapt GTM agent this follows:
//
//   1. What can be told without reading is told here (`overheard`). An app wrote it, or it mentions
//      someone: a mention of a colleague, a group or everyone is talk between people, and a mention of the
//      app is delivered as a mention too and answered as one. Those get no turn.
//   2. Everything else a person wrote goes to the agent as a quiet turn: no status in the thread, and the
//      text below with it. The agent decides before it calls any tool. Not for it, or not clear, and it
//      ends the turn with no_reply, so the thread shows nothing at all.
//   3. A message that clearly asks for a company gets the account's card, posted by the one tool this
//      path adds (`openCardFromTurn`, agent/tools/open_account_card.ts). The card is the one a mention
//      opens: the same record of the thread, the same offer, the same button. The tool researches
//      nothing. Research starts when a rep presses the button on the card, and only then.
//
// A server with no model cannot judge who a message is for, so there it hears nothing
// (agent/channels/slack.ts).
//
// The text here is authored and holds nothing a person wrote. A message's own words reach the model only
// as the message.
import { channelAllowed, openAccount, threadAccount, type SlackCall, type Thread } from './slack-account.ts';
import { accountUrl } from './slack-report.ts';

// ---------------------------------------------------------------- What can be told without reading
export type Unmentioned = { channelId: string; threadTs: string; ts: string; text: string; byPerson: boolean };
// `thread` is the account the message's thread already has, when it has one.
export type Heard = { hear: true; thread: Thread | null } | { hear: false; reason: 'not a person' | 'addressed' };
const ADDRESSED = /<@[a-z0-9]+|<!(?:here|channel|everyone|subteam)\b/i;
export async function overheard(message: Unmentioned): Promise<Heard> {
  if (!message.byPerson) return { hear: false, reason: 'not a person' };
  if (ADDRESSED.test(message.text)) return { hear: false, reason: 'addressed' };
  return { hear: true, thread: await threadAccount(message.channelId, message.threadTs || message.ts) };
}

// ---------------------------------------------------------------- What the agent is told
// First in the guidance of every message that mentions nobody. Unclear is treated as not for the agent:
// an answer nobody asked for in a shared channel costs more than a question asked again with a tag.
export const UNMENTIONED = [
  'This Slack message reached you without a mention. People in this channel also talk to each other, including in threads you have answered in.',
  'Before you call any tool or write anything, decide from the message and from what you have seen of this conversation whether it is meant for you.',
  'It is meant for you only when that is clear: a request, a question, a correction or an answer put to the agent about a company’s account, its people, its findings or its drafts, including a short reply that only makes sense as an answer to you.',
  'It is not meant for you when it is talk between people: a question or an instruction to a colleague, talk about you in the third person, thanks, an acknowledgement, an aside or chatter. A name without a mention still names a person. Being in a thread you answered in, or being about a company, does not make a message yours.',
  'If it is not meant for you, or you cannot tell, take no action because of it: no tool, no search, no delegation and no text. If you were in the middle of work in this conversation, carry on with that work as before. Otherwise call no_reply and do nothing else.',
  'If it is clearly meant for you, handle it as the rest of this guidance describes.',
].join(' ');
// After it, for a message whose thread has no account: one in the channel itself, or a reply in a
// thread nobody opened an account in.
export const WITHOUT_ACCOUNT = [
  'The thread this message is in has no account.',
  'If the message clearly asks you to research, look into or open one company and gives its website domain, call open_account_card with that domain and nothing else. It posts the account’s card under the message, and the card is the whole answer: your turn ends when it is posted. It researches nothing. Research starts only when the rep presses the button on the card, so never say research has started.',
  'If it clearly asks you for one company and gives a name with no domain, ask for the domain in one sentence. Never guess a domain.',
  'If it names more than one company, say that each needs a message of its own.',
  'Anything else that is clearly put to you, answer in a sentence or two of plain text. You hold no account here, so call no research tool, delegate to nobody and do not search the web.',
  'A question about a competing tool or the agentic-tools market is one you can answer here, from the cognition-competition skill and competitive_reference. They are Cognition’s dated research and neither research nor a search: give the research’s date, and say nothing about which tools any company uses.',
].join(' ');

// ---------------------------------------------------------------- Opening a card from a turn
// The turn's own message, carried beside what Eve records of the Slack message that started it: the
// conversation, the thread and the author. The tool reads where to post from these and from nothing the
// model wrote.
export const MESSAGE_TS = 'message_ts';
type Attributes = Readonly<Record<string, string | readonly string[]>>;
export const heardAuth = <Auth extends { readonly attributes: Attributes }>(auth: Auth, messageTs: string): Auth => ({ ...auth, attributes: { ...auth.attributes, [MESSAGE_TS]: messageTs } });

export type TurnAuth = { readonly authenticator?: string; readonly attributes?: Readonly<Record<string, unknown>> } | null | undefined;
// `opened` ends the turn: the card is the answer. Otherwise `note` tells the agent what to say.
export type CardFromTurn = { opened: boolean; note: string };
export async function openCardFromTurn(slack: SlackCall, auth: TurnAuth, domain: string, follow: (key: string, follower: string) => Promise<unknown>): Promise<CardFromTurn> {
  const attributes: Readonly<Record<string, unknown>> = auth?.authenticator === 'slack-webhook' ? (auth.attributes ?? {}) : {};
  const named = (name: string) => (typeof attributes[name] === 'string' && attributes[name] ? (attributes[name] as string) : undefined);
  const channelId = named('channel_id');
  const threadTs = named('thread_ts');
  if (!channelId || !threadTs) return { opened: false, note: 'This turn did not come from a message in a Slack thread, so there is nowhere to post a card. Nothing was posted.' };
  if (!channelAllowed(channelId)) return { opened: false, note: 'This server does not answer in that conversation. Nothing was posted, and there is nothing to say there.' };
  const another = (held: string | undefined) =>
    held === domain
      ? `This thread already shows the card for ${domain}. Nothing was posted. Answer from the saved record if the rep asked something, and otherwise point to the card.`
      : `This thread already belongs to ${held ?? 'another account'}, and a thread holds one account. Nothing was posted. Tell the rep to name ${domain} in a message of its own in the channel.`;
  const bound = await threadAccount(channelId, threadTs);
  if (bound) return { opened: false, note: another(bound.domain) };
  try {
    const opened = await openAccount(slack, { channelId, threadTs, teamId: named('team_id'), mentionTs: named(MESSAGE_TS) ?? threadTs, userId: named('user_id') }, domain);
    // The same message, taken twice: its card is already there.
    if (!opened.posted) return opened.reason === 'duplicate' ? { opened: true, note: `The card for ${domain} was already posted for this message.` } : { opened: false, note: another(opened.thread?.domain) };
    // A run someone else started is filling the record, so the card is kept current, as after a mention.
    if (opened.follow) await follow(opened.thread.key, opened.follow).catch((error) => console.error(`The Slack card for ${domain} is not being followed: ${String((error as Error)?.message ?? error).slice(0, 300)}`));
    return { opened: true, note: `The card for ${domain} is posted under the message. It is the whole answer.` };
  } catch (error) {
    console.error(String((error as Error)?.message ?? error).slice(0, 300));
    return { opened: false, note: `Slack did not take the account card for ${domain}. Tell the rep so in one sentence and give the account page: ${accountUrl(domain)}` };
  }
}
