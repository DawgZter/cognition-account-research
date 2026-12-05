// Shared, server-rendered building blocks. Class names match app/globals.css.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LOOKING_UP, PENDING, found, initials, parseDate } from '../lib/model.ts';
import { model } from '../lib/scope.ts';
import type { ToolMark } from '../lib/tool-logos.ts';
import { CopyValue, LogoImage } from './client.tsx';
import { Glyph, Icon, Line } from './icons.tsx';

export { Glyph, Icon, Line };
// An account's own mark: the glyph drawn for it, its logo, or the first letter of its name.
export type AccountMark = { glyph?: string; logo?: string; letter?: string };
export function Mark({ mark, size = 48, className = '' }: { mark: AccountMark; size?: number; className?: string }) {
  if (mark.glyph) return <Glyph name={mark.glyph} size={size} className={className} />;
  if (mark.logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={(className + ' logo-mark').trim()} src={mark.logo} alt="" width={size} height={size} />
    );
  return (
    <span className={(className + ' monogram').trim()} style={{ width: size, height: size, fontSize: Math.round(size / 2.6) }} aria-hidden="true">
      {mark.letter}
    </span>
  );
}
// An agentic tool's mark: its product's logo on a white tile, or the first letter of its name on a grey one.
// The letter is what shows when no logo is known for the tool, or when the logo does not load.
export function ToolLogo({ mark, size = 32 }: { mark: ToolMark; size?: number }) {
  return (
    <span className="tool-mark" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden="true">
      {/* Keyed by its address, so stepping from one tool to the next never keeps the last one's failure. */}
      {mark.logo ? <LogoImage src={mark.logo} size={size} letter={mark.letter} key={mark.logo} /> : mark.letter}
    </span>
  );
}
// A source on the account's own site carries the account's mark.
export function SourceIcon({ k, size = 12 }: { k: string; size?: number }) {
  const { account, sourceKind } = model();
  const kind = sourceKind(k);
  if (kind === 'doc') return <Icon name="doc" size={size} />;
  return kind === 'company' ? <Mark mark={account.mark} size={size} /> : <Glyph name={kind} size={size} />;
}

// Links that keep the reader where they are. Records open beside the list, so the page must not jump.
// `swap` replaces the open record in history instead of stacking another entry behind it.
// Dense record links skip viewport prefetch. The seven account tabs are the ones prefetched in full.
export const Stay = ({ swap, ...props }: React.ComponentProps<typeof Link> & { swap?: boolean }) => (
  <Link scroll={false} prefetch={false} {...props} replace={swap || props.replace} data-swap={swap || props.replace ? '' : undefined} />
);
// A source opens over the current page. `keep` carries the page's own search and filter.
export type Keep = Record<string, string>;
export const srcHref = (k: string, keep: Keep = {}) => '?' + new URLSearchParams({ ...keep, evidence: k });
export const Src = ({ k, keep, children }: { k: string; keep?: Keep; children?: ReactNode }) => (
  <Stay className="src" href={srcHref(k, keep)}>
    {children ?? model().sourceName(k)}
  </Stay>
);
export const When = ({ date, label }: { date: string; label?: string }) => (
  <time dateTime={parseDate(date).iso} title={date}>
    {label ?? model().age(date)}
  </time>
);
// A portrait, or initials when none is on record. `src` is the image's address on this server.
// `lazy` is for long lists, such as an org chart of several hundred people.
export const Face = ({ src, name, size = 32, lazy }: { src?: string | null; name: string; size?: number; lazy?: boolean }) =>
  src ? (
    // Portraits are small files served by this app, so plain images avoid an optimizer round trip.
    // eslint-disable-next-line @next/next/no-img-element
    <img className={'portrait s' + size} src={src} alt="" width={size} height={size} loading={lazy ? 'lazy' : undefined} decoding="async" />
  ) : (
    <span className={'portrait initials s' + size} aria-hidden="true">
      {initials(name)}
    </span>
  );
