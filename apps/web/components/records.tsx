// Rows for each kind of record, and the inspector that opens them.
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  account,
  age,
  buyingGroup,
  contactCount,
  draftBasis,
  draftChannel,
  draftHref,
  draftLabel,
  draftParts,
  draftText,
  evidence,
  fallsDue,
  found,
  firstSentence,
  has,
  hasRecord,
  intentKeys,
  kindTone,
  nameFor,
  overviewPosts,
  people,
  postTool,
  posts,
  relatedPosts,
  relatedSignals,
  reportsOf,
  runFor,
  runs,
  section,
  shortDate,
  signalKeys,
  signalWhen,
  signals,
  sourceKind,
  sheetHref,
  sheetLabel,
  sheetStack,
  sourceName,
  tabLabel,
  type DraftOrigin,
  type SheetState,
  to,
  toolsUsed,
  topKey,
  vendors,
  workflows,
} from '../lib/model.ts';
import { CloseLink, CopyButton, CopyValue, OrgChart, Overlay, Questions, RowTools, SheetResizer, type OrgNode } from './client.tsx';
import { ContactValue, Dot, Icon, Line, Pill, Portrait, Role, SheetStepper, SourceIcon, Src, Stay, When, Who, srcHref, type Keep } from './parts.tsx';

// `sheet` is set on the overview, where a record's address is a query on the overview instead of its own tab.
type Ctx = { keep?: Keep; sheet?: boolean };

// ---------------------------------------------------------------- Org chart
// Renders each person on the server and hands the chart only what it needs to open and close branches.
// On its own tab the chart carries the tab's filter: `groupOnly` narrows it and `count` is who it then shows.
export function OrgPanel({ selected, full, keep, sheet, openHref, groupOnly, count }: Ctx & { selected?: string; full?: boolean; openHref?: string; groupOnly?: boolean; count?: number }) {
  const nodes: Record<string, OrgNode> = {};
  for (const k of Object.keys(people)) {
    nodes[k] = {
      name: people[k].name,
      title: people[k].title,
      href: sheet ? sheetHref({ person: k }) : to('org', k, keep),
      reports: people[k].reports,
      kids: reportsOf(k),
      inGroup: buyingGroup.includes(k),
      portrait: <Portrait k={k} />,
      role: <Role k={k} />,
    };
  }
  const seat = (
    <div className="node unknown">
      <span className="portrait vacant s32">
        <Icon name="person" />
      </span>
      <div className="node-body">
        <span className="name">Unknown</span>
        <span className="sub">{account.openSeat.title}</span>
        <div className="node-foot">
          <Src k={account.openSeat.evidence} keep={keep} />
        </div>
      </div>
    </div>
  );
  return (
    <OrgChart
      nodes={nodes}
      root="priya"
      branches={['marcus', 'dana', null, 'ingrid']}
      seat={seat}
      selected={selected}
      full={full}
      swap={sheet && Boolean(selected)}
      openHref={openHref}
      groupOnly={groupOnly}
      count={count}
    />
  );
}
// People the chart cannot place, because no reporting line is confirmed for them. A row opens the same
// inspector a node does, so the tab steps through everyone.
export const UnplacedRows = ({ keys, selected, keep }: Ctx & { keys: string[]; selected?: string }) => (
  <ul className="rows">
    {keys.map((k) => {
      const href = to('org', k, keep);
      return (
        <li className={'row rowlink person-row' + (selected === k ? ' selected' : '')} key={k}>
          <Portrait k={k} />
          <span className="c-name">
            <Stay className="stretch name" href={href} swap={Boolean(selected)} aria-current={selected === k ? 'true' : undefined}>
              {people[k].name}
            </Stay>
            <span className="sub">{people[k].title}</span>
          </span>
          <span className="c-role">
            <Role k={k} />
          </span>
          <span className="c-team">{people[k].team}</span>
          <RowTools href={href} swap={Boolean(selected)} />
        </li>
      );
    })}
  </ul>
);

// ---------------------------------------------------------------- Signals
// One row per signal, on the overview, on Intent and on a person's page. The strongest signal heads each list
// and carries a tag in place of a card of its own. `brief` is the overview's reading: the date, the signal and
// its type, with the source and the excerpt left to the inspector. `owner` adds who the signal belongs to.
// `jump` is set where the signal lives on another page, such as a person's own page.
// A deadline's date reads "Due 30 Jun". Every other signal shows the plain date it happened.
export function SignalRow({ k, selected, keep, sheet, jump, brief, owner }: Ctx & { k: string; selected?: string; jump?: boolean; brief?: boolean; owner?: boolean }) {
  const s = signals[k];
  const href = sheet ? sheetHref({ signal: k }) : to('intent', k);
  return (
    <li className={'row rowlink signal-row' + (brief ? ' brief' : '') + (selected === k ? ' selected' : '')}>
      <span className="c-date">
        <When date={s.date} label={signalWhen(k)} />
      </span>
      <span className="c-main">
        <span>
          {jump ? (
            <Link className="stretch" href={href} prefetch={false}>
              {s.title}
            </Link>
          ) : (
            <Stay className="stretch" href={href} swap={Boolean(selected)} aria-current={selected === k ? 'true' : undefined}>
              {s.title}
            </Stay>
          )}
          {s.qualifier && <span className="quiet"> {s.qualifier}</span>}
        </span>
        {k === topKey() && <TopTag />}
      </span>
      {owner && (
        <span className="c-owner">
          <Portrait k={s.person} size={20} />
          <span>{people[s.person].name}</span>
        </span>
      )}
      <span className="c-meta">
        <span className="c-type">
          <Pill tone={kindTone(s.kind)}>{s.kind}</Pill>
        </span>
        {!brief && (
          <span className="c-src">
            <Src k={s.evidence[0]} keep={keep} />
          </span>
        )}
      </span>
      <RowTools href={href} swap={Boolean(selected)} source={srcHref(s.evidence[0], keep)} jump={jump} />
    </li>
  );
}
export const SignalHead = ({ owner }: { owner?: boolean }) => (
  <div className="thead signal-head" aria-hidden="true">
    <span className="c-date">Date</span>
    <span className="c-main">Signal</span>
    {owner && <span className="c-owner">Owner</span>}
    <span className="c-type">Type</span>
    <span className="c-src">Source</span>
  </div>
);
export const NoSignals = () => <p className="blank">No intent signals recorded.</p>;

