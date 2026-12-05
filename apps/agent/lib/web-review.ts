// The review of a saved draft on the account pages, and the press that sends it from there.
//
// It is the Slack review by another door (lib/slack-outreach.ts), and it is held to the same rules by the
// same code. A review is an offer, made by prepareOffer from the saved records: the latest copy that Prose
// wrote and the outreach agent's review approved, or the rep's own edit of one, the recipient the account
// record holds, and the sender read from the
// rep's own Gmail or pinned LinkedIn account. A press is actOnOffer: the rep the offer was made for, the
// place it was shown in, the records as they stand at that moment, one write at most, and the ledger that
// keeps the same words from reaching the same address twice whoever asks and from wherever
// (lib/outreach-delivery.ts). Nothing of that is repeated here.
//
// What differs is how the rep is known. In Slack a click arrives signed. Here the browser's session names
// the rep (lib/rep-session.ts): a session that rep opened themselves, from a link only they were shown in
// Slack. So the rep is the same Slack workspace member either way, their Gmail sign-in and their LinkedIn
// pin are the ones they already have, and the deployment's shared password, which says nothing of who is
// at the page, approves nothing. The caller hands in the rep it read from the session. Nothing here takes
// a rep's id from a request.
//
// An offer made here is shown in the web app, which is no Slack conversation and is named `web`. An offer
// made in Slack cannot be pressed from here, and one made here cannot be pressed from Slack: actOnOffer
// holds a press to the place its offer was shown in.
//
// A press carries an id the page made for it, as a Slack click carries Slack's. A request sent twice
// carries the same one and writes once.
import { gmailSignIn, type AccountDeps, type Actor } from './outreach-accounts.ts';
import { actOnOffer, asRead, draftOfRun, editAsRead, prepareFirst, prepareOffer, readOffer, settingsOf, stopOf, whyNoReview, type Channel, type DeliveryDeps, type Offer, type Press } from './outreach-delivery.ts';
import { INTENT_TTL_MS, moveIntent, waitingFor } from './outreach-intent.ts';
import type { Rep } from './rep-session.ts';
import { readAccount } from './store.ts';

export const WEB_PLACE = { channelId: 'web' } as const;
export type WebDeps = DeliveryDeps & { signIn?: (actor: Actor) => ReturnType<typeof gmailSignIn>; accounts?: AccountDeps };
const signInFor = (deps: WebDeps, actor: Actor) => (deps.signIn ? deps.signIn(actor) : gmailSignIn(actor, deps.accounts ?? { env: deps.env }));
const isOpen = (status: string) => status === 'running' || status === 'queued';

// ---------------------------------------------------------------- How an ask stands
// Whether this rep asked for drafts with research of this account from the entry page, and whether the
// run has closed with its work done. `ready` is the page's cue to open the review without being asked.
// An ask whose run failed, was stopped or was replaced, or that grew old, is over, and the page shows
// nothing for it: the account page already says how the run ended.
export type ReviewStatus = { pending: boolean; ready: boolean };
export async function reviewStatus(domain: string, rep: Rep, nowMs = Date.now()): Promise<ReviewStatus> {
  const intent = await waitingFor(domain, rep, 'web');
  if (!intent) return { pending: false, ready: false };
  const run = (await readAccount(domain))?.run;
  if (run?.id === intent.id && nowMs - Date.parse(intent.at) <= INTENT_TTL_MS) {
    if (isOpen(run.status)) return { pending: true, ready: false };
    if (run.status === 'completed') return { pending: true, ready: true };
  }
  await moveIntent(domain, intent.id, ['waiting'], 'ended');
  return { pending: false, ready: false };
}

