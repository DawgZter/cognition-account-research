'use client';
// Interactive pieces only an account researched from a domain has: the domain form, a refresh that starts real
// research, and the poller that keeps the page in step with its record. Everything else on a live account is
// the same component the sample account uses. They receive plain values and never import the store.
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useReducer, useRef, useState } from 'react';
import { startResearch, type StartState } from '../app/actions.ts';
import { PREVIEW_MS, previewMark, previewOf, previewRest, previewStep, type Preview, type PreviewEvent } from '../lib/domain-preview.ts';
import { notify } from './client.tsx';
import { Icon, Line } from './icons.tsx';

const initial: StartState = {};

// `saved` is the hosted copy's form: it opens research that is already saved and starts none.
// `logoClient` is the Logo Link client id the account pages use, passed by the server. With it the company
// the field is heading for is previewed with its logo, and without it with its letter.
//
// Where research can be started there are two ways to ask. “Research” is research alone. “Research and
// draft” asks for outreach drafts with it, in the same request: the rep is then shown the review of the
// draft on the account's page when it is ready, and sends it from there. Which was pressed goes with the
// form as the pressed button's own value, so Enter in the field is research alone.
export function DomainForm({ autoFocus, saved, example = 'vercel.com', logoClient }: { autoFocus?: boolean; saved?: boolean; example?: string; logoClient?: string }) {
  const [state, action, pending] = useActionState(startResearch, initial);
  // The preview listens to the field and nothing more. The field stays the browser's own, and the form is
  // submitted from it whether or not anything was ever drawn (see lib/domain-preview.ts). The ending the
  // preview guesses is drawn beside the field and never put into it.
  const field = useRef<HTMLInputElement>(null);
  const [preview, tell] = useReducer(previewStep, state.domain ?? '', previewOf);
  // A browser can put the text back into the field on a reload without saying so.
  useEffect(() => {
    tell({ type: 'typed', text: field.current?.value ?? '' });
  }, []);
  // A guess is drawn at once. A domain read as written counts once typing has rested on it, for longer
  // when it has a guess to replace. One count runs at a time, and any change to what it waits on drops it.
  const { domain, written, settled } = preview;
  useEffect(() => {
    const rest = previewRest({ domain, written, settled });
    if (!rest) return;
    const timer = window.setTimeout(() => tell({ type: 'paused', domain: rest.domain }), rest.ms);
    return () => window.clearTimeout(timer);
  }, [domain, written, settled]);
  return (
    <form className="entry-form" action={action}>
      <div className="entry-row">
        <div className="entry-line">
          <label className="search">
            <Icon name="search" size={14} />
            <span className="sr">Company domain</span>
            <input
              ref={field}
              name="domain"
              type="text"
              inputMode="url"
              placeholder={example}
              defaultValue={state.domain ?? ''}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus={autoFocus}
              required
              aria-describedby="entry-error"
              onChange={(event) => tell({ type: 'typed', text: event.target.value, input: (event.nativeEvent as InputEvent).inputType })}
            />
          </label>
          <button className="btn primary" disabled={pending}>
            {saved ? (pending ? 'Opening…' : 'Open') : pending ? 'Starting…' : 'Research'}
          </button>
          {!saved && (
            <button className="btn" name="outreach" value="1" disabled={pending} aria-label="Research and draft outreach" title="Research the account and draft outreach to review and send">
              Research and draft
            </button>
          )}
        </div>
        <DomainLockup preview={preview} client={logoClient} tell={tell} />
      </div>
      <p id="entry-error" className="form-error" role="alert">
        {state.error}
      </p>
    </form>
  );
}

// Cognition's mark paired with the mark of the company typed into the field. It is decoration beside a
// field that already names the domain, so a screen reader is told nothing. Its place is always kept, so
// the field never moves when it appears. The company's mark is its letter first, and its logo is drawn
// over the letter only once it has loaded. A logo that fails or takes too long leaves the letter.
function DomainLockup({ preview, client, tell }: { preview: Preview; client?: string; tell: (event: PreviewEvent) => void }) {
  const mark = previewMark(preview, client);
  const { domain } = preview;
  const src = mark?.src;
  const waiting = Boolean(src) && !mark?.ready;
  const picture = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!waiting || !domain) return;
    // A logo the browser already holds can be complete before anything has been heard from it.
    if (picture.current?.complete && picture.current.naturalWidth > 0) return tell({ type: 'loaded', domain });
    const timer = window.setTimeout(() => tell({ type: 'failed', domain }), PREVIEW_MS.wait);
    return () => window.clearTimeout(timer);
  }, [waiting, domain, src, tell]);
  return (
    <span className="entry-lockup" data-on={mark ? '' : undefined} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="lockup-own" src="/cognition.svg" alt="" width={20} height={23} />
      <Line name="close" size={10} />
      <span className="lockup-mark" data-ready={mark?.ready ? '' : undefined}>
        {mark && <span>{mark.letter}</span>}
        {/* Keyed by its address, so a logo is only ever the one asked for the domain now typed. */}
        {src && domain && (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} ref={picture} src={src} alt="" width={28} height={28} decoding="async" onLoad={() => tell({ type: 'loaded', domain })} onError={() => tell({ type: 'failed', domain })} />
        )}
      </span>
    </span>
  );
}

