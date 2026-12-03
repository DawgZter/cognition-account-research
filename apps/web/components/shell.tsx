// Page chrome shared by the account views.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { account, base, confirmedTools, contactFields, evidence, filters, found, has, one, people, posts, searchIndex, searchScopes, signalKeys, tabs, to, toolsUsed } from '../lib/model.ts';
import { AccountSearch, CopyButton, RefreshButton, RefreshStatus, RefreshSync, SearchTrigger, TabBar } from './client.tsx';
import { Line, RailGlyph } from './icons.tsx';
import { Glyph, Stay, type Keep } from './parts.tsx';

export type Search = Promise<Record<string, string | string[] | undefined>>;
// Reads the parts of the address every view understands. Unknown filters fall back to the full list.
export async function readSearch(searchParams: Search, sectionName?: string) {
  const sp = await searchParams;
  const source = one(sp.evidence);
  if (source && !has(evidence, source)) notFound();
  const q = one(sp.q);
  const filter = sectionName && has(filters[sectionName], one(sp.filter)) ? one(sp.filter) : '';
  const keep: Keep = {};
  if (q) keep.q = q;
  if (filter) keep.filter = filter;
  return { q, filter, keep, source, draft: one(sp.draft), view: one(sp.view), sp };
}

const Sep = () => (
  <span className="sep" aria-hidden="true">
    ›
  </span>
);
// The workspace frame: a service rail beside one rounded canvas, as in the Cognition desktop apps.
// On a phone the rail gives way to the top bar.
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <nav className="app-rail" aria-label="Workspace">
        <Link className="rail-mark" href={base} aria-label="Cognition GTM research">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cognition.svg" alt="" width={20} height={20} />
        </Link>
        <SearchTrigger rail className="rail-btn" />
        <Link className="rail-btn" href={base} aria-current="true" aria-label={account.name} title={account.name}>
          <RailGlyph name="home" />
        </Link>
      </nav>
      <div className="canvas">{children}</div>
      <div className="frame" aria-hidden="true" />
      <AccountSearch entries={searchIndex()} scopes={searchScopes} name={account.name} />
      <RefreshSync href={to('activity', 'replay')} snapshot={account.snapshot} />
    </>
  );
}
const HeadTools = ({ icons }: { icons?: boolean }) => (
  <>
    <RefreshStatus snapshot={account.snapshot} href={to('activity')} />
    <CopyButton className="btn" done="Link copied">
      {icons && <Line name="link" size={14} />}
      Copy link
    </CopyButton>
    <RefreshButton />
  </>
);
// Account views carry these actions in their header on a desktop, so the bar is only theirs on a phone.
// Pages with a trail keep it at every width.
export function TopBar({ trail }: { trail?: ReactNode }) {
  return (
    <div className={'topbar' + (trail ? ' ruled' : ' plain')}>
      <div className="wrap topbar-in">
        <nav className="crumbs" aria-label="Breadcrumb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cognition.svg" alt="Cognition" width={20} height={23} />
          <span className="crumb-root">GTM research</span>
          <Sep />
          {trail || (
            <Link className="here" href={base}>
              {account.name}
            </Link>
          )}
        </nav>
        <div className="top-actions">
          {/* A phone has no rail, so its search button lives here. */}
          <SearchTrigger rail className="top-search" />
          <HeadTools />
        </div>
      </div>
    </div>
  );
}
// The tab bar runs in the browser. It gets its labels, addresses and counts here, so it never loads the fixture.
export function AccountTabs() {
  const counts: Record<string, number> = { intent: signalKeys().length, people: Object.keys(people).length, posts: posts.length };
  return <TabBar home={base} name={account.name} snapshot={account.snapshot} tabs={tabs.map(([key, label]) => ({ key, label, href: to(key), count: counts[key] }))} />;
}
// `keep` is the search and filter of the People list the profile was opened from, so People returns to that list.
export const PersonTrail = ({ name, keep }: { name: string; keep?: Keep }) => (
  <>
    <span className="with-icon">
      <Glyph name="halden" size={18} />
      <Link href={base}>{account.name}</Link>
    </span>
    <Sep />
    <Link href={to('people', null, keep)}>People</Link>
    <Sep />
    <span className="here" aria-current="page">
      {name}
    </span>
  </>
);
// Identity first, then each fact under its own label. Actions sit apart on the right, and the tab row below
// carries search. Contact progress belongs to the buying group on a desktop; a phone keeps it up here.
export function AccountHeader() {
  const contact = contactFields();
  const resolved = contact.filter(found).length;
  const named = account.summary.tools.slice(0, 2).map(([k]: [string]) => toolsUsed[k].name);
  const facts: [string, ReactNode, string?][] = [
    ['Website', account.domain],
    ...account.facts,
    ['Agentic tools', <Link href={to('tools')} key="t">{named.join(', ')} +{confirmedTools().length - named.length}</Link>, 'narrow-only'],
  ];
  return (
    <header className="account">
      <div className="wrap">
        <div className="identity">
          <div className="company">
            <Glyph name="halden" size={48} className="mark" />
            <div>
              <h1>{account.name}</h1>
              <p>{account.description}</p>
            </div>
          </div>
          <div className="head-tools">
            <HeadTools icons />
          </div>
          <Link className="progress" href={to('people', null, { filter: 'gaps' })}>
            <span>
              Finding contacts{' '}
              <b>
                {resolved} of {contact.length}
              </b>
            </span>
            <span className="bar" aria-hidden="true">
              <i style={{ width: (resolved / contact.length) * 100 + '%' }} />
            </span>
          </Link>
        </div>
        <dl className="facts">
          {facts.map(([k, v, only]) => (
            <div key={k} className={only}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}
// Filters replace the current entry, so Back leaves the list instead of walking through each filter.
// `keep` is anything else the list is narrowed by, such as one author on Posts, so a filter adds to it.
export function Chips({ sectionName, total, filter, q, keep }: { sectionName: string; total: string[]; filter: string; q: string; keep?: Keep }) {
  const options: [string, string, ((k: string) => boolean) | null][] = [
    ['', 'All', null],
    ...Object.entries(filters[sectionName]).map(([key, [label, test]]): [string, string, (k: string) => boolean] => [key, label, test]),
  ];
  return (
    <nav className="chips" aria-label="Filter">
      {options.map(([key, label, test]) => (
        <Stay className="chip" href={to(sectionName, null, { ...keep, q, filter: key })} replace key={key || 'all'} aria-current={key === filter ? 'true' : undefined}>
          {label}
          <span>{test ? total.filter(test).length : total.length}</span>
        </Stay>
      ))}
    </nav>
  );
}
export const Foot = () => (
  <footer className="foot">
    <div className="wrap">Fictional account data and sample portraits · Snapshot {account.snapshot}</div>
  </footer>
);
export function Missing() {
  return (
    <>
      <TopBar
        trail={
          <span className="here" aria-current="page">
            Record not found
          </span>
        }
      />
      <main id="content" tabIndex={-1}>
        <div className="wrap body">
          <div className="page-head">
            <h2>Record not found</h2>
          </div>
          <Link className="back" href={base}>
            Account overview
          </Link>
        </div>
      </main>
      <Foot />
    </>
  );
}
