// Account research in Slack. A rep mentions the app with a company domain, and the thread under that
// message becomes the account's:
//
//   1. The app posts one card for the account in the thread. For an account nobody has researched it is
//      the offer to research it. For a saved one it is the record as it stands, with the account page.
//   2. The rep presses Research or Refresh. That starts the run the account page's own button starts:
//      the same admission and daily limit (lib/research-start.ts), the same request, the same account
//      session (handed to agent/channels/research.ts), filling the same saved record.
//   3. The card is rewritten in place as the record fills: the company, each person as they are
//      published, the first finding as soon as it is saved, then the recommended first contact. A durable
//      follower does that from the record (lib/slack-follow.ts), so it outlives this request.
//   4. A later message in the thread is a question about that account, with a mention of the app or
//      without one. It goes to the agent with the account named. The agent answers from the saved
//      record, and may make one fast public search for what the record does not hold
//      (lib/public-search.ts).
//
// Steps 1 to 3 run no model: the card is drawn from the record by lib/slack-report.ts and by nothing
// else. Nothing here looks anything up, and nothing here is a sample: a domain with no record shows that
// it has none.
//
// A mention or a direct message that names no domain, in a thread with no account, is put to the agent
// with guidance of its own (WITHOUT_DOMAIN below). A question about a competing tool or the tools market
// is answered from Cognition's competitive reference. A company asked for by name is searched for with
// the agent's one public search, offered back with its domain, and opened in that same thread once the
// rep picks it (FIND_COMPANY in lib/slack-ambient.ts). Nothing is researched: the card it opens is the
// offer a domain opens. On a server with no model the rep is told how an account is opened instead.
//
// A rep who asked for a draft to someone at such a company is not made to ask twice (CARRIED_DRAFT in
// lib/slack-ambient.ts). Their pick carries the request once: the turn that took the pick writes the
// draft where the account has research. Where the company has nothing to draft from, the answer is one
// message, the card: it says the research comes first and offers research and that draft as one button.
// That is so whichever way the company arrived: named with its domain in the message that asks for the
// draft, which is answered here with no model, or found by the agent and picked. The press starts the
// combined run described below, with the rep's own words as the direction for the draft, and the rep
// who pressed is shown its review. Only while a run someone else started is still filling the record,
// when the card has no button to offer, does the request wait under the card as a button of its own.
// That button's press is a signed click, and it starts the turn that writes the draft as the rep who
// pressed, with the guidance of any message in the account's thread. A pick and either press ask for a
// draft and never for anything to be sent.
//
// A message that mentions nobody is heard too, in the channel itself and in any thread, and who it is
// for is the agent's own call (lib/slack-ambient.ts). It reaches the agent as a quiet turn, with no
// status in the thread. A message that is clearly put to the agent is answered as a mention would be,
// and one that clearly asks for a company gets that account's card from the agent's own tool: at once
// when it gives the domain, and after the same search and the rep's pick when it gives a name. A rep's
// “yes” or “the first one” is such a message. Talk between people, and anything unclear, ends with
// no_reply and leaves nothing in the thread. Research still starts only from the card's button.
//
// A draft the agent gave in a thread can go out from there, and only one way (lib/slack-outreach.ts). The
// agent can have the rep who asked shown a private review of the saved copy. That rep's own press on the
// review is a signed click, which arrives here and not at the agent, and it is what saves the draft to
// their Gmail, sends the email or the reply from their mailbox, or sends the invite or the message from
// their LinkedIn. No message, mentioned or not, sends anything. The review is the turn's whole answer:
// the agent writes nothing in the thread about it, and the review is redrawn in place as it ends. A message that only asks to connect Gmail
// or LinkedIn is answered here too, with no model: the rep is shown how their own account stands.
//
// An email's review can be edited by its rep. Edit draft opens an editor over the thread, for that rep
// alone, on the saved subject and text. What they submit there is a signed submission of the app's own
// modal, which the installed Eve does not hand to any hook, so this route reads it first (“The editor's
// submissions” at the end of the file). The text is the rep's own words: it is held to the server's
// checks and saved as a new version exactly as they wrote it, with no call to Prose and no turn of the
// agent, and the review then shows it. The editor's own button saves that text to the rep's Gmail
// drafts. Nothing in it sends. The review of a LinkedIn note or message is edited in the same editor, by
// the same road: the rep's own words, checked and saved as they wrote them. LinkedIn has no drafts to
// save to, so that editor's own button is Discard, which closes the review of that text. Nothing in it
// writes to LinkedIn.
//
// An email a rep asks the agent to draft is handed to them as that review, in the same turn: the agent
// passes the version outreach returned, and the review is of that version or is not made. So the rep has
// the email with its controls from the start, and never a text in the thread that has to be asked for
// again before it can be edited or saved. A LinkedIn note or message they asked for is handed over the
// same way, as the one they asked for. No dialog opens by itself.
//
// A rep can also ask for research and outreach drafts in one go: “research ramp.com and draft outreach”.
// That is a different ask from a draft to someone at a company with nothing said of research, and each is
// answered one way (carryFor in lib/slack-ambient.ts). This one rides on the card. Where the message names
// the domain it is read from the words here, with no model, and where the company has to be found first
// what the rep said is kept for them in the thread, so it holds through that question and answer. For a
// company with nothing to draft from yet the card then offers “Research and draft outreach” beside the
// button for research alone, and research still starts only from a press. That press starts the run the
// entry page's combined request starts (the `outreach` option in lib/research-start.ts), with the rep's
// own words as the direction for the draft. When the run has closed the rep who pressed is shown the
// review of the version that run wrote, in the thread, without asking again (reviewLater below). It is
// the same review, with the same Edit draft, and only their press on it sends. Nothing waits under such
// a card as “Write the draft”.
//
// All of it happens only in the conversations SLACK_ALLOWED_CHANNELS names (lib/slack-account.ts). A
// mention, a direct message, a reply and a click each pass the same check before anything else is read,
// and one that fails it gets no card, no turn and no reply.
import { AsyncLocalStorage } from 'node:async_hooks';
import type { RouteHandlerArgs } from 'eve/channels';
import { defaultSlackAuth, slackChannel, type SlackChannelState, type SlackHandle, type SlackInboundMessageContext, type SlackMentionResult, type SlackMessage, type SlackThread } from 'eve/channels/slack';
import { normalizeDomain } from '../../lib/domain.ts';
import { lookupAsk, showLookups } from '../../lib/linkedin-mcp.ts';
import { modelChoice } from '../../lib/model.ts';
import { recordIntent } from '../../lib/outreach-intent.ts';
import { researchKey } from '../../lib/research-start.ts';
import { askIn, channelAllowed, channelAsked, confirmResearch, directionOf, dismissOffer, domainsIn, keepAsk, kindAsked, openAccount, threadAccount, type Confirmed, type SlackCall } from '../../lib/slack-account.ts';
import { CARRIED_DRAFT, DRAFT_ACTION, FIND_COMPANY, NO_ACCOUNT_LIMITS, PRESSED_DRAFT, UNMENTIONED, WITHOUT_ACCOUNT, heardAuth, overheard, pressDraft } from '../../lib/slack-ambient.ts';
import { botCall, mockPort, slackApiBase } from '../../lib/slack-api.ts';
import { startFollower } from '../../lib/slack-follow-start.ts';
import { EDIT_VIEW, EDIT_VIEWS, FIELD, connectAsk, editSubmitted, isOutreachAction, outreachClick, showConnection, turnActor, type ViewAnswer } from '../../lib/slack-outreach.ts';
import { progress } from '../../lib/slack-progress.ts';
import { ACTION, accountUrl } from '../../lib/slack-report.ts';
import { startReviewer } from '../../lib/slack-review-start.ts';
import { ownViewSubmission } from '../../lib/slack-view.ts';
import research from './research.ts';