// ---------------------------------------------------------------- Posts
export const Via = ({ k }: { k: string }) => (
  <span className="via">
    <SourceIcon k={k} />
    {sourceKind(k) === 'x' && <span className="via-label">X · </span>}
    {sourceKind(k) === 'x' ? people[evidence[k].author].handle : evidence[k].source}
  </span>
);
export const ToolPill = ({ k }: { k: string }) => {
  const match = postTool(k);
  return match ? <Pill tone={match[1].signal === 'Pilot' ? 'amber' : ''}>{match[1].name}</Pill> : null;
};
// What a post bears on: the tool it mentions, or the top signal it is cited by.
const PostTag = ({ k }: { k: string }) => (postTool(k) ? <ToolPill k={k} /> : signals[topKey()]?.evidence.includes(k) ? <TopTag /> : null);
// The Posts tab has room for who is speaking and what the post bears on. The overview's compact row has neither.
export function PostRow({ k, compact, selected, keep, sheet }: Ctx & { k: string; compact?: boolean; selected?: string }) {
  const s = evidence[k];
  const href = sheet ? sheetHref({ post: k }) : to('posts', k, keep);
  const byline = (
    <>
      <span className="name">{people[s.author].name}</span>
      {!compact && <Role k={s.author} />}
      <Via k={k} />
      <span className="grow" />
      {!compact && <PostTag k={k} />}
      <When date={s.date} />
    </>
  );
  const text = (
    <Stay className="stretch post-text" href={href} swap={Boolean(selected)} aria-current={selected === k ? 'true' : undefined}>
      {s.quote}
    </Stay>
  );
  const tools = <RowTools href={href} swap={Boolean(selected)} source={srcHref(k, keep)} />;
  return compact ? (
    <li className={'row rowlink post compact' + (selected === k ? ' selected' : '')}>
      <div className="byline">
        <Portrait k={s.author} size={28} />
        {byline}
      </div>
      {text}
      {tools}
    </li>
  ) : (
    <li className={'row rowlink post' + (selected === k ? ' selected' : '')}>
      <Portrait k={s.author} />
      <div className="post-body">
        <div className="byline">{byline}</div>
        {text}
      </div>
      {tools}
    </li>
  );
}
// On a person's own page the author is already named, so the row leads with where it was posted.
export const OwnPostRow = ({ k, keep }: Ctx & { k: string }) => (
  <li className="row rowlink post compact">
    <div className="byline">
      <Via k={k} />
      <span className="grow" />
      <When date={evidence[k].date} />
    </div>
    <Link className="stretch post-text" href={to('posts', k)} prefetch={false}>
      {evidence[k].quote}
    </Link>
    <RowTools href={to('posts', k)} source={srcHref(k, keep)} jump />
  </li>
);