export function Portrait({ k, size = 32 }: { k: string; size?: number }) {
  const { people, portrait } = model();
  return <Face src={portrait(k)} name={people[k].name} size={size} />;
}
const roleTone: Record<string, string> = { Champion: 'dark', Security: 'amber', 'Devin admin': 'blue' };
export const Pill = ({ children, tone = '' }: { children: ReactNode; tone?: string }) => (
  <span className={('pill ' + (tone || '')).trim()}>{children}</span>
);
// A person's part in the purchase. An account can set the pill's tone itself, as a researched account does to
// tell a role with a cited source from one read off a job title. No role on record shows no pill.
export function Role({ k }: { k: string }) {
  const p = model().people[k];
  return p.role ? <Pill tone={p.roleTone ?? roleTone[p.role]}>{p.role}</Pill> : null;
}
export const Count = ({ n }: { n: number }) => <span className="count">{n}</span>;
// How firmly a tool is known to be used. A pilot is amber. A tool that is only named, only reported by
// someone else, or no longer used is hollow, as an unknown is.
const hollowSignals = ['Unknown', 'Unconfirmed', 'Mentioned', 'Reported', 'Declined'];
export const Dot = ({ signal = '' }: { signal?: string }) => <i className={'dot' + (signal === 'Pilot' ? ' amber' : hollowSignals.includes(signal) ? ' hollow' : '')} />;
export const Who = ({ k, size = 18, className = 'who', href, children }: { k: string; size?: number; className?: string; href?: string; children?: ReactNode }) => (
  <Link className={className} href={href ?? model().to('people', k)} prefetch={false} scroll={!href}>
    <Portrait k={k} size={size} />
    <span>{children ?? model().people[k].name}</span>
  </Link>
);
// A lookup still to settle. One that is waiting is still: a dashed ring and its words. `busy` is a lookup
// running now, and only then do the ring and bar move. The sample's local replay moves every waiting lookup
// while it plays. The words stay for anyone not watching the motion.
export const Lookup = ({ children = PENDING, busy }: { children?: ReactNode; busy?: boolean }) => (
  <span className={'lookup' + (busy ? ' busy' : '')}>
    <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="4" />
    </svg>
    <span>{children}</span>
    <i aria-hidden="true" />
  </span>
);
// A found email or phone copies on click. A lookup running now or still waiting shows as that, and one that
// has ended shows how it ended, in plain words.
export const ContactValue = ({ value, label }: { value: string; label?: string }) =>
  found(value) ? (
    label ? (
      <CopyValue value={value} label={label} />
    ) : (
      <span className="mono">{value}</span>
    )
  ) : value === LOOKING_UP ? (
    <Lookup busy>{LOOKING_UP}</Lookup>
  ) : value === PENDING ? (
    <Lookup />
  ) : (
    <span className="none">{value}</span>
  );
export const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link className="chip-link" href={href}>
    {children}
    <Icon name="right" size={12} />
  </Link>
);
// `tools` is what narrows the panel's list, such as the Signals tab's filter: under the heading, above the surface.
export function Panel({ title, kind, n, meta, action, tools, className, children }: { title: string; kind?: string; n?: number; meta?: ReactNode; action?: ReactNode; tools?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={('panel ' + (className || '')).trim()}>
      <header className="panel-head">
        <h2>
          {kind && <Icon name={kind} />}
          {title}
          {n != null && <Count n={n} />}
        </h2>
        {meta && <span className="panel-meta">{meta}</span>}
        {action}
      </header>
      {tools}
      <div className="surface">{children}</div>
    </section>
  );
}
// Steps through the open list without closing the inspector: "2 of 6", then the two arrows.
// J and K do the same from the keyboard.
export function SheetStepper({ keys, k, href }: { keys: string[]; k: string; href: (key: string) => string }) {
  const i = keys.indexOf(k);
  if (i < 0 || keys.length < 2) return null;
  const side = (j: number, step: 'prev' | 'next', label: string) =>
    j >= 0 && j < keys.length ? (
      <Stay className="tool" href={href(keys[j])} swap data-step={step} aria-label={label} title={`${label} (${step === 'prev' ? 'K' : 'J'})`}>
        <Line name={step === 'prev' ? 'up' : 'down'} />
      </Stay>
    ) : (
      <span className="tool off" aria-hidden="true">
        <Line name={step === 'prev' ? 'up' : 'down'} />
      </span>
    );
  return (
    <nav className="sheet-steps" aria-label="Step through records">
      <span>
        {i + 1} of {keys.length}
      </span>
      {side(i - 1, 'prev', 'Previous')}
      {side(i + 1, 'next', 'Next')}
    </nav>
  );
}