// What the request that carries a click can do that the click's own context cannot: hand a message to
// another channel. Eve gives it to the route handler, so the handler runs inside this store and the
// hooks below read it (see the wrapped routes at the end of the file).
const handoffs = new AsyncLocalStorage<Pick<RouteHandlerArgs<SlackChannelState>, 'to'>>();

const said = (error: unknown) => String((error as Error)?.message ?? error).slice(0, 300);
// Whether the app answers in a conversation. Every way in asks this first: a mention, a direct message,
// an edit and a click. Where the answer is no, the app says nothing, since a reply there would itself be
// the app at work outside its bounds. The log says which conversation was left alone.
const answersIn = (channelId: string, what: string) => {
  if (channelAllowed(channelId)) return true;
  console.warn(`A Slack ${what} in ${channelId} was ignored: SLACK_ALLOWED_CHANNELS does not name that conversation.`);
  return false;
};
// Slack as the request's own signed client, in the one shape the card operations take.
const client = (ctx: { slack: Pick<SlackHandle, 'request'> }): SlackCall => (operation, body) => ctx.slack.request(operation, body);
// Said to one person, where only they see it. A note that cannot be delivered is logged and nothing more.
type Speaker = { thread: Pick<SlackThread, 'post' | 'postEphemeral'> };
const tell = async (ctx: Speaker, userId: string | undefined, text: string) => {
  try {
    await (userId ? ctx.thread.postEphemeral(userId, { text }) : ctx.thread.post({ text }));
  } catch (error) {
    console.error('Slack note not delivered: ' + said(error));
  }
};

