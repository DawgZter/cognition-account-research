'use client';
// The interactive pieces. Everything else renders on the server.
// Nothing here imports an account's data: servers pass what each piece needs, so the data stays out of the browser bundle.
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from 'react';
import { entryId, searchOrder, semanticDeadline, semanticOrder, semanticQuery, shownDetail, snippet } from '../lib/search.ts';
import { sheetWidth } from '../lib/sheet.ts';
import { Icon, Line, RailGlyph } from './icons.tsx';

const narrowQuery = '(max-width: 720px)';
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
// A notice can carry one link, such as the run a refresh produced.
export type NoticeDetail = string | { text: string; href: string; label: string };
export const notify = (detail: NoticeDetail) => window.dispatchEvent(new CustomEvent('notice', { detail }));
const panels = '#drawer, #detail, #sheet';
// Account search sits above every panel, so their shortcuts wait while it is open.
const searching = () => document.documentElement.hasAttribute('data-search');

// ---------------------------------------------------------------- History
// Each entry remembers the address it was opened from, so closing a panel steps back instead of stacking entries.
// A swap replaces the current entry, so it keeps that entry's opener.
let swapping = false;
export const markSwap = () => (swapping = true);
// The link most recently activated. Several links can share one address, such as a row's title and the button
// in its toolbar, so a closing panel hands focus back to this exact element rather than to a match.
let trigger: HTMLAnchorElement | null = null;
export function NavTracker() {
  const pathname = usePathname();
  const search = useSearchParams();
  const last = useRef<{ url: string | null; opener: string | null }>({ url: null, opener: null });
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
      if (link) trigger = link;
      if (link?.hasAttribute('data-swap')) markSwap();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  useEffect(() => {
    let opener: string | null;
    if (history.state && 'opener' in history.state) opener = history.state.opener;
    else {
      opener = swapping ? last.current.opener : last.current.url;
      history.replaceState({ ...history.state, opener }, '');
    }
    swapping = false;
    last.current = { url: location.href, opener };
    // On a phone the filter row scrolls sideways. Keep the chosen filter in view.
    const chip = document.querySelector<HTMLElement>('.chips [aria-current]');
    const row = chip?.parentElement;
    if (chip && row && row.scrollWidth > row.clientWidth) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [pathname, search]);
  return null;
}
// Closing returns to wherever the panel was opened from. A panel reached by a direct link falls back to its page.
function useClose(href: string) {
  const router = useRouter();
  return useCallback(() => {
    if (history.state?.opener) return router.back();
    markSwap();
    router.replace(href, { scroll: false });
  }, [href, router]);
}
export function CloseLink({ href, label = 'Close' }: { href: string; label?: string }) {
  const close = useClose(href);
  return (
    <Link
      className="close"
      href={href}
      replace
      scroll={false}
      prefetch={false}
      aria-label={label}
      title={label + ' (Esc)'}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        close();
      }}
    >
      <Line name="close" />
    </Link>
  );
}