// Told to every open poller the moment a refresh is admitted, so the page starts reading at once.
const STARTED = 'gtm:research-started';

// Starts another real pass for the same domain. The page keeps what it already has while the pass runs.
// The button stays focusable while research runs, so a keyboard user never loses their place.
// On a read-only copy there is no agent to run it, so the button says so instead of acting. `unavailable`
// carries that explanation.
export function LiveRefreshButton({ domain, active, unavailable }: { domain: string; active: boolean; unavailable?: string }) {
  const [state, action, pending] = useActionState(startResearch, initial);
  const router = useRouter();
  useEffect(() => {
    if (state.error) notify(state.error);
    if (!state.started) return;
    // The action has already had this route rendered again. Asking once more here covers a response that
    // arrived without it, and the event starts the poller before the new header has even been shown.
    window.dispatchEvent(new Event(STARTED));
    router.refresh();
  }, [state, router]);
  if (unavailable)
    return (
      <button type="button" className="btn primary" aria-disabled="true" title={unavailable} onClick={() => notify(unavailable)}>
        <Line name="refresh" size={14} />
        Refresh
      </button>
    );
  const busy = active || pending;
  return (
    <form className="refresh-form" action={busy ? undefined : action} onSubmit={busy ? (event) => event.preventDefault() : undefined}>
      <input type="hidden" name="domain" value={domain} />
      <input type="hidden" name="intent" value="refresh" />
      <button className="btn primary" aria-disabled={busy || undefined} title={active ? 'Research is running' : pending ? 'Starting research' : 'Run research again for this domain'}>
        <Line name="refresh" size={14} />
        {pending ? 'Starting…' : 'Refresh'}
      </button>
    </form>
  );
}

// Keeps an open account page in step with its record.
//
// While research runs, and while org chart photos are still arriving after it, the page re-reads the
// account every few seconds so findings appear as they are saved. `active` says so, from the record the
// page was rendered with.
//
// At rest the page can still fall behind: a refresh pressed a moment ago, a run started from another tab,
// a photo pass that begins after research has finished, or a layout the browser kept from an earlier visit
// while only the tab's own section was fetched again. So it also asks, now and then and whenever the tab
// comes back into view, for the record's current version, and reads the page again when that is not the
// version it was rendered with.
const READ_MS = 2500;
// After a refresh is admitted the page reads at the running pace for this long, whatever it was rendered with.
const KICK_MS = 60_000;
// Checks at rest: soon after the page appears, then less and less often.
const REST_MS = [1500, 6000, 15_000, 30_000, 60_000, 120_000];
// An open run does not make the page's lookups move. Each contact field is rendered as busy only while its
// own lookup is running, from the record. The page-wide mark that moves every waiting lookup belongs to the
// sample's local replay, so one left behind by a visit to the sample is cleared here.
export function LivePoller({ active, version, stateHref }: { active: boolean; version: string; stateHref: string }) {
  const router = useRouter();
  useEffect(() => {
    document.documentElement.removeAttribute('data-refreshing');
  }, []);
  const [kickedAt, setKickedAt] = useState(0);
  useEffect(() => {
    const onStarted = () => setKickedAt(Date.now());
    window.addEventListener(STARTED, onStarted);
    return () => window.removeEventListener(STARTED, onStarted);
  }, []);
  // Once the page has been rendered from the running record, that record keeps the poller going.
  useEffect(() => {
    if (active && kickedAt) setKickedAt(0);
  }, [active, kickedAt]);
  const reading = active || kickedAt > 0;
  useEffect(() => {
    if (!reading) return;
    const timer = window.setInterval(() => {
      if (kickedAt && Date.now() - kickedAt > KICK_MS) return setKickedAt(0);
      if (document.visibilityState === 'visible') router.refresh();
    }, READ_MS);
    return () => window.clearInterval(timer);
  }, [reading, kickedAt, router]);
  useEffect(() => {
    if (reading) return;
    let stopped = false;
    let timer = 0;
    let step = 0;
    let asking = false;
    const check = async () => {
      if (stopped || asking || document.visibilityState !== 'visible') return;
      asking = true;
      try {
        const response = await fetch(stateHref, { cache: 'no-store', headers: { accept: 'application/json' } });
        const current = response.ok ? ((await response.json()) as { version?: string }) : null;
        // A different version re-renders the page, which gives this effect a new `version` and starts it over.
        if (!stopped && current?.version && current.version !== version) router.refresh();
      } catch {
        /* Offline, or the server is restarting. The next check asks again. */
      } finally {
        asking = false;
      }
    };
    const schedule = () => {
      timer = window.setTimeout(async () => {
        await check();
        step++;
        if (!stopped) schedule();
      }, REST_MS[Math.min(step, REST_MS.length - 1)]);
    };
    // Coming back to the tab, or back to the page through the browser's history, checks straight away.
    const onReturn = () => void check();
    schedule();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    window.addEventListener('pageshow', onReturn);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('pageshow', onReturn);
    };
  }, [reading, version, stateHref, router]);
  return null;
}