// What the agent is told about a message in an account's thread. It is this file's own text and holds
// nothing a person wrote: the domain is one the thread's card was posted for.
const inThread = (domain: string) =>
  [
    `This Slack thread is about one account: the company at domain ${domain}. Its account page is ${accountUrl(domain)}, and a card in this thread already shows the saved record.`,
    `Call review_account for ${domain} before you say anything about the account, and answer from what it returns whenever it holds the answer.`,
    'When the rep asks for something the record does not hold and a public page could answer it, call public_search once. It is the only way you can look anything up on the web, and its answer says whether a search ran. Only when it answers with searched true may you say that you searched, checked or looked something up, and every public link you give must be a url from its results, copied as it reads there. When it answers with searched false, or when you did not call it, say nothing of a search and give no public link that is not in the saved record: a link or a fact from memory is not a lookup.',
    'Say which part of your answer is the saved record and which is a quick search, and never state a search result as a finding. If neither holds the answer, say that.',
    'When the rep asks about a competing tool, the agentic-tools market or how Devin differs, answer as your instructions describe under “Competing tools and the landscape”: which tools this account uses comes only from the saved record, and what a vendor offers comes from the cognition-competition skill and competitive_reference, which are Cognition’s dated research. Reading them is not a search and shows nothing about this account. Give the research’s date. A link that competitive_reference returned in this turn may be given, copied as it reads there, as the research’s own source and never as something you looked up.',
    'This message opens no research run, so the research and enrichment tools will refuse, and a search saves nothing to the account. If the rep asks for research or a refresh, tell them to press “Refresh” on the card.',
    `If the rep asks you to write an email, a reply, a follow-up, a LinkedIn note, message or comment, or drafts, wants one changed, or gives feedback on one, delegate to outreach for ${domain} as your instructions describe, preserving the person and version of a selected recommendation from review_account. An email outreach returns in this turn is handed to the rep as its review and not as text: call review_outreach for ${domain} with channel email, the key of the person it is to, and as draft the version id that outreach’s answer opens with. The rep then has that email in front of them, where only they see it, with the controls to edit it, save it to their Gmail drafts or send it, so they never have to ask again for something they can act on. Do that for an email they asked for and for a draft asked for with nothing said of LinkedIn, also when they asked for a change to one or gave feedback on one. Leave more out and the review is your whole answer. A LinkedIn note or a LinkedIn message the rep asked for is handed over the same way and not as text: call review_outreach for ${domain} with channel linkedin, kind note for a connection note or kind message for a message, the key of the person it is to, and the same version id as draft. The kind is the one the rep asked for. Never choose it from whether they are connected and never change it for them: the review is shown either way, where only they see it, with the controls to edit it or discard it, and it says so where that one cannot go. Set more only when you still owe them what the review does not show: a second review they asked for in the same message, such as a LinkedIn note beside an email, or a sentence outreach said they must be told. Never give the version id to anyone but that tool. When the tool answers that no review was shown and tells you to give the email or the LinkedIn text in your reply, do that. A LinkedIn comment asked for by itself has no such handoff: give it in your reply in this thread. Nothing is sent to anyone outside it: the rep reviews and sends.`,
    'Write and reword no outreach text yourself, however small the change: every version comes from outreach, which has Prose write it and returns what Prose wrote, as Prose wrote it. Nothing checks a draft against its sources, so never say that one passed or failed such a check. When the rep pasted or quoted an earlier message between them and the person, pass it to outreach whole and unchanged, saying who wrote it and that it is their correspondence. Pass along as well, in the rep’s words, what they said in this thread that bears on the message and is in no record, such as how they know the person or what was said when they met: outreach sees none of this thread. When outreach says there is no draft, say that and why, and show no draft text.',
    `If the rep asks for something to go out from their own account, or to see or review an email, a LinkedIn note or a LinkedIn message that is already saved, call review_outreach for ${domain}. It sends nothing: it shows that rep alone the exact saved copy, or for a connection with no note the person and no text, with the controls to send it, and only their own press there sends. That is a saved email to send, to send as a reply or to save to their Gmail drafts, and the saved LinkedIn copy as a connection note, which is kind “note”, or as a message, which is kind “message”, whichever the rep asked for. It is also connecting with someone on LinkedIn with no note, which is kind “connect”: it carries no words, so it needs no saved copy and nothing of it goes to outreach. Call it at once, and never answer with steps for the rep to do by hand or say it cannot be done. And it is the saved LinkedIn copy as a comment under that person’s post, which is kind “comment” with the link the rep gave. Wherever words go out, they are the latest version outreach saved, which is what Prose wrote or the rep’s own edit of it: when review_outreach answers that the draft is not ready, say that and why, show no draft text, and put no older version and no words of your own in its place. Say who by the key of the person the rep means, also when they wrote “him”, “her” or “them” of someone this thread has been discussing. When the review is shown it is the whole answer and your turn ends: write nothing before the call and nothing in the thread about a review, since the review itself says how it stands, also once the rep has pressed. When it is not shown, say why in one sentence. The review of an email, a LinkedIn note or a LinkedIn message has an Edit draft control, with which the rep changes the words themselves: their text is saved as a new version exactly as they wrote it, once it passes the server’s checks, and nobody rewords it. Point a rep who asks how to change the wording themselves to that control. Its Discard control closes the review and sends nothing.`,
    'If the rep asks whether they are connected with someone on LinkedIn, whether an invitation or a message was answered, or what was last said there, call check_relationship. If they ask to connect or check their own Gmail or LinkedIn account, call connect_account. Never say that anything was sent, and never write an address or a sign-in link yourself. The words of a message are not yours to write either: they come from outreach.',
    'If the rep asks you to look something up on their own LinkedIn, call network_read. It reads only in that rep’s direct message with you and its result says so anywhere else: then tell them to ask you there, and never answer from memory. If they ask to connect or check LinkedIn lookups, call network_connect.',
    'Another company needs its own thread: the rep mentions you with its name or its domain in the channel.',
    'Answer in a few short sentences of plain text, with no headings and no tables.',
  ].join(' ');

