'use client';
// The send review on an account researched from a domain, and the page that makes a browser a rep's.
//
// A rep who asked for research and outreach drafts together is shown the review of the draft here when it
// is ready, without asking again: who it goes to, which of their own accounts it goes from, the channel
// and the exact copy. One press on it sends. The same review opens from “Draft outreach” for a rep who
// wants to send a draft they are reading.
//
// Nothing is decided in the browser. The route under the account asks the agent for the review and carries
// each press to it (lib/review.ts). The agent makes the review from its saved records, holds a press to
// the rep the browser's session is, and writes at most once. What is drawn here is what it answered.
import { useActionState, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { linkBrowser, unlinkBrowser, type LinkState } from '../app/actions.ts';
import { actLabel, leadAct, REP_MARK, reviewHeading, reviewOutcome, reviewSender, reviewStopped, SESSION_SHAPE, type Act, type OfferView } from '../lib/review-copy.ts';
import { Line } from './icons.tsx';

// Whether this browser holds a rep's session, as far as a script may know: the mark beside the session,
// never the session itself.
const MARK = new RegExp('(?:^|;\\s*)' + REP_MARK + '=1(?:;|$)');
export const repLinked = () => typeof document !== 'undefined' && MARK.test(document.cookie);
// Asked of the page by “Draft outreach”: open the review of the draft to this person.
export const REVIEW_EVENT = 'gtm:review';
export const askForReview = (person: string) => window.dispatchEvent(new CustomEvent(REVIEW_EVENT, { detail: { person } }));

const POLL_MS = 5000;
// An ask is waited on for an hour at most, as the agent waits on a run.
const MAX_POLLS = 720;
const JSON_POST = { 'content-type': 'application/json', accept: 'application/json' };
// The server's own sentence when it sent one. A bare code, or no answer at all, gets the words given.
const words = (body: any, fallback: string): string => (typeof body?.error === 'string' && /\s/.test(body.error) ? body.error : fallback);
const NO_ANSWER = 'No answer came back, so it is not known whether this went. Press again to check. It is not sent twice.';

type Channel = 'email' | 'linkedin';
// What the popup holds: the review, or why there is none. `person` is who it was asked for by hand.
type View = { offer?: OfferView; why?: string; signIn?: string; person?: string; channel?: Channel };

const Spinner = () => (
  <svg className="spinner" width={18} height={18} viewBox="0 0 14 14" aria-hidden="true">
    <circle cx="7" cy="7" r="5.2" />
    <path d="M7 1.8a5.2 5.2 0 0 1 5.2 5.2" />
  </svg>
);

// Mounted once on a researched account's page. It draws nothing until there is a review to show.
// `active` says research is running, from the record the page was rendered with: when it changes, the
// page looks again at how the rep's ask stands.
export function SendReview({ href, active }: { href: string; active: boolean }) {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  // The review a rep is owed opens once on a page. Closing it does not bring it back by itself.
  const opened = useRef(false);
  // The press that is on its way. Tried again after no answer, it carries the id it had, so the agent
  // reads it as the same press and writes once.
  const held = useRef<{ offer: string; act: Act; click: string } | null>(null);
  const alive = useRef(true);
  // Counts the times the popup was closed. An answer that arrives for a popup the rep has since closed is
  // dropped, so a review never opens over a page they have gone back to.
  const closes = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const prepare = useCallback(
    async (ask: { channel?: Channel; person?: string; fresh?: boolean }) => {
      const shown = closes.current;
      setBusy(true);
      setView((before) => ({ ...(before?.person === ask.person ? before : {}), person: ask.person, why: undefined, signIn: undefined }));
      let body: any = null;
      try {
        const response = await fetch(href, { method: 'POST', headers: JSON_POST, body: JSON.stringify({ step: 'prepare', ...ask }) });
        body = await response.json().catch(() => null);
      } catch {
        /* Reported below. */
      }
      if (!alive.current) return;
      setBusy(false);
      if (closes.current !== shown) return;
      held.current = null;
      if (body?.ok && body.offer) return setView({ offer: body.offer as OfferView, person: ask.person, channel: body.offer.channel });
      setView({ why: words(body, 'The review could not be made just now.'), signIn: typeof body?.signIn === 'string' ? body.signIn : undefined, person: ask.person, channel: body?.channel ?? ask.channel });
    },
    [href],
  );

  // How the rep's ask stands. While its run is at work this looks again every few seconds, and when the
  // drafts are ready it asks for the review and opens it. A browser that is no rep's asks nothing.
  useEffect(() => {
    if (opened.current || !repLinked()) return;
    let stopped = false;
    let timer = 0;
    let polls = 0;
    let misses = 0;
    const look = async () => {
      if (stopped) return;
      if (document.visibilityState !== 'visible') return void (timer = window.setTimeout(look, POLL_MS));
      let body: any = null;
      try {
        const response = await fetch(href, { cache: 'no-store', headers: { accept: 'application/json' } });
        body = response.ok ? await response.json().catch(() => null) : null;
      } catch {
        /* Offline, or the server is restarting. The next look asks again. */
      }
      if (stopped || opened.current) return;
      if (body?.pending && body.ready) {
        opened.current = true;
        return void prepare({});
      }
      // Nothing is waited on unless this rep asked: a page opened for any other reason looks once. A look
      // that got no answer is tried twice more and then left.
      if (body ? body.pending && ++polls < MAX_POLLS : ++misses < 3) timer = window.setTimeout(look, POLL_MS);
    };
    void look();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [href, active, prepare]);

  // “Review and send” in the draft popup.
  useEffect(() => {
    const hear = (event: Event) => {
      const person = (event as CustomEvent).detail?.person;
      void prepare(typeof person === 'string' && person ? { person } : {});
    };
    window.addEventListener(REVIEW_EVENT, hear);
    return () => window.removeEventListener(REVIEW_EVENT, hear);
  }, [prepare]);

  const press = async (act: Act) => {
    const offer = view?.offer;
    if (!offer || busy) return;
    const mine = held.current?.offer === offer.id && held.current.act === act ? held.current : { offer: offer.id, act, click: crypto.randomUUID() };
    held.current = mine;
    const shown = closes.current;
    setBusy(true);
    let body: any = null;
    try {
      const response = await fetch(href, { method: 'POST', headers: JSON_POST, body: JSON.stringify({ step: 'act', offer: mine.offer, act: mine.act, click: mine.click }) });
      body = await response.json().catch(() => null);
    } catch {
      /* Reported below. */
    }
    if (!alive.current) return;
    setBusy(false);
    if (closes.current !== shown) return;
    // No answer: the press is kept, so pressing again asks about the same one.
    if (!body?.ok) return setView((before) => ({ ...before, why: words(body, NO_ANSWER) }));
    const next = body.offer as OfferView | undefined;
    // A press still at work is asked about again under its own id. Any other answer ends it.
    if (next?.state !== 'working') held.current = null;
    // A discarded review has nothing left to show.
    if (act === 'discard' && body.kind === 'closed') return setView(null);
    setView((before) => ({ ...before, ...(next ? { offer: next } : body.kind === 'repeat' ? {} : { offer: undefined }), why: typeof body.why === 'string' ? body.why : undefined, signIn: typeof body.signIn === 'string' ? body.signIn : undefined }));
  };

  if (!view) return null;
  return (
    <ReviewDialog
      view={view}
      busy={busy}
      onClose={() => {
        closes.current++;
        held.current = null;
        setView(null);
      }}
      onChannel={(channel) => void prepare({ channel, person: view?.person })}
      onPress={(act) => void press(act)}
      onAgain={() => void prepare({ channel: view?.channel, person: view?.person })}
    />
  );
}

function ReviewDialog({ view, busy, onClose, onChannel, onPress, onAgain }: { view: View; busy: boolean; onClose: () => void; onChannel: (channel: Channel) => void; onPress: (act: Act) => void; onAgain: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const heading = useId();
  // A modal dialog, as the draft popup is. It takes focus itself and puts it on no button, so a key
  // pressed as it opens sends nothing.
  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const dialog = box.current;
    if (dialog?.open && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  });
  // The page's own shortcuts wait while the popup is open.
  useEffect(() => {
    const quiet = (event: KeyboardEvent) => event.stopPropagation();
    window.addEventListener('keydown', quiet, true);
    return () => window.removeEventListener('keydown', quiet, true);
  }, []);

  const close = () => box.current?.close();
  const { offer, why, signIn } = view;
  const outcome = offer ? reviewOutcome(offer) : null;
  const open = Boolean(offer && offer.state === 'offered');
  const channel = offer?.channel ?? view.channel;
  const lead = offer ? leadAct(offer) : undefined;
  const title = offer ? reviewHeading(offer) : 'Review and send';
  const status = busy ? 'Working' : outcome ? outcome : offer ? 'Review ready' : (why ?? '');

  let main: ReactNode;
  if (busy && !offer)
    main = (
      <div className="draft-wait">
        <Spinner />
      </div>
    );
  else if (offer && open)
    main = (
      <>
        <p>
          <span className="quiet">To</span> {offer.to.name}
          {' · '}
          {offer.channel === 'linkedin' ? (
            <a className="src" href={offer.to.address} target="_blank" rel="noreferrer">
              {offer.to.address.replace(/^https:\/\/(www\.)?/, '')}
            </a>
          ) : (
            offer.to.address
          )}
        </p>
        <p>
          <span className="quiet">From</span> {reviewSender(offer)}
        </p>
        {offer.reply && (
          <p>
            <span className="quiet">In</span> “{offer.reply.subject}”
          </p>
        )}
        {offer.sandbox && <p>Sandbox: this goes to the {offer.channel === 'email' ? 'address' : 'profile'} above, not to {offer.to.name}.</p>}
        {reviewStopped(offer) && <p>{reviewStopped(offer)}</p>}
        {why && (
          <p className="draft-reason" role="alert">
            {why}
          </p>
        )}
        {(offer.subject || offer.text) && (
          <div className="draft-letter">
            {offer.subject && (
              <p>
                <span className="quiet">Subject</span> {offer.subject}
              </p>
            )}
            {offer.text.split(/\n{2,}/).map((part, i) => (
              <p key={i}>{part}</p>
            ))}
          </div>
        )}
      </>
    );
  else
    main = (
      <div className="draft-wait" role={offer ? 'status' : 'alert'}>
        <p className="draft-reason">{[outcome, why].filter(Boolean).join(' ') || 'There is no review to show.'}</p>
      </div>
    );

  const onBackdrop = (event: React.MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close();
  };
  // The tabs change which channel the review is of. A review that has been acted on has no other.
  const tabs = !offer || open;
  return (
    <dialog ref={box} className="draft-dialog" tabIndex={-1} aria-labelledby={heading} onClose={onClose} onMouseDown={onBackdrop}>
      <div className="draft-box">
        <header className="draft-head">
          <div className="grow">
            <h2 id={heading}>{title}</h2>
          </div>
          <button type="button" className="close" aria-label="Close" title="Close (Esc)" onClick={close}>
            <Line name="close" />
          </button>
        </header>
        {tabs && (
          <div className="draft-bar">
            <div className="draft-tabs" role="group" aria-label="Channel">
              {(['email', 'linkedin'] as const).map((key) => (
                <button type="button" key={key} aria-pressed={channel === key} aria-disabled={busy || undefined} onClick={() => !busy && channel !== key && onChannel(key)}>
                  {key === 'email' ? 'Email' : 'LinkedIn'}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="draft-main">{main}</div>
        <footer className="draft-foot">
          {signIn && (
            <a className="btn lg" href={signIn} target="_blank" rel="noreferrer">
              Connect Gmail
            </a>
          )}
          {offer && open ? (
            offer.acts
              .filter((act) => act !== lead)
              .map((act) => (
                <button type="button" className="btn lg" aria-disabled={busy || undefined} onClick={() => onPress(act)} key={act}>
                  {actLabel(act, offer)}
                </button>
              ))
          ) : offer?.state === 'working' && offer.act ? (
            <button type="button" className="btn lg" aria-disabled={busy || undefined} onClick={() => onPress(offer.act as Act)}>
              Check again
            </button>
          ) : !offer && !busy ? (
            <button type="button" className="btn lg" onClick={onAgain}>
              Try again
            </button>
          ) : null}
          {offer && open && lead ? (
            <button type="button" className="btn primary lg" aria-disabled={busy || undefined} onClick={() => onPress(lead)}>
              {busy ? 'Working…' : actLabel(lead, offer)}
            </button>
          ) : (
            <button type="button" className="btn primary lg" onClick={close}>
              Close
            </button>
          )}
        </footer>
        <p className="sr" role="status">
          {status}
        </p>
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------- This browser, as a rep
// The page a rep's link from Slack opens. The code rides after the `#`, which the browser keeps to itself:
// it is read here, taken out of the address, and posted with the rep's own press. Opening the link does
// nothing by itself, so a preview that fetches the address uses nothing up, and a rep who was sent
// somebody else's link sees what pressing would do before they press.
const initial: LinkState = {};
export function LinkBrowser({ linked, unavailable }: { linked: boolean; unavailable?: string }) {
  const [code, setCode] = useState('');
  const [state, link, linking] = useActionState(linkBrowser, initial);
  const [undone, unlink, unlinking] = useActionState(unlinkBrowser, initial);
  useEffect(() => {
    const found = /^#code=(.+)$/.exec(window.location.hash)?.[1] ?? '';
    if (!found) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (SESSION_SHAPE.test(found)) setCode(found);
  }, []);

  if (unavailable) return <p className="entry-agent">{unavailable}</p>;
  if (state.linked)
    return (
      <>
        <p>This browser is linked to you. Reviews of your drafts open on an account’s page, and send from your own accounts.</p>
        <p>
          <Link className="btn primary" href="/">
            Research an account
          </Link>
        </p>
      </>
    );
  if (code)
    return (
      <form className="entry-form" action={link}>
        <p>Link this browser to you. It can then send from your Gmail and LinkedIn, each time after your review.</p>
        <input type="hidden" name="code" value={code} />
        <div className="entry-line">
          <button className="btn primary" disabled={linking}>
            {linking ? 'Linking…' : 'Link this browser'}
          </button>
        </div>
        <p className="form-error" role="alert">
          {state.error}
        </p>
      </form>
    );
  if (linked && !undone.unlinked)
    return (
      <form className="entry-form" action={unlink}>
        <p>This browser is linked to you.</p>
        <div className="entry-line">
          <button className="btn" disabled={unlinking}>
            {unlinking ? 'Unlinking…' : 'Unlink this browser'}
          </button>
        </div>
      </form>
    );
  return <p>To review and send from the account pages, send the app “connect web” in Slack and open the link it shows you.</p>;
}