// ---------------------------------------------------------------- What the page is shown of an offer
// Exactly what would go, and from whom to whom: the recipient's name and address, the rep's own mailbox
// or the name on their LinkedIn account, the channel, the subject and the words. `acts` are the presses
// this offer can take as it stands, so the page offers no button the press would refuse. The provider's
// id for the rep's LinkedIn account, the conversation's ids and the clicks taken stay here.
//
// `draft` is the version the review is of. A review is bound to one version from the moment it is made, as
// in Slack, and a press on it is held to that version: where the rep has since edited the email or the
// LinkedIn text in Slack, which saves a new version, a press here is refused and the page asks for the
// review again, which is then of the edited text once it has been checked. The page has no editor of its own. The presses it offers
// are the ones Slack's review offers for the same offer, less Edit draft.
export type OfferView = {
  id: string;
  channel: Channel;
  kind?: Offer['kind'];
  draft?: string;
  state: Offer['state'];
  act?: Offer['act'];
  to: Offer['to'];
  from: string;
  subject?: string;
  text: string;
  reply?: { subject: string; at?: string };
  signed?: true;
  sandbox?: true;
  relation?: Offer['relation'];
  acts: Press['act'][];
};
function actsOf(offer: Offer, settings: { sendEmail: boolean }): Press['act'][] {
  if (offer.state !== 'offered') return [];
  // While the rep's own edit of these words, an email or a LinkedIn text, is being checked, or never came
  // through, no press writes the earlier text (actOnOffer), so none is offered.
  const edit = editAsRead(offer.edit);
  if (edit && (edit.state === 'checking' || (edit.state === 'problem' && edit.stuck))) return ['discard'];
  if (offer.channel === 'email') return [...(settings.sendEmail ? (['send'] as const) : []), 'save', ...(offer.thread ? (['fresh'] as const) : []), 'discard'];
  const kind = offer.kind ?? 'note';
  if (kind === 'comment') return ['comment', 'discard'];
  // A note goes as an invitation and a message as a message, and neither as the other (actOnOffer). Where
  // the rep's account stands to the person so that the one it is cannot go, only Discard is offered.
  if (stopOf(offer)) return ['discard'];
  return kind === 'message' ? ['message', 'discard'] : ['invite', 'discard'];
}
export function offerView(offer: Offer, settings: { sendEmail: boolean }): OfferView {
  return {
    id: offer.id,
    channel: offer.channel,
    ...(offer.kind ? { kind: offer.kind } : {}),
    ...(offer.draft ? { draft: offer.draft } : {}),
    state: offer.state,
    ...(offer.act ? { act: offer.act } : {}),
    to: offer.to,
    from: offer.from.name,
    ...(offer.subject ? { subject: offer.subject } : {}),
    text: offer.text,
    ...(offer.thread ? { reply: { subject: offer.thread.subject, ...(offer.thread.at ? { at: offer.thread.at } : {}) } } : {}),
    ...(offer.signed ? { signed: true as const } : {}),
    ...(offer.sandbox ? { sandbox: true as const } : {}),
    ...(offer.relation ? { relation: offer.relation } : {}),
    acts: actsOf(offer, settings),
  };
}

// ---------------------------------------------------------------- Making the review
// `why` is for the rep. `signIn` is their own Gmail sign-in link, there only when signing in is what is
// missing: it is made for this rep and handed to this rep's browser alone.
export type Reviewed = { ok: true; offer: OfferView } | { ok: false; channel?: Channel; reason: string; why: string; signIn?: string };
// With no person named it is the review the rep is owed after research they asked drafts with: the email
// where one can go, and otherwise the LinkedIn copy (prepareFirst), of the version that run's own turn
// saved, named by its id (draftOfRun), and of no other. Another request drafting for the account at the
// same moment changes nothing about which version that is, and where one has saved a newer version for
// the same person since, no review is opened of either and the rep is told. Showing it settles the ask,
// so the page opens a review once for it. With a person, or once nothing waits, it is a review the rep
// asked for by hand, of the latest saved copy, as in a Slack thread. It writes to no provider.
//
// The review a rep is owed is of one run's draft, so it is made only while that run is the account's and
// closed with its work done. The page asks how the ask stands before it asks for the review, and the run
// can fail, be stopped or be replaced between the two. Then there is no draft of that run to show, and an
// older one is never put in its place: no review is made, that one ask is settled as ended, and the rep
// is told. The latest saved draft can still be reviewed by hand, since nothing then waits.
export async function prepareWebReview(domain: string, rep: Rep, ask: { channel?: Channel; person?: string; fresh?: boolean } = {}, deps: WebDeps = {}, nowMs = Date.now()): Promise<Reviewed> {
  const intent = ask.person ? null : await waitingFor(domain, rep, 'web');
  let version: { person: string; draft: string } | undefined;
  if (intent) {
    const run = (await readAccount(domain))?.run;
    const mine = run?.id === intent.id && nowMs - Date.parse(intent.at) <= INTENT_TTL_MS ? run : undefined;
    if (mine && isOpen(mine.status)) return { ok: false, reason: 'running', why: 'Research is still running. The review opens when the draft is ready.' };
    if (!mine || mine.status !== 'completed') {
      await moveIntent(domain, intent.id, ['waiting'], 'ended');
      return { ok: false, reason: 'ended', why: mine ? `Research for ${domain} did not finish, so it wrote no draft to review.` : `Research for ${domain} has moved on since you asked, so there is no draft from your request to review.` };
    }
    const saved = await draftOfRun(domain, mine.id);
    if (!saved || !saved.latest) {
      await moveIntent(domain, intent.id, ['waiting'], 'none');
      return saved
        ? { ok: false, reason: 'newer', why: `A newer draft for ${saved.name} has been saved since your research wrote one, by another request, so neither is opened for you here. Use “Draft outreach” to review the one you want.` }
        : { ok: false, reason: 'no_draft', why: `Research for ${domain} finished without a draft to review.` };
    }
    version = { person: saved.person, draft: saved.id };
  }
  const base = { domain, ...(version ?? (ask.person ? { person: ask.person } : {})), ...(ask.fresh ? { fresh: true } : {}) };
  // The page names a channel and no more. Its LinkedIn review has no word of the rep's on whether a note
  // or a message is meant, so it is the one that can go as the two stand, settled when the review is made
  // (`either` on Ask), and the review then says which it is. Nothing here turns one into the other after.
  const prepared = ask.channel === 'linkedin' ? await prepareOffer({ ...base, channel: 'linkedin', kind: 'either' }, rep, WEB_PLACE, deps) : ask.channel ? await prepareOffer({ ...base, channel: ask.channel }, rep, WEB_PLACE, deps) : await prepareFirst(base, rep, WEB_PLACE, deps);
  if (intent) await moveIntent(domain, intent.id, ['waiting'], prepared.ok ? 'shown' : 'none', prepared.ok ? prepared.offer.id : undefined);
  if (prepared.ok) return { ok: true, offer: offerView(prepared.offer, settingsOf(deps)) };
  const link = prepared.channel === 'email' && prepared.reason === 'not_connected' ? await signInFor(deps, rep) : null;
  return { ok: false, channel: prepared.channel, reason: prepared.reason, why: whyNoReview(prepared), ...(link?.ok ? { signIn: link.url } : {}) };
}