// ---------------------------------------------------------------- Record inspector
// Takes focus when it opens or its record changes, closes on Escape, steps with J and K,
// and hands focus back to the link that opened it.
// The layer last shown. It outlives one panel, because a record and the source layered on it are separate panels.
let lastLayer: { panel: HTMLElement | null; key: string; href: string; depth: number } = { panel: null, key: '', href: '', depth: 0 };
export function Overlay({ id, className, closeHref, focusKey, depth = 0, children }: { id: 'drawer' | 'detail' | 'sheet'; className: string; closeHref: string; focusKey: string; depth?: number; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const close = useClose(closeHref);
  const [modal, setModal] = useState(false);
  useEffect(() => {
    const narrow = window.matchMedia(narrowQuery);
    const sync = () => setModal(narrow.matches);
    sync();
    narrow.addEventListener('change', sync);
    return () => narrow.removeEventListener('change', sync);
  }, []);
  // Opening or stepping moves focus to the panel. Coming back down a layer returns it to the link that went up.
  useEffect(() => {
    const panel = ref.current;
    const came = lastLayer;
    // Already placed for this layer of this panel, as when React runs an effect twice in development.
    if (came.panel === panel && came.key === focusKey && came.depth === depth) return;
    const back = came.depth > depth ? [...(panel?.querySelectorAll<HTMLAnchorElement>('a[href]') || [])].find((a) => a.href === came.href) : null;
    (back || panel)?.focus({ preventScroll: true });
    lastLayer = { panel, key: focusKey, href: location.href, depth };
  }, [focusKey, depth]);
  useEffect(() => {
    const opened = location.href;
    // The element that opened this panel, when it was a link outside the panel. A panel reached another way,
    // such as from search or a direct address, falls back to the first link with its address.
    const from = trigger && trigger.href === opened && !ref.current?.contains(trigger) ? trigger : null;
    return () => {
      requestAnimationFrame(() => {
        if (document.querySelector(panels)) return;
        lastLayer = { panel: null, key: '', href: '', depth: 0 };
        // A link in a part of the page that is hidden and inert, such as a recommendation that is not the
        // one showing, cannot take focus, so it is never the one focus is handed to.
        const reachable = (a: HTMLAnchorElement) => !a.closest('[inert]');
        const opener = from?.isConnected && reachable(from) ? from : [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find((a) => a.href === opened && reachable(a));
        (opener || document.querySelector<HTMLElement>('#content'))?.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const panel = ref.current;
      // The drawer sits above a side card, so it answers first.
      if (!panel || searching() || (id === 'detail' && document.querySelector('#drawer'))) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if ((event.key === 'j' || event.key === 'k') && !typing() && !event.repeat) {
        panel.querySelector<HTMLElement>(`[data-step="${event.key === 'j' ? 'next' : 'prev'}"]`)?.click();
      } else if (event.key === 'Tab' && window.matchMedia(narrowQuery).matches) {
        const stops = [...panel.querySelectorAll<HTMLElement>('a[href], button, input')];
        const first = stops[0],
          end = stops[stops.length - 1];
        const active = document.activeElement;
        if (!panel.contains(active)) {
          event.preventDefault();
          first?.focus();
        } else if (event.shiftKey && (active === first || active === panel)) {
          event.preventDefault();
          end?.focus();
        } else if (!event.shiftKey && active === end) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, id]);
  return (
    <aside ref={ref} id={id} className={className} tabIndex={-1} aria-labelledby={id + '-title'} role={modal ? 'dialog' : undefined} aria-modal={modal || undefined}>
      {children}
    </aside>
  );
}

// A full-page record steps to its neighbours with J and K, as the inspector does. An open inspector answers first.
export function StepKeys({ within }: { within: string }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.key !== 'j' && event.key !== 'k') || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (typing() || searching() || document.querySelector(panels)) return;
      document.querySelector<HTMLElement>(`${within} [data-step="${event.key === 'j' ? 'next' : 'prev'}"]`)?.click();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [within]);
  return null;
}

// ---------------------------------------------------------------- Chrome
// Drawers sit under the sticky bar. The bar gains a shadow and the account name once it sticks.
export function ChromeSync() {
  const pathname = usePathname();
  useEffect(() => {
    let frame = 0;
    const sync = () => {
      frame = 0;
      const bar = document.querySelector('.tabbar') || document.querySelector('.topbar');
      if (!bar) return;
      const edge = bar.getBoundingClientRect();
      // On the desktop frame the bar sticks 6px down, under the top edge of the canvas.
      const inset = parseFloat(getComputedStyle(bar).top) || 0;
      bar.classList.toggle('stuck', edge.top <= inset + 0.5 && window.scrollY > 0);
      const top = window.matchMedia(narrowQuery).matches ? 0 : Math.max(0, Math.round(edge.bottom));
      document.documentElement.style.setProperty('--overlay-top', top + 'px');
      document.documentElement.style.setProperty('--bar-height', Math.round(edge.height) + 'px');
    };
    const queue = () => (frame ||= requestAnimationFrame(sync));
    sync();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, [pathname]);
  return null;
}
export type Tab = { key: string; label: string; href: string; count?: number };
// `mark` is the account's own mark and `actions` its header actions, both rendered on the server for the account.
export function TabBar({ home, name, tabs, mark, actions }: { home: string; name: string; tabs: Tab[]; mark: ReactNode; actions: ReactNode }) {
  const pathname = usePathname();
  const current = tabs.find((t) => (t.href === home ? pathname === home : pathname === t.href || pathname.startsWith(t.href + '/')))?.key;
  const nav = useRef<HTMLElement>(null);
  type Box = { left: number; top: number; width: number; height: number; ready: boolean };
  const [pill, setPill] = useState<Box | null>(null);
  const measure = (active: HTMLElement, ready: boolean): Box => ({ left: active.offsetLeft, top: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight, ready });
  // One pill glides between tabs. It lives inside the scrolling row, so it can never widen the page.
  // On a phone the row scrolls so the open tab stays in view.
  useLayoutEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (!active || !nav.current) return setPill(null);
    setPill((before) => measure(active, Boolean(before)));
    const bar = nav.current;
    if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left: active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
  }, [current]);
  useEffect(() => {
    const again = () => {
      const active = nav.current?.querySelector<HTMLElement>('[aria-current]');
      if (active) setPill(measure(active, false));
    };
    window.addEventListener('resize', again);
    document.fonts?.ready.then(again);
    return () => window.removeEventListener('resize', again);
  }, []);
  return (
    <div className="tabbar">
      <div className="wrap">
        <Link className="tabbar-id" href={home} tabIndex={-1} aria-hidden="true">
          {mark}
          <span>{name}</span>
        </Link>
        <nav className="tabs" aria-label="Account sections" ref={nav}>
          {pill && (
            <i
              className="tab-pill"
              style={{ width: pill.width, height: pill.height, transform: `translate(${pill.left}px, ${pill.top}px)`, transition: pill.ready ? undefined : 'none' }}
            />
          )}
          {tabs.map((tab) => (
            // The seven tabs are fixed and few, so they are the links worth prefetching in full.
            <Link
              key={tab.key}
              href={tab.href}
              prefetch
              aria-current={tab.key === current ? 'page' : undefined}
              onFocus={(event) => {
                const bar = nav.current,
                  link = event.currentTarget;
                if (!bar || bar.scrollWidth <= bar.clientWidth) return;
                if (link.offsetLeft < bar.scrollLeft || link.offsetLeft + link.offsetWidth > bar.scrollLeft + bar.clientWidth)
                  bar.scrollTo({ left: link.offsetLeft - (bar.clientWidth - link.offsetWidth) / 2 });
              }}
            >
              {tab.label}
              {tab.count ? <span>{tab.count}</span> : null}
            </Link>
          ))}
        </nav>
        <SearchTrigger className="search-trigger" />
        {/* Once the header has scrolled away the bar carries its actions. */}
        <div className="tabbar-actions">{actions}</div>
      </div>
    </div>
  );
}

// The page body. Its blocks rise into place when a section is reached by navigating, and never on the first
// page from the server, where an entrance fade would only delay the content the reader came for.
// `home` is the account's own address, so the section is whatever follows it.
let settled = false;
export function Body({ home, children }: { home: string; children: ReactNode }) {
  const section = usePathname().slice(home.length).split('/')[1] || '';
  const [view, setView] = useState({ section, enter: settled });
  if (view.section !== section) setView({ section, enter: true });
  useEffect(() => {
    settled = true;
  }, []);
  return <div className={'wrap body' + (view.enter ? ' enter' : '')}>{children}</div>;
}

// ---------------------------------------------------------------- Feedback
export function Notice() {
  const [detail, setDetail] = useState<NoticeDetail>('');
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let timer = 0;
    const show = (event: Event) => {
      const next = (event as CustomEvent).detail as NoticeDetail;
      setDetail(next);
      setShown(true);
      clearTimeout(timer);
      // A notice with a link stays long enough to reach it.
      timer = window.setTimeout(() => setShown(false), typeof next === 'string' ? 2200 : 6000);
    };
    window.addEventListener('notice', show);
    return () => window.removeEventListener('notice', show);
  }, []);
  return (
    <div id="notice" role="status" className={shown ? 'show' : undefined}>
      {typeof detail === 'string' ? (
        detail
      ) : (
        <>
          {detail.text}
          <Link href={detail.href} tabIndex={shown ? 0 : -1} onClick={() => setShown(false)}>
            {detail.label}
          </Link>
        </>
      )}
    </div>
  );
}
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard access needs a secure, focused page. Fall back to the older command.
    const active = document.activeElement as HTMLElement | null;
    const holder = document.createElement('textarea');
    holder.value = text;
    holder.className = 'sr';
    document.body.append(holder);
    holder.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      /* Reported by the caller. */
    }
    holder.remove();
    active?.focus({ preventScroll: true });
    return copied;
  }
}
function useCopied() {
  const [copied, setCopied] = useState(false);
  const run = async (text: string, done: string) => {
    const ok = await copyText(text);
    notify(ok ? done : 'Copy is blocked in this browser');
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return [copied, run] as const;
}
// The pressed button confirms the copy in place, then returns to its label.
export function CopyButton({ text, className, done, children }: { text?: string; className: string; done: string; children: ReactNode }) {
  const [copied, run] = useCopied();
  return (
    <button
      className={className + (copied ? ' done' : '')}
      onClick={(event) => {
        event.currentTarget.style.minWidth = event.currentTarget.offsetWidth + 'px';
        run(text ?? location.href, done);
      }}
    >
      {copied ? 'Copied' : children}
    </button>
  );
}
// A found email or phone. One click copies it.
export function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, run] = useCopied();
  return (
    <button className={'copyable' + (copied ? ' done' : '')} aria-label={`Copy ${label.toLowerCase()} ${value}`} onClick={() => run(value, label + ' copied')}>
      <span className="mono">{value}</span>
      <span className="copy-mark">
        <Line name={copied ? 'check' : 'copy'} size={copied ? 12 : 16} />
        {copied && <b>Copied</b>}
      </span>
    </button>
  );
}
// ---------------------------------------------------------------- Refresh
// A refresh replays the saved snapshot in place. The page keeps showing that snapshot while it runs, rows keep
// their order, and nothing takes focus. A reload part-way through picks the run back up.
const refreshMs = 2600;
const refreshKey = 'refresh-until';
let refreshUntil = 0;
const refreshListeners = new Set<() => void>();
const setRefreshUntil = (until: number) => {
  refreshUntil = until;
  refreshListeners.forEach((listener) => listener());
};
const useRefreshing = () =>
  useSyncExternalStore(
    (listener) => {
      refreshListeners.add(listener);
      return () => refreshListeners.delete(listener);
    },
    () => refreshUntil > 0,
    () => false,
  );
