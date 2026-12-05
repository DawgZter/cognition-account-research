'use client';
// “Draft outreach” under the overview's recommendation: the button, and the popup it opens. The popup shows
// an email and a LinkedIn note to the recommended person and copies either one. Nothing is sent from this
// popup and it connects no mailbox: the rep pastes the text into their own client. In a browser that is a
// rep's it also offers “Review and send”, which hands over to the send review (components/review-client.tsx).
//
// The sample account's draft is built on the server from its fixture and handed in as `saved`. An account
// researched from a domain has `href` instead: the route that reads the draft the agent saved for it and
// asks the agent to write one (lib/outreach.ts). Nothing here imports an account's data.
//
// The block can hold up to five recommendations and shows one at a time. The pieces that do that are at
// the foot of this file: which one is showing, the pager in the block's header, and each one's frame.
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { deckPlace, deckStart, deckStep, draftAnswers, draftAsk, draftReadHref } from '../lib/outreach-deck.ts';
import { CopyButton, CopyValue } from './client.tsx';
import { Line } from './icons.tsx';
import { askForReview, repLinked } from './review-client.tsx';

// `to` is where each channel reaches the person, when the account holds it. `basedOn` names the signals the
// draft rests on, each with the address that opens it on the overview.
export type DraftCopy = { subject: string; body: string; linkedin: string; to?: { email?: string; linkedin?: string; linkedinHref?: string }; basedOn?: { title: string; href: string }[] };
type Channel = 'email' | 'linkedin';
// What the route answers. `writing` is a draft being written now, `last` is how the latest request ended
// when it saved none, and `fresh` is a person nobody has asked a draft for yet.
type View = { draft?: DraftCopy; writing?: boolean; fresh?: boolean; last?: { status: string; reason: string }; unavailable?: string };
type Problem = { at: 'read' | 'start'; text: string };
// `signal` is set on a draft asked for from one signal: its key, which the route reads and asks the agent
// by, and its title, which names the button. The draft is then that signal's and no other's
// (lib/outreach.ts). `as` is where the button sits: the block's own button, a quieter one beside a
// record's other actions, a small one at the end of a row, or an icon among a row's tools.
//
// `person` is who the draft is to, with their name, title and portrait. A signal the record ties to
// nobody on the account has none. The popup then asks the rep who it is to, from `choices`, the people
// the account holds, and says so when there is nobody to choose. It never picks for them.
type Choice = { key: string; name: string; title: string };
// `savedOnly` is the button on a person's own record. Its `href` is the route that reads the draft saved
// for that person in general, written for no recommendation and no signal (lib/outreach-person.ts). The
// popup then shows what is saved, to read and to copy, and asks for nothing: it has no first request, no
// “Redraft”, no “Write draft” and no “Review and send”.
type Props = { person?: string; name?: string; title?: string; portrait?: ReactNode; choices?: Choice[]; saved?: DraftCopy; href?: string; signal?: { key: string; title: string }; as?: 'button' | 'quiet' | 'row' | 'tool'; savedOnly?: boolean };

const POLL_MS = 2500;
// A read that fails while a draft is being written is tried this many times before it is reported.
const MISSES = 3;
// The server's own sentence when it sent one. A bare code, or no answer at all, gets the words given.
const words = (body: any, fallback: string): string => (typeof body?.error === 'string' && /\s/.test(body.error) ? body.error : fallback);

export function OutreachDraft(props: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const tool = props.as === 'tool';
  const row = props.as === 'row';
  // A page can hold many of these. They look the same, so each says who it drafts for, and one on a
  // signal says which signal it drafts from.
  const action = props.savedOnly ? 'Saved draft' : 'Draft outreach';
  const label = action + (props.name ? ' to ' + props.name : '') + (props.signal ? ' from “' + props.signal.title + '”' : '');
  const dialog = open && (
    <DraftDialog
      {...props}
      onClose={() => {
        setOpen(false);
        // A browser that does not focus a button on click has nothing to hand focus back to.
        const button = opener.current;
        button?.focus({ preventScroll: true });
        // A row's tools are hidden once focus has left the row, and a hidden button takes no focus. The
        // row's own link does, and the tools come back with it.
        if (button && document.activeElement !== button) button.closest('.rowlink')?.querySelector<HTMLElement>('a.stretch')?.focus({ preventScroll: true });
      }}
    />
  );
  return (
    <>
      {tool ? (
        <button ref={opener} type="button" className="tool" aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)}>
          <Line name="mail" />
          <span className="tip" aria-hidden="true">
            Draft outreach
          </span>
        </button>
      ) : row ? (
        // Always drawn at the end of its row, at every width, so the action is there without a hover.
        <button ref={opener} type="button" className="btn sm" aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)}>
          Draft
        </button>
      ) : (
        <button ref={opener} type="button" className={props.as === 'quiet' ? 'btn lg' : 'btn primary lg'} aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)}>
          {action}
        </button>
      )}
      {/* A row's tools are drawn only while the row is hovered or holds focus, and a popup inside them
          would go when they do. So a popup opened from a row is drawn at the end of the page instead. */}
      {dialog && (tool || row ? createPortal(dialog, document.body) : dialog)}
    </>
  );
}

