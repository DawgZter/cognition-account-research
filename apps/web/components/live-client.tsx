'use client';
// Interactive pieces only an account researched from a domain has: the domain form, a refresh that starts real
// research, and the poller that keeps the page in step with its record. Everything else on a live account is
// the same component the sample account uses. They receive plain values and never import the store.
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { startResearch, type StartState } from '../app/actions.ts';
import { notify } from './client.tsx';
import { Icon, Line } from './icons.tsx';

const initial: StartState = {};

// `saved` is the hosted copy's form: it opens research that is already saved and starts none.
export function DomainForm({ autoFocus, saved, example = 'vercel.com' }: { autoFocus?: boolean; saved?: boolean; example?: string }) {
  const [state, action, pending] = useActionState(startResearch, initial);
  return (
    <form className="entry-form" action={action}>
      <div className="entry-line">
        <label className="search">
          <Icon name="search" size={14} />
          <span className="sr">Company domain</span>
          <input name="domain" type="text" inputMode="url" placeholder={example} defaultValue={state.domain ?? ''} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus={autoFocus} required aria-describedby="entry-error" />
        </label>
        <button className="btn primary" disabled={pending}>
          {saved ? (pending ? 'Opening…' : 'Open') : pending ? 'Starting…' : 'Research'}
        </button>
      </div>
      <p id="entry-error" className="form-error" role="alert">
        {state.error}
      </p>
    </form>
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
// `researching` is true while the run itself is open, as opposed to photos arriving after it. Pending
// lookups animate for as long as it is, the way they do while the sample replays a refresh.
export function LivePoller({ active, researching, version, stateHref }: { active: boolean; researching: boolean; version: string; stateHref: string }) {
  const router = useRouter();
  useEffect(() => {
    document.documentElement.toggleAttribute('data-refreshing', researching);
    return () => document.documentElement.removeAttribute('data-refreshing');
  }, [researching]);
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
