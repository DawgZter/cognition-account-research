// Rows for each kind of record, and the inspector that opens them.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { draftLabel, firstSentence, found, has, kindTone, section, sheetStack, shortDate, tabLabel, type DraftOrigin, type FeedFilter, type FeedOption, type ReportingTree as TreeData, type SheetState, type SignalPost, type Suggestion, type TierBand, type TierCard, type TierChart, type ToolProduct } from '../lib/model.ts';
import { model } from '../lib/scope.ts';
import { fullText } from '../lib/source-text.ts';
import { CloseLink, CopyButton, CopyValue, OrgChart, Overlay, Questions, ReportingTree, RowTools, SheetResizer, type OrgNode, type TreeNode } from './client.tsx';
import { OutreachDeck, OutreachDraft, OutreachSlide, OutreachSlides, type DraftCopy } from './outreach-client.tsx';
import { ContactValue, Dot, Face, Glyph, Icon, Line, More, Panel, Pill, Portrait, Role, SheetStepper, SourceIcon, Src, Stay, ToolLogo, When, Who, srcHref, type Keep } from './parts.tsx';

// `sheet` is set on the overview, where a record's address is a query on the overview instead of its own tab.
type Ctx = { keep?: Keep; sheet?: boolean };

// ---------------------------------------------------------------- Org chart
// Renders each person on the server and hands the chart only what it needs to open and close branches.
// On its own tab the chart carries the tab's filter: `groupOnly` narrows it and `count` is who it then shows.
// An account researched from a domain draws the tree a provider states for it, when one was read. With no
// such tree there are no reporting lines to draw, and its overview shows a slice of its tier rows instead.
export function OrgPanel({ selected, full, keep, sheet, openHref, groupOnly, count }: Ctx & { selected?: string; full?: boolean; openHref?: string; groupOnly?: boolean; count?: number }) {
  const { account, buyingGroup, people, reportsOf, sheetHref, to } = model();
  if (account.org.kind === 'tiers') return account.org.tree ? <TreePanel selected={selected} sheet={sheet} openHref={openHref} /> : <TierPreview selected={selected} />;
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
  const seat = account.openSeat && (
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
      root={account.org.root}
      branches={account.org.branches}
      seat={seat}
      // On its own tab the chart is named for the team it draws.
      title={full ? people[account.org.root].team : 'Org chart'}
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
export const UnplacedRows = ({ keys, selected, keep }: Ctx & { keys: string[]; selected?: string }) => {
  const { people, to } = model();
  return (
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
};

// ---------------------------------------------------------------- Org chart without reporting lines
// An account researched from a domain knows where people sit, by department and tier or only by title, and
// not who reports to whom. Its chart is the same person cards in rows, with nothing connecting them. A card
// for someone in the account's people opens their inspector. Anyone else is a name and a title.
function TierNode({ card, href, selected }: { card: TierCard; href: (key: string) => string; selected?: string }) {
  const { people } = model();
  const on = card.person != null && card.person === selected;
  const role = card.person ? people[card.person].role : '';
  return (
    <div className={'node' + (card.person ? ' rowlink in-group' : '') + (on ? ' selected' : '')}>
      <Face src={card.photo} name={card.name} lazy />
      <div className="node-body">
        {card.person ? (
          <Stay className="stretch name" href={href(card.person)} swap={Boolean(selected)} aria-current={on ? 'true' : undefined}>
            {card.name}
          </Stay>
        ) : (
          <span className="name">{card.name}</span>
        )}
        <span className="sub">{card.title}</span>
        {(role || card.tag) && (
          <div className="node-foot">
            {role ? <Role k={card.person!} /> : <span />}
            {card.tag && <span className="node-tag">{card.tag}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
type ShownBand = TierBand & { more?: { count: number; group: string } };
function TierRows({ bands, href, selected }: { bands: ShownBand[]; href: (key: string) => string; selected?: string }) {
  const { to } = model();
  return (
    <div className="tiers">
      {bands.map((band) => (
        <div className="tier" key={band.label}>
          <span className="tier-label">{band.label}</span>
          <div className="tier-nodes">
            {band.cards.map((card) => (
              <TierNode card={card} href={href} selected={selected} key={card.id} />
            ))}
            {band.more && (
              <Link className="tier-more" href={to('org', null, { dept: band.more.group })}>
                {band.more.count} more
              </Link>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
// The overview's slice of the chart: people in rows by what the account groups them by, the buying group
// leading. Each row's own label says what the grouping is. A chart with nobody to show says why instead.
function TierPreview({ selected }: { selected?: string }) {
  const { account, sheetHref, to } = model();
  const chart: TierChart = account.org;
  return (
    <Panel title="Org chart" kind="org" action={chart.available || chart.preview.length ? <More href={to('org')}>Open</More> : null}>
      {chart.preview.length ? (
        <TierRows bands={chart.preview} href={(key) => sheetHref({ person: key })} selected={selected} />
      ) : (
        <p className="blank">{chart.available ? 'The people list holds nobody to show here yet.' : chart.blank}</p>
      )}
    </Panel>
  );
}
// The reporting lines a provider states, as the expandable tree the sample's chart is. On the overview it is
// the Org chart block, a card opens the person's sheet there, and the block leads to the tab. On the tab it
// is the first panel, above the roster it replaces none of. A position that is someone in the account's
// people opens their inspector. Any other is a name and a title, as the provider gives them.
// Under the tree sit the positions the provider's chart holds without a line, in a row of their own.
function TreePanel({ selected, full, sheet, keep, openHref, groupOnly }: Ctx & { selected?: string; full?: boolean; openHref?: string; groupOnly?: boolean }) {
  const { account, base, people, sheetHref, to } = model();
  const tree: TreeData = account.org.tree;
  const href = (key: string) => (sheet ? sheetHref({ person: key }) : to('org', key, keep));
  const nodes: Record<string, TreeNode> = {};
  for (const [id, card] of Object.entries(tree.nodes))
    nodes[id] = {
      name: card.name,
      title: card.title,
      href: card.person ? href(card.person) : undefined,
      person: card.person,
      kids: card.kids,
      vacant: card.vacant,
      tag: card.tag,
      portrait: card.vacant ? (
        <span className="portrait vacant s32">
          <Icon name="person" />
        </span>
      ) : (
        <Face src={card.photo} name={card.name} lazy />
      ),
      // No role on record shows no pill, and leaves the card without an empty foot.
      role: card.person && people[card.person].role ? <Role k={card.person} /> : null,
    };
  const loose = groupOnly ? tree.loose.filter((card) => card.person) : tree.loose;
  return (
    <ReportingTree
      nodes={nodes}
      roots={tree.roots}
      title="Org chart"
      // The tab counts the positions the chart holds, or how many of them are the buying group's.
      count={full ? (groupOnly ? tree.inGroup : tree.count) : undefined}
      selected={selected}
      full={full}
      swap={sheet && Boolean(selected)}
      openHref={openHref}
      groupOnly={groupOnly}
      closed={full ? tree.closed.full : tree.closed.overview}
      viewKey={base + (full ? '#tab' : '#overview')}
    >
      {loose.length > 0 && <TierRows bands={[{ label: 'No reporting line', cards: loose }]} href={href} selected={selected} />}
    </ReportingTree>
  );
}
// How many people a department shows on the full chart before it offers the rest.
const TIER_PREVIEW = 12;
const takeCards = (bands: TierBand[], most: number) => {
  let left = most;
  return bands
    .map((band) => {
      const cards = band.cards.slice(0, Math.max(0, left));
      left -= cards.length;
      return { ...band, cards };
    })
    .filter((band) => band.cards.length);
};
// The Org chart tab for such an account. `dept` narrows it to one department and `groupOnly` to the buying
// group. Both live in the address, and `keep` carries them through the inspector.
export function TierOrg({ selected, dept, groupOnly, keep }: { selected?: string; dept: string; groupOnly: boolean; keep: Keep }) {
  const { account, to } = model();
  const chart: TierChart = account.org;
  const href = (key: string) => to('org', key, keep);
  // The reporting tree, when a provider states one, leads the tab, with no line about where it came from.
  // It is the whole company's, so a department filter, which narrows the rows, sets it aside.
  const tree = chart.tree;
  const lines = tree && !dept && (
    <>
      <TreePanel selected={selected} full keep={keep} groupOnly={groupOnly} />
      {/* The buying group's people the provider's chart does not name. They are shown as that, with no line. */}
      {tree.unplaced.length > 0 && chart.available && (
        <Panel title="Reporting line not stated" kind="people" n={tree.unplaced.length}>
          <TierRows bands={[{ label: 'Buying group', cards: tree.unplaced }]} href={href} selected={selected} />
        </Panel>
      )}
    </>
  );
  if (!chart.available)
    return (
      <>
        {lines}
        <p className="org-meta">{chart.blank}</p>
        {chart.groups.map((group) => (
          <Panel title={chart.title} kind="org" n={group.count} meta={chart.meta} key={group.name}>
            <TierRows bands={group.bands} href={href} selected={selected} />
          </Panel>
        ))}
      </>
    );
  const cards = chart.groups.flatMap((group) => group.bands.flatMap((band) => band.cards));
  const inGroup = cards.filter((card) => card.person).length;
  const groups = chart.groups
    .filter((group) => !dept || group.name === dept)
    .map((group) => {
      const bands = groupOnly
        ? group.bands.map((band) => ({ ...band, cards: band.cards.filter((card) => card.person) })).filter((band) => band.cards.length)
        : dept || !chart.grouped
          ? group.bands
          : takeCards(group.bands, TIER_PREVIEW);
      return { ...group, bands, shown: bands.reduce((n, band) => n + band.cards.length, 0) };
    })
    .filter((group) => group.shown);
  return (
    <>
      <div className="toolbar">
        <nav className="chips" aria-label="Filter">
          <Stay className="chip" href={to('org')} replace aria-current={!dept && !groupOnly ? 'true' : undefined}>
            All<span>{cards.length}</span>
          </Stay>
          {inGroup > 0 && (
            <Stay className="chip" href={to('org', null, { filter: 'buying' })} replace aria-current={groupOnly ? 'true' : undefined}>
              Buying group<span>{inGroup}</span>
            </Stay>
          )}
          {chart.grouped &&
            chart.groups.map((group) => (
              <Stay className="chip" href={to('org', null, { dept: group.name })} replace key={group.name} aria-current={dept === group.name ? 'true' : undefined}>
                {group.name}
                <span>{group.count}</span>
              </Stay>
            ))}
        </nav>
        {/* Only a list that is not whole has anything to say here: how many of the provider's count are shown. */}
        {chart.note && <p className="org-meta">{chart.note}</p>}
      </div>
      {lines}
      {groups.map((group) => (
        <Panel
          title={chart.grouped ? group.name : chart.title}
          kind="org"
          n={chart.grouped ? group.count : group.shown}
          meta={chart.meta}
          key={group.name}
          action={chart.grouped && !dept && !groupOnly && group.count > group.shown ? <More href={to('org', null, { dept: group.name })}>All {group.count}</More> : null}
        >
          <TierRows bands={group.bands} href={href} selected={selected} />
        </Panel>
      ))}
      {!dept && (chart.grouped || !groupOnly) && chart.unplaced.cards.length > 0 && (
        <Panel title={chart.unplaced.title} kind="people" n={chart.unplaced.cards.length}>
          <TierRows bands={[{ label: 'Buying group', cards: chart.unplaced.cards }]} href={href} selected={selected} />
        </Panel>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Signals
// One row per signal, on the overview, on Intent and on a person's page. The strongest signal heads each list
// and carries a tag in place of a card of its own. `brief` is the overview's reading: the date, the signal and
// its type, with the source and the excerpt left to the inspector. `owner` adds who the signal belongs to.
// `jump` is set where the signal lives on another page, such as a person's own page.
// A deadline's date reads "Due 30 Jun". Every other signal shows the plain date it happened.
//
// A signal rests on one source or on several, and stays one row either way. The row names the source it
// leads with and carries the mark of every other place the signal rests on, each a way to that source.
// `feed` is what the Signals tab is narrowed by (lib/model.ts): the row then leads with its first source
// from the place asked for, and its own address keeps the narrowing, so the inspector opens and steps
// inside the narrowed list.
//
// A signal that rests on a post on X says so in the row itself, under its title: “X post”, who wrote it,
// and the post's own opening words (PostLine, below). It is still the one row, with its own type, whether
// it rests on one post or on four. The overview's reading leaves the line to the Signals tab.
//
// Every row can be drafted from: a button at its end where the row has the room, and the same action
// among its tools (SignalDraft, below).
export function SignalRow({ k, selected, keep, sheet, jump, brief, owner, feed }: Ctx & { k: string; selected?: string; jump?: boolean; brief?: boolean; owner?: boolean; feed?: FeedFilter }) {
  const { feedKeep, people, sheetHref, signalAlso, signalLead, signalPost, signalWhen, signals, sourceName, sourceOpen, to, topKey } = model();
  const s = signals[k];
  const within = feedKeep(feed);
  const href = sheet ? sheetHref({ signal: k }) : to('intent', k, within);
  // A source opens over the page the row is on, with whatever that page is narrowed by.
  const here = { ...keep, ...within };
  const lead = signalLead(k, feed?.source);
  const post = brief ? undefined : signalPost(k);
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
        {post && <PostLine post={post} keep={here} />}
      </span>
      {/* Who the signal is about: a person on the account, or the team or the people its sources name.
          The words keep to the owner's column: they wrap inside it and never run into the type's. */}
      {owner && (
        <span className="c-owner">
          {s.person ? (
            <>
              <Portrait k={s.person} size={20} />
              <span className="owner-name">{people[s.person].name}</span>
            </>
          ) : (
            <span className="owner-name quiet">{s.about}</span>
          )}
        </span>
      )}
      {/* Each keeps to its own column. One too long for it is cut there, and its full words are its title. */}
      <span className="c-meta">
        <span className="c-type" title={s.kind}>
          <Pill tone={kindTone(s.kind)}>{s.kind}</Pill>
        </span>
        {!brief && (
          <span className="c-src" title={sourceName(lead)}>
            <SourceIcon k={lead} size={12} />
            <LeadSource k={lead} keep={here} />
            <SourceMarks keys={signalAlso(k, feed?.source)} keep={here} />
          </span>
        )}
      </span>
      {/* Drawn at every width and without a hover, so each signal's draft is one press from its row. */}
      {!brief && (
        <span className="c-act">
          <SignalDraft k={k} as="row" />
        </span>
      )}
      {/* The row's “Open source” leads where the signal's own does: to the page, or to the source's record. */}
      <RowTools href={href} swap={Boolean(selected)} source={sourceOpen(lead, srcHref(lead, here)).href} jump={jump}>
        <SignalDraft k={k} as="tool" />
      </RowTools>
    </li>
  );
}
// The source a row names. A post on X opens the post itself, on X, where the record holds its address,
// as the marks beside it do. Every other source opens its own record over the list, where it always did,
// and so does a post saved without an address, as the sample's are (rowSource in lib/model.ts).
const LeadSource = ({ k, keep }: { k: string; keep?: Keep }) => {
  const { rowSource, sourceName } = model();
  const open = rowSource(k, srcHref(k, keep));
  return open.external ? (
    <a className="src" href={open.href} target="_blank" rel="noreferrer">
      {sourceName(k)}
    </a>
  ) : (
    <Src k={k} keep={keep} />
  );
};
// What a row says of the posts on X its signal rests on (signalPost in lib/model.ts). The words “X post”
// and who wrote it open the first post itself, on X, where the record holds its address. The post's own
// words follow, and open the saved passage over the list, with its date and everything that rests on it.
// The line is the post's content and nothing about how it was found.
const PostLine = ({ post, keep }: { post: SignalPost; keep?: Keep }) => {
  const open = model().sourceOpen(post.key, srcHref(post.key, keep));
  const named = (
    <>
      <b>{post.label}</b>
      {post.by && <span> · {post.by}</span>}
    </>
  );
  return (
    <span className="post-line">
      {open.external ? (
        <a className="post-by" href={open.href} target="_blank" rel="noreferrer">
          {named}
        </a>
      ) : (
        <Stay className="post-by" href={open.href}>
          {named}
        </Stay>
      )}
      {post.excerpt && (
        <Stay className="post-says" href={srcHref(post.key, keep)}>
          “{post.excerpt}”
        </Stay>
      )}
    </span>
  );
};
// The other places a signal rests on, beside the source its row names: one mark each, which opens the
// first source published there. A post on X opens on X itself where the record holds its address
// (sourceOpen in lib/model.ts), and a saved snapshot opens its own record over the list.
const SourceMarks = ({ keys, keep }: { keys: string[]; keep?: Keep }) => {
  const { sourceName, sourceOpen } = model();
  if (!keys.length) return null;
  return (
    <span className="src-marks">
      {keys.map((key) => {
        const open = sourceOpen(key, srcHref(key, keep));
        return open.external ? (
          <a href={open.href} target="_blank" rel="noreferrer" aria-label={sourceName(key)} title={sourceName(key)} key={key}>
            <SourceIcon k={key} size={12} />
          </a>
        ) : (
          <Stay href={open.href} aria-label={sourceName(key)} title={sourceName(key)} key={key}>
            <SourceIcon k={key} size={12} />
          </Stay>
        );
      })}
    </span>
  );
};
// The Signals tab's filter: where signals come from, then their type. Each choice replaces the current
// entry, as every list filter does, and keeps the other choice, so “posts on X” and “hiring” narrow
// together. A choice is offered only where the account holds a signal for it, with how many it would
// list, and a kind of choice the account has one of is not offered at all: there is nothing to pick.
export function SignalFilters({ filter }: { filter: FeedFilter }) {
  const { feedOptions, to } = model();
  const { sources, types, all } = feedOptions(filter);
  const group = (label: string, name: 'source' | 'type', options: FeedOption[], total: number, mark?: (key: string) => ReactNode) =>
    options.length > 1 && (
      <nav className="chips" aria-label={label}>
        <Stay className="chip" href={to('signals', null, { ...filter, [name]: null })} replace aria-current={filter[name] ? undefined : 'true'}>
          {name === 'source' ? 'All sources' : 'All types'}
          <span>{total}</span>
        </Stay>
        {options.map((option) => (
          <Stay className="chip" href={to('signals', null, { ...filter, [name]: option.key })} replace key={option.key} aria-current={filter[name] === option.key ? 'true' : undefined}>
            {mark?.(option.key)}
            {option.label}
            <span>{option.count}</span>
          </Stay>
        ))}
      </nav>
    );
  // A network's own mark leads its chip. The other places are named in words alone.
  const bySource = group('Filter by source', 'source', sources, all.sources, (key) => (['x', 'linkedin', 'github'].includes(key) ? <Glyph name={key} size={key === 'x' ? 11 : 12} /> : null));
  const byType = group('Filter by type', 'type', types, all.types);
  if (!bySource && !byType) return null;
  return (
    <div className="toolbar feed-filters">
      {bySource}
      {byType}
    </div>
  );
}
export const SignalHead = ({ owner }: { owner?: boolean }) => (
  <div className="thead signal-head" aria-hidden="true">
    <span className="c-date">Date</span>
    <span className="c-main">Signal</span>
    {owner && <span className="c-owner">Owner</span>}
    <span className="c-type">Type</span>
    <span className="c-src">Source</span>
    <span className="c-act" />
  </div>
);
// A section with nothing in it says which it is: nothing recorded, or nothing collected for this account.
// An account that researches a section and holds nothing in it says why in its own words.
export const NoSignals = () => <p className="blank">{model().unsupported('intent') ?? model().account.emptySignals ?? 'No signals recorded.'}</p>;
export const NoTools = () => <p className="blank">{model().unsupported('tools') ?? model().account.emptyTools ?? 'No confirmed tool'}</p>;

// ---------------------------------------------------------------- Posts
// A post has no row and no list of its own. It is read on the signal or the tool that rests on it, where
// this says where it appeared. On X that is the account it is on, which the post's own address names where
// the account holds no handle for its author (sourceHandle in lib/model.ts). With no account to give, the
// narrow layout's label is the word alone.
export const Via = ({ k }: { k: string }) => {
  const { evidence, sourceHandle, sourceKind } = model();
  const handle = sourceHandle(k);
  return (
    <span className="via">
      <SourceIcon k={k} />
      {sourceKind(k) === 'x' && <span className="via-label">{handle ? 'X · ' : 'X'}</span>}
      {sourceKind(k) === 'x' ? handle : evidence[k].source}
    </span>
  );
};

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
// A profile saved as a source opens in the inspector. A profile with a live page of its own opens that page.
const ProfileLinks = ({ k }: { k: string }) => {
  const p = model().people[k];
  return (p.links ?? []).map((link: { kind: string; label: string; url: string }) => (
    <a key={link.url} href={link.url} target="_blank" rel="noreferrer" aria-label={`${p.name} on ${link.label}`}>
      <Glyph name={link.kind} size={15} />
    </a>
  ));
};
export function PersonRow({ k, keep, sheet, selected }: Ctx & { k: string; selected?: string }) {
  const { evidence, people, sheetHref, sourceKind, to } = model();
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
        <ProfileLinks k={k} />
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
// A seat the account is known to have and nobody is identified for. An account with none shows nothing.
export const OpenSeat = ({ keep }: Ctx) => {
  const seat = model().account.openSeat;
  return seat ? (
    <div className="open-seat">
      <span className="portrait vacant s32">
        <Icon name="person" />
      </span>
      <span className="c-name">
        <span className="name">Unknown</span>
        <span className="sub">{seat.title}</span>
      </span>
      <span className="grow">{seat.note}</span>
      <Src k={seat.evidence} keep={keep} />
    </div>
  ) : null;
};
// Each field keeps its label, so a found value and a pending one read the same way. A found work value copies
// on click and carries its verified status when it has one. Pending and missing lookups say so instead.
// Nothing else is written under a field.
export function ContactRows({ k }: { k: string }) {
  const { contactNote, people } = model();
  const p = people[k];
  const row = (label: string, field: 'email' | 'phone', copyAs: string) => {
    const value: string = p[field],
      { verified } = contactNote(k, field);
    return (
      <li>
        <span className="quiet">{label}</span>
        <span className="value">
          {found(value) ? (
            <>
              <CopyValue value={value} label={copyAs} />
              {verified && <span className="ok">Verified</span>}
            </>
          ) : (
            <ContactValue value={value} />
          )}
        </span>
      </li>
    );
  };
  return (
    <ul className="kv contact">
      {row('Work email', 'email', 'Email')}
      {row('Work phone', 'phone', 'Phone')}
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
export const contactMeta = (k: string) => model().contactCount(k);
export const hasProfiles = (k: string) => model().people[k].profiles.length + (model().people[k].links?.length ?? 0) > 0;
export const ProfileRows = ({ k, keep }: Ctx & { k: string }) => {
  const { evidence, people, sourceKind } = model();
  return (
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
      {/* A profile with a live page of its own opens that page. */}
      {(people[k].links ?? []).map((link: { kind: string; label: string; url: string }) => (
        <li key={link.url}>
          <Glyph name={link.kind} size={15} />
          <a className="src grow" href={link.url} target="_blank" rel="noreferrer">
            {link.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
          </a>
        </li>
      ))}
    </ul>
  );
};
// The stronger action is the channel that can reach the person: email once a work address is found, LinkedIn until then.
// `from` is the signal or post an open draft was started from, so changing channel here keeps it.
// An account that holds no outreach text for the person offers no draft.
export function DraftLinks({ k, small, stay, keep, from }: Ctx & { k: string; small?: boolean; stay?: boolean; from?: DraftOrigin }) {
  const { draftChannel, draftHref, hasDraft } = model();
  if (!hasDraft(k)) return null;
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
// A tool is a tile wherever it is listed, on the overview and on its tab: its logo, its name, and how
// firmly its use is known. Nothing else is written on it. What was seen, at which teams and by whom, and
// on which sources, is the tool's record, which the tile opens.
export const ToolTiles = ({ children }: { children: ReactNode }) => <ul className="tool-tiles">{children}</ul>;
// How firmly, in the word the record's own pill carries. `signal` sets the dot: solid for a tool in use,
// amber for a pilot, hollow for one only named, reported or not confirmed.
const ToolState = ({ signal, children }: { signal: string; children: ReactNode }) => (
  <span className="tool-state">
    <Dot signal={signal} />
    <span>{children}</span>
  </span>
);
// A tool observed at the account, as one tile however many teams and people it was seen at. The count
// beside its name is how many observations its record lists, and what it says of how firmly it is known
// names the teams or people that holds for. A tool seen once shows neither. `selected` is the record open
// in the inspector, and any observation of the tool marks its tile. `jump` is the overview's tile: the
// record is on the tab, which opens from the top like any page change.
export function ToolTile({ tool, selected, keep, jump }: Ctx & { tool: ToolProduct; selected?: string; jump?: boolean }) {
  const { to, toolMark } = model();
  const href = to('tools', tool.key, keep);
  const on = selected != null && tool.records.includes(selected);
  const n = tool.records.length;
  const label = n > 1 ? `${tool.name}, ${n} observations` : undefined;
  const name = jump ? (
    <Link className="stretch name" href={href} prefetch={false} aria-label={label}>
      {tool.name}
    </Link>
  ) : (
    <Stay className="stretch name" href={href} swap={Boolean(selected)} aria-current={on ? 'true' : undefined} aria-label={label}>
      {tool.name}
    </Stay>
  );
  return (
    <li className={'tool-tile rowlink' + (on ? ' selected' : '')}>
      <ToolLogo mark={toolMark(tool.key)} />
      <span className="tool-tile-body">
        {n > 1 ? (
          <span className="tool-tile-name">
            {name}
            <span className="count" aria-hidden="true">
              {n}
            </span>
          </span>
        ) : (
          name
        )}
        <ToolState signal={tool.signal}>
          {tool.signal}
          {tool.where && ' · ' + tool.where}
        </ToolState>
      </span>
    </li>
  );
}
// A vendor is product knowledge, not an observation: a product looked for at the account and not found
// in use. Among the account's tools its tile says so. On the vendors' own list the heading says it once
// for all of them, and `bare` leaves the tile its logo and name.
export function VendorTile({ k, selected, swap, bare }: { k: string; selected?: string; swap?: boolean; bare?: boolean }) {
  const { to, vendorMark, vendors } = model();
  const on = selected === k;
  return (
    <li className={'tool-tile rowlink' + (on ? ' selected' : '')}>
      <ToolLogo mark={vendorMark(k)} />
      <span className="tool-tile-body">
        <Stay className="stretch name" href={to('tools', k)} swap={swap} aria-current={on ? 'true' : undefined}>
          {vendors[k].name}
        </Stay>
        {!bare && <ToolState signal="Unconfirmed">No confirmed use</ToolState>}
      </span>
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
// The overview keeps its open layers in the address: a source sits on a person, a person on a signal. The
// layer under the top one is where the back link leads.
const layerKind: Record<string, string> = { signal: 'Signal', person: 'Person', evidence: 'Source' };
function overviewFrame(state: SheetState): Frame {
  const { sheetHref, sheetLabel, to } = model();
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
      <span>{model().people[k].name}</span>
    </Go>
    {note && <span className="quiet">{note}</span>}
  </span>
);
// A link to one source from a signal's sheet. It goes straight to the page that source was read from, in a
// new tab, when the record holds its address, and each source to its own page: the second citation as the
// first (sourceOpen in lib/model.ts). A source with no such address, as every source of the sample is,
// opens at `href`, the record beside the list it opened before.
const ToSource = ({ k, href, className, children }: { k: string; href: string; className: string; children: ReactNode }) => {
  const open = model().sourceOpen(k, href);
  return open.external ? (
    <a className={className} href={open.href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <Stay className={className} href={open.href} swap>
      {children}
    </Stay>
  );
};
const SourceLink = ({ k, href }: { k: string; href: string }) => (
  <ToSource className="link" k={k} href={href}>
    {model().sourceName(k)}
    <Line name="out" size={12} />
  </ToSource>
);
// “Open source” on a signal or a post goes straight to the page the source was read from, in a new tab,
// when the record holds its address (sourceOpen in lib/model.ts). A source with no such address, as every
// source of the sample is, opens its own record beside the list, where the button always led. `href` is
// that record. Without `k` the button opens the record, as it does on the other sheets.
const OpenSource = ({ href, k }: { href: string; k?: string }) => {
  const open = k ? model().sourceOpen(k, href) : { href, external: false };
  return open.external ? (
    <a className="btn primary lg" href={open.href} target="_blank" rel="noreferrer">
      Open source
      <Line name="out" size={14} />
    </a>
  ) : (
    <Stay className="btn primary lg" href={open.href} swap>
      Open source
      <Line name="out" size={14} />
    </Stay>
  );
};
// Where a source was published, for a record's Source row: its mark and the words beside it, with the
// network never said twice (sourceWhere in lib/model.ts). With `href` the row opens the source's own
// record, which is how that record is reached from a sheet whose “Open source” leaves for the page itself.
const SourceWhere = ({ k, size, href }: { k: string; size: number; href?: string }) => {
  const { icon, text } = model().sourceWhere(k);
  const where = (
    <span className="with-icon">
      {icon && <SourceIcon k={k} size={size} />}
      {text}
    </span>
  );
  return href ? (
    <Stay className="link" href={href} swap>
      {where}
    </Stay>
  ) : (
    where
  );
};
const CopyLink = () => (
  <CopyButton className="btn lg" done="Link copied">
    Copy link
  </CopyButton>
);
const Unknown = ({ children = 'Unknown' }: { children?: string }) => <span className="unknown">{children}</span>;
const TopTag = () => <Pill tone="blue">Top signal</Pill>;
// Sources as a list of cards. Each opens as the next layer of the inspector. `direct` is a signal's sheet,
// where a card opens its own source's page when the record holds its address, and that layer otherwise.
const SourceCards = ({ keys, href, direct }: { keys: string[]; href: (key: string) => string; direct?: boolean }) => {
  const { evidence, sourceName, sourceWhen } = model();
  return (
    <ul className="sheet-card">
      {keys.map((key) => (
        <li className="rel rowlink" key={key}>
          <div className="byline">
            <SourceIcon k={key} size={14} />
            {direct ? (
              <ToSource className="stretch name" k={key} href={href(key)}>
                {sourceName(key)}
              </ToSource>
            ) : (
              <Stay className="stretch name" href={href(key)} swap>
                {sourceName(key)}
              </Stay>
            )}
            <span className="grow" />
            <When date={evidence[key].date} label={sourceWhen(key)} />
          </div>
          <p className="post-text">{evidence[key].context || evidence[key].quote}</p>
        </li>
      ))}
    </ul>
  );
};

// ------------------------------------------------ Signal
// Where the inspector is open decides its addresses: the overview keeps the open record in the query,
// Intent keeps it in the path. Layers the overview stacks in place are other pages from a tab.
type SignalNav = {
  close: string;
  at: (k: string, view?: string) => string;
  source: (k: string, key: string) => string;
  person?: (k: string, person: string) => string;
};
const signalOnOverview = (): SignalNav => {
  const { sheetHref, to } = model();
  return {
    close: to(),
    at: (k, view) => sheetHref({ signal: k, view }),
    source: (k, key) => sheetHref({ signal: k, evidence: key }),
    person: (k, person) => sheetHref({ signal: k, person }),
  };
};
// `keep` is what the Signals tab is narrowed by, carried through every address the inspector uses there.
const signalOnIntent = (keep: Keep = {}): SignalNav => {
  const { to } = model();
  return {
    close: to('intent', null, keep),
    at: (k, view) => to('intent', k, { ...keep, view }),
    source: (k, key) => to('intent', k, { ...keep, evidence: key }),
  };
};
// The same reading wherever it opens: the fields, the excerpt the signal rests on and the draft it leads to.
// The draft is written from this signal and goes out on the channel that can reach its owner. The workflow
// the signal bears on, with the pilot proposed for it, is one click away on Agentic tools.
// `keys` is the list the inspector steps through, when that is not every signal: the Signals tab narrowed.
function SignalInspector({ k, view, nav, keys }: { k: string; view?: string; nav: SignalNav; keys?: string[] }) {
  const { account, draftChannel, draftHref, evidence, fallsDue, hasDraft, intentKeys, people, relatedPosts, relatedSignals, signals, sourceName, to, topKey, workflows } = model();
  const s = signals[k],
    first = s.evidence[0];
  const related = relatedSignals(k),
    cited = relatedPosts(k),
    n = related.length + cited.length;
  const onRelated = view === 'related' && n > 0;
  const upcoming = fallsDue(k);
  const w = has(workflows, s.workflow) ? workflows[s.workflow] : null;
  // The team the signal names, or its owner's. A signal with no owner names its team under About.
  const team: string = s.person ? s.team || people[s.person].team || '' : '';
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
    <Sheet closeHref={nav.close} focusKey={'signal:' + k} tabs={tabs} steps={<SheetStepper keys={keys ?? intentKeys()} k={k} href={(key) => nav.at(key)} />}>
      <div className="sheet-head">
        <div>
          <Pill tone={kindTone(s.kind)}>{s.kind}</Pill>
        </div>
        <h2 id="sheet-title">
          {s.title}
          {s.qualifier && <span className="quiet"> {s.qualifier}</span>}
        </h2>
        <div className="sheet-actions">
          <OpenSource k={first} href={nav.source(k, first)} />
          {/* The draft written from this signal. The sample opens its own, with the sources it rests on.
              A researched account asks the agent for this signal's draft and shows it in a popup. */}
          {account.live ? (
            <SignalDraft k={k} as="quiet" />
          ) : (
            s.person &&
            hasDraft(s.person) && (
              <Link className="btn lg" href={draftHref(s.person, { signal: k })}>
                {draftLabel[draftChannel(s.person)]}
              </Link>
            )
          )}
          <CopyLink />
        </div>
      </div>
      {!onRelated && (
        <SheetFields
          rows={[
            [upcoming ? 'Due' : 'Date', <When date={s.date} label={s.when ?? shortDate(s.date)} key="d" />],
            ['Source', <SourceLink k={first} href={nav.source(k, first)} key="s" />],
            // Who the signal is about. A person on the account opens their record. A signal about a team,
            // or about people the account does not hold, names them as its sources do.
            s.person
              ? [
                  'Owner',
                  nav.person ? (
                    <SheetWho k={s.person} href={nav.person(k, s.person)} note={firstSentence(people[s.person].short)} key="o" />
                  ) : (
                    <SheetWho k={s.person} href={to('people', s.person)} page note={firstSentence(people[s.person].short)} key="o" />
                  ),
                ]
              : s.about && ['About', s.about],
            team && ['Team', team],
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
            s.gap && ['Unconfirmed', s.gap],
            ['In snapshot', account.snapshot],
          ]}
        />
      )}
      {!onRelated && (
        <SheetSec title="Excerpt">
          <blockquote className="sheet-quote">“{evidence[first].quote}”</blockquote>
        </SheetSec>
      )}
      {/* A signal that rests on several sources lists them all here when it has no Related view to list them in. */}
      {!onRelated && n === 0 && s.evidence.length > 1 && (
        <SheetSec title="Sources" n={s.evidence.length}>
          <SourceCards keys={s.evidence} href={(key) => nav.source(k, key)} direct />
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
                {signals[o].person ? (
                  <div className="rel-who">
                    <Portrait k={signals[o].person} size={18} />
                    {people[signals[o].person].name}
                  </div>
                ) : signals[o].about ? (
                  <div className="rel-who">{signals[o].about}</div>
                ) : null}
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
                {/* A post the signal rests on is one of its sources, and opens the post itself. One saved with
                    no address opens its own record, layered on this signal, on the overview and on Signals. */}
                <ToSource className="stretch post-text" k={key} href={nav.source(k, key)}>
                  {evidence[key].quote}
                </ToSource>
              </li>
            ))}
          </ul>
        </SheetSec>
      )}
      {onRelated && (
        <SheetSec title="Sources" n={s.evidence.length}>
          <SourceCards keys={s.evidence} href={(key) => nav.source(k, key)} direct />
        </SheetSec>
      )}
    </Sheet>
  );
}
// On the Signals tab. `keep` is what the tab is narrowed by and `keys` the signals it then lists, so the
// inspector closes back to that list and steps through it.
export const SignalSheet = ({ k, view, keep, keys }: { k: string; view?: string; keep?: Keep; keys?: string[] }) => <SignalInspector k={k} view={view} nav={signalOnIntent(keep)} keys={keys} />;

// ------------------------------------------------ Person
// `signal` is where one of the person's signals opens from here. `signalLeaves` marks it as another page.
type PersonNav = { at: (person: string) => string; source: (key: string) => string; signal: (key: string) => string; signalLeaves?: boolean };
// `from` is the signal the person was opened from on the overview. Their draft is then written from it.
// What an account records about a person beyond the fields every account has, such as the department and
// tier a provider places them in. A row with no value says what is not known instead of leaving a gap.
// A row is its label and its value and nothing more: it has no place for a line of explanation under it.
type ExtraRow = { label: string; value?: string; unknown?: string; tone?: string };
const ExtraValue = ({ row }: { row: ExtraRow }) =>
  !row.value ? <Unknown>{row.unknown ?? 'Unknown'}</Unknown> : row.tone ? <Pill tone={row.tone}>{row.value}</Pill> : row.value;
// What a provider returned about a person, as the labelled facts it is. A line that is a sentence stays a sentence.
type FactSection = { title: string; lines: [string | null, string][] };
const FactLines = ({ lines, className }: { lines: FactSection['lines']; className: string }) => (
  <dl className={'sheet-fields ' + className}>
    {lines.map(([label, text], i) => (
      <div key={i}>
        {label && <dt>{label}</dt>}
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
);
// The manager a provider's chart states for a person of an account researched from a domain: the name and
// title as that chart gives them. Whose chart it is is said once, on the Org chart tab. A manager who is in
// the account's people opens their own record: in the inspector when `at` gives its address there, and as
// a page from a person's page.
type StatedLine = { name: string; title?: string; person?: string };
export const StatedManager = ({ line, at }: { line: StatedLine; at?: (person: string) => string }) => {
  if (line.person && at) return <SheetWho k={line.person} href={at(line.person)} note={line.title} />;
  return (
    <span className="sheet-stack">
      {line.person ? <Who k={line.person} /> : <span>{line.name}</span>}
      {line.title && <span className="quiet">{line.title}</span>}
    </span>
  );
};
function PersonBody({ k, nav, more, from }: { k: string; nav: PersonNav; more?: ReactNode; from?: DraftOrigin }) {
  const { account, draftChannel, draftHref, hasDraft, orgRoot, people, personSignals, reportsOf, signalWhen, signals, sourceKind, sourceName, to, topKey } = model();
  const p = people[k],
    reports = reportsOf(k);
  // The signals about this person and the ones that rest on something they wrote. What they posted is
  // read there, on the signal it supports, and is not listed apart.
  const own = personSignals(k);
  const lead = draftChannel(k);
  // A found value copies on click. One with no value says how its lookup stands, in a word or two.
  const contact = (field: 'email' | 'phone', label: string) => {
    const value: string = p[field];
    return found(value) ? <CopyValue value={value} label={label} /> : <ContactValue value={value} />;
  };
  const links: { kind: string; label: string; url: string }[] = p.links ?? [];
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
        {p.short && <p>{p.short}</p>}
        <div className="sheet-actions">
          <Link className="btn primary lg" href={to('people', k)}>
            Open profile
          </Link>
          {hasDraft(k) && (
            <Link className="btn lg" href={draftHref(k, from, lead)}>
              {draftLabel[lead]}
            </Link>
          )}
          <PersonDraft k={k} />
        </div>
      </div>
      <SheetFields
        rows={[
          ['Email', contact('email', 'Email')],
          ['Phone', contact('phone', 'Phone')],
          p.profiles.length + links.length > 0 && [
            'Profiles',
            <span className="sheet-profiles" key="p">
              {p.profiles.map((key: string) => (
                <Stay className="link" href={nav.source(key)} swap key={key}>
                  <SourceIcon k={key} size={sourceKind(key) === 'x' ? 13 : 14} />
                  {sourceKind(key) === 'x' ? 'X' : 'LinkedIn'}
                </Stay>
              ))}
              {/* A profile with a live page of its own opens that page. */}
              {links.map((link) => (
                <a className="link" href={link.url} target="_blank" rel="noreferrer" key={link.url}>
                  <Glyph name={link.kind} size={14} />
                  {link.label}
                </a>
              ))}
            </span>,
          ],
          // A manager a provider states for this person is shown as stated, with whose chart it is. An account
          // with no line for them says so, in the person's own words where their record has some.
          // Otherwise everyone but the top of the chart has a line, confirmed or not.
          p.reportsTo
            ? ['Reports to', <StatedManager line={p.reportsTo} at={nav.at} key="m" />]
            : account.reportingNote
            ? ['Reports to', <Unknown key="m">{p.reportingNote ?? account.reportingNote}</Unknown>]
            : k !== orgRoot() && [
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
          p.team && ['Team', p.team],
          ...(p.rows ?? []).map((row: ExtraRow): Row => [row.label, <ExtraValue row={row} key={row.label} />]),
        ]}
      />
      {own.length > 0 && (
        <SheetSec title="Signals" n={own.length}>
          <ul className="sheet-card">
            {own.map((key) => (
              <li className="rel rowlink" key={key}>
                <div className="rel-line">
                  {key === topKey() && <TopTag />}
                  <span className="quiet">
                    {signalWhen(key)} · {sourceName(signals[key].evidence[0])}
                  </span>
                  <span className="grow" />
                  <Line name="right" className="chev" />
                </div>
                <Go className="stretch rel-title" href={nav.signal(key)} page={nav.signalLeaves}>
                  {signals[key].title}
                </Go>
              </li>
            ))}
          </ul>
        </SheetSec>
      )}
      {(p.sections ?? []).map((part: FactSection) => (
        <SheetSec title={part.title} n={part.lines.length} key={part.title}>
          <FactLines lines={part.lines} className="evidence" />
        </SheetSec>
      ))}
      {more}
    </>
  );
}
function OverviewPerson({ state }: { state: SheetState }) {
  const { buyingGroup, people, sheetHref, to } = model();
  const k = state.person!;
  const under: SheetState = { signal: state.signal };
  const nav: PersonNav = {
    at: (person) => sheetHref({ ...under, person }),
    source: (key) => sheetHref({ ...under, person: k, evidence: key }),
    signal: (key) => sheetHref({ signal: key }),
  };
  return (
    <Sheet {...overviewFrame(state)} focusKey={'person:' + k} steps={buyingGroup.includes(k) ? <SheetStepper keys={buyingGroup} k={k} href={nav.at} /> : null}>
      <PersonBody
        k={k}
        nav={nav}
        from={under}
        more={
          <p className="sheet-note">
            {/* Where the chart is split by department, the link opens the person's own. */}
            <Link className="link" href={to('org', k, { dept: people[k].department })}>
              Open in Org chart
            </Link>
          </p>
        }
      />
    </Sheet>
  );
}
// The org chart opens the same person inspector and steps through the chart in reading order. `keep` is the
// tab's filter, carried through every address the inspector uses. A signal leaves for the Signals tab.
export function PersonSheet({ k, keep, keys = [] }: Ctx & { k: string; keys?: string[] }) {
  const { to } = model();
  const at = (person: string) => to('org', person, keep);
  const nav: PersonNav = { at, source: (key) => to('org', k, { ...keep, evidence: key }), signal: (key) => to('intent', key), signalLeaves: true };
  return (
    <Sheet closeHref={to('org', null, keep)} focusKey={'person:' + k} kind="Person" steps={<SheetStepper keys={keys} k={k} href={at} />}>
      <PersonBody k={k} nav={nav} />
    </Sheet>
  );
}

// ------------------------------------------------ Source
// A source is the record of one page: where it is, when it was published, the passage it is cited for and
// what that passage supports. The sample's sources are saved snapshots, so their path is shown as text. A
// source read from the web for a researched account has a page behind it, and links to it.
// A post is a source like any other and has no inspector of its own: it opens here, on the signal or the
// tool that rests on it, with its author, its words and everything it is used in.
type Use = { href: string; label: string; where: string; page?: boolean };
// The source's own words. A record that holds only the passage it is cited for shows that passage. A post
// the account captured in full is shown in full, so words a search found it by can be read here, and the
// passage it is cited for is marked in place. That passage is printed on its own only when the post does
// not hold it word for word. What a signal or a tool quotes from the source is the passage either way.
function SourceWords({ k }: { k: string }) {
  const s = model().evidence[k];
  const full = fullText(s);
  const excerpt = (
    <SheetSec title="Excerpt">
      <blockquote className="sheet-quote">“{s.quote}”</blockquote>
    </SheetSec>
  );
  if (!full) return excerpt;
  const [from, to] = full.cited ?? [0, 0];
  return (
    <>
      {!full.cited && s.quote && excerpt}
      <SheetSec title={full.title}>
        <blockquote className="sheet-quote">
          “{full.text.slice(0, from)}
          {full.cited && <mark>{full.text.slice(from, to)}</mark>}
          {full.text.slice(to)}”
        </blockquote>
      </SheetSec>
    </>
  );
}
function SourceBody({ k, author, uses }: { k: string; author: ReactNode; uses: Use[] }) {
  const { evidence, sourceName } = model();
  const s = evidence[k];
  return (
    <>
      <div className="sheet-head">
        <div>
          <Pill>{s.type}</Pill>
        </div>
        <h2 id="sheet-title">{sourceName(k)}</h2>
        {s.url && (
          <div className="sheet-actions">
            <a className="btn primary lg" href={s.url} target="_blank" rel="noreferrer">
              Open page
              <Line name="out" size={14} />
            </a>
          </div>
        )}
      </div>
      <SheetFields
        rows={[
          // An author on the account opens their record. Anyone else is named as the source names them.
          s.author ? ['Author', author] : s.byline && ['Author', s.byline],
          ['Source', <SourceWhere k={k} size={14} key="s" />],
          // A source that states no date says so. It is never given the day it was read.
          ['Date', s.dateText ?? s.date],
          s.url
            ? ['Page', <a className="link wrap-any" href={s.url} target="_blank" rel="noreferrer" key="p">{s.path}</a>]
            : ['Saved from', <span className="mono wrap-any" key="p">{s.path}</span>],
          s.context && [s.url ? 'Supports' : 'Notes', s.context],
        ]}
      />
      <SourceWords k={k} />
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
    </>
  );
}
function OverviewSource({ state }: { state: SheetState }) {
  const { evidence, people, sheetHref, signalKeys, signals, to, toolsUsed } = model();
  const k = state.evidence!,
    s = evidence[k];
  const uses: Use[] = [
    ...signalKeys()
      .filter((key) => signals[key].evidence.includes(k) && state.signal !== key)
      .map((key) => ({ href: sheetHref({ signal: key }), label: signals[key].title, where: tabLabel.intent })),
    ...Object.entries(toolsUsed)
      .filter(([, t]) => t.evidence.includes(k))
      .map(([key, t]) => ({ href: to('tools', key), label: t.name, where: tabLabel.tools })),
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
  const { evidence, people, signalKeys, signals, to, toolsUsed } = model();
  const s = evidence[k];
  // The record this source is layered on is not listed among its uses.
  const under = back?.href.split('?')[0];
  const uses: Use[] = [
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
const toolTone = (k: string) => (model().toolsUsed[k].signal === 'Pilot' ? 'amber' : k === 'devin' ? 'blue' : '');
// The record of one observation of a tool: what was seen at one team, or of one person's own use, and the
// sources for it. A tool seen more than once lists every observation above that, each with where it was
// made and how firmly it is known there, and the open one marked. Choosing another swaps the record in
// place and leaves the keyboard on the list. `keys` are the tools the tab lists, each by the record its
// tile opens, so the stepper moves from tool to tool whichever observation is open.
export function ToolSheet({ k, keep, keys = [] }: Ctx & { k: string; keys?: string[] }) {
  const { evidence, hasRecord, people, to, toolMark, toolObservations, toolPlace, toolsUsed, workflows } = model();
  const t = toolsUsed[k],
    first = t.evidence[0],
    post = t.feedbackPost && evidence[t.feedbackPost];
  const at = (key: string) => to('tools', key, keep);
  const source = (key: string) => to('tools', k, { ...keep, evidence: key });
  const used = Object.entries(workflows).filter(([, w]) => w.tools.includes(k));
  const seen = toolObservations(k);
  return (
    <Sheet
      closeHref={to('tools', null, keep)}
      focusKey={'tool:' + seen[0]}
      kind={t.category}
      steps={<SheetStepper keys={keys} k={keys.find((key) => seen.includes(key)) ?? k} href={at} />}
    >
      <div className="sheet-head">
        {/* The record opens on the mark its tile carries. What the tile leaves out starts under it. */}
        <div className="sheet-id">
          <ToolLogo mark={toolMark(k)} size={44} />
          <div className="sheet-name">
            <h2 id="sheet-title">{t.name}</h2>
            <Pill tone={toolTone(k)}>{t.signal}</Pill>
          </div>
        </div>
        <p>{t.summary}</p>
        <div className="sheet-actions">
          <OpenSource href={source(first)} />
          <CopyLink />
        </div>
      </div>
      {seen.length > 1 && (
        <SheetSec title="Observations" n={seen.length}>
          <ul className="sheet-card">
            {seen.map((key) => (
              <li className={'rel rowlink use' + (key === k ? ' selected' : '')} key={key}>
                <Stay className="stretch rel-title" href={at(key)} swap aria-current={key === k ? 'true' : undefined}>
                  {toolPlace(key) ?? 'Team not stated'}
                </Stay>
                <ToolState signal={toolsUsed[key].signal}>{toolsUsed[key].signal}</ToolState>
              </li>
            ))}
          </ul>
        </SheetSec>
      )}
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
      {t.category === 'Cloud agent' && hasRecord('tools', 'comparisons') && (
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
  const { people, to, toolsUsed, workflows } = model();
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
  const { account, to, vendorMark, vendors, workflows } = model();
  const v = vendors[k],
    w = workflows[v.workflow];
  return (
    <Sheet closeHref={to('tools', 'comparisons')} focusKey={'vendor:' + k} kind="Vendor comparison" steps={<SheetStepper keys={Object.keys(vendors)} k={k} href={(key) => to('tools', key)} />}>
      <div className="sheet-head">
        <div className="sheet-id">
          <ToolLogo mark={vendorMark(k)} size={44} />
          <div className="sheet-name">
            <h2 id="sheet-title">{v.name}</h2>
            <Pill>No confirmed use</Pill>
          </div>
        </div>
        <p>{v.summary}</p>
      </div>
      <SheetFields
        rows={[
          [account.short + ' deployment', <Unknown key="d">Unconfirmed</Unknown>],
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
  const { account, draftBasis, draftHref, draftParts, draftText, evidence, people, signals, sourceKind, to } = model();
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
// A run is completed unless its account says otherwise, as a researched account does for a run still going
// or one that failed.
const completed = { label: 'Completed', dot: 'ok' };
export const runStatusOf = (r: { status?: { label: string; dot: string } }) => r.status ?? completed;
export function RunSheet({ k }: { k: string }) {
  const { account, hasRecord, nameFor, runFor, runKeys, to } = model();
  const r = runFor(k),
    replay = k === 'replay',
    status = runStatusOf(r);
  const outputs: [string, string][] = r.outputs.map(([name, key]: [string, string]) => [section(name), key]).filter(([name, key]: [string, string]) => hasRecord(name, key));
  return (
    <Sheet
      closeHref={to('activity')}
      focusKey={'run:' + k}
      kind="Research run"
      steps={<SheetStepper keys={runKeys(k)} k={k} href={(key) => to('activity', key)} />}
    >
      <div className="sheet-head">
        <div>
          <span className="status">
            <i className={'dot ' + status.dot} />
            {status.label}
          </span>
        </div>
        <h2 id="sheet-title">{r.name}</h2>
        {r.summary && <p>{r.summary}</p>}
        <div className="sheet-actions">
          <CopyLink />
        </div>
      </div>
      <SheetFields
        rows={[
          ['Type', replay ? 'Local replay of the saved snapshot' : (r.type ?? 'Recorded research run')],
          [replay ? 'Snapshot' : 'Started', r.date + ', ' + r.time + ' ' + account.timezone],
          r.finished && ['Finished', r.finished + ' ' + account.timezone],
        ]}
      />
      {/* An account keeps the steps of its latest run only, so an earlier run may have none to list. */}
      {r.steps.length > 0 && (
        <SheetSec title="Steps" n={r.steps.length}>
          <ol className="steps">
            {r.steps.map((step: string, i: number) => (
              <li key={i + step}>{step}</li>
            ))}
          </ol>
        </SheetSec>
      )}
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
      {r.evidence.length > 0 && (
        <SheetSec title="Sources" n={r.evidence.length}>
          <SourceCards keys={r.evidence} href={(key) => to('activity', k, { evidence: key })} />
        </SheetSec>
      )}
    </Sheet>
  );
}

// ------------------------------------------------ Research run log
// What an account researched from a domain records about its latest run beyond the run itself: each lookup as
// it settled, the role searches, and what the run concluded. The sample account has no such log.
// The run's notes are entries, each a label and a short value. None has a paragraph under it.
type RunLogData = {
  notice: { warn: boolean; title: string; text: string } | null;
  lookups: { key: string; label: string; status: string; source?: string; result: string; at: string; clock: string }[];
  lookupsBlank: string;
  searches: { key: string; question: string; roles: string; result: string }[];
  notes: {
    first: { key: string; name: string } | null;
    coverage: { role: string; label: string; tone: string; people: { key?: string; name: string }[] }[];
    gaps: { question: string }[];
    stop?: string;
  } | null;
};
const stepDot: Record<string, string> = { running: 'dot blue pulse', done: 'dot ok', failed: 'dot amber', skipped: 'dot hollow' };
// Shown above the runs when the latest one needs explaining: it failed, stopped, or ran without a model.
export function RunNotice() {
  const notice = (model().account.runLog as RunLogData | undefined)?.notice;
  return notice ? (
    <div className={'callout' + (notice.warn ? ' warn' : '')} role="status">
      <b>{notice.title}</b>
      <span className="grow">{notice.text}</span>
    </div>
  ) : null;
}
export function RunLog() {
  const { account, to } = model();
  const log: RunLogData | undefined = account.runLog;
  if (!log) return null;
  const notes = log.notes;
  return (
    <>
      <Panel title="Lookups" kind="search" n={log.lookups.length}>
        {log.lookups.length ? (
          <>
            <div className="thead step-head" aria-hidden="true">
              <span className="a-step">Lookup</span>
              <span className="a-source">Source</span>
              <span className="a-result">Result</span>
              <span className="a-clock">Time</span>
            </div>
            <ul className="rows">
              {log.lookups.map((step) => (
                <li className="row step-row" key={step.key}>
                  <span className="a-step">
                    <i className={stepDot[step.status]} title={step.status} />
                    <span>{step.label}</span>
                  </span>
                  <span className="a-source">{step.source}</span>
                  <span className="a-result">{step.result}</span>
                  <time className="a-clock" dateTime={step.at}>
                    {step.clock}
                  </time>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="blank">{log.lookupsBlank}</p>
        )}
      </Panel>
      {log.searches.length > 0 && (
        <Panel title="Role searches" kind="people" n={log.searches.length}>
          <div className="thead step-head" aria-hidden="true">
            <span className="a-step">Question</span>
            <span className="a-roles">Roles searched</span>
            <span className="a-result">Result</span>
          </div>
          <ul className="rows">
            {log.searches.map((search) => (
              <li className="row step-row" key={search.key}>
                <span className="a-step">{search.question}</span>
                <span className="a-roles">{search.roles}</span>
                <span className="a-result">{search.result}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {notes && (
        <Panel title="Run notes" kind="summary">
          <dl className="sheet-fields notes">
            {notes.first && (
              <div>
                <dt>Suggested first contact</dt>
                <dd>
                  <Link className="src" href={to('people', notes.first.key)}>
                    {notes.first.name}
                  </Link>
                </dd>
              </div>
            )}
            {notes.coverage.map((entry) => (
              <div key={entry.role}>
                <dt>{entry.role}</dt>
                <dd>
                  <Pill tone={entry.tone}>{entry.label}</Pill>
                  {entry.people.map((person) =>
                    // Only a person the research published has a profile to open.
                    person.key ? (
                      <Link className="src" href={to('people', person.key)} key={person.name}>
                        {person.name}
                      </Link>
                    ) : (
                      <span key={person.name}>{person.name}</span>
                    ),
                  )}
                </dd>
              </div>
            ))}
            {notes.gaps.map((gap) => (
              <div key={gap.question}>
                <dt>Open question</dt>
                <dd>{gap.question}</dd>
              </div>
            ))}
            {notes.stop && (
              <div>
                <dt>Stopped because</dt>
                <dd>{notes.stop}</dd>
              </div>
            )}
          </dl>
        </Panel>
      )}
    </>
  );
}
// The same labelled facts the person inspector lists, as a panel on the person's own page.
export const FactPanels = ({ k }: { k: string }) =>
  (model().people[k].sections ?? []).map((part: FactSection) => (
    <Panel title={part.title} kind="doc" n={part.lines.length} key={part.title}>
      <FactLines lines={part.lines} className="notes" />
    </Panel>
  ));
// A person's extra rows for the list on their own page: each a label and its value.
export const extraRows = (k: string): [string, ReactNode][] =>
  (model().people[k].rows ?? []).map((row: ExtraRow): [string, ReactNode] => [row.label, <ExtraValue row={row} key={row.label} />]);

// ------------------------------------------------ Recommended outreach
// The overview's recommendation: one person, one or two sentences on what to raise with them, and the
// signals that rests on. The person opens their record and each signal opens with its sources. A reason to
// write now is shown only when the account holds one. The note is not a draft: the button under it opens one.
//
// When the note rests on something the person wrote, their posts follow it: where and when each was posted,
// then its own words, which open the post itself in a new tab. Each is drawn from what was saved with the
// recommendation (suggested in lib/model.ts), not from a list of posts, and a recommendation that links
// none is drawn as it always was.
//
// “Draft outreach” opens a popup with an email and a LinkedIn note to this person, to copy. Nothing is sent.
// The sample's draft is built here from its fixture: the one the first signal the recommendation cites
// carries for the person, or the person's general one. An account researched from a domain shows the draft
// the agent saved for it, and asks the agent for one through its own route (lib/outreach.ts). An account
// that holds no draft text for the person, and has no agent to write one, offers no button.
//
// An account can hold up to five recommendations, each for somebody else, the strongest first (outreaches
// in lib/model.ts). They are drawn in the same shape, each with its own person, note, reason, signals and
// draft, and the block shows one at a time: the arrows in its header step through them
// (components/outreach-client.tsx). Nothing heads or ranks them in words. With one recommendation the
// block is that recommendation and has no arrows, and with none it says so.

// The sample's draft to one person, as the popup shows it: built from its fixture, from the signal named
// when one is, and otherwise the person's general one. `cited` are the signals it is shown as based on
// when it was started from none.
function fixtureDraft(person: string, from: DraftOrigin, cited: string[] = []): DraftCopy {
  const { draftBasis, draftParts, evidence, people, sheetHref, signals } = model();
  const p = people[person];
  const basis = draftBasis(person, from);
  const profile: string | undefined = p.profiles?.[0];
  return {
    subject: basis.subject,
    body: draftParts(person, 'email', from).join('\n\n'),
    linkedin: draftParts(person, 'linkedin', from).join('\n\n'),
    to: { ...(found(p.email) ? { email: p.email as string } : {}), ...(profile ? { linkedin: evidence[profile].path as string } : {}) },
    basedOn: (basis.signal ? [basis.signal] : cited).map((key) => ({ title: signals[key].title as string, href: sheetHref({ signal: key }) })),
  };
}
function draftAction(o: Suggestion): ReactNode {
  const { account, base, hasDraft, people, signals } = model();
  const p = people[o.person];
  const who = { person: o.person, name: p.name as string, title: p.title as string, portrait: <Portrait k={o.person} /> };
  if (account.live) return <OutreachDraft {...who} href={base + '/outreach'} />;
  if (!hasDraft(o.person)) return null;
  const from: DraftOrigin = { signal: o.signals.find((key) => signals[key].person === o.person) };
  return <OutreachDraft {...who} saved={fixtureDraft(o.person, from, o.signals)} />;
}
// “Draft outreach” on one signal: at the end of its row and among the row's tools wherever signals are
// listed, and among the actions of the signal's own record. It opens the same popup the recommendation's
// button does, with the draft written from this signal, and nothing is sent from it.
//
// It is this signal's draft or none. An account researched from a domain reads and asks for it by the
// signal, through its own route (lib/outreach.ts): a draft saved for the recommended outreach, for another
// signal or for an earlier wording of this one is never opened in its place.
//
// Who it is to is the person the record ties to the signal (signalRecipient in lib/model.ts). Every signal
// of a researched account has the button all the same. Where the record names nobody on the account for
// it, the popup asks the rep who the draft is to, from the people the account holds, and where it holds
// nobody it says that. No one is put forward as the signal's person who the record does not name.
//
// The sample's is built from its fixture, and only where the signal carries its own words for its owner:
// otherwise the copy would be the person's general draft under this signal's name, so no button is offered.
export function SignalDraft({ k, as }: { k: string; as: 'tool' | 'row' | 'quiet' }) {
  const { account, base, draftBasis, hasDraft, people, signalChoices, signalRecipient, signals } = model();
  const person = signalRecipient(k);
  const signal = { key: k, title: signals[k].title as string };
  if (!person) {
    if (!account.live) return null;
    const choices = signalChoices(k).map((key) => ({ key, name: people[key].name as string, title: people[key].title as string }));
    return <OutreachDraft choices={choices} signal={signal} as={as} href={base + '/outreach'} />;
  }
  const p = people[person];
  const who = { person, name: p.name as string, title: p.title as string, portrait: <Portrait k={person} />, signal, as };
  if (account.live) return <OutreachDraft {...who} href={base + '/outreach'} />;
  const from: DraftOrigin = { signal: k };
  if (!hasDraft(person) || !signals[k].draft || draftBasis(person, from).signal !== k) return null;
  return <OutreachDraft {...who} saved={fixtureDraft(person, from)} />;
}
// “Saved draft” among the actions of a person's own record, on an account researched from a domain: in
// the inspector (PersonBody) and in the header of their own page (app/[account]/people/[id]/page.tsx). It
// opens the same popup on the draft saved for that person in general: one written for no recommendation
// and no signal, as a draft asked for in a Slack thread can be. Neither “Draft outreach” opens that one,
// and this opens neither of theirs: it reads by its own route (lib/outreach-person.ts). It shows what is
// saved, to read and to copy, and asks the agent for nothing: no draft and no send review. The sample
// account has no such draft and no button.
export function PersonDraft({ k }: { k: string }) {
  const { account, base, people } = model();
  if (!account.live) return null;
  const p = people[k];
  return <OutreachDraft person={k} name={p.name as string} title={p.title as string} portrait={<Portrait k={k} />} as="quiet" href={base + '/outreach/person'} savedOnly />;
}
// Goes round the block, header and all, so the pager in the header and the recommendations under it agree
// on which one is showing. It says who the recommendations are for, in order, and whose record is open.
export function OutreachBlock({ selected, children }: { selected?: string; children: ReactNode }) {
  const { outreaches, people } = model();
  return (
    <OutreachDeck people={outreaches().map((o) => ({ key: o.person, name: people[o.person].name as string }))} selected={selected}>
      {children}
    </OutreachDeck>
  );
}
export function Outreach({ selected }: { selected?: string }) {
  const { account, outreaches } = model();
  const shown = outreaches();
  if (!shown.length) return <p className="blank">{account.emptyOutreach ?? 'No recommendation yet.'}</p>;
  if (shown.length === 1) return <Suggested o={shown[0]} selected={selected} />;
  return (
    <OutreachSlides>
      {shown.map((o) => (
        <OutreachSlide k={o.person} key={o.person}>
          <Suggested o={o} selected={selected} />
        </OutreachSlide>
      ))}
    </OutreachSlides>
  );
}
function Suggested({ o, selected }: { o: Suggestion; selected?: string }) {
  const { people, sheetHref, signals } = model();
  const on = selected === o.person;
  const action = draftAction(o);
  const posts = o.posts ?? [];
  return (
    <>
      <ul className="rows">
        <li className={'row rowlink profile-row' + (on ? ' selected' : '')}>
          <Portrait k={o.person} size={28} />
          <span className="grow">
            <Stay className="stretch name" href={sheetHref({ person: o.person })} swap={Boolean(selected)} aria-current={on ? 'true' : undefined}>
              {people[o.person].name}
            </Stay>
            <span className="sub">{people[o.person].title}</span>
          </span>
          <Role k={o.person} />
        </li>
      </ul>
      <div className="outreach">
        <p>{o.text}</p>
        {o.whyNow && (
          <p>
            <span className="quiet">Why now</span> {o.whyNow}
          </p>
        )}
        {posts.length > 0 && (
          <ul className="outreach-posts">
            {posts.map((post) => (
              <li key={post.url}>
                <span className="byline">
                  <span className="via">
                    {post.on && <Glyph name={post.on} />}
                    {post.on === 'x' && <span className="via-label">{post.handle ? 'X · ' : 'X'}</span>}
                    {post.on === 'x' ? post.handle : post.on === 'linkedin' ? 'LinkedIn' : null}
                  </span>
                  <When date={post.date} label={post.when ?? shortDate(post.date)} />
                </span>
                <a className="src post-text" href={post.url} target="_blank" rel="noreferrer">
                  {post.quote}
                </a>
              </li>
            ))}
          </ul>
        )}
        {o.signals.length > 0 && (
          <ul>
            {o.signals.map((key) => (
              <li key={key}>
                <Stay className="src" href={sheetHref({ signal: key })}>
                  {signals[key].title}
                </Stay>
              </li>
            ))}
          </ul>
        )}
        {action && <div className="outreach-actions">{action}</div>}
      </div>
    </>
  );
}

// ------------------------------------------------ Overview
// The overview shows the top layer of its address: a signal, the person behind it or a saved source.
export function OverviewSheet({ state }: { state: SheetState }) {
  const { top } = sheetStack(state);
  if (top === 'evidence') return <OverviewSource state={state} />;
  if (top === 'person') return <OverviewPerson state={state} />;
  if (top === 'signal') return <SignalInspector k={state.signal!} view={state.view} nav={signalOnOverview()} />;
  return null;
}