// What the agent is told about a mention or a direct message that names no company domain, in a thread
// with no account. A rep who asks about a competing tool or the tools market has no domain to give, so
// the question goes to the agent, which answers it from Cognition's competitive reference. A rep who
// names a company and does not know its domain is not asked for it: the agent finds which company they
// mean and opens its card once they pick, by the text a message without a mention carries too
// (FIND_COMPANY and NO_ACCOUNT_LIMITS in lib/slack-ambient.ts), so the two ways in cannot disagree. The
// pick itself is a later message in the thread and comes back through here or through `reply` below.
// The text is authored and holds nothing a person wrote.
const WITHOUT_DOMAIN = [
  'This Slack message is put to you, as a mention or a direct message, in a thread that has no account, and it names no company domain.',
  'If it asks about a competing tool, a rival, the agentic-tools market, how Devin differs from a tool, or what to say to an objection, answer it as your instructions describe under “Competing tools and the landscape”. Load the cognition-competition skill, and call competitive_reference for the detail, the source or the date behind a line, or for a tool the skill does not name. That is Cognition’s dated research. Reading it is not a search, so never say that you searched, checked or looked anything up. Give the research’s date, and say nothing about which tools any company uses, since no account is open here. A link that competitive_reference returned in this turn may be given, copied as it reads there, as the research’s own source.',
  'If it asks you to look something up on the rep’s own LinkedIn, such as a search for people or their latest messages, call network_read as its description says. It reads only in that rep’s direct message with you and its result says so anywhere else: then tell them to ask you there. If it asks to connect, reconnect or check LinkedIn lookups, call network_connect.',
  FIND_COMPANY,
  CARRIED_DRAFT,
  'For anything else, say in one sentence that you open a company’s account when you are given its name or its domain, and that you answer questions about competing tools.',
  NO_ACCOUNT_LIMITS,
  'Answer in a few short sentences of plain text, with no headings and no tables. The numbered companies you offer are the one list you give.',
].join(' ');

// Starts the durable follower for a card. If it cannot start, the card stays as it is, and the person
// who asked is told where the account can be watched instead.
async function follow(ctx: Speaker, key: string, follower: string, domain: string, userId?: string) {
  try {
    await startFollower(key, follower);
  } catch (error) {
    console.error(`The Slack card for ${domain} is not being followed: ${said(error)}`);
    await tell(ctx, userId, `This card will not update by itself. The account page shows the research as it arrives: ${accountUrl(domain)}`);
  }
}

