// What the send review on an account page says, in words. Plain values and no imports, so the page's
// client component and the server route read the same ones and neither loads the other's code.
//
// The review itself is made by the agent from the saved records (apps/agent/lib/web-review.ts). This side
// only words what it is handed: who it goes to, who it goes from, what a button is called and how a press
// ended. It never composes anything that is sent.

// The browser's link to a rep. `REP_COOKIE` holds the session the agent gave this browser, and no script
// can read it. `REP_MARK` holds no secret: it only tells the page's own script that there is a session
// worth asking about, so a visitor who never linked a browser costs no request.
export const REP_COOKIE = 'gtm_rep';
export const REP_MARK = 'gtm_rep_linked';
// As long as the agent keeps a session (SESSION_TTL_MS in apps/agent/lib/rep-session.ts).
export const REP_MAX_AGE = 7 * 24 * 60 * 60;
export const SESSION_SHAPE = /^[A-Za-z0-9_-]{43}$/;
// What a rep is told when a browser is no rep's. The same words wherever it comes up.
export const LINK_FIRST = 'This browser is not linked to you yet. In Slack, send the app “connect web” and open the link it shows you. Research alone needs no link.';

export type Act = 'send' | 'save' | 'invite' | 'message' | 'comment' | 'fresh' | 'discard';
// An offer as the agent shows it to the rep it was made for (OfferView in apps/agent/lib/web-review.ts).
export type OfferView = {
  id: string;
  channel: 'email' | 'linkedin';
  // On LinkedIn, what the review is of. A note goes as an invitation and a message as a message, and the
  // agent never makes one the other, so the page words each as what it is.
  kind?: 'note' | 'message' | 'connect' | 'comment';
  // The saved version the review is of. A press is held to it: where the rep has since edited the email
  // in Slack, the agent refuses the press and the page asks for the review again.
  draft?: string;
  state: 'offered' | 'working' | 'sent' | 'saved' | 'unconfirmed' | 'closed';
  act?: Exclude<Act, 'fresh' | 'discard'>;
  to: { name: string; title?: string; address: string };
  from: string;
  subject?: string;
  text: string;
  reply?: { subject: string; at?: string };
  signed?: true;
  sandbox?: true;
  relation?: string;
  acts: Act[];
};

const email = (offer: OfferView) => offer.channel === 'email';
// What the review is of, as its heading.
export function reviewHeading(offer: OfferView): string {
  if (email(offer)) return `${offer.reply ? 'Reply' : 'Email'} to ${offer.to.name}`;
  if (offer.kind === 'connect') return `Connection request to ${offer.to.name}`;
  return `LinkedIn ${offer.kind === 'message' ? 'message' : 'note'} to ${offer.to.name}`;
}
// Why a LinkedIn note or message cannot go as what it is, where the agent offers no press that sends it:
// how the rep's account stands to the person. Null wherever it can go, and for everything else.
export function reviewStopped(offer: OfferView): string | null {
  if (email(offer) || offer.state !== 'offered' || offer.acts.some((act) => act === 'invite' || act === 'message')) return null;
  if (offer.kind === 'message') return offer.relation === 'pending' ? 'Your invitation to them is waiting for their answer, so a message cannot go yet.' : offer.relation === 'not_connected' ? 'You are not connected with them yet, so a message cannot go.' : null;
  if ((offer.kind ?? 'note') !== 'note') return null;
  return offer.relation === 'pending' ? 'Your invitation to them is waiting for their answer, so another cannot go.' : offer.relation === 'connected' ? 'You are already connected with them, so an invitation cannot go.' : null;
}
// Who it goes from: the rep's own mailbox, or the name on their own LinkedIn account.
export const reviewSender = (offer: OfferView) => (email(offer) ? offer.from + (offer.signed ? ', with your Gmail signature' : '') : `${offer.from} on LinkedIn${offer.kind === 'connect' ? ', with no note' : ''}`);
// What each press is called. The one that sends leads.
export function actLabel(act: Act, offer: OfferView): string {
  if (act === 'send') return offer.reply ? 'Send reply' : 'Send email';
  if (act === 'save') return 'Save as Gmail draft';
  if (act === 'fresh') return 'New email instead';
  if (act === 'invite') return 'Send invite';
  if (act === 'message') return 'Send message';
  if (act === 'comment') return 'Post comment';
  return 'Discard';
}
// The press that leads, when the review has one that sends.
export const leadAct = (offer: OfferView): Act | undefined => offer.acts.find((act) => act === 'send' || act === 'invite' || act === 'message' || act === 'comment') ?? offer.acts.find((act) => act === 'save');
// How a review that has been acted on stands, as it is known. Null while it can still be pressed.
export function reviewOutcome(offer: OfferView): string | null {
  const via = email(offer) ? 'Gmail' : 'LinkedIn';
  const what = offer.act === 'save' ? 'draft' : offer.act === 'invite' ? 'invite' : offer.act === 'message' ? 'message' : offer.act === 'comment' ? 'comment' : offer.reply ? 'reply' : 'email';
  switch (offer.state) {
    case 'offered':
      return null;
    case 'working':
      return offer.act === 'save' ? 'Saving the draft…' : `Sending the ${what} to ${offer.to.name}…`;
    case 'saved':
      return `Saved to your Gmail drafts in ${offer.from}. Nothing was sent.`;
    case 'sent':
      return `${what.charAt(0).toUpperCase() + what.slice(1)} sent to ${offer.to.name}, from ${offer.from}${email(offer) ? '' : ' on LinkedIn'}.`;
    case 'unconfirmed':
      return offer.act === 'save'
        ? `${via} did not confirm the draft. Check your drafts in Gmail. It is not saved again from here.`
        : `${via} did not confirm the ${what} to ${offer.to.name}. Check ${email(offer) ? 'Sent in Gmail' : 'LinkedIn'} before you write to them again. It is not sent again from here.`;
    case 'closed':
      return 'This review is closed. Nothing more is sent from it.';
  }
}
