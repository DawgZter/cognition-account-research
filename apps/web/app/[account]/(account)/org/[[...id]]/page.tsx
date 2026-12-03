import { notFound } from 'next/navigation';
import { Panel, Src, When } from '../../../../../components/parts.tsx';
import { OrgPanel, PersonSheet, SourceSheet, TierOrg, UnplacedRows } from '../../../../../components/records.tsx';
import { Chips, readSearch, type Search } from '../../../../../components/shell.tsx';
import { has, one, shortDate, type TierChart } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !has(m.people, id[0]))) notFound();
  return { m, id: id?.[0] };
};
export async function generateMetadata({ params }: Props) {
  const { m, id } = await load(params);
  return { title: id ? m.people[id].name : 'Org chart' };
}

// The overview's chart on its own tab, with what the overview has no room for: the buying-group filter in the
// address, the source the reporting lines rest on, and the people no reporting line is confirmed for.
// The inspector steps through everyone shown, in the chart's reading order.
//
// An account researched from a domain has no reporting lines to draw. Its tab shows where people sit instead:
// rows by department and tier, or by job title, with the same filters in the address and the same inspector,
// which steps through the buying group.
export default async function Org({ params, searchParams }: Props) {
  const { m, id } = await load(params);
  const { account, buyingGroup, evidence, orgKeys, orgLoose, orgSource, people, to } = m;
  const { filter, keep, source, sp } = await readSearch(searchParams, 'org');
  if (account.org.kind === 'tiers') {
    const chart: TierChart = account.org;
    const dept = chart.grouped && chart.groups.some((group) => group.name === one(sp.dept)) ? one(sp.dept) : '';
    // `show=group` is the address this filter had before the tab shared the sample's.
    const groupOnly = !dept && (filter === 'buying' || one(sp.show) === 'group');
    const view = { ...(dept ? { dept } : {}), ...(groupOnly ? { filter: 'buying' } : {}) };
    return (
      <>
        <TierOrg selected={id} dept={dept} groupOnly={groupOnly} keep={view} />
        {id && <PersonSheet k={id} keep={view} keys={buyingGroup} />}
      </>
    );
  }
  const keys = orgKeys(filter);
  const loose = orgLoose().filter((k) => keys.includes(k));
  return (
    <>
      {/* The chart is a picture, not a list, so this block moves aside for the inspector instead of sitting under it. */}
      <div className="org-page">
        <div className="toolbar">
          <Chips sectionName="org" total={Object.keys(people)} filter={filter} q="" />
          {orgSource && (
            <p className="toolbar-note">
              Reporting lines from <Src k={orgSource} keep={keep} /> · <When date={evidence[orgSource].date} label={shortDate(evidence[orgSource].date)} />
            </p>
          )}
        </div>
        <div className="stack">
          <OrgPanel selected={id} full keep={keep} groupOnly={filter === 'buying'} count={keys.length - loose.length} />
          {loose.length > 0 && (
            <Panel title="Reporting line unconfirmed" kind="person" n={loose.length}>
              <UnplacedRows keys={loose} selected={id} keep={keep} />
            </Panel>
          )}
        </div>
      </div>
      {source ? (
        <SourceSheet k={source} closeHref={to('org', null, keep)} back={id ? { href: to('org', id, keep), label: people[id].name } : undefined} />
      ) : id ? (
        <PersonSheet k={id} keep={keep} keys={keys} />
      ) : null}
    </>
  );
}