const Spinner = () => (
  <svg className="spinner" width={18} height={18} viewBox="0 0 14 14" aria-hidden="true">
    <circle cx="7" cy="7" r="5.2" />
    <path d="M7 1.8a5.2 5.2 0 0 1 5.2 5.2" />
  </svg>
);

// Mounted only while open, so each opening starts from what is saved now.
function DraftDialog({ person, name, title, portrait, choices = [], saved, href, signal, savedOnly, onClose }: Props & { onClose: () => void }) {
  // The signal the draft is asked for from, as the route reads it. Every read and every request names it,
  // so the popup is never shown, and never starts, a draft that is not this signal's.
  const from = signal?.key;
  // Who the draft is to: the person the page named, or the one the rep chooses here when the page named
  // nobody. Until there is one, nothing is read and nothing is asked for.
  const [chosen, setChosen] = useState<Choice | null>(null);
  const recipient: Choice | null = person ? { key: person, name: name ?? '', title: title ?? '' } : chosen;
  const who = recipient?.key;
  const box = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [view, setView] = useState<View | null>(saved ? { draft: saved } : null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [asking, setAsking] = useState(false);
  // Whether this popup has asked for a draft. The end of its own request is reported here.
  const [asked, setAsked] = useState(false);
  // Each new value reads the route again: a retry, or the start of the wait for a draft.
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<Channel | null>(null);
  const [said, setSaid] = useState('');
  const alive = useRef(true);
  const auto = useRef(false);
  const waiting = useRef(false);
  // A browser that is a rep's can send the draft it shows, after the review (components/review-client.tsx).
  // Read once the popup is in the page, since a server render knows no browser.
  const [canSend, setCanSend] = useState(false);
  useEffect(() => setCanSend(repLinked()), []);

  // A modal dialog: the browser keeps focus inside it, closes it on Escape and dims the page behind.
  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.focus({ preventScroll: true });
  }, []);
  // A control that held focus can leave with its state, as “Try again” does once the draft is being
  // written. Focus then returns to the popup itself, so the keyboard never falls out of it.
  useEffect(() => {
    const dialog = box.current;
    if (dialog?.open && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  });
  // The page's own shortcuts wait while the popup is open: Escape would also close the inspector behind
  // it, J and K would step it, and Command-K would open account search underneath.
  useEffect(() => {
    alive.current = true;
    const quiet = (event: KeyboardEvent) => event.stopPropagation();
    window.addEventListener('keydown', quiet, true);
    return () => {
      alive.current = false;
      window.removeEventListener('keydown', quiet, true);
    };
  }, []);
  // A copy is confirmed by the page's notice, which sits behind the popup. It is said here instead.
  useEffect(() => {
    let timer = 0;
    const hear = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setSaid(typeof detail === 'string' ? detail : String(detail?.text ?? ''));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setSaid(''), 2200);
    };
    window.addEventListener('notice', hear);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('notice', hear);
    };
  }, []);

  // Reads what is saved, and keeps reading while a draft is being written.
  useEffect(() => {
    if (!href || !who) return;
    let stopped = false;
    let timer = 0;
    let misses = 0;
    const read = async () => {
      if (document.visibilityState !== 'visible' && waiting.current) return void (timer = window.setTimeout(read, POLL_MS));
      let body: any = null;
      let ok = false;
      try {
        const response = await fetch(draftReadHref(href, who, from), { cache: 'no-store', headers: { accept: 'application/json' } });
        body = await response.json().catch(() => null);
        // An answer that is not for this signal is some other draft, and is not shown as this signal's
        // (draftAnswers in lib/outreach-deck.ts).
        ok = response.ok && draftAnswers(body, from);
        if (response.ok && body && !ok) body = null;
      } catch {
        /* Offline, or the server is restarting. Reported below. */
      }
      if (stopped) return;
      if (ok) {
        misses = 0;
        waiting.current = Boolean(body.writing);
        setView(body as View);
        setProblem((held) => (held?.at === 'read' ? null : held));
        if (body.writing) timer = window.setTimeout(read, POLL_MS);
        return;
      }
      if (waiting.current && ++misses < MISSES) return void (timer = window.setTimeout(read, POLL_MS));
      waiting.current = false;
      setProblem({ at: 'read', text: words(body, 'The draft could not be read.') });
    };
    void read();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [href, who, from, round]);

  const start = useCallback(async () => {
    if (!href || !who) return;
    setProblem(null);
    setAsking(true);
    setAsked(true);
    let body: any = null;
    let ok = false;
    try {
      const response = await fetch(href, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(draftAsk(who, from)) });
      body = await response.json().catch(() => null);
      ok = response.ok && body?.ok === true;
    } catch {
      /* Reported below. */
    }
    if (!alive.current) return;
    setAsking(false);
    if (!ok) return setProblem({ at: 'start', text: words(body, 'The draft could not be started.') });
    waiting.current = true;
    setView((held) => ({ ...held, writing: true, fresh: false, last: undefined }));
    setRound((n) => n + 1);
  }, [href, who, from]);

  // Pressing “Draft outreach” for a person nobody has drafted for is the request for a draft, so it is
  // asked for once without a second press. After that a new draft is written only when asked for here.
  // A popup that only shows what is saved asks for nothing: no draft, and no send review either. A review
  // is asked for by person and is made of the latest version saved for them, which can be one written
  // for a recommendation or a signal and not the version shown here.
  const canAsk = Boolean(href) && !savedOnly && !view?.unavailable;
  const first = Boolean(view?.fresh && !view.draft && !view.writing && canAsk);
  useEffect(() => {
    if (!first || auto.current) return;
    auto.current = true;
    void start();
  }, [first, start]);

  const close = () => box.current?.close();
  const retry = () => {
    if (problem?.at === 'start') return void start();
    setProblem(null);
    setRound((n) => n + 1);
  };

  const draft = view?.draft;
  const busy = asking || Boolean(view?.writing) || (first && !asked);
  const channel: Channel = picked ?? (draft?.to?.email ? 'email' : 'linkedin');
  const shown = draft && !busy && !problem ? draft : undefined;
  const status = !recipient ? (choices.length ? 'Choose who the draft is to' : '') : problem ? '' : !view ? 'Loading' : busy ? 'Writing the draft' : draft ? 'Draft ready' : '';

  let main: ReactNode;
  if (!recipient)
    // The record names nobody on the account for this signal. The rep says who the draft is to, and the
    // draft is asked for only then. With nobody to choose, that is said and nothing is asked for.
    main = choices.length ? (
      <div className="draft-choose">
        <p>This signal names nobody on the account. Choose who the draft is to.</p>
        <ul>
          {choices.map((choice) => (
            <li key={choice.key}>
              <button type="button" onClick={() => setChosen(choice)}>
                <span className="name">{choice.name}</span>
                <span className="sub">{choice.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    ) : (
      <div className="draft-wait">
        <p className="draft-reason">This signal names nobody on the account, and the account holds no one yet to address a draft to.</p>
      </div>
    );
  else if (problem)
    main = (
      <div className="draft-wait" role="alert">
        <p className="draft-reason">{problem.text}</p>
        <button type="button" className="btn lg" onClick={retry}>
          Try again
        </button>
      </div>
    );
  else if (!view)
    main = (
      <div className="draft-wait">
        <Spinner />
      </div>
    );
  else if (busy)
    main = (
      <div className="draft-wait">
        <Spinner />
        <p>Writing the draft…</p>
      </div>
    );
  else if (draft)
    main = (
      <>
        {/* A new draft this popup asked for that was not written. The earlier one is still the copy. */}
        {asked && view.last && (
          <p className="draft-reason" role="alert">
            {view.last.reason}
          </p>
        )}
        <div className="draft-letter">
          {channel === 'email' && (
            <p>
              <span className="quiet">Subject</span> {draft.subject}
            </p>
          )}
          {(channel === 'email' ? draft.body : draft.linkedin).split(/\n{2,}/).map((part, i) => (
            <p key={i}>{part}</p>
          ))}
        </div>
        {/* Each signal opens on the overview, so the popup steps aside for it. */}
        {draft.basedOn && draft.basedOn.length > 0 && (
          <p className="draft-basis">
            <span className="quiet">Based on</span>
            {draft.basedOn.map((signal) => (
              <Link className="src" href={signal.href} scroll={false} prefetch={false} onClick={close} key={signal.href}>
                {signal.title}
              </Link>
            ))}
          </p>
        )}
      </>
    );
  else if (savedOnly)
    // Nothing saved for the person in general that can be shown: why not, when the record says, and
    // otherwise that there is none. Nothing is asked for from here.
    main = (
      <div className="draft-wait">
        <p className="draft-reason">{view.last ? view.last.reason : 'No draft is saved for ' + (recipient.name || 'this person') + ' apart from a recommendation or a signal.'}</p>
      </div>
    );
  else if (view.unavailable)
    main = (
      <div className="draft-wait">
        <p className="draft-reason">{view.unavailable}</p>
      </div>
    );
  else if (view.last)
    main = (
      <div className="draft-wait" role="alert">
        <p className="draft-reason">{view.last.reason}</p>
        <button type="button" className="btn lg" onClick={() => void start()}>
          Try again
        </button>
      </div>
    );
  else
    main = (
      <div className="draft-wait">
        <p>No draft yet.</p>
        <button type="button" className="btn primary lg" onClick={() => void start()}>
          Write draft
        </button>
      </div>
    );

  const to = shown?.to;
  // A press on the backdrop lands on the dialog itself, since its content fills its box.
  const onBackdrop = (event: React.MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) close();
  };
  return (
    <dialog ref={box} className="draft-dialog" tabIndex={-1} aria-labelledby={heading} onClose={onClose} onMouseDown={onBackdrop}>
      <div className="draft-box">
        <header className="draft-head">
          {person ? portrait : null}
          <div className="grow">
            {/* Until the rep has said who a signal's draft is to, the popup is named for the signal. */}
            <h2 id={heading}>{recipient ? 'Outreach to ' + recipient.name : 'Draft outreach'}</h2>
            <span className="sub">{recipient ? recipient.title : signal?.title}</span>
          </div>
          <button type="button" className="close" aria-label="Close" title="Close (Esc)" onClick={close}>
            <Line name="close" />
          </button>
        </header>
        {shown && (
          <div className="draft-bar">
            <div className="draft-tabs" role="group" aria-label="Channel">
              {(['email', 'linkedin'] as const).map((key) => (
                <button type="button" key={key} aria-pressed={channel === key} onClick={() => setPicked(key)}>
                  {key === 'email' ? 'Email' : 'LinkedIn'}
                </button>
              ))}
            </div>
            {channel === 'email' && to?.email ? (
              <CopyValue value={to.email} label="Email" />
            ) : channel === 'linkedin' && to?.linkedinHref ? (
              <a className="src" href={to.linkedinHref} target="_blank" rel="noreferrer">
                {to.linkedin}
              </a>
            ) : channel === 'linkedin' && to?.linkedin ? (
              <span className="quiet">{to.linkedin}</span>
            ) : null}
          </div>
        )}
        <div className="draft-main">{main}</div>
        {shown && (
          <footer className="draft-foot">
            <span className="draft-said" aria-hidden="true">
              {said}
            </span>
            {canAsk && (
              <button type="button" className="btn lg" onClick={() => void start()}>
                Redraft
              </button>
            )}
            {/* The review opens in this popup's place and shows exactly what would go, and from whom. */}
            {canAsk && canSend && (
              <button
                type="button"
                className="btn lg"
                onClick={() => {
                  close();
                  askForReview(person);
                }}
              >
                Review and send
              </button>
            )}
            <CopyButton key={channel} className="btn primary lg" text={channel === 'email' ? 'Subject: ' + shown.subject + '\n\n' + shown.body : shown.linkedin} done={channel === 'email' ? 'Email copied' : 'Note copied'}>
              {channel === 'email' ? 'Copy email' : 'Copy note'}
            </CopyButton>
          </footer>
        )}
        <p className="sr" role="status">
          {said || status}
        </p>
      </div>
    </dialog>
  );
}

// ---------------------------------------------------------------- One recommendation at a time
// The block's recommendations are all rendered on the server, each in its own frame, and one frame shows.
// Nothing moves by itself: the two arrows in the block's header step through them, and stop at each end
// because the list is ranked. The others are still in the page, hidden and inert, so the block keeps the
// height of its tallest and nothing below it jumps when the reader steps.
//
// Which one shows is kept by person, not by position, so a refresh that reorders the list leaves the
// reader on the person they were reading. When a person's record is opened, from this block or anywhere
// else on the page, the block turns to the recommendation for that person if it holds one.
//
// With one recommendation or none there is no pager and no frame: the block is as it always was.
type DeckPerson = { key: string; name: string };
type DeckState = { id: string; people: DeckPerson[]; index: number; said: string; go: (by: -1 | 1) => void };
const Deck = createContext<DeckState | null>(null);

// `people` are who the recommendations are for, in the order shown. `selected` is the person whose record
// is open, when one is.
export function OutreachDeck({ people, selected, children }: { people: DeckPerson[]; selected?: string; children: ReactNode }) {
  const id = useId();
  const keys = people.map((person) => person.key);
  const opened = selected && keys.includes(selected) ? selected : undefined;
  const [shown, setShown] = useState(opened);
  const [seen, setSeen] = useState(opened);
  // What the last step landed on, for a screen reader. Empty until the reader steps.
  const [said, setSaid] = useState('');
  if (seen !== opened) {
    setSeen(opened);
    if (opened) setShown(opened);
  }
  const index = deckStart(keys, shown);
  const go = (by: -1 | 1) => {
    const next = deckStep(index, keys.length, by);
    if (next === index) return;
    setShown(keys[next]);
    setSaid(people[next].name + ', ' + deckPlace(next, keys.length));
  };
  return <Deck.Provider value={{ id, people, index, said, go }}>{children}</Deck.Provider>;
}

// The pager, for the block's header: where the reader is, then back and forward. An arrow at the end of
// the list stays in the tab order, so the keyboard keeps its place, and says it is unavailable.
export function OutreachPager() {
  const deck = useContext(Deck);
  if (!deck || deck.people.length < 2) return null;
  const { id, people, index, said, go } = deck;
  const arrow = (by: -1 | 1) => {
    const off = deckStep(index, people.length, by) === index;
    const label = by < 0 ? 'Previous recommendation' : 'Next recommendation';
    return (
      <button type="button" className={'tool' + (off ? ' off' : '')} aria-label={label} title={label} aria-controls={id} aria-disabled={off || undefined} onClick={() => go(by)}>
        <Line name={by < 0 ? 'left' : 'right'} />
      </button>
    );
  };
  return (
    <div
      className="outreach-pager"
      role="group"
      aria-label="Recommendations"
      onKeyDown={(event) => {
        if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || event.metaKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        go(event.key === 'ArrowLeft' ? -1 : 1);
      }}
    >
      <span aria-hidden="true">{deckPlace(index, people.length)}</span>
      {arrow(-1)}
      {arrow(1)}
      <span className="sr" role="status">
        {said}
      </span>
    </div>
  );
}

// The frames, and the one frame around each recommendation. `k` is the person it is for.
export function OutreachSlides({ children }: { children: ReactNode }) {
  const deck = useContext(Deck);
  return (
    <div id={deck?.id} className="outreach-slides" role="group" aria-roledescription="carousel" aria-label="Recommended outreach">
      {children}
    </div>
  );
}
export function OutreachSlide({ k, children }: { k: string; children: ReactNode }) {
  const deck = useContext(Deck);
  const at = deck ? deck.people.findIndex((person) => person.key === k) : -1;
  // Outside a deck, or for a person it does not list, a frame simply shows what it holds.
  if (!deck || at < 0) return <div className="outreach-slide">{children}</div>;
  return (
    <div className="outreach-slide" role="group" aria-roledescription="slide" aria-label={deck.people[at].name + ', ' + deckPlace(at, deck.people.length)} inert={at !== deck.index}>
      {children}
    </div>
  );
}
