// Shared, server-rendered building blocks. Class names match app/globals.css.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { age, found, initials, parseDate, people, sourceKind, sourceName, to } from '../lib/model.ts';
import { CopyValue } from './client.tsx';
import { Glyph, Icon, Line } from './icons.tsx';

export { Glyph, Icon, Line };
export const SourceIcon = ({ k, size = 12 }: { k: string; size?: number }) =>
  sourceKind(k) === 'doc' ? <Icon name="doc" size={size} /> : <Glyph name={sourceKind(k)} size={size} />;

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
    {children ?? sourceName(k)}
  </Stay>
);
export const When = ({ date, label }: { date: string; label?: string }) => (
  <time dateTime={parseDate(date).iso} title={date}>
    {label ?? age(date)}
  </time>
);
export const Portrait = ({ k, size = 32 }: { k: string; size?: number }) =>
  people[k].photo ? (
    // Portraits are small local files, so plain images avoid an optimizer round trip.
    // eslint-disable-next-line @next/next/no-img-element
    <img className={'portrait s' + size} src={`/profile-${people[k].photo}.jpg`} alt="" width={size} height={size} decoding="async" />
  ) : (
    <span className={'portrait initials s' + size} aria-hidden="true">
      {initials(people[k].name)}
    </span>
  );
const roleTone: Record<string, string> = { Champion: 'dark', Security: 'amber', 'Devin admin': 'blue' };
export const Pill = ({ children, tone = '' }: { children: ReactNode; tone?: string }) => (
  <span className={('pill ' + (tone || '')).trim()}>{children}</span>
);
export const Role = ({ k }: { k: string }) => <Pill tone={roleTone[people[k].role]}>{people[k].role}</Pill>;
export const Count = ({ n }: { n: number }) => <span className="count">{n}</span>;
export const Dot = ({ signal = '' }: { signal?: string }) => (
  <i className={'dot' + (signal === 'Pilot' ? ' amber' : signal === 'Unknown' || signal === 'Unconfirmed' ? ' hollow' : '')} />
);
export const Who = ({ k, size = 18, className = 'who', href, children }: { k: string; size?: number; className?: string; href?: string; children?: ReactNode }) => (
  <Link className={className} href={href ?? to('people', k)} prefetch={false} scroll={!href}>
    <Portrait k={k} size={size} />
    <span>{children ?? people[k].name}</span>
  </Link>
);
// A lookup still to come. The ring and bar animate only while a refresh runs. The words stay for anyone not
// watching the motion.
export const Lookup = ({ children = 'Pending lookup' }: { children?: ReactNode }) => (
  <span className="lookup">
    <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="4" />
    </svg>
    <span>{children}</span>
    <i aria-hidden="true" />
  </span>
);
// A found email or phone copies on click. Pending and missing lookups show their state instead.
export const ContactValue = ({ value, label }: { value: string; label?: string }) =>
  found(value) ? (
    label ? (
      <CopyValue value={value} label={label} />
    ) : (
      <span className="mono">{value}</span>
    )
  ) : value === 'Pending lookup' ? (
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
export function Panel({ title, kind, n, meta, action, className, children }: { title: string; kind?: string; n?: number; meta?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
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