// ---------------------------------------------------------------- People
export const PeopleHead = () => (
  <div className="thead people-head" aria-hidden="true">
    <span className="c-person">Person</span>
    <span className="c-role">Role</span>
    <span className="c-context">Context</span>
    <span className="c-profiles">Profiles</span>
    <span className="c-email">Email</span>
    <span className="c-phone">Phone</span>
    <span className="c-chev" />
  </div>
);
export function PersonRow({ k, keep, sheet, selected }: Ctx & { k: string; selected?: string }) {
  const p = people[k];
  return (
    <li className={'row rowlink person-row' + (selected === k ? ' selected' : '')}>
      <Portrait k={k} />
      <span className="c-name">
        {sheet ? (
          <Stay className="stretch name" href={sheetHref({ person: k })} swap={Boolean(selected)} aria-current={selected === k ? 'true' : undefined}>
            {p.name}
          </Stay>
        ) : (
          // The profile keeps the list's search and filter, so its way back and its stepper stay inside that list.
          <Link className="stretch name" href={to('people', k, keep)}>
            {p.name}
          </Link>
        )}
        <span className="sub">{p.title}</span>
      </span>
      <span className="c-role">
        <Role k={k} />
      </span>
      <span className="c-context">{p.short}</span>
      <span className="c-profiles">
        {p.profiles.map((key: string) => (
          <Stay key={key} href={srcHref(key, keep)} aria-label={`${p.name}, ${evidence[key].source}`}>
            <SourceIcon k={key} size={sourceKind(key) === 'x' ? 14 : 15} />
          </Stay>
        ))}
      </span>
      <span className="c-email">
        <span className="cell-label">Email</span>
        <ContactValue value={p.email} label="Email" />
      </span>
      <span className="c-phone">
        <span className="cell-label">Phone</span>
        <ContactValue value={p.phone} label="Phone" />
      </span>
      <Icon name="right" size={14} className="chev" />
    </li>
  );
}
export const PeopleRows = ({ keys, head = true, keep, sheet, selected }: Ctx & { keys: string[]; head?: boolean; selected?: string }) => (
  <>
    {head && <PeopleHead />}
    <ul className="rows">
      {keys.map((k) => (
        <PersonRow k={k} keep={keep} sheet={sheet} selected={selected} key={k} />
      ))}
    </ul>
  </>
);
export const OpenSeat = ({ keep }: Ctx) => (
  <div className="open-seat">
    <span className="portrait vacant s32">
      <Icon name="person" />
    </span>
    <span className="c-name">
      <span className="name">Unknown</span>
      <span className="sub">{account.openSeat.title}</span>
    </span>
    <span className="grow">{account.openSeat.note}</span>
    <Src k={account.openSeat.evidence} keep={keep} />
  </div>
);
// Each field keeps its label, so a found value and a pending one read the same way. A found work value copies
// on click and carries its verified status. Pending and missing lookups say so instead.
export function ContactRows({ k }: { k: string }) {
  const p = people[k];
  const row = (label: string, value: string, copyAs: string) => (
    <li>
      <span className="quiet">{label}</span>
      <span className="value">
        {found(value) ? (
          <>
            <CopyValue value={value} label={copyAs} />
            <span className="ok">Verified</span>
          </>
        ) : (
          <ContactValue value={value} />
        )}
      </span>
    </li>
  );
  return (
    <ul className="kv contact">
      {row('Work email', p.email, 'Email')}
      {row('Work phone', p.phone, 'Phone')}
      <li>
        <span className="quiet">Personal email</span>
        <span className="value">
          <span className="none">Not looked up</span>
        </span>
      </li>
    </ul>
  );
}
// The profile counts the same two work fields the buying group's progress does. The personal email listed
// under them is not looked up, so it is not part of the count.
export const contactMeta = (k: string) => contactCount(k);
export const ProfileRows = ({ k, keep }: Ctx & { k: string }) => (
  <ul className="kv profiles">
    {people[k].profiles.map((key: string) => (
      <li key={key}>
        <SourceIcon k={key} size={sourceKind(key) === 'x' ? 14 : 15} />
        <Stay className="src grow" href={srcHref(key, keep)}>
          {evidence[key].path}
        </Stay>
        <When date={evidence[key].date} label={shortDate(evidence[key].date)} />
      </li>
    ))}
  </ul>
);
// The stronger action is the channel that can reach the person: email once a work address is found, LinkedIn until then.
// `from` is the signal or post an open draft was started from, so changing channel here keeps it.
export function DraftLinks({ k, small, stay, keep, from }: Ctx & { k: string; small?: boolean; stay?: boolean; from?: DraftOrigin }) {
  const A: any = stay ? Stay : Link;
  const lead = draftChannel(k);
  return (
    <>
      {[lead === 'email' ? 'linkedin' : 'email', lead].map((channel) => (
        <A className={'btn ' + (small ? 'sm' : '') + (channel === lead ? (small ? ' dark' : ' primary') : '')} href={draftHref(k, from, channel, keep)} key={channel}>
          {draftLabel[channel]}
        </A>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- Agentic tools
// A tool observed at the account: what was seen, then the source it rests on.
export function ToolRow({ k, selected, keep }: Ctx & { k: string; selected?: string }) {
  const t = toolsUsed[k],
    first = t.evidence[0];
  const href = to('tools', k, keep);
  return (
    <li className={'row rowlink tool-row' + (selected === k ? ' selected' : '')}>
      <span className="c-main">
        <span className="tool-name">
          <Dot signal={t.signal} />
          <Stay className="stretch name" href={href} swap={Boolean(selected)} aria-current={selected === k ? 'true' : undefined}>
            {t.name}
          </Stay>
        </span>
        <span className="sub">{t.summary}</span>
      </span>
      <span className="c-cite">
        <Src k={first} keep={keep} />
        <When date={evidence[first].date} label={shortDate(evidence[first].date)} />
      </span>
      <RowTools href={href} swap={Boolean(selected)} source={srcHref(first, keep)} />
    </li>
  );
}
// A vendor is product knowledge, not an observation, so its row carries no source or date.
export function VendorRow({ k, note, selected, swap }: { k: string; note?: string; selected?: string; swap?: boolean }) {
  const href = to('tools', k);
  return (
    <li className={'row rowlink tool-row' + (selected === k ? ' selected' : '')}>
      <span className="c-main">
        <Stay className="stretch name" href={href} swap={swap} aria-current={selected === k ? 'true' : undefined}>
          {vendors[k].name}
        </Stay>
        <span className="sub">{note || vendors[k].summary}</span>
      </span>
      <RowTools href={href} swap={swap} />
    </li>
  );
}

// The overview's reading of a tool: what was seen and how firmly, on one line. The tool's record is on its tab.
export function ToolLine({ k }: { k: string }) {
  const t = toolsUsed[k];
  const href = to('tools', k);
  return (
    <li className="row rowlink tool-line">
      <span className="c-tool">
        <Dot signal={t.signal} />
        <Link className="stretch name" href={href} prefetch={false}>
          {t.name}
        </Link>
      </span>
      <span className="c-main">{t.summary}</span>
      <span className="c-use">{t.signal}</span>
      <RowTools href={href} source={to('tools', k, { evidence: t.evidence[0] })} jump />
    </li>
  );
}

// ---------------------------------------------------------------- Record inspector
// One inspector opens every record, on the overview and on each tab. It shows one layer at a time: a record,
// or a source layered on it. Moves inside it replace its history entry, so the browser's Back closes it in
// one step, while its own back link walks down a layer.
type Back = { href: string; label: string };
type Frame = { closeHref: string; back?: Back; depth?: number; kind?: string };
function Sheet({ closeHref, back, depth, kind, focusKey, tabs, steps, children }: Frame & { focusKey: string; tabs?: ReactNode; steps?: ReactNode; children: ReactNode }) {
  return (
    <Overlay id="sheet" className="sheet" closeHref={closeHref} focusKey={focusKey} depth={depth ?? (back ? 1 : 0)}>
      <header className="sheet-bar">
        <div className="sheet-lead">
          {back ? (
            <Stay className="sheet-back" href={back.href} swap aria-label={'Back to ' + back.label}>
              <Line name="left" />
              <span>{back.label}</span>
            </Stay>
          ) : (
            (tabs ?? <span className="sheet-kind">{kind}</span>)
          )}
        </div>
        <div className="sheet-end">
          {steps}
          <i className="sheet-rule" aria-hidden="true" />
          <CloseLink href={closeHref} />
        </div>
      </header>
      <div className="sheet-body">{children}</div>
      <SheetResizer />
    </Overlay>
  );
}
// The overview keeps its open layers in the address: a source sits on a post, a post on a person, a person
// on a signal. The layer under the top one is where the back link leads.
const layerKind: Record<string, string> = { signal: 'Signal', person: 'Person', post: 'Post', evidence: 'Source' };
function overviewFrame(state: SheetState): Frame {
  const { top, under, below } = sheetStack(state);
  return {
    closeHref: to(),
    depth: Object.keys(below).length,
    back: under ? { href: sheetHref(below), label: sheetLabel(under, below[under]!) } : undefined,
    kind: layerKind[top!],
  };
}
// A link inside the inspector swaps its record in place. `page` marks one that leaves for another page.
const Go = ({ page, ...props }: React.ComponentProps<typeof Link> & { page?: boolean }) => (page ? <Link prefetch={false} {...props} /> : <Stay swap {...props} />);

type Row = [string, ReactNode] | null | false | undefined | '';
const SheetFields = ({ rows }: { rows: Row[] }) => (
  <dl className="sheet-fields">
    {rows.map((row) =>
      row ? (
        <div key={row[0]}>
          <dt>{row[0]}</dt>
          <dd>{row[1]}</dd>
        </div>
      ) : null,
    )}
  </dl>
);
const SheetSec = ({ title, n, children }: { title: string; n?: number; children: ReactNode }) => (
  <section className="sheet-sec">
    <h3>
      {title}
      {n != null && <span>{n}</span>}
    </h3>
    {children}
  </section>
);
const SheetWho = ({ k, href, note, page }: { k: string; href: string; note?: string; page?: boolean }) => (
  <span className="sheet-who">
    <Go className="who" href={href} page={page}>
      <Portrait k={k} size={20} />
      <span>{people[k].name}</span>
    </Go>
    {note && <span className="quiet">{note}</span>}
  </span>
);
const SourceLink = ({ k, href }: { k: string; href: string }) => (
  <Stay className="link" href={href} swap>
    {sourceName(k)}
    <Line name="out" size={12} />
  </Stay>
);
const OpenSource = ({ href }: { href: string }) => (
  <Stay className="btn primary lg" href={href} swap>
    Open source
    <Line name="out" size={14} />
  </Stay>
);
const CopyLink = () => (
  <CopyButton className="btn lg" done="Link copied">
    Copy link
  </CopyButton>
);
const Unknown = ({ children = 'Unknown' }: { children?: string }) => <span className="unknown">{children}</span>;
const TopTag = () => <Pill tone="blue">Top signal</Pill>;
// Sources as a list of cards. Each opens as the next layer of the inspector.
const SourceCards = ({ keys, href }: { keys: string[]; href: (key: string) => string }) => (
  <ul className="sheet-card">
    {keys.map((key) => (
      <li className="rel rowlink" key={key}>
        <div className="byline">
          <SourceIcon k={key} size={14} />
          <Stay className="stretch name" href={href(key)} swap>
            {sourceName(key)}
          </Stay>
          <span className="grow" />
          <When date={evidence[key].date} />
        </div>
        <p className="post-text">{evidence[key].context || evidence[key].quote}</p>
      </li>
    ))}
  </ul>
);

// ------------------------------------------------ Signal
// Where the inspector is open decides its addresses: the overview keeps the open record in the query,
// Intent keeps it in the path. Layers the overview stacks in place are other pages from a tab.
type SignalNav = {
  close: string;
  at: (k: string, view?: string) => string;
  source: (k: string, key: string) => string;
  person?: (k: string, person: string) => string;
  post?: (k: string, key: string) => string;
};
const signalOnOverview: SignalNav = {
  close: to(),
  at: (k, view) => sheetHref({ signal: k, view }),
  source: (k, key) => sheetHref({ signal: k, evidence: key }),
  person: (k, person) => sheetHref({ signal: k, person }),
  post: (k, key) => sheetHref({ signal: k, post: key }),
};
const signalOnIntent: SignalNav = {
  close: to('intent'),
  at: (k, view) => to('intent', k, { view }),
  source: (k, key) => to('intent', k, { evidence: key }),
};
// The same reading wherever it opens: the fields, the excerpt the signal rests on and the draft it leads to.
// The draft is written from this signal and goes out on the channel that can reach its owner. The workflow
// the signal bears on, with the pilot proposed for it, is one click away on Agentic tools.
function SignalInspector({ k, view, nav }: { k: string; view?: string; nav: SignalNav }) {
  const s = signals[k],
    first = s.evidence[0];
  const related = relatedSignals(k),
    cited = relatedPosts(k),
    n = related.length + cited.length;
  const onRelated = view === 'related' && n > 0;
  const upcoming = fallsDue(k);
  const w = has(workflows, s.workflow) ? workflows[s.workflow] : null;
  const tabs = (
    <nav className="sheet-tabs" aria-label="Signal views">
      <Stay href={nav.at(k)} replace aria-current={onRelated ? undefined : 'page'}>
        Summary
      </Stay>
      {n > 0 && (
        <Stay href={nav.at(k, 'related')} replace aria-current={onRelated ? 'page' : undefined}>
          Related
          <span>{n}</span>
        </Stay>
      )}
    </nav>
  );
  return (
    <Sheet closeHref={nav.close} focusKey={'signal:' + k} tabs={tabs} steps={<SheetStepper keys={intentKeys()} k={k} href={(key) => nav.at(key)} />}>
      <div className="sheet-head">
        <div>
          <Pill tone={kindTone(s.kind)}>{s.kind}</Pill>
        </div>
        <h2 id="sheet-title">
          {s.title}
          {s.qualifier && <span className="quiet"> {s.qualifier}</span>}
        </h2>
        <div className="sheet-actions">
          <OpenSource href={nav.source(k, first)} />
          <Link className="btn lg" href={draftHref(s.person, { signal: k })}>
            {draftLabel[draftChannel(s.person)]}
          </Link>
          <CopyLink />
        </div>
      </div>
      {!onRelated && (
        <SheetFields
          rows={[
            [upcoming ? 'Due' : 'Date', <When date={s.date} label={shortDate(s.date)} key="d" />],
            ['Source', <SourceLink k={first} href={nav.source(k, first)} key="s" />],
            [
              'Owner',
              nav.person ? (
                <SheetWho k={s.person} href={nav.person(k, s.person)} note={firstSentence(people[s.person].short)} key="o" />
              ) : (
                <SheetWho k={s.person} href={to('people', s.person)} page note={firstSentence(people[s.person].short)} key="o" />
              ),
            ],
            ['Team', people[s.person].team],
            w && [
              'Workflow',
              <span className="sheet-who" key="w">
                <Link className="link" href={to('tools', s.workflow)} prefetch={false}>
                  {w.name}
                </Link>
                <span className="quiet">{w.angle ? 'Proposed pilot' : w.fit}</span>
              </span>,
            ],
            ['Reading', s.reading],
            ['Unconfirmed', s.gap],
            ['In snapshot', account.snapshot],
          ]}
        />
      )}
      {!onRelated && (
        <SheetSec title="Excerpt">
          <blockquote className="sheet-quote">“{evidence[first].quote}”</blockquote>
        </SheetSec>
      )}
      {n > 0 && (
        <SheetSec title="Related" n={n}>
          <ul className="sheet-card">
            {related.map((o) => (
              <li className="rel rowlink" key={o}>
                <div className="rel-line">
                  {o === topKey() && <TopTag />}
                  <span className="quiet">
                    {shortDate(signals[o].date)} · {sourceName(signals[o].evidence[0])}
                  </span>
                  <span className="grow" />
                  <Line name="right" className="chev" />
                </div>
                <Stay className="stretch rel-title" href={nav.at(o)} swap>
                  {signals[o].title}
                </Stay>
                <div className="rel-who">
                  <Portrait k={signals[o].person} size={18} />
                  {people[signals[o].person].name}
                </div>
              </li>
            ))}
            {cited.map((key: string) => (
              <li className="rel rowlink" key={key}>
                <div className="byline">
                  <Portrait k={evidence[key].author} size={20} />
                  <span className="name">{people[evidence[key].author].name}</span>
                  <Via k={key} />
                  <span className="grow" />
                  <When date={evidence[key].date} />
                </div>
                <Stay className="stretch post-text" href={nav.post ? nav.post(k, key) : nav.source(k, key)} swap>
                  {evidence[key].quote}
                </Stay>
              </li>
            ))}
          </ul>
        </SheetSec>
      )}
      {onRelated && (
        <SheetSec title="Sources" n={s.evidence.length}>
          <SourceCards keys={s.evidence} href={(key) => nav.source(k, key)} />
        </SheetSec>
      )}
    </Sheet>
  );
}
export const SignalSheet = ({ k, view }: { k: string; view?: string }) => <SignalInspector k={k} view={view} nav={signalOnIntent} />;

// ------------------------------------------------ Person
type PersonNav = { at: (person: string) => string; source: (key: string) => string; post: (key: string) => string; postLeaves?: boolean };
// `from` is the signal the person was opened from on the overview. Their draft is then written from it.
function PersonBody({ k, nav, more, from }: { k: string; nav: PersonNav; more?: ReactNode; from?: DraftOrigin }) {
  const p = people[k],
    reports = reportsOf(k);
  const own = posts.filter((key) => evidence[key].author === k);
  const lead = draftChannel(k);
  const contact = (value: string, label: string) => (found(value) ? <CopyValue value={value} label={label} /> : <ContactValue value={value} />);
  return (
    <>
      <div className="sheet-head">
        <div className="sheet-id">
          <Portrait k={k} size={44} />
          <div>
            <div className="sheet-name">
              <h2 id="sheet-title">{p.name}</h2>
              <Role k={k} />
            </div>
            <p className="quiet">
              {p.title} · {account.name}
            </p>
          </div>
        </div>
        <p>{p.short}</p>
        <div className="sheet-actions">
          <Link className="btn primary lg" href={to('people', k)}>
            Open profile
          </Link>
          <Link className="btn lg" href={draftHref(k, from, lead)}>
            {draftLabel[lead]}
          </Link>
        </div>
      </div>
      <SheetFields
        rows={[
          ['Email', contact(p.email, 'Email')],
          ['Phone', contact(p.phone, 'Phone')],
          [
            'Profiles',
            <span className="sheet-profiles" key="p">
              {p.profiles.map((key: string) => (
                <Stay className="link" href={nav.source(key)} swap key={key}>
                  <SourceIcon k={key} size={sourceKind(key) === 'x' ? 13 : 14} />
                  {sourceKind(key) === 'x' ? 'X' : 'LinkedIn'}
                </Stay>
              ))}
            </span>,
          ],
          k !== 'priya' && [
            'Reports to',
            p.manager ? <SheetWho k={p.manager} href={nav.at(p.manager)} note={people[p.manager].title} key="m" /> : <span className="quiet" key="m">Unconfirmed</span>,
          ],
          p.reports && [
            'Direct reports',
            reports.length ? (
              <SheetWho k={reports[0]} href={nav.at(reports[0])} note={p.reports > 1 ? `and ${p.reports - 1} more` : undefined} key="r" />
            ) : (
              `${p.reports}, not identified`
            ),
          ],
          ['Team', p.team],
        ]}
      />
      {own.length > 0 && (
        <SheetSec title="Posts" n={own.length}>
          <ul className="sheet-card">
            {own.map((key) => (
              <li className="rel rowlink" key={key}>
                <div className="byline">
                  <span className="name">{sourceKind(key) === 'x' ? 'X' : evidence[key].source}</span>
                  {signals[topKey()]?.evidence.includes(key) && <TopTag />}
                  <span className="grow" />
                  <When date={evidence[key].date} />
                </div>
                <Go className="stretch post-text" href={nav.post(key)} page={nav.postLeaves}>
                  {evidence[key].quote}
                </Go>
              </li>
            ))}
          </ul>
        </SheetSec>
      )}
      {more}
    </>
  );
}
function OverviewPerson({ state }: { state: SheetState }) {
  const k = state.person!;
  const under: SheetState = { signal: state.signal };
  const nav: PersonNav = {
    at: (person) => sheetHref({ ...under, person }),
    source: (key) => sheetHref({ ...under, person: k, evidence: key }),
    post: (key) => sheetHref({ ...under, person: k, post: key }),
  };
  return (
    <Sheet {...overviewFrame(state)} focusKey={'person:' + k} steps={buyingGroup.includes(k) ? <SheetStepper keys={buyingGroup} k={k} href={nav.at} /> : null}>
      <PersonBody
        k={k}
        nav={nav}
        from={under}
        more={
          <p className="sheet-note">
            <Link className="link" href={to('org', k)}>
              Open in Org chart
            </Link>
          </p>
        }
      />
    </Sheet>
  );
}
// The org chart opens the same person inspector and steps through the chart in reading order. `keep` is the
// tab's filter, carried through every address the inspector uses. A post leaves for the Posts tab.
export function PersonSheet({ k, keep, keys = [] }: Ctx & { k: string; keys?: string[] }) {
  const at = (person: string) => to('org', person, keep);
  const nav: PersonNav = { at, source: (key) => to('org', k, { ...keep, evidence: key }), post: (key) => to('posts', key), postLeaves: true };
  return (
    <Sheet closeHref={to('org', null, keep)} focusKey={'person:' + k} kind="Person" steps={<SheetStepper keys={keys} k={k} href={at} />}>
      <PersonBody k={k} nav={nav} />
    </Sheet>
  );
}

// ------------------------------------------------ Post
type PostNav = { source: string; author: string; signal: (key: string) => string; leaves?: boolean };
function PostBody({ k, nav, more }: { k: string; nav: PostNav; more?: ReactNode }) {
  const s = evidence[k],
    p = people[s.author],
    tool = postTool(k);
  const linked = signalKeys().filter((key) => signals[key].evidence.includes(k));
  // The channel is the one that can reach the author, as on their profile, wherever the post itself appeared.
  const channel = draftChannel(s.author);
  return (
    <>
      <div className="sheet-head">
        <div className="sheet-id">
          <Portrait k={s.author} size={44} />
          <div>
            <div className="sheet-name">
              <h2 id="sheet-title">{p.name}</h2>
              <Role k={s.author} />
            </div>
            <p className="quiet">
              {p.title} · {account.name}
            </p>
          </div>
        </div>
        <p className="sheet-quote">{s.quote}</p>
        <div className="sheet-actions">
          <OpenSource href={nav.source} />
          <Link className="btn lg" href={draftHref(s.author, { post: k }, channel)}>
            {draftLabel[channel]}
          </Link>
          <CopyLink />
        </div>
      </div>
      <SheetFields
        rows={[
          ['Author', <SheetWho k={s.author} href={nav.author} page={nav.leaves} note={firstSentence(p.short)} key="a" />],
          ['Source', <span className="with-icon" key="s"><SourceIcon k={k} size={13} />{sourceKind(k) === 'x' ? 'X · ' + p.handle : s.source}</span>],
          ['Posted', <span key="d">{s.date} <span className="quiet">· {age(s.date)} before the snapshot</span></span>],
          tool && ['Tool', <Link className="link" href={to('tools', tool[0])} key="t">{tool[1].name}</Link>],
          linked.length > 0 && [
            linked.length > 1 ? 'Signals' : 'Signal',
            <span className="stacked" key="l">
              {linked.map((key) => (
                <Go className="link" href={nav.signal(key)} page={nav.leaves} key={key}>
                  {signals[key].title}
                </Go>
              ))}
            </span>,
          ],
          s.context && ['Notes', s.context],
        ]}
      />
      {more}
    </>
  );
}
function OverviewPost({ state }: { state: SheetState }) {
  const k = state.post!;
  const under: SheetState = { signal: state.signal, person: state.person };
  const alone = !state.signal && !state.person;
  const nav: PostNav = {
    source: sheetHref({ ...under, post: k, evidence: k }),
    author: sheetHref({ person: evidence[k].author }),
    signal: (key) => sheetHref({ signal: key }),
  };
  return (
    <Sheet {...overviewFrame(state)} focusKey={'post:' + k} steps={alone ? <SheetStepper keys={overviewPosts()} k={k} href={(key) => sheetHref({ post: key })} /> : null}>
      <PostBody
        k={k}
        nav={nav}
        more={
          <p className="sheet-note">
            <Link className="link" href={to('posts', k)}>
              Open in Posts
            </Link>
          </p>
        }
      />
    </Sheet>
  );
}
// On the Posts tab the inspector steps through the filtered list. The author and any signal are other pages.
export function PostSheet({ k, keep, keys = posts }: Ctx & { k: string; keys?: string[] }) {
  const nav: PostNav = {
    source: to('posts', k, { ...keep, evidence: k }),
    author: to('people', evidence[k].author),
    signal: (key) => to('intent', key),
    leaves: true,
  };
  return (
    <Sheet closeHref={to('posts', null, keep)} focusKey={'post:' + k} kind="Post" steps={<SheetStepper keys={keys} k={k} href={(key) => to('posts', key, keep)} />}>
      <PostBody k={k} nav={nav} />
    </Sheet>
  );
}

// ------------------------------------------------ Source
// A source is a saved snapshot. Its path is shown as text because the fixture has no live page behind it.
type Use = { href: string; label: string; where: string; page?: boolean };
function SourceBody({ k, author, uses }: { k: string; author: ReactNode; uses: Use[] }) {
  const s = evidence[k];
  return (
    <>
      <div className="sheet-head">
        <div>
          <Pill>{s.type}</Pill>
        </div>
        <h2 id="sheet-title">{sourceName(k)}</h2>
      </div>
      <SheetFields
        rows={[
          s.author && ['Author', author],
          ['Source', <span className="with-icon" key="s"><SourceIcon k={k} size={14} />{s.source}</span>],
          ['Date', s.date],
          ['Saved from', <span className="mono wrap-any" key="p">{s.path}</span>],
          s.context && ['Notes', s.context],
        ]}
      />
      <SheetSec title="Excerpt">
        <blockquote className="sheet-quote">“{s.quote}”</blockquote>
      </SheetSec>
      {uses.length > 0 && (
        <SheetSec title="Used in" n={uses.length}>
          <ul className="sheet-card">
            {uses.map(({ href, label, where, page }) => (
              <li className="rel rowlink use" key={href}>
                {page ? (
                  <Link className="stretch rel-title" href={href} prefetch={false}>
                    {label}
                  </Link>
                ) : (
                  <Stay className="stretch rel-title" href={href} swap={href.includes('?')}>
                    {label}
                  </Stay>
                )}
                <span className="quiet">{where}</span>
              </li>
            ))}
          </ul>
        </SheetSec>
      )}
      <p className="sheet-note quiet">Saved snapshot. The fixture has no live page to open.</p>
    </>
  );
}
function OverviewSource({ state }: { state: SheetState }) {
  const k = state.evidence!,
    s = evidence[k];
  const uses: Use[] = [
    ...(posts.includes(k) && state.post !== k ? [{ href: sheetHref({ post: k }), label: 'Post by ' + people[s.author].name, where: 'Posts' }] : []),
    ...signalKeys()
      .filter((key) => signals[key].evidence.includes(k) && state.signal !== key)
      .map((key) => ({ href: sheetHref({ signal: key }), label: signals[key].title, where: 'Intent' })),
    ...Object.entries(toolsUsed)
      .filter(([, t]) => t.evidence.includes(k))
      .map(([key, t]) => ({ href: to('tools', key), label: t.name, where: 'Agentic tools' })),
  ];
  return (
    <Sheet {...overviewFrame(state)} focusKey={'source:' + k}>
      <SourceBody k={k} author={s.author && <SheetWho k={s.author} href={sheetHref({ person: s.author })} note={people[s.author].title} />} uses={uses} />
    </Sheet>
  );
}
// On a tab or a person's page a source opens over the list, or as a layer on the open record. `back` is that
// record. Everything the source is used in is another page from here, apart from the record under it.
export function SourceSheet({ k, closeHref, back }: { k: string; closeHref: string; back?: Back }) {
  const s = evidence[k];
  const under = back?.href.split('?')[0];
  const uses: Use[] = [
    ...(posts.includes(k) ? [{ href: to('posts', k), label: 'Post by ' + people[s.author].name, where: tabLabel.posts }] : []),
    ...signalKeys()
      .filter((key) => signals[key].evidence.includes(k))
      .map((key) => ({ href: to('intent', key), label: signals[key].title, where: tabLabel.intent })),
    ...Object.entries(toolsUsed)
      .filter(([, t]) => t.evidence.includes(k))
      .map(([key, t]) => ({ href: to('tools', key), label: t.name, where: tabLabel.tools })),
  ]
    .filter((use) => use.href !== under)
    .map((use) => ({ ...use, page: true }));
  return (
    <Sheet closeHref={closeHref} back={back} kind="Source" focusKey={'source:' + k}>
      <SourceBody k={k} author={s.author && <SheetWho k={s.author} href={to('people', s.author)} page note={people[s.author].title} />} uses={uses} />
    </Sheet>
  );
}

// ------------------------------------------------ Tools, workflows and vendors
const toolTone = (k: string) => (toolsUsed[k].signal === 'Pilot' ? 'amber' : k === 'devin' ? 'blue' : '');
export function ToolSheet({ k, keep, keys = [] }: Ctx & { k: string; keys?: string[] }) {
  const t = toolsUsed[k],
    first = t.evidence[0],
    post = t.feedbackPost && evidence[t.feedbackPost];
  const at = (key: string) => to('tools', key, keep);
  const source = (key: string) => to('tools', k, { ...keep, evidence: key });
  const used = Object.entries(workflows).filter(([, w]) => w.tools.includes(k));
  return (
    <Sheet closeHref={to('tools', null, keep)} focusKey={'tool:' + k} kind={t.category} steps={<SheetStepper keys={keys} k={k} href={at} />}>
      <div className="sheet-head">
        <div>
          <Pill tone={toolTone(k)}>{t.signal}</Pill>
        </div>
        <h2 id="sheet-title">{t.name}</h2>
        <p>{t.summary}</p>
        <div className="sheet-actions">
          <OpenSource href={source(first)} />
          <CopyLink />
        </div>
      </div>
      <SheetFields
        rows={[
          ...t.details.map(([label, value]: [string, any]): Row => [
            label,
            value == null ? <Unknown key="u" /> : typeof value === 'object' ? <SheetWho k={value.person} href={to('people', value.person)} page note={people[value.person].title} key="w" /> : value,
          ]),
          used.length > 0 && [
            used.length > 1 ? 'Workflows' : 'Workflow',
            <span className="stacked" key="f">
              {used.map(([key, w]) => (
                <Stay className="link" href={at(key)} swap key={key}>
                  {w.name}
                </Stay>
              ))}
            </span>,
          ],
        ]}
      />
      {post && (
        <SheetSec title="Reactions" n={1}>
          <ul className="sheet-card">
            <li className="rel rowlink">
              <div className="byline">
                <Portrait k={post.author} size={20} />
                <span className="name">{people[post.author].name}</span>
                <Via k={t.feedbackPost} />
                <span className="grow" />
                <When date={post.date} />
              </div>
              <Stay className="stretch post-text full" href={source(t.feedbackPost)} swap>
                {post.quote}
              </Stay>
            </li>
          </ul>
        </SheetSec>
      )}
      <SheetSec title="Evidence" n={t.evidence.length}>
        <SourceCards keys={t.evidence} href={source} />
      </SheetSec>
      <SheetSec title="Open questions" n={t.questions.length}>
        <Questions scope={k} items={t.questions} />
      </SheetSec>
      {t.category === 'Cloud agent' && (
        <p className="sheet-note">
          <Link className="link" href={to('tools', 'comparisons')}>
            Vendor comparisons
          </Link>
        </p>
      )}
    </Sheet>
  );
}
export function WorkflowSheet({ k, keep }: Ctx & { k: string }) {
  const w = workflows[k];
  return (
    <Sheet closeHref={to('tools', null, keep)} focusKey={'workflow:' + k} kind="Workflow">
      <div className="sheet-head">
        <div>
          <Pill>{w.fit}</Pill>
        </div>
        <h2 id="sheet-title">{w.name}</h2>
        <p>{w.today}</p>
        <div className="sheet-actions">
          <CopyLink />
        </div>
      </div>
      <SheetFields
        rows={[
          ['Team', w.team === w.group ? w.team : w.team + ' · ' + w.group],
          ['Owner', w.owner ? <SheetWho k={w.owner} href={to('people', w.owner)} page note={people[w.owner].title} key="o" /> : <Unknown key="o" />],
          ['How it runs', w.mode],
          [
            'Tools',
            <span className="stacked" key="t">
              {w.tools.map((key: string) => (
                <Stay className="link" href={to('tools', key, keep)} swap key={key}>
                  {toolsUsed[key].name}
                </Stay>
              ))}
            </span>,
          ],
        ]}
      />
      {w.angle && (
        <SheetSec title="Proposed pilot">
          <p className="sheet-prose">{w.angle}</p>
        </SheetSec>
      )}
      <SheetSec title="Replacement or coexistence">
        <p className="sheet-prose">{w.uncertainty}</p>
      </SheetSec>
      <SheetSec title="Evidence" n={w.evidence.length}>
        <SourceCards keys={w.evidence} href={(key) => to('tools', k, { ...keep, evidence: key })} />
      </SheetSec>
      {w.next && (
        <SheetSec title="Open questions" n={1}>
          <Questions scope={k} items={[w.next]} />
        </SheetSec>
      )}
    </Sheet>
  );
}
// A vendor comparison cites the vendor's own pages, which are live and open in a new tab.
export function VendorSheet({ k }: { k: string }) {
  const v = vendors[k],
    w = workflows[v.workflow];
  return (
    <Sheet closeHref={to('tools', 'comparisons')} focusKey={'vendor:' + k} kind="Vendor comparison" steps={<SheetStepper keys={Object.keys(vendors)} k={k} href={(key) => to('tools', key)} />}>
      <div className="sheet-head">
        <div>
          <Pill>No confirmed use</Pill>
        </div>
        <h2 id="sheet-title">{v.name}</h2>
        <p>{v.summary}</p>
      </div>
      <SheetFields
        rows={[
          ['Halden deployment', <Unknown key="d">Unconfirmed</Unknown>],
          [
            'Overlapping workflow',
            <span className="sheet-who" key="w">
              <Link className="link" href={to('tools', v.workflow)}>
                {w.name}
              </Link>
              <span className="quiet">{w.team}</span>
            </span>,
          ],
        ]}
      />
      <SheetSec title="Product capabilities" n={v.references.length}>
        <ul className="sheet-card">
          {v.references.map((r: any) => (
            <li className="rel" key={r.url}>
              <h4 className="rel-title">{r.label}</h4>
              <p className="post-text full">{r.description}</p>
              <a className="link" href={r.url} target="_blank" rel="noreferrer">
                {r.citation}
                <Line name="out" size={12} />
              </a>
            </li>
          ))}
        </ul>
      </SheetSec>
    </Sheet>
  );
}

// ------------------------------------------------ Draft
// The channel is the inspector's tab. Nothing is sent from here: the draft is copied into the rep's own client.
// `keep` is the People list the profile was opened from, carried through every address the draft uses.
// `from` is the signal or post the draft was started from. It decides what the draft says and which sources it
// rests on, and it stays in the address through a change of channel and a visit to a source, so the copied
// text is always the one on screen.
export function DraftSheet({ k, channel, keep, from }: Ctx & { k: string; channel: string; from?: DraftOrigin }) {
  const p = people[k];
  const basis = draftBasis(k, from);
  const origin: DraftOrigin = { signal: basis.signal, post: basis.post };
  const option = (key: string, label: string) => (
    <Stay href={draftHref(k, origin, key, keep)} replace aria-current={key === channel ? 'page' : undefined}>
      {label}
    </Stay>
  );
  const tabs = (
    <nav className="sheet-tabs" aria-label="Channel">
      {option('email', 'Email')}
      {option('linkedin', 'LinkedIn note')}
    </nav>
  );
  return (
    <Sheet closeHref={to('people', k, keep)} focusKey="draft" tabs={tabs}>
      <div className="sheet-head">
        <h2 id="sheet-title">
          {channel === 'email' ? 'Email' : 'LinkedIn note'} to {p.name}
        </h2>
        <div className="sheet-actions">
          <CopyButton className="btn primary lg" text={draftText(k, channel, origin)} done="Draft copied">
            Copy draft
          </CopyButton>
          <span className="sheet-state">Not sent</span>
        </div>
      </div>
      <SheetFields
        rows={[
          [
            'To',
            // A found work address is verified. A pending or missing one says so, and no address is invented.
            channel === 'email' && found(p.email) ? (
              <span className="sheet-to" key="t">
                <span className="with-icon">
                  <Portrait k={k} size={18} />
                  {p.email}
                </span>
                <span className="ok">Verified</span>
              </span>
            ) : (
              <span className="with-icon" key="t">
                <Portrait k={k} size={18} />
                {channel === 'email' ? <span className="none">Work email {p.email.toLowerCase()}</span> : <span className="wrap-any">{evidence[p.profiles[0]].path}</span>}
              </span>
            ),
          ],
          ['From', account.rep.name],
          channel === 'email' && ['Subject', <b key="s">{basis.subject}</b>],
          // What the draft was started from, with the way back to it.
          basis.signal && [
            'Signal',
            <Link className="link" href={to('intent', basis.signal)} prefetch={false} key="o">
              {signals[basis.signal].title}
            </Link>,
          ],
          basis.post && [
            'Post',
            <Link className="link" href={to('posts', basis.post)} prefetch={false} key="o">
              {(sourceKind(basis.post) === 'x' ? 'X' : evidence[basis.post].source) + ' · ' + shortDate(evidence[basis.post].date)}
            </Link>,
          ],
        ]}
      />
      <div className="draft-letter">
        {draftParts(k, channel, origin).map((text, i) => (
          <p key={i}>{text}</p>
        ))}
      </div>
      <SheetSec title="Based on" n={basis.evidence.length}>
        <SourceCards keys={basis.evidence} href={(key) => to('people', k, { ...keep, draft: channel, ...origin, evidence: key })} />
      </SheetSec>
    </Sheet>
  );
}

// ------------------------------------------------ Research run
export function RunSheet({ k }: { k: string }) {
  const r = runFor(k),
    replay = k === 'replay';
  const outputs: [string, string][] = r.outputs.map(([name, key]: [string, string]) => [section(name), key]).filter(([name, key]: [string, string]) => hasRecord(name, key));
  return (
    <Sheet
      closeHref={to('activity')}
      focusKey={'run:' + k}
      kind="Research run"
      steps={<SheetStepper keys={[...(replay ? ['replay'] : []), ...Object.keys(runs)]} k={k} href={(key) => to('activity', key)} />}
    >
      <div className="sheet-head">
        <div>
          <span className="status">
            <i className="dot ok" />
            Completed
          </span>
        </div>
        <h2 id="sheet-title">{r.name}</h2>
        <p>{r.summary}</p>
        <div className="sheet-actions">
          <CopyLink />
        </div>
      </div>
      <SheetFields
        rows={[
          ['Type', replay ? 'Local replay of the saved snapshot' : 'Recorded research run'],
          [replay ? 'Snapshot' : 'Started', r.date + ', ' + r.time + ' CT'],
        ]}
      />
      <SheetSec title="Steps" n={r.steps.length}>
        <ol className="steps">
          {r.steps.map((step: string) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </SheetSec>
      <SheetSec title="Records" n={outputs.length}>
        <ul className="sheet-card">
          {outputs.map(([name, key]) => (
            <li className="rel rowlink use" key={name + key}>
              <Link className="stretch rel-title" href={to(name, key)} prefetch={false}>
                {nameFor(name, key)}
              </Link>
              <span className="quiet">{tabLabel[name]}</span>
            </li>
          ))}
        </ul>
      </SheetSec>
      <SheetSec title="Sources" n={r.evidence.length}>
        <SourceCards keys={r.evidence} href={(key) => to('activity', k, { evidence: key })} />
      </SheetSec>
    </Sheet>
  );
}

// ------------------------------------------------ Overview
// The overview shows the top layer of its address: a signal, the person behind it, a post or a saved source.
export function OverviewSheet({ state }: { state: SheetState }) {
  const { top } = sheetStack(state);
  if (top === 'evidence') return <OverviewSource state={state} />;
  if (top === 'post') return <OverviewPost state={state} />;
  if (top === 'person') return <OverviewPerson state={state} />;
  if (top === 'signal') return <SignalInspector k={state.signal!} view={state.view} nav={signalOnOverview} />;
  return null;
}
