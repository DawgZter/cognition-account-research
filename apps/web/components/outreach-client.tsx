'use client';
// “Draft outreach” under the overview's recommendation: the button, and the popup it opens. The popup shows
// an email and a LinkedIn note to the recommended person and copies either one. Nothing is sent from here
// and no mailbox is connected: the rep pastes the text into their own client.
//
// The sample account's draft is built on the server from its fixture and handed in as `saved`. An account
// researched from a domain has `href` instead: the route that reads the draft the agent saved for it and
// asks the agent to write one (lib/outreach.ts). Nothing here imports an account's data.
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CopyButton, CopyValue } from './client.tsx';
import { Line } from './icons.tsx';

// `to` is where each channel reaches the person, when the account holds it. `basedOn` names the signals the
// draft rests on, each with the address that opens it on the overview.
export type DraftCopy = { subject: string; body: string; linkedin: string; to?: { email?: string; linkedin?: string; linkedinHref?: string }; basedOn?: { title: string; href: string }[] };
type Channel = 'email' | 'linkedin';
// What the route answers. `writing` is a draft being written now, `last` is how the latest request ended
// when it saved none, and `fresh` is a person nobody has asked a draft for yet.
type View = { draft?: DraftCopy; writing?: boolean; fresh?: boolean; last?: { status: string; reason: string }; unavailable?: string };
type Problem = { at: 'read' | 'start'; text: string };
// `plain` is the button of a second suggestion, which does not lead the block as the recommended one's does.
type Props = { person: string; name: string; title: string; portrait: ReactNode; saved?: DraftCopy; href?: string; plain?: boolean };

const POLL_MS = 2500;
// A read that fails while a draft is being written is tried this many times before it is reported.
const MISSES = 3;
// The server's own sentence when it sent one. A bare code, or no answer at all, gets the words given.
const words = (body: any, fallback: string): string => (typeof body?.error === 'string' && /\s/.test(body.error) ? body.error : fallback);

export function OutreachDraft(props: Props) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      {/* A block can hold two of these, so each says who it drafts for. */}
      <button ref={opener} type="button" className={props.plain ? 'btn lg' : 'btn primary lg'} aria-haspopup="dialog" aria-label={'Draft outreach to ' + props.name} onClick={() => setOpen(true)}>
        Draft outreach
      </button>
      {open && (
        <DraftDialog
          {...props}
          onClose={() => {
            setOpen(false);
            // A browser that does not focus a button on click has nothing to hand focus back to.
            opener.current?.focus({ preventScroll: true });
          }}
        />
      )}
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
function DraftDialog({ person, name, title, portrait, saved, href, onClose }: Props & { onClose: () => void }) {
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
    if (!href) return;
    let stopped = false;
    let timer = 0;
    let misses = 0;
    const read = async () => {
      if (document.visibilityState !== 'visible' && waiting.current) return void (timer = window.setTimeout(read, POLL_MS));
      let body: any = null;
      let ok = false;
      try {
        const response = await fetch(href + '?person=' + encodeURIComponent(person), { cache: 'no-store', headers: { accept: 'application/json' } });
        body = await response.json().catch(() => null);
        ok = response.ok && Boolean(body);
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
  }, [href, person, round]);

  const start = useCallback(async () => {
    if (!href) return;
    setProblem(null);
    setAsking(true);
    setAsked(true);
    let body: any = null;
    let ok = false;
    try {
      const response = await fetch(href, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ person }) });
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
  }, [href, person]);

  // Pressing “Draft outreach” for a person nobody has drafted for is the request for a draft, so it is
  // asked for once without a second press. After that a new draft is written only when asked for here.
  const canAsk = Boolean(href) && !view?.unavailable;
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
  const status = problem ? '' : !view ? 'Loading' : busy ? 'Writing the draft' : draft ? 'Draft ready' : '';

  let main: ReactNode;
  if (problem)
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
          {portrait}
          <div className="grow">
            <h2 id={heading}>Outreach to {name}</h2>
            <span className="sub">{title}</span>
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
