import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Body, StepKeys } from '../../../../components/client.tsx';
import { More, Panel, Portrait, Role, SheetStepper, Who, type Keep } from '../../../../components/parts.tsx';
import { ContactRows, DraftLinks, DraftSheet, FactPanels, OwnPostRow, ProfileRows, SignalHead, SignalRow, SourceSheet, StatedManager, contactMeta, extraRows, hasProfiles } from '../../../../components/records.tsx';
import { Foot, PersonTrail, TopBar, readSearch, type Search } from '../../../../components/shell.tsx';
import { has, one } from '../../../../lib/model.ts';
import { accountFor } from '../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id: string }>; searchParams: Search };
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const { id } = await params;
  if (!has(m.people, id)) notFound();
  return { m, k: id };
};
export async function generateMetadata({ params }: Props) {
  const { m, k } = await load(params);
  return { title: m.people[k].name };
}

// A person's own page. It reads like the overview: the context straight on the canvas, then what they said
// and how to reach them. The header steps through the People list in the order that list shows.
// What an account does not hold for the person (a workflow, an open question, outreach to draft) is left out.
export default async function Person({ params, searchParams }: Props) {
  const { m, k } = await load(params);
  const { account, base, buyingGroup, draftOrigin, evidence, hasDraft, matchPeople, orgRoot, people, posts, reportsOf, signalKeys, signals, to, toolsUsed, workflows } = m;
  const { source, draft, q, filter, keep, sp } = await readSearch(searchParams, 'people');
  // A draft opens only for a person the account holds outreach for.
  const channel = hasDraft(k) && ['email', 'linkedin'].includes(draft) ? draft : '';
  // A draft opened from a signal or a post names it in the address. It only counts for this person's own
  // signal or post, and it stays with the draft through a change of channel and a visit to a source.
  const from = channel ? draftOrigin(k, { signal: one(sp.signal), post: one(sp.post) }) : {};
  // A profile opened from a searched or filtered People list carries that search and filter. The way back, the
  // stepper, the draft and its sources all stay inside that list. A profile opened any other way, or one the
  // carried list does not hold, uses the whole directory and carries nothing.
  const listed = matchPeople(q, filter);
  const within = listed.includes(k);
  const list: Keep = within ? keep : {};
  const order = within ? listed : Object.keys(people);
  const neighbours = [...order.filter((key) => buyingGroup.includes(key)), ...order.filter((key) => !buyingGroup.includes(key))];
  const p = people[k],
    w = has(workflows, p.workflow) ? workflows[p.workflow] : null,
    reports = reportsOf(k);
  // The signals that are about this person, and the ones that rest on something they wrote or said.
  const own = signalKeys().filter((key) => signals[key].person === k || (signals[key].people ?? []).includes(k) || signals[key].evidence.some((ev: string) => evidence[ev].author === k));
  const ownPosts = posts.filter((key) => evidence[key].author === k);
  // A manager a provider states for this person is shown as stated. An account with no line for them says
  // so. Otherwise everyone but the top of the chart has a line, confirmed or not.
  const top = k === orgRoot();
  const reporting: [string, React.ReactNode][] = [
    ...(p.reportsTo
      ? [['Reports to', <StatedManager line={p.reportsTo} key="m" />] as [string, React.ReactNode]]
      : account.reportingNote
      ? [['Reports to', <span className="quiet" key="m">{p.reportingNote ?? account.reportingNote}</span>] as [string, React.ReactNode]]
      : top
        ? []
        : [['Reports to', p.manager ? <Who k={p.manager} key="m" /> : <span className="quiet" key="m">Unconfirmed</span>] as [string, React.ReactNode]]),
    ...(p.reports
      ? [
          [
            'Direct reports',
            reports.length ? (
              <span key="r" className="with-icon">
                <Who k={reports[0]} />
                {p.reports > 1 && <span className="quiet">+{p.reports - 1}</span>}
              </span>
            ) : (
              `${p.reports}, not identified`
            ),
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(p.team ? [['Team', p.team] as [string, React.ReactNode]] : []),
    ...extraRows(k),
  ];
  return (
    <>
      <TopBar trail={<PersonTrail name={p.name} keep={list} />} />
      <header className="person-head">
        <div className="wrap person-head-in">
          <div className="company">
            <Portrait k={k} size={56} />
            <div>
              <div className="title-line">
                <h1>{p.name}</h1>
                <Role k={k} />
              </div>
              <p>
                {p.title} · {account.name}
              </p>
            </div>
          </div>
          <div className="head-actions">
            <SheetStepper keys={neighbours} k={k} href={(key) => to('people', key, list)} />
            <DraftLinks k={k} stay keep={list} from={from} />
          </div>
        </div>
      </header>
      <StepKeys within=".person-head" />
      <main id="content" tabIndex={-1}>
        <Body home={base}>
          <div className="columns">
            <div className="stack">
              {(p.context || p.question || w) && (
                <Panel title="Context" kind="summary" className="brief">
                  {p.context && <p className="brief-headline person-lead">{p.context}</p>}
                  {(p.question || w) && (
                    <div className="brief-rows">
                      {p.question && (
                        <div className="brief-row">
                          <span className="brief-label">Open question</span>
                          <span>{p.question}</span>
                        </div>
                      )}
                      {w && (
                        <div className="brief-row">
                          <span className="brief-label">Workflow</span>
                          <Link className="link" href={to('tools', p.workflow)}>
                            {w.name}
                          </Link>
                        </div>
                      )}
                      {w && (
                        <div className="brief-row">
                          <span className="brief-label">Agentic tools</span>
                          <ul className="tool-dots">
                            {w.tools.map((key: string) => (
                              <li key={key}>
                                <Link href={to('tools', key)}>
                                  <b>{toolsUsed[key].name}</b>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </Panel>
              )}
              {own.length > 0 && (
                <Panel title="Signals" kind="intent" n={own.length}>
                  <SignalHead />
                  <ul className="rows">
                    {own.map((key) => (
                      <SignalRow k={key} jump keep={list} key={key} />
                    ))}
                  </ul>
                </Panel>
              )}
              {ownPosts.length > 0 && (
                <Panel title="Posts" kind="posts" n={ownPosts.length}>
                  <ul className="rows">
                    {ownPosts.map((key) => (
                      <OwnPostRow k={key} keep={list} key={key} />
                    ))}
                  </ul>
                </Panel>
              )}
              <FactPanels k={k} />
            </div>
            <div className="stack rail">
              {/* Work email and work phone: the two fields the buying group's contact progress counts. */}
              <Panel title="Contact" kind="mail" meta={contactMeta(k)}>
                <ContactRows k={k} />
              </Panel>
              {hasProfiles(k) && (
                <Panel title="Profiles" kind="person">
                  <ProfileRows k={k} keep={list} />
                </Panel>
              )}
              {/* Anyone the chart shows can be opened on it. Where it is split by department, their own opens. */}
              <Panel title="Reporting" kind="org" action={p.manager || top || p.onChart ? <More href={to('org', k, { dept: p.department })}>Org chart</More> : null}>
                <ul className="kv">
                  {reporting.map(([label, value]) => (
                    <li key={label}>
                      <span className="quiet">{label}</span>
                      <span className="value">{value}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </div>
          {source ? (
            <SourceSheet k={source} closeHref={to('people', k, list)} back={channel ? { href: to('people', k, { ...list, draft: channel, ...from }), label: 'Draft' } : undefined} />
          ) : channel ? (
            <DraftSheet k={k} channel={channel} keep={list} from={from} />
          ) : null}
        </Body>
      </main>
      <Foot />
    </>
  );
}