// The rep pressed the button that asks for outreach drafts with the research. That press is the whole ask:
// who pressed and where is kept under the run it started, and a durable step puts the review of the draft
// in front of that rep, in this thread and for them alone, once the run has closed (lib/slack-review.ts).
// Nobody is asked whether to draft or whether to review. Nothing is sent by any of it: the review is
// where the rep approves, with their own press.
//
// Where no draft will follow, or the review cannot be shown by itself, the rep is told so in one private
// line, since the button they pressed said otherwise.
async function reviewLater(ctx: Speaker, place: { channelId: string; threadTs: string; teamId?: string }, domain: string, confirmed: Extract<Confirmed, { ok: true }>, userId: string) {
  if (!confirmed.drafts)
    return tell(ctx, userId, confirmed.started ? `Research for \`${domain}\` runs without a model on this server, so no draft follows it.` : `Research for \`${domain}\` was already running, so no draft follows it. When it has finished, ask me here for one.`);
  try {
    if (!place.teamId) throw new Error('The click named no workspace, so the review has nobody to be made for.');
    // Where the rep's own words asked for one thing only, an email or something on LinkedIn, the review is
    // of that. Where they said which it is on LinkedIn, a note or a message, it is that one and never the
    // other.
    await recordIntent(domain, { id: confirmed.drafts.runId, origin: 'slack', rep: { teamId: place.teamId, userId }, place: { channelId: place.channelId, threadTs: place.threadTs }, channel: channelAsked(confirmed.drafts.asked), kind: kindAsked(confirmed.drafts.asked) });
    await startReviewer(domain, confirmed.drafts.runId);
  } catch (error) {
    console.error(`The review after research for ${domain} will not be shown by itself: ${said(error)}`);
    await tell(ctx, userId, 'The review of the draft will not appear by itself. When the research has finished, ask me here to send it.');
  }
}

// A message in a thread that has no account yet, and that names no domain. If its words say something
// about drafts, “research Acme and draft outreach”, “draft an email to someone at Acme” or “research
// only”, that is kept for the rep who wrote it, in that thread, while their company is being found
// (keepAsk in lib/slack-account.ts). The card reads it when it is opened, so a reply that is a domain and
// nothing else still carries the ask, with the rep's own words for who the draft is to, and it is nobody
// else's and no other thread's. Keeping it starts nothing and says nothing.
const heardAsk = (message: SlackMessage) =>
  keepAsk({ channelId: message.channelId, threadTs: message.threadTs || message.ts }, message.author?.userId, message.text).catch((error) => void console.error('What a rep said about drafts could not be kept: ' + said(error)));