// ---------------------------------------------------------------- The press
const ACTS: Press['act'][] = ['send', 'save', 'invite', 'message', 'comment', 'fresh', 'discard'];
const CLICK = /^[A-Za-z0-9-]{16,64}$/;
// Another rep is named in Slack's own markup where a refusal says who sent first. A page shows no markup.
const forPage = (why: string) => why.replace(/ by <@[A-Z0-9]+>/gi, ' by a colleague');
// How a press ended, as the page shows it. `offer` is the review as it now stands.
export type Pressed = { kind: 'done' | 'unconfirmed' | 'state' | 'changed' | 'again' | 'signin' | 'editing' | 'closed' | 'not_yours' | 'repeat' | 'invalid'; offer?: OfferView; why?: string; signIn?: string };
// One press on a web review, by the rep the session is. Everything that decides whether anything is
// written is actOnOffer's: this names the rep and the place, and turns the outcome into what the page
// shows. A press with no id of its own could not be told from its repeat, so it is not acted on.
export async function actOnWebReview(rep: Rep, press: { offer?: unknown; act?: unknown; click?: unknown }, deps: WebDeps = {}): Promise<Pressed> {
  const act = ACTS.find((known) => known === press.act);
  if (!act || typeof press.offer !== 'string' || typeof press.click !== 'string' || !CLICK.test(press.click)) return { kind: 'invalid', why: 'That press could not be read, so nothing was done. Reload the page and review it again.' };
  const settings = settingsOf(deps);
  const outcome = await actOnOffer(press.offer, { act, userId: rep.userId, teamId: rep.teamId, channelId: WEB_PLACE.channelId, click: press.click }, deps);
  switch (outcome.kind) {
    case 'done':
    case 'unconfirmed':
    case 'state':
    case 'changed':
      return { kind: outcome.kind, offer: offerView(outcome.offer, settings) };
    case 'again':
      return { kind: 'again', offer: offerView(outcome.offer, settings), why: forPage(outcome.why) };
    case 'editing':
      // The rep's own edit of this email is being checked, or never came through. Nothing was written.
      return { kind: 'editing', offer: offerView(outcome.offer, settings), why: 'Your edit of this email has not been checked yet, so the text shown here is not what would go. Nothing was written.' };
    case 'signin': {
      const link = await signInFor(deps, rep);
      return { kind: 'signin', offer: offerView(outcome.offer, settings), why: 'Your Gmail has to be connected first. Nothing was written. Sign in, then press again.', ...(link.ok ? { signIn: link.url } : {}) };
    }
    case 'closed':
      return { kind: 'closed', why: forPage(outcome.why) };
    case 'not_yours':
      return { kind: 'not_yours', why: 'That review is someone else’s, and only they can use it. Nothing was sent.' };
    case 'repeat': {
      // The same press, sent again: nothing more is done, and the page is shown how the review stands.
      const offer = await readOffer(press.offer);
      return { kind: 'repeat', ...(offer && offer.actor.userId === rep.userId && offer.actor.teamId === rep.teamId && offer.place.channelId === WEB_PLACE.channelId ? { offer: offerView(asRead(offer), settings) } : {}) };
    }
  }
}
