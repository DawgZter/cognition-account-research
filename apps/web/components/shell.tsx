// Page chrome shared by every account view, for the sample account and for accounts researched from a domain.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { found, has, one, type Model } from '../lib/model.ts';
import { model, modelIfAny } from '../lib/scope.ts';
import { semanticHref } from '../lib/semantic.ts';
import { AccountSearch, ContactLabel, CopyButton, RefreshButton, RefreshStatus, RefreshSync, SearchTrigger, TabBar } from './client.tsx';
import { Line, RailGlyph } from './icons.tsx';
import { LivePoller, LiveRefreshButton } from './live-client.tsx';
import { Mark, Stay, type Keep } from './parts.tsx';
import { SendReview } from './review-client.tsx';

export type Search = Promise<Record<string, string | string[] | undefined>>;
// Reads the parts of the address every view understands. Unknown filters fall back to the full list.
export async function readSearch(searchParams: Search, sectionName?: string) {
  const { evidence, filters } = model();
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
// On a phone the rail gives way to the top bar. `m` is the account the canvas shows. The pages around the
// accounts (the entry page, an address with no account) have none: no account search, and the rail's
// search button leads to the domain field instead. `home` marks the entry page itself.
export function AppShell({ children, m, home }: { children: ReactNode; m?: Model | null; home?: boolean }) {
  return (
    <>
      <nav className="app-rail" aria-label="Workspace">
        <Link className="rail-mark" href="/" aria-label="Cognition GTM research">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cognition.svg" alt="" width={20} height={20} />
        </Link>
        {m ? (
          <SearchTrigger rail className="rail-btn" />
        ) : (
          <Link className="rail-btn" href="/#research" aria-label="Find an account" title="Find an account">
            <RailGlyph name="search" />
          </Link>
        )}
        <Link className="rail-btn" href="/" aria-current={home ? 'page' : 'true'} aria-label="Accounts" title="Accounts">
          <RailGlyph name="home" />
        </Link>
      </nav>
      <div className="canvas">{children}</div>
      <div className="frame" aria-hidden="true" />
      {m && <AccountSearch entries={m.searchIndex()} scopes={m.searchScopes} name={m.account.name} semantic={semanticHref(m.base)} />}
      {/* The sample replays its saved snapshot. A researched account re-reads its record instead: every few
          seconds while research runs or org chart photos are still arriving, and now and then at rest to
          learn whether the record has moved on since the page was rendered. */}
      {m && !m.live && <RefreshSync href={m.to('activity', 'replay')} snapshot={m.account.snapshot} />}
      {m?.live && <LivePoller active={m.live.reading} version={m.live.version} stateHref={m.live.stateHref} />}
      {/* A rep who asked for drafts with the research is shown the review of the draft here when it is
          ready, and sends from it. It draws nothing until then, and asks nothing in a browser that is
          no rep's. A read-only copy has no agent to make a review. */}
      {m?.live && !m.live.unavailable && <SendReview href={m.base + '/review'} active={m.live.active} />}
    </>
  );
}
// The status, the link and Refresh. The sample's refresh replays its snapshot in the browser. A researched
// account's starts real research for its domain, and its status is that run's.
const HeadTools = ({ icons }: { icons?: boolean }) => {
  const { account, live, to } = model();
  return (
    <>
      <RefreshStatus snapshot={account.snapshot} href={to('activity')} run={live?.run} />
      <CopyButton className="btn" done="Link copied">
        {icons && <Line name="link" size={14} />}
        Copy link
      </CopyButton>
      {live ? <LiveRefreshButton domain={live.domain} active={live.active} unavailable={live.unavailable} /> : <RefreshButton />}
    </>
  );
};
// Account views carry these actions in their header on a desktop, so the bar is only theirs on a phone.
// Pages with a trail keep it at every width. A page with no account has no actions to carry.
export function TopBar({ trail }: { trail?: ReactNode }) {
  const m = modelIfAny();
  return (
    <div className={'topbar' + (trail ? ' ruled' : ' plain')}>
      <div className="wrap topbar-in">
        <nav className="crumbs" aria-label="Breadcrumb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cognition.svg" alt="Cognition" width={20} height={23} />
          <Link className="crumb-root" href="/">
            GTM research
          </Link>
          <Sep />
          {trail ||
            (m && (
              <Link className="here" href={m.base}>
                {m.account.name}
              </Link>
            ))}
        </nav>
        {m && (
          <div className="top-actions">
            {/* A phone has no rail, so its search button lives here. */}
            <SearchTrigger rail className="top-search" />
            <HeadTools />
          </div>
        )}
      </div>
    </div>
  );
}
// The tab bar runs in the browser. It gets its labels, addresses and counts here, so it never loads the account's data.
// Every account has the same tabs. A section nothing is collected for says so on its own tab.
export function AccountTabs() {
  const { account, base, people, signalKeys, tabs, to } = model();
  const counts: Record<string, number> = { signals: signalKeys().length, people: Object.keys(people).length };
  return (
    <TabBar
      home={base}
      name={account.name}
      tabs={tabs.map(([key, label]) => ({ key, label, href: to(key), count: counts[key] }))}
      mark={<Mark mark={account.mark} size={22} />}
      actions={<HeadTools />}
    />
  );
}
// `keep` is the search and filter of the People list the profile was opened from, so People returns to that list.
export const PersonTrail = ({ name, keep }: { name: string; keep?: Keep }) => {
  const { account, base, to } = model();
  return (
    <>
      <span className="with-icon">
        <Mark mark={account.mark} size={18} />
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
};
// The buying group's contact coverage: how many of its work emails and phones are found. It leads to the
// people still short of one. An account with nobody in the group yet has none to show.
// At rest it is a still count of an outcome, whatever share was found. It is drawn as work in progress
// only while a lookup for one of those fields is running.
export function ContactProgress({ className, href, stay }: { className: 'progress' | 'contact-progress'; href: string; stay?: boolean }) {
  const { contactBusy, contactFields, live } = model();
  const contact = contactFields();
  if (!contact.length) return null;
  const resolved = contact.filter(found).length;
  const busy = contactBusy();
  const contactLabel = <ContactLabel busy={busy} replay={!live} />;
  const bar = (
    <span className={'bar' + (busy ? ' busy' : '')} aria-hidden="true">
      <i style={{ width: (resolved / contact.length) * 100 + '%' }} />
    </span>
  );
  // The header's progress on a phone reads as a line with the bar under it. A section's has the bar leading.
  const inside =
    className === 'progress' ? (
      <>
        <span>
          {contactLabel}{' '}
          <b>
            {resolved} of {contact.length}
          </b>
        </span>
        {bar}
      </>
    ) : (
      <>
        {bar}
        {contactLabel}
        <span className="quiet">
          {resolved} of {contact.length} fields
        </span>
      </>
    );
  return stay ? (
    <Stay className={className} href={href} replace>
      {inside}
    </Stay>
  ) : (
    <Link className={className} href={href}>
      {inside}
    </Link>
  );
}
// Identity first, then each fact under its own label. Actions sit apart on the right, and the tab row below
// carries search. Contact progress belongs to the buying group on a desktop; a phone keeps it up here.
export function AccountHeader() {
  const { account, confirmedTools, facts: accountFacts, to, toolsUsed } = model();
  const named = account.summary.tools.slice(0, 2).map(([k]: [string]) => toolsUsed[k].name);
  const facts: [string, ReactNode, string?][] = accountFacts().map(([label, value, href]): [string, ReactNode] => [
    label,
    // A fact with an address of its own, such as a real company's site, opens it in a new tab.
    href ? (
      <a href={href} target="_blank" rel="noreferrer" key={label}>
        {value}
      </a>
    ) : (
      value
    ),
  ]);
  if (named.length) facts.push(['Agentic tools', <Link href={to('tools')} key="t">{named.join(', ')} +{confirmedTools().length - named.length}</Link>, 'narrow-only']);
  return (
    <header className="account">
      <div className="wrap">
        <div className="identity">
          <div className="company">
            <Mark mark={account.mark} size={48} className="mark" />
            <div>
              <h1>{account.name}</h1>
              <p>{account.description}</p>
            </div>
          </div>
          <div className="head-tools">
            <HeadTools icons />
          </div>
          <ContactProgress className="progress" href={to('people', null, { filter: 'gaps' })} />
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
// `keep` is anything else the list is narrowed by, so a filter adds to it.
export function Chips({ sectionName, total, filter, q, keep }: { sectionName: string; total: string[]; filter: string; q: string; keep?: Keep }) {
  const { filters, to } = model();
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
// What an account has to say about its own data, such as the sample's being fictional. An account with
// nothing to add has no foot: the header already names it and carries its snapshot or its run's status.
export const Foot = () => {
  const m = modelIfAny();
  return m?.account.footnote ? (
    <footer className="foot">
      <div className="wrap">
        {m.account.footnote} · Snapshot {m.account.snapshot}
      </div>
    </footer>
  ) : null;
};
// An address that names nothing. Inside an account it leads back to the account. Anywhere else it leads to
// the accounts, and never borrows an account's chrome.
export function Missing({ title = 'Record not found', back }: { title?: string; back?: { href: string; label: string } }) {
  const m = modelIfAny();
  const way = back ?? (m ? { href: m.base, label: 'Account overview' } : { href: '/', label: 'All accounts' });
  return (
    <>
      <TopBar
        trail={
          <span className="here" aria-current="page">
            {title}
          </span>
        }
      />
      <main id="content" tabIndex={-1}>
        <div className="wrap body">
          <div className="page-head">
            <h2>{title}</h2>
          </div>
          <Link className="back" href={way.href}>
            {way.label}
          </Link>
        </div>
      </main>
      <Foot />
    </>
  );
}