// A mention or a direct message. It names an account for a thread that has none, or it is a question in
// a thread that has one, or it names no domain and is a question put to the agent with no account.
async function inbound(ctx: SlackInboundMessageContext, message: SlackMessage): Promise<SlackMentionResult> {
  if (!answersIn(message.channelId, ctx.edit ? 'message edit' : 'message')) return null;
  const auth = defaultSlackAuth(message, ctx);
  const userId = message.author?.userId;
  // A message that asks for a connection and for nothing else. The rep is shown how their own Gmail or
  // LinkedIn stands, with a sign-in link where one is needed, and nobody else sees it. No model runs.
  const wanted = ctx.edit ? null : connectAsk(message.text);
  const actor = wanted ? turnActor(auth) : null;
  if (wanted && actor) {
    const threadTs = message.threadTs && message.threadTs !== message.ts ? message.threadTs : undefined;
    await showConnection(client(ctx), { channelId: message.channelId, threadTs, userId: actor.userId }, actor, wanted.service, wanted.again).catch((error) => console.error('The connection could not be shown: ' + said(error)));
    return null;
  }
  // The same for LinkedIn lookups: “connect LinkedIn lookups”, and nothing else in the message. The rep
  // is shown how their own sign-in to the lookup server stands, or a link to sign in, and nobody else sees
  // it (lib/linkedin-mcp.ts). No model runs.
  const lookups = ctx.edit ? null : lookupAsk(message.text);
  const reader = lookups ? turnActor(auth) : null;
  if (lookups && reader) {
    const threadTs = message.threadTs && message.threadTs !== message.ts ? message.threadTs : undefined;
    await showLookups(client(ctx), { channelId: message.channelId, threadTs, userId: reader.userId }, reader, lookups.again).catch((error) => console.error('The LinkedIn lookups could not be shown: ' + said(error)));
    return null;
  }
  const account = await threadAccount(message.channelId, message.threadTs);
  if (account) {
    // The message that opened the card, delivered again or edited, is not a question about the account.
    if (account.mentionTs === message.ts) return null;
    // The scripted pass has no model, so there is nothing to answer a question with.
    if (modelChoice().mode === 'scripted') {
      if (!ctx.edit) await tell(ctx, userId, `This server runs research without a model, so it cannot answer questions in a thread. The account page has what was found: ${accountUrl(account.domain)}`);
      return null;
    }
    return { auth, guidance: inThread(account.domain), title: 'Account thread · ' + account.domain };
  }
  // An edit reaches a thread that already has a session. It never posts a second card.
  if (ctx.edit) return null;
  const domains = domainsIn(message.text);
  // No domain at all: a question put to the agent, a company named without its domain, or the rep's
  // answer to which company they meant. It reaches the agent with the guidance above, in the
  // conversations this server answers in and nowhere else (the check at the top of this hook). The turn
  // carries the message's own ts, as a message without a mention does, so a card the agent opens for it
  // is on record under this message and its second delivery is dropped above. The scripted pass has no
  // model to answer with, so there the rep is told how an account is opened, as before.
  //
  // What it says about drafts is kept first, since the answer that settles the company rarely repeats it.
  if (!domains.length && modelChoice().mode !== 'scripted') await heardAsk(message);
  if (!domains.length && modelChoice().mode !== 'scripted') return { auth: auth && heardAuth(auth, message.ts), guidance: WITHOUT_DOMAIN, title: 'Question · ' + message.channelId };
  if (domains.length !== 1) {
    await tell(ctx, userId, domains.length ? `One account to a thread. Mention me with one of: ${domains.slice(0, 5).map((domain) => '`' + domain + '`').join(', ')}.` : 'Mention me with a company domain to open its account, such as `vercel.com`.');
    return null;
  }
  const [domain] = domains;
  try {
    // Whether the rep asked for outreach drafts with it is read from the words, since no model reads this
    // message: these words first, and when they say nothing of drafts, what this rep said earlier in
    // this thread while the company was being found. It decides which buttons the card offers and starts
    // nothing (askIn and openAccount in lib/slack-account.ts). Where these words ask for research and
    // drafts together they are kept with the card, to go with the drafting as the rep's direction.
    //
    // The words can also ask for a draft and say nothing of research: “draft a message to someone at
    // acme.com”. Of a company nobody has researched that is answered by the card too, in one message: it
    // says the research comes first and offers research and that draft as one button, and their words go
    // with it the same way. Of an account that has research the card is the one it always was.
    const asks = askIn(message.text);
    const opened = await openAccount(client(ctx), { channelId: message.channelId, threadTs: message.threadTs, teamId: message.teamId, mentionTs: message.ts, userId, said: asks, ...(asks === 'drafts' || asks === 'draft' ? { words: directionOf(message.text) } : {}) }, domain);
    if (opened.posted && opened.follow) await follow(ctx, opened.thread.key, opened.follow, domain, userId);
  } catch (error) {
    console.error(said(error));
    await tell(ctx, userId, `The account card for \`${domain}\` could not be posted here. Its page: ${accountUrl(domain)}`);
  }
  // The card is the answer. No model turn runs for a message that names an account.
  return null;
}

// A message that mentions nobody, in the channel itself or in a thread. Most are people talking to each
// other, so what is not heard is dropped in silence, also outside the configured conversations: a line
// in the log for each would be a line for everything anyone writes.
//
// What is heard goes to the agent as a quiet turn, and the agent decides who it is for before it does
// anything (lib/slack-ambient.ts). Nothing is decided here by reading the message, and nothing here
// posts a card or says a word: a message the agent leaves alone leaves nothing in the thread. One thing
// is kept: what its words say about drafts, for its writer in its thread, in case a card is opened for
// them there (heardAsk above). That shows nothing and starts nothing.
async function reply(ctx: SlackInboundMessageContext, message: SlackMessage): Promise<SlackMentionResult> {
  if (!channelAllowed(message.channelId)) return null;
  // An edit never repeats a turn or opens a card. A message that mentions the app is delivered as a
  // mention too, and that delivery is the one answered.
  if (ctx.edit || ctx.isBotMentioned()) return null;
  // Without a model nothing can judge who a message is for, so this server hears none of them.
  if (modelChoice().mode === 'scripted') return null;
  const heard = await overheard({ channelId: message.channelId, threadTs: message.threadTs, ts: message.ts, text: message.text, byPerson: Boolean(message.author && !message.author.isBot) });
  const auth = heard.hear ? defaultSlackAuth(message, ctx) : null;
  if (!heard.hear || !auth) return null;
  const account = heard.thread;
  if (!account) await heardAsk(message);
  return {
    auth: heardAuth(auth, message.ts),
    status: 'deferred' as const,
    title: account ? 'Account thread · ' + account.domain : 'Unmentioned message · ' + message.channelId,
    guidance: UNMENTIONED + ' ' + (account ? inThread(account.domain) : WITHOUT_ACCOUNT),
  };
}