export function startRefresh() {
  if (refreshUntil) return;
  const until = Date.now() + refreshMs;
  try {
    sessionStorage.setItem(refreshKey, String(until));
  } catch {
    /* Without storage a reload simply ends the run. */
  }
  setRefreshUntil(until);
}
export function RefreshSync({ href, snapshot }: { href: string; snapshot: string }) {
  const on = useRefreshing();
  const [said, setSaid] = useState('');
  useEffect(() => {
    try {
      const until = Number(sessionStorage.getItem(refreshKey));
      if (until > Date.now()) setRefreshUntil(until);
      else sessionStorage.removeItem(refreshKey);
    } catch {
      /* Storage can be unavailable. */
    }
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-refreshing', on);
    if (!on) return;
    setSaid(`Refreshing. Showing the ${snapshot} snapshot.`);
    const timer = window.setTimeout(
      () => {
        try {
          sessionStorage.removeItem(refreshKey);
        } catch {
          /* Nothing to clear. */
        }
        setRefreshUntil(0);
        setSaid('');
        notify({ text: 'Replayed the saved snapshot. Source dates unchanged.', href, label: 'View run' });
      },
      Math.max(0, refreshUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [on, href, snapshot]);
  return (
    <div className="sr" role="status">
      {said}
    </div>
  );
}
// The button stays focusable while a run is in progress, so a keyboard user never loses their place.
export function RefreshButton() {
  const on = useRefreshing();
  return (
    <button className="btn primary" aria-disabled={on || undefined} title="Replays the saved snapshot" onClick={() => startRefresh()}>
      <Line name="refresh" size={14} />
      Refresh
    </button>
  );
}
// What the buying group's contact meter is called. At rest it names what it counts. It is named as work in
// progress only while a contact lookup is running: `busy` says so for an account researched from a domain,
// and the sample's local replay does for the sample, which is the only account `replay` is set for.
export function ContactLabel({ busy, replay }: { busy: boolean; replay: boolean }) {
  const replaying = useRefreshing();
  return <>{busy || (replay && replaying) ? 'Finding contacts' : 'Contact details'}</>;
}
// `href` is the Activity tab: the snapshot date leads to the research runs behind it.
// `run` is the state of real research on an account researched from a domain: busy while it runs, then how
// it ended. Without it the status follows the sample's local replay.
export type RunState = { busy: boolean; failed?: boolean; label: string };
export function RefreshStatus({ snapshot, href, run }: { snapshot: string; href?: string; run?: RunState }) {
  const replaying = useRefreshing();
  if (run ? run.busy : replaying) {
    const busy = (
      <>
        <svg className="spinner" width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
          <circle cx="7" cy="7" r="5.2" />
          <path d="M7 1.8a5.2 5.2 0 0 1 5.2 5.2" />
        </svg>
        <b>{run ? 'Researching' : 'Refreshing'}</b>
        {/* A replay says which snapshot is on the page. Real research needs no more than its name. */}
        {!run && <span>Showing {snapshot}</span>}
      </>
    );
    // Research in progress can be followed on Activity. A replay has no run to open until it ends.
    return run && href ? (
      <Link className="snapshot busy" href={href} prefetch={false}>
        {busy}
      </Link>
    ) : (
      <span className="snapshot busy">{busy}</span>
    );
  }
  const label = run ? run.label : 'Snapshot ' + snapshot;
  return href ? (
    <Link className={'snapshot' + (run?.failed ? ' failed' : '')} href={href} prefetch={false} title="Research runs">
      <i />
      {label}
    </Link>
  ) : (
    <span className="snapshot">
      <i />
      {label}
    </span>
  );
}

// ---------------------------------------------------------------- Search
// Typing filters through the address, so results are shareable and filters keep the search.
export function SearchBox({ label }: { label: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  const [pending, startTransition] = useTransition();
  // Results dim while the next set is on its way, so a slow connection never looks frozen.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-searching', pending);
    return () => document.documentElement.removeAttribute('data-searching');
  }, [pending]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A sheet covers the page on a phone, so the shortcut must not reach behind it.
      const covered = window.matchMedia(narrowQuery).matches && document.querySelector(panels);
      if (event.key !== '/' || event.metaKey || event.ctrlKey || typing() || covered || searching()) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <label className="search">
      <Icon name="search" size={14} />
      <span className="sr">{label}</span>
      <input
        ref={input}
        type="search"
        placeholder={label}
        defaultValue={search.get('q') || ''}
        autoComplete="off"
        onChange={(event) => {
          const next = new URLSearchParams(search);
          if (event.target.value) next.set('q', event.target.value);
          else next.delete('q');
          next.delete('evidence');
          // One request per pause in typing rather than one per key.
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            markSwap();
            startTransition(() => router.replace(pathname + (next.size ? '?' + next : ''), { scroll: false }));
          }, 110);
        }}
      />
      <kbd aria-hidden="true">/</kbd>
    </label>
  );
}