const slack = slackChannel({
  // The transport override is only used by the loopback integration test.
  ...(mockPort() ? { api: { apiBaseUrl: slackApiBase() } } : {}),
  // Eve sets the thread status for a mention or a direct message while the hook decides.
  // Outside the configured conversations the status is skipped too. What a turn shows of its work, in
  // the status and on Eve's task card, is authored text and never a task's brief, ids or result
  // (lib/slack-progress.ts).
  renderers: [{ received: (message, _channel, next) => (channelAllowed(message.channelId) ? next() : undefined) }, progress],
  // The thread's replies since the agent last answered go with each turn, as in the Adapt GTM agent. A
  // message that mentions a colleague gets no turn, so without this the agent would read the answer to
  // it with nothing before it, and could take talk between people for a reply to itself.
  threadContext: { since: 'last-agent-reply' },
  onAppMention: inbound,
  onDirectMessage: inbound,
  // Every other message a person writes. Eve never hands this hook a message that mentions the app.
  onMessage: reply,
  async onInteraction(action, ctx) {
    // A press on a rep's private outreach review. It is the only thing that sends, and it is held to the
    // same conversations, then to the rep the review was made for (lib/slack-outreach.ts).
    if (isOutreachAction(action.actionId)) {
      if (!answersIn(ctx.slack.channelId, 'click')) return;
      const click = { actionId: action.actionId, value: action.value, userId: action.user.id, teamId: ctx.slack.teamId, channelId: ctx.slack.channelId, threadTs: ctx.slack.threadTs || undefined, messageTs: action.messageTs, triggerId: action.triggerId, responseUrl: action.responseUrl };
      return void (await outreachClick(client(ctx), click).catch((error) => console.error('An outreach press failed: ' + said(error))));
    }
    // A press on “Write the draft”, under a card whose account had no research to draft from when a rep
    // asked for a draft (lib/slack-ambient.ts). The request is taken once, and the turn that writes it
    // starts here, from this signed click: Eve runs it as the rep who pressed, in this thread's own
    // session, and it carries the guidance every message in an account's thread carries. So it is the
    // turn that rep's own “draft it” would have started, and whatever follows a draft there follows this
    // one. It sends nothing: a review's controls are the only thing that does.
    if (action.actionId === DRAFT_ACTION) {
      if (!answersIn(ctx.slack.channelId, 'click')) return;
      const asked = normalizeDomain(action.value);
      if (!asked.ok || asked.domain !== action.value || !action.messageTs || !ctx.slack.threadTs) return;
      const pressed = await pressDraft(client(ctx), { channelId: ctx.slack.channelId, threadTs: ctx.slack.threadTs, messageTs: action.messageTs, userId: action.user.id }, asked.domain);
      // Nothing to draft from yet, or a thread that no longer holds the account: said to that rep alone.
      const why = pressed.kind === 'not_ready' || pressed.kind === 'stale' ? pressed.why : undefined;
      if (why) return void (await tell(ctx, action.user.id, why));
      // Taken before, answered by a draft written since, or not this thread's request: nothing to start.
      if (pressed.kind !== 'resume') return;
      try {
        await ctx.send(PRESSED_DRAFT(pressed.domain) + ' ' + inThread(pressed.domain), { idempotencyKey: 'carried-draft:' + pressed.asked, title: 'Account thread · ' + pressed.domain });
      } catch (error) {
        console.error(`The draft asked for ${pressed.domain} could not be started from a press: ${said(error)}`);
        await tell(ctx, action.user.id, 'The draft could not be started from this press. Ask me for it in this thread.');
      }
      return;
    }
    // "Open account" is a link. Slack still reports the click, and there is nothing to do with it.
    // Research is started by two buttons: the one for research alone, and the one that asks for outreach
    // drafts with it. Both are the same click on the same card, held to everything below alike.
    if (action.actionId !== ACTION.research && action.actionId !== ACTION.draft && action.actionId !== ACTION.dismiss) return;
    if (!answersIn(ctx.slack.channelId, 'click')) return;
    const named = normalizeDomain(action.value);
    if (!named.ok || named.domain !== action.value || !action.messageTs) return;
    const domain = named.domain;
    const place = { channelId: ctx.slack.channelId, threadTs: ctx.slack.threadTs || action.messageTs, teamId: ctx.slack.teamId, messageTs: action.messageTs, userId: action.user.id };
    if (action.actionId === ACTION.dismiss) return void (await dismissOffer(client(ctx), place, domain));

    // Slack's own id for the click, as Eve reads it from the signed payload. It is the same on every
    // delivery of one click and new for the next, so it is what tells a click delivered again from a
    // rep pressing Refresh. A click without one could start a second paid run, so it starts none.
    const clickId = action.triggerId;
    if (!clickId) {
      console.error(`A click on Research for ${domain} arrived without Slack's trigger id, so it could not be told from a repeat and was not acted on.`);
      await tell(ctx, action.user.id, `Research could not be started from this click. Start it from the account page: ${accountUrl(domain)}`);
      return;
    }
    const handoff = handoffs.getStore();
    if (!handoff) {
      console.error(`Research for ${domain} was confirmed in Slack outside a request, so it could not be handed to the account session.`);
      await tell(ctx, action.user.id, `Research could not be started from Slack on this server. Start it from the account page: ${accountUrl(domain)}`);
      return;
    }
    // Two identities, one for each thing that must happen once. The click's id lets the card take a click
    // once, so a click delivered again admits no second run. The run's id is the message's identity, as
    // on the research route, so one admitted run is one message to the account session.
    // Which of the two buttons it was is Slack's own word for the click, never anything a message said.
    const withDrafts = action.actionId === ACTION.draft;
    const confirmed = await confirmResearch(client(ctx), { ...place, action: clickId }, domain, (message, run) => handoff.to(research, { domain, runId: run.id }).send(message, { auth: null, idempotencyKey: researchKey(run) }), { outreach: withDrafts });
    if (confirmed.ok) {
      await follow(ctx, confirmed.thread.key, confirmed.follow, domain, action.user.id);
      if (withDrafts) await reviewLater(ctx, place, domain, confirmed, action.user.id);
      return;
    }
    // A repeat is answered by what the first delivery did. A refusal is on the card. Only a click on a
    // message that is no longer the thread's card leaves the rep with nothing to read, so they are told.
    if (confirmed.reason === 'stale') await tell(ctx, action.user.id, `Nothing was started. That card is no longer the one this thread keeps for \`${domain}\`. Use the thread’s current card, or mention me with the domain in the channel to open a new one.`);
  },
});