// A filter with too many values for a row of chips on a narrow screen. No page uses it at present. It sets one
// address parameter and keeps the rest, so the search and the other filters stay as they are. Like a chip it
// replaces the current entry and returns to the list at `path`.
export function PickBox({ label, name, path, value, options }: { label: string; name: string; path: string; value: string; options: [string, string][] }) {
  const router = useRouter();
  const search = useSearchParams();
  // The choice shows at once and settles on whatever the address then says.
  const [chosen, setChosen] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setChosen(value);
  }
  return (
    <label className={'pick' + (chosen ? ' on' : '')}>
      <span className="sr">{label}</span>
      <select
        value={chosen}
        onChange={(event) => {
          const next = new URLSearchParams(search);
          if (event.target.value) next.set(name, event.target.value);
          else next.delete(name);
          next.delete('evidence');
          setChosen(event.target.value);
          markSwap();
          router.replace(path + (next.size ? '?' + next : ''), { scroll: false });
        }}
      >
        {options.map(([key, text]) => (
          <option key={key || 'all'} value={key}>
            {text}
          </option>
        ))}
      </select>
      <Icon name="down" size={12} />
    </label>
  );
}

// ---------------------------------------------------------------- Open questions
// Checked questions stay in this browser. Nothing is written back to the account.
export function Questions({ scope, items }: { scope: string; items: string[] }) {
  const [answered, setAnswered] = useState<string[]>([]);
  useEffect(() => {
    try {
      setAnswered(JSON.parse(localStorage.getItem('halden-answered') || '[]'));
    } catch {
      /* Storage can be unavailable. */
    }
  }, []);
  const toggle = (key: string, on: boolean) => {
    const next = on ? [...answered, key] : answered.filter((k) => k !== key);
    setAnswered(next);
    try {
      localStorage.setItem('halden-answered', JSON.stringify(next));
    } catch {
      /* Kept for this visit only. */
    }
  };
  return (
    <ul className="checks">
      {items.map((text, i) => (
        <li key={text}>
          <label>
            <input type="checkbox" checked={answered.includes(scope + ':' + i)} onChange={(event) => toggle(scope + ':' + i, event.target.checked)} />
            <span>{text}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- Org chart
// The server passes each person already rendered. This piece only owns what is open and what is shown.
// Opening a person re-mounts the chart. Its view lives here so collapsed branches survive.
// On the Org chart tab the buying-group filter is in the address, so `groupOnly` and `count` come from the server.
const orgView = { collapsed: [] as string[] };
export type OrgNode = { name: string; title: string; href: string; reports?: number; kids: string[]; inGroup: boolean; portrait: ReactNode; role: ReactNode };
export function OrgChart({
  nodes,
  root,
  branches,
  seat,
  title,
  selected,
  full,
  swap,
  openHref,
  groupOnly = false,
  count,
}: {
  nodes: Record<string, OrgNode>;
  root: string;
  branches: (string | null)[];
  seat: ReactNode;
  title: string;
  selected?: string;
  full?: boolean;
  swap?: boolean;
  openHref?: string;
  groupOnly?: boolean;
  count?: number;
}) {
  const replaces = Boolean(selected && full) || Boolean(swap);
  const managers = Object.keys(nodes).filter((k) => nodes[k].reports);
  const [collapsed, keepCollapsed] = useState<string[]>(orgView.collapsed);
  const setCollapsed = (next: string[]) => keepCollapsed((orgView.collapsed = next));
  const shown = (k: string) => !groupOnly || nodes[k].inGroup;
  const anyOpen = managers.some((k) => !collapsed.includes(k));
  // On its own tab the chart moves aside for the inspector and can change shape as it does, so the open
  // person is brought back into view. Stepping through people keeps the chart following along.
  const tree = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!full || !selected) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tree.current?.querySelector('.node.selected')?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [full, selected]);
  const node = (k: string) => {
    const p = nodes[k],
      open = !collapsed.includes(k);
    return (
      <div className={'node rowlink' + (k === selected ? ' selected' : '')}>
        {p.portrait}
        <div className="node-body">
          <Link
            className="stretch name"
            href={p.href}
            scroll={false}
            prefetch={false}
            replace={replaces}
            data-swap={replaces ? '' : undefined}
            aria-current={k === selected ? 'true' : undefined}
          >
            {p.name}
          </Link>
          <span className="sub">{p.title}</span>
          <div className="node-foot">
            {p.role}
            {p.reports ? (
              <button
                className="reports"
                aria-expanded={open}
                aria-label={`${p.name}, ${p.reports} ${p.reports === 1 ? 'report' : 'reports'}`}
                onClick={() => setCollapsed(open ? [...collapsed, k] : collapsed.filter((key) => key !== k))}
              >
                {p.reports}
                <Icon name={open ? 'down' : 'right'} size={12} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  };
  const below = (k: string) => {
    if (collapsed.includes(k)) return null;
    const kids = nodes[k].kids.filter(shown),
      rest = (nodes[k].reports || 0) - nodes[k].kids.length;
    if (!kids.length && (rest <= 0 || groupOnly)) return null;
    return (
      <ul className="reports-list">
        {kids.map((child) => (
          <li key={child}>{node(child)}</li>
        ))}
        {rest > 0 && !groupOnly && <li className="more">{rest} not identified</li>}
      </ul>
    );
  };
  const rootOpen = !collapsed.includes(root);
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>
          <Icon name="org" />
          {title}
          {count != null && <span className="count">{count}</span>}
        </h2>
        <div className="panel-actions">
          <button className="chip-link" onClick={() => setCollapsed(anyOpen ? [...managers] : [])}>
            {anyOpen ? 'Collapse all' : 'Expand all'}
          </button>
          {openHref && (
            <Link className="chip-link" href={openHref}>
              Full chart
              <Icon name="right" size={12} />
            </Link>
          )}
        </div>
      </header>
      <div className="surface">
        <div className="tree-wrap" ref={tree}>
          <div className={'tree' + (rootOpen ? '' : ' closed')}>
            <div className="tree-root">{node(root)}</div>
            {rootOpen && (
              <ul className="branches">
                {branches
                  .filter((k) => (k ? shown(k) : !groupOnly))
                  .map((k) => (
                    <li className="branch" key={k || 'open-seat'}>
                      {k ? (
                        <>
                          {node(k)}
                          {below(k)}
                        </>
                      ) : (
                        seat
                      )}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Reporting tree
// The chart of an account researched from a domain, when a provider states its reporting lines. It is the
// same picture as the chart above, drawn from what the provider returned: any number of levels, more than
// one top when the provider gives more than one, and positions that are not people of the account, which
// are a name and a title and open nothing. A line is drawn only where `kids` says the provider put one.
//
// The server passes each position already rendered. This piece owns which branches are open. That view is
// kept per chart, as the one above keeps its own, so it survives the re-mount when a person is opened and
// the re-read when a refresh lands. `closed` is how the chart opens before anyone has touched it.
const treeViews: Record<string, string[]> = {};
export type TreeNode = { name: string; title: string; href?: string; person?: string; kids: string[]; vacant?: boolean; tag?: string; portrait: ReactNode; role: ReactNode };
export function ReportingTree({
  nodes,
  roots,
  title,
  count,
  meta,
  selected,
  full,
  swap,
  openHref,
  groupOnly = false,
  closed: closedAtFirst,
  viewKey,
  children,
}: {
  nodes: Record<string, TreeNode>;
  roots: { id: string; outline: boolean }[];
  title: string;
  count?: number;
  meta?: ReactNode;
  selected?: string;
  full?: boolean;
  swap?: boolean;
  openHref?: string;
  // Narrows the chart to the buying group. A position stays when it, or anyone under it, is in the group,
  // so everyone shown still hangs from the manager the provider gave them.
  groupOnly?: boolean;
  closed: string[];
  viewKey: string;
  children?: ReactNode;
}) {
  const replaces = Boolean(selected && full) || Boolean(swap);
  const [closed, keepClosed] = useState<string[]>(treeViews[viewKey] ?? closedAtFirst);
  const setClosed = (next: string[]) => keepClosed((treeViews[viewKey] = next));
  // The positions with someone from the account's people at or under them.
  const holds = useMemo(() => {
    const found = new Set<string>();
    const visit = (k: string): boolean => {
      let any = Boolean(nodes[k].person);
      for (const child of nodes[k].kids) if (nodes[child] && visit(child)) any = true;
      if (any) found.add(k);
      return any;
    };
    for (const root of roots) if (nodes[root.id]) visit(root.id);
    return found;
  }, [nodes, roots]);
  const shown = (k: string) => Boolean(nodes[k]) && (!groupOnly || holds.has(k));
  const kidsOf = (k: string) => nodes[k].kids.filter(shown);
  const managers = Object.keys(nodes).filter((k) => shown(k) && kidsOf(k).length > 0);
  const anyOpen = managers.some((k) => !closed.includes(k));
  // On its own tab the open person is brought into view, as on the chart above.
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!full || !selected) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    wrap.current?.querySelector('.node.selected')?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [full, selected]);
  const node = (k: string) => {
    const p = nodes[k],
      kids = kidsOf(k),
      open = !closed.includes(k),
      on = p.person != null && p.person === selected;
    return (
      <div className={'node' + (p.href ? ' rowlink' : '') + (p.person ? ' in-group' : '') + (p.vacant ? ' unknown' : '') + (on ? ' selected' : '')}>
        {p.portrait}
        <div className="node-body">
          {p.href ? (
            <Link className="stretch name" href={p.href} scroll={false} prefetch={false} replace={replaces} data-swap={replaces ? '' : undefined} aria-current={on ? 'true' : undefined}>
              {p.name}
            </Link>
          ) : (
            <span className="name">{p.name}</span>
          )}
          <span className="sub">{p.title}</span>
          {(p.role || p.tag || kids.length > 0) && (
            <div className="node-foot">
              {p.role ?? (p.tag ? <span className="node-tag">{p.tag}</span> : <span />)}
              {kids.length > 0 && (
                <button
                  className="reports"
                  aria-expanded={open}
                  aria-label={`${p.name}, ${kids.length} ${kids.length === 1 ? 'report' : 'reports'}`}
                  onClick={() => setClosed(open ? [...closed, k] : closed.filter((key) => key !== k))}
                >
                  {kids.length}
                  <Icon name={open ? 'down' : 'right'} size={12} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };
  // Everyone under a position, level by level. The first level under a branch is the column the chart
  // above draws. Deeper levels are indented under their own manager, so a report is never mistaken for
  // a colleague of the person it reports to.
  const below = (k: string, depth: number): ReactNode => {
    const kids = kidsOf(k);
    if (closed.includes(k) || !kids.length) return null;
    return (
      <ul className={'reports-list' + (depth > 1 ? ' deep' : '')}>
        {kids.map((child) => (
          <li key={child}>
            {node(child)}
            {below(child, depth + 1)}
          </li>
        ))}
      </ul>
    );
  };
  const heads = roots.filter((root) => shown(root.id));
  if (!heads.length && !children) return null;
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>
          <Icon name="org" />
          {title}
          {count != null && <span className="count">{count}</span>}
        </h2>
        {meta && <span className="panel-meta">{meta}</span>}
        <div className="panel-actions">
          {managers.length > 0 && (
            <button className="chip-link" onClick={() => setClosed(anyOpen ? [...managers] : [])}>
              {anyOpen ? 'Collapse all' : 'Expand all'}
            </button>
          )}
          {openHref && (
            <Link className="chip-link" href={openHref}>
              Full chart
              <Icon name="right" size={12} />
            </Link>
          )}
        </div>
      </header>
      <div className="surface">
        {heads.length > 0 && (
          <div className="tree-wrap" ref={wrap}>
            {heads.map((root) => {
              const branches = kidsOf(root.id),
                open = !closed.includes(root.id) && branches.length > 0;
              return (
                <div className={'tree' + (open ? '' : ' closed') + (root.outline ? ' outline' : '')} key={root.id}>
                  <div className="tree-root">{node(root.id)}</div>
                  {open && (
                    <ul className="branches">
                      {branches.map((k) => (
                        <li className="branch" key={k}>
                          {node(k)}
                          {below(k, 1)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- Sheet width
// The sheet's leading edge drags to resize it, and the same handle answers the keyboard. The chosen width is a
// preference: it is saved, applied before first paint by the script in app/layout.tsx, and outlives stepping
// and closing. The stylesheet clamps it to the room the canvas has, and a phone ignores it for a full-width sheet.
export function SheetResizer() {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [on, setOn] = useState(false);
  const [now, setNow] = useState(sheetWidth.base);
  const [most, setMost] = useState(sheetWidth.max);
  const sheet = () => ref.current?.parentElement ?? null;
  // The widest the sheet may be here: it always leaves part of the page in view.
  const limit = () => Math.max(sheetWidth.min, Math.min(sheetWidth.max, (document.querySelector('.canvas')?.clientWidth ?? innerWidth) - sheetWidth.room));
  const measure = useCallback(() => {
    setMost(limit());
    const panel = sheet();
    if (panel) setNow(Math.round(panel.getBoundingClientRect().width));
  }, []);
  const apply = (width: number, save = true) => {
    const next = Math.round(Math.min(limit(), Math.max(sheetWidth.min, width)));
    document.documentElement.style.setProperty('--sheet-width', next + 'px');
    setNow(next);
    setMost(limit());
    if (!save) return;
    try {
      localStorage.setItem(sheetWidth.key, String(next));
    } catch {
      /* Kept for this visit only. */
    }
  };
  useLayoutEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      document.documentElement.removeAttribute('data-resizing');
    };
  }, [measure]);
  const drag = (active: boolean) => {
    dragging.current = active;
    setOn(active);
    document.documentElement.toggleAttribute('data-resizing', active);
  };
  const fromPointer = (event: React.PointerEvent, save: boolean) => {
    const panel = sheet();
    if (panel) apply(panel.getBoundingClientRect().right - event.clientX, save);
  };
  return (
    <div
      ref={ref}
      className={'sheet-grip' + (on ? ' on' : '')}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-controls="sheet"
      aria-valuemin={sheetWidth.min}
      aria-valuemax={most}
      aria-valuenow={now}
      aria-valuetext={now + ' pixels wide'}
      title="Drag to resize. Arrow keys adjust, Enter resets."
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag(true);
      }}
      onPointerMove={(event) => dragging.current && fromPointer(event, false)}
      onPointerUp={(event) => {
        if (!dragging.current) return;
        drag(false);
        fromPointer(event, true);
      }}
      onPointerCancel={() => {
        if (!dragging.current) return;
        drag(false);
        measure();
      }}
      onDoubleClick={() => apply(sheetWidth.base)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 64 : 16;
        // The handle sits on the leading edge, so moving it left widens the sheet.
        const to: Record<string, number> = { ArrowLeft: now + step, ArrowRight: now - step, Home: limit(), End: sheetWidth.min, Enter: sheetWidth.base };
        if (!(event.key in to) || event.metaKey || event.ctrlKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        apply(to[event.key]);
      }}
    >
      <i />
    </div>
  );
}

// ---------------------------------------------------------------- Tool logo
// A product's logo from the Logo Link service. The service may hold none for a product, so an image that
// does not load gives way to the tool's letter instead of a broken picture. An image can fail before this
// has loaded in the browser, with nothing listening yet. One found finished with nothing drawn is asked
// for again, and only an error on that second ask counts: a drawing with no size of its own also reports
// no width, and it has loaded.
export function LogoImage({ src, size, letter }: { src: string; size: number; letter: string }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = ref.current;
    if (!image?.complete || image.naturalWidth > 0) return;
    const again = new Image();
    again.onerror = () => setFailed(true);
    again.src = src;
    return () => {
      again.onerror = null;
    };
  }, [src]);
  if (failed) return <>{letter}</>;
  // The mark is decoration beside the tool's name, which is what a screen reader hears.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt="" width={size} height={size} decoding="async" onError={() => setFailed(true)} />;
}

// ---------------------------------------------------------------- Row toolbar
// Appears when a row is hovered or holds focus: open the record, copy its link, open its source.
// Enter on the row already opens it, so the first tool is for the pointer and stays out of the tab order.
// `jump` marks a row whose record lives on another page, which opens from the top like any page change.
// `children` is a tool the row brings itself, such as a signal's “Draft outreach”. It leads, since it is
// the one that acts on the record and the rest only open it.
export function RowTools({ href, swap, source, sourceLabel = 'Open source', jump, children }: { href: string; swap?: boolean; source?: string; sourceLabel?: string; jump?: boolean; children?: ReactNode }) {
  const [copied, run] = useCopied();
  return (
    <span className="row-tools">
      {children}
      <Link className="tool" href={href} scroll={Boolean(jump)} prefetch={false} replace={swap} data-swap={swap ? '' : undefined} tabIndex={-1} aria-label="Open details">
        <Line name="panel" />
        <span className="tip" aria-hidden="true">
          Open details <kbd>↵</kbd>
        </span>
      </Link>
      <button className={'tool' + (copied ? ' done' : '')} aria-label="Copy link" onClick={() => run(new URL(href, location.href).href, 'Link copied')}>
        <Line name={copied ? 'check' : 'copy'} />
        <span className="tip" aria-hidden="true">
          {copied ? 'Copied' : 'Copy link'}
        </span>
      </button>
      {/* A source given by the address of its own page opens that page in a new tab. One given by an
          address in this app is its record, which opens beside the list. */}
      {source &&
        (/^https:\/\//.test(source) ? (
          <a className="tool" href={source} target="_blank" rel="noreferrer" aria-label={sourceLabel}>
            <Line name="out" />
            <span className="tip" aria-hidden="true">
              {sourceLabel}
            </span>
          </a>
        ) : (
          <Link className="tool" href={source} scroll={false} prefetch={false} aria-label={sourceLabel}>
            <Line name="out" />
            <span className="tip" aria-hidden="true">
              {sourceLabel}
            </span>
          </Link>
        ))}
    </span>
  );
}

// ---------------------------------------------------------------- Account search
// One dialog searches everything recorded for the account. It opens over the current page from the rail,
// the tab row or Command-K, and Escape hands focus back to wherever it was.
export type SearchEntry = {
  scope: string;
  key: string;
  title: string;
  details: string[];
  // Text the row shows only where it holds the search, such as the whole of a post (lib/search.ts).
  more?: string[];
  meta?: string;
  tag?: string;
  tone?: string;
  // The address of a portrait.
  photo?: string;
  initials?: string;
  href?: string;
  // Where “Open source” leads: a record in this app, or the address of the page a source was read from.
  source?: string;
};
const openSearch = () => window.dispatchEvent(new Event('account-search'));
export function SearchTrigger({ className, rail }: { className: string; rail?: boolean }) {
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  return rail ? (
    <button className={className} aria-label="Search account" title="Search account" aria-haspopup="dialog" onClick={openSearch}>
      <RailGlyph name="search" />
    </button>
  ) : (
    <button className={className} aria-haspopup="dialog" onClick={openSearch}>
      <Line name="search" size={14} />
      <span>Search account</span>
      <kbd aria-hidden="true">{mac ? '⌘K' : 'Ctrl K'}</kbd>
    </button>
  );
}
// Splits text around each match so the dialog can embolden it.
function Marked({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>;
  const parts: ReactNode[] = [];
  const low = text.toLowerCase();
  let from = 0;
  for (let at = low.indexOf(needle); at >= 0; at = low.indexOf(needle, from)) {
    parts.push(text.slice(from, at), <mark key={at}>{text.slice(at, at + needle.length)}</mark>);
    from = at + needle.length;
  }
  return (
    <>
      {parts}
      {text.slice(from)}
    </>
  );
}
// Semantic search also finds records that mean what was typed without holding its words. The sparkles
// control turns it off, and the choice is kept in this browser. It is on until someone turns it off.
const magicKey = 'search-magic';
// The pause in typing before the server is asked, how long the dialog waits for it, and how long it leaves
// the server alone after a failure that names no wait of its own. The wait is set in lib/search.ts with the
// time the server has, and is the longer of the two. Nothing typed waits on it: the matches on the text
// show at once, and typing on or closing the dialog ends the wait.
const semanticMs = { pause: 220, wait: semanticDeadline.browserMs, rest: 15_000 };
const answerKey = (path: string, asked: string) => path + '\n' + asked.toLowerCase();
// `semantic` is the address that answers a semantic search for this account. Without one the dialog is the
// search on the text typed, with no control for anything else.
export function AccountSearch({ entries, scopes, name, semantic }: { entries: SearchEntry[]; scopes: [string, string][]; name: string; semantic?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('all');
  // The row the arrow keys or the pointer last chose, by name. With none chosen the first row is current.
  // A name stays on its row when a semantic answer adds rows around it, where a position would not.
  const [picked, setPicked] = useState<string | null>(null);
  const [magic, setMagic] = useState(true);
  // Semantic answers by search, so an answer can only ever show under the search it was given for.
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  // Set after a failure, so the server is not asked again on every key while it cannot answer.
  const [resting, setResting] = useState(false);
  const rest = useRef(0);
  const dialog = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const needle = query.trim().toLowerCase();
  const scopeKeys = useMemo(() => scopes.map(([key]) => key), [scopes]);
  // The search worth asking the server about, or none: the dialog is closed, semantic search is off, or the
  // text typed is too short, a private contact, or a record's exact title.
  const ask = useMemo(() => (open && magic && semantic && !resting ? semanticQuery(query, entries) : ''), [open, magic, semantic, resting, query, entries]);
  const answer = ask && semantic ? answers[answerKey(semantic, ask)] : undefined;
  const pending = Boolean(ask) && !answer;
  // Matches arrive in the order they are listed: grouped by scope, the group with the best match first, so a
  // record's exact title is the first row. `shown` is that same order, so the highlighted row, the arrow keys
  // and Enter always agree on which result is meant. The matches on the text typed show at once. A semantic
  // answer adds its rows after them when it arrives, and moves none of them.
  const matched = useMemo(() => (answer ? semanticOrder(entries, needle, scopeKeys, answer) : searchOrder(entries, needle, scopeKeys)), [entries, needle, scopeKeys, answer]);
  const shown = scope === 'all' ? matched : matched.filter((e) => e.scope === scope);
  const groups = [...new Set(shown.map((e) => e.scope))];
  const active = Math.max(picked ? shown.findIndex((e) => entryId(e) === picked) : 0, 0);
  const current = shown[active];

  useEffect(() => {
    try {
      if (localStorage.getItem(magicKey) === 'off') setMagic(false);
    } catch {
      /* Storage can be unavailable. */
    }
    return () => clearTimeout(rest.current);
  }, []);
  // One request per pause in typing. Typing on, closing the dialog or turning semantic search off cancels
  // the one in flight, and the server cancels its own call with it. A failure leaves the list as it is.
  useEffect(() => {
    if (!ask || !semantic || answer) return;
    const control = new AbortController();
    let superseded = false;
    const pause = (seconds: number) => {
      setResting(true);
      clearTimeout(rest.current);
      rest.current = window.setTimeout(() => setResting(false), seconds > 0 ? Math.min(seconds, 300) * 1000 : semanticMs.rest);
    };
    const timer = window.setTimeout(async () => {
      const giveUp = window.setTimeout(() => control.abort(), semanticMs.wait);
      try {
        const response = await fetch(semantic, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: ask }), cache: 'no-store', signal: control.signal });
        const body = response.ok ? await response.json() : null;
        if (superseded) return;
        if (!Array.isArray(body?.ids)) return pause(Number(response.headers.get('retry-after')));
        const ids: string[] = body.ids.filter((id: unknown) => typeof id === 'string').slice(0, 50);
        setAnswers((held) => {
          const next = { ...held, [answerKey(semantic, ask)]: ids };
          const kept = Object.keys(next);
          if (kept.length > 40) delete next[kept[0]];
          return next;
        });
      } catch {
        // Superseded, or the server could not be reached in time. The matches on the text typed stand.
        if (!superseded) pause(0);
      } finally {
        clearTimeout(giveUp);
      }
    }, semanticMs.pause);
    return () => {
      superseded = true;
      clearTimeout(timer);
      control.abort();
    };
  }, [ask, semantic, answer]);
  const toggleMagic = () => {
    try {
      localStorage.setItem(magicKey, magic ? 'off' : 'on');
    } catch {
      /* Kept for this visit only. */
    }
    setMagic(!magic);
    input.current?.focus();
  };

  const close = useCallback((restore = true) => {
    setOpen(false);
    if (restore && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    opener.current = null;
  }, []);
  useEffect(() => {
    const show = () => {
      setOpen((was) => {
        if (!was) opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        return true;
      });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (document.documentElement.hasAttribute('data-search')) close();
      else show();
    };
    window.addEventListener('account-search', show);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('account-search', show);
      document.removeEventListener('keydown', onKey);
    };
  }, [close]);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-search', open);
    if (!open) return;
    setQuery('');
    setScope('all');
    setPicked(null);
    input.current?.focus({ preventScroll: true });
    return () => document.documentElement.removeAttribute('data-search');
  }, [open]);
  useEffect(() => {
    if (open) dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open, active, scope, needle]);

  if (!open) return null;
  const go = (entry: SearchEntry | undefined, toSource = false) => {
    if (!entry) return;
    const href = toSource ? entry.source : entry.href;
    if (href && /^https:\/\//.test(href)) {
      // A source given by the address of its own page opens that page in a new tab, as it does from a
      // row's tools, and the account stays where it was.
      window.open(href, '_blank', 'noopener,noreferrer');
      close();
    } else if (href) {
      close(false);
      router.push(href, { scroll: false });
    } else if (!toSource) {
      // A fact has no record to open, so Enter copies it.
      copyText(entry.title + ': ' + entry.details[0]).then((ok) => notify(ok ? entry.title + ' copied' : 'Copy is blocked in this browser'));
      close();
    }
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (shown.length) setPicked(entryId(shown[(active + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length]));
    } else if (event.key === 'Enter' && document.activeElement === input.current) {
      event.preventDefault();
      go(current, event.metaKey || event.ctrlKey);
    } else if (event.key === 'Tab') {
      // Focus stays inside the dialog: the field, then each scope.
      const stops = [...(dialog.current?.querySelectorAll<HTMLElement>('input, button:not([aria-disabled])') || [])];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      stops[(at + (event.shiftKey ? stops.length - 1 : 1)) % stops.length]?.focus();
    }
  };
  const count = (key: string) => (key === 'all' ? matched.length : matched.filter((e) => e.scope === key).length);
  return (
    <div className="search-layer" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div className="search-dialog" role="dialog" aria-modal="true" aria-label={'Search ' + name} ref={dialog} onKeyDown={onKeyDown}>
        <div className="search-field">
          <Line name="search" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={current ? 'search-' + current.scope + '-' + shown.indexOf(current) : undefined}
            aria-label={'Search ' + name}
            placeholder={'Search ' + name}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(null);
            }}
          />
          {semantic && (
            <button className="search-magic" aria-pressed={magic} aria-label="Semantic search" title="Semantic search" data-busy={pending ? '' : undefined} onClick={toggleMagic}>
              <Line name="sparkles" />
            </button>
          )}
          <button className="search-esc" aria-label="Close search" onClick={() => close()}>
            esc
          </button>
        </div>
        <div className="search-scopes" role="group" aria-label="Narrow results">
          {[['all', 'All'], ...scopes].map(([key, label]) => (
            <button
              key={key}
              aria-pressed={scope === key}
              aria-disabled={count(key) === 0 && scope !== key ? true : undefined}
              onClick={() => {
                if (count(key) === 0 && scope !== key) return;
                setScope(key);
                setPicked(null);
                input.current?.focus();
              }}
            >
              {label}
              <span>{count(key)}</span>
            </button>
          ))}
        </div>
        <div className="search-results" id="search-results" role="listbox" aria-label="Results" aria-busy={pending || undefined}>
          {/* Nothing holds the text typed. Until the semantic answer is in, that is not yet the result. */}
          {shown.length === 0 && (pending ? <p className="search-empty">Searching…</p> : <p className="search-empty">Nothing in {name} matches “{query.trim()}”.</p>)}
          {groups.map((key) => {
            const rows = shown.filter((e) => e.scope === key);
            return (
              <Fragment key={key}>
                <div className="search-group" role="presentation">
                  {scopes.find(([scopeKey]) => scopeKey === key)?.[1] ?? key}
                </div>
                {rows.map((entry) => {
                  const index = shown.indexOf(entry);
                  const on = entry === current;
                  // The line that holds the search, a passage of a source or the whole of a post among
                  // them, cut to the stretch around the match.
                  const detail = shownDetail(entry, needle);
                  return (
                    <div
                      key={entry.key}
                      id={'search-' + entry.scope + '-' + index}
                      className="search-row"
                      role="option"
                      aria-selected={on}
                      onMouseMove={() => !on && setPicked(entryId(entry))}
                      onClick={(event) => go(entry, event.metaKey || event.ctrlKey)}
                    >
                      {entry.photo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img className="portrait" src={entry.photo} alt="" width={22} height={22} />
                      ) : entry.initials ? (
                        <span className="portrait initials">{entry.initials}</span>
                      ) : (
                        <span className="search-dot">
                          <i className={entry.scope === 'facts' ? 'square' : entry.tone || undefined} />
                        </span>
                      )}
                      <span className="search-title">
                        <Marked text={entry.title} needle={needle} />
                      </span>
                      {entry.tag && <span className={('pill ' + (entry.tone || '')).trim()}>{entry.tag}</span>}
                      {detail && (
                        <span className="search-detail">
                          <Marked text={snippet(detail, needle)} needle={needle} />
                        </span>
                      )}
                      <span className="grow" />
                      {entry.meta && <span className="search-meta">{entry.meta}</span>}
                      {on && <kbd aria-hidden="true">↵</kbd>}
                    </div>
                  );
                })}
              </Fragment>
            );
          })}
        </div>
        <div className="search-foot" aria-hidden="true">
          <span>↑↓ Navigate</span>
          <span>↵ {current && !current.href ? 'Copy' : 'Open'}</span>
          {current?.source && <span>⌘↵ Open source</span>}
          <span className="grow" />
          <span>{name}</span>
        </div>
      </div>
    </div>
  );
}