// ---------------------------------------------------------------- The editor's submissions
// What a rep submits in the email editor arrives at this route as a `view_submission`. The installed Eve
// answers 200 to any such submission that is not its own question modal and hands it to no hook, which
// would close the editor and drop what was typed. So the route reads the request first:
//
//   Only a signed submission of the editor's own two views is taken here (lib/slack-view.ts). The
//     signature is Slack's, over the body as it arrived, checked with the secret this channel verifies
//     with. Anything else goes to Eve's handler untouched: a click, a mention, Eve's own modal, and a
//     request whose signature does not verify, which Eve refuses.
//   A modal's payload names no conversation. Whose submission it is and where its review was shown are
//     read from the review's own record, and held there to the conversations this server answers in
//     (editSubmitted in lib/slack-outreach.ts).
//   Slack waits about three seconds for the answer, and the answer is the outcome: the reason under a
//     field, the editor turned into “Checking your changes”, or the editor closed. So the answer is
//     decided from one read and one write of the record. The checks against the account and the save
//     run after it.
//   A text that was taken starts no turn and reaches no model. The rep's words are saved as they wrote
//     them (saveRevision in lib/outreach.ts), so nothing here hands a message to another channel.
async function editorSubmission(incoming: Request, args: RouteHandlerArgs<SlackChannelState>): Promise<Response | null> {
  const submission = await ownViewSubmission(incoming, EDIT_VIEWS).catch(() => null);
  if (!submission) return null;
  let answer: ViewAnswer;
  try {
    answer = await editSubmitted(botCall(), submission);
  } catch (error) {
    console.error('An editor submission failed: ' + said(error));
    // The editor stays open on what was typed, where it has a field to say so under.
    answer = { response: submission.callbackId === EDIT_VIEW.edit ? { response_action: 'errors', errors: { [FIELD.body]: 'That could not be taken just now. Nothing was changed. Press Review changes again.' } } : null };
  }
  if (answer.after) args.waitUntil(Promise.resolve().then(answer.after).catch((error) => console.error('An edit was not seen through: ' + said(error))));
  return answer.response ? Response.json(answer.response, { headers: { 'cache-control': 'no-store' } }) : new Response(null, { status: 200 });
}

// Every Slack request runs inside the store above, so a hook reached from it can hand off to the
// research channel. The editor's submissions are taken first, and everything else is Eve's. The copy
// keeps the channel's adapter, events and app manifest.
const channel: typeof slack = {
  ...slack,
  routes: slack.routes.map((route) =>
    route.transport === 'websocket' ? route : { ...route, handler: (incoming: Request, args: RouteHandlerArgs<SlackChannelState>) => handoffs.run({ to: args.to }, async () => (await editorSubmission(incoming, args)) ?? route.handler(incoming, args)) },
  ),
};

export default channel;
