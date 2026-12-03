import { notFound } from 'next/navigation';
import { Panel, Src, When } from '../../../../../components/parts.tsx';
import { OrgPanel, PersonSheet, SourceSheet, UnplacedRows } from '../../../../../components/records.tsx';
import { Chips, readSearch, type Search } from '../../../../../components/shell.tsx';
import { evidence, has, orgKeys, orgLoose, orgSource, people, shortDate, to } from '../../../../../lib/model.ts';

type Props = { params: Promise<{ id?: string[] }>; searchParams: Search };
const idOf = async (params: Props['params']) => {
  const id = (await params).id;
  if (id && (id.length > 1 || !has(people, id[0]))) notFound();
  return id?.[0];
};
export async function generateMetadata({ params }: Props) {
  const id = await idOf(params);
  return { title: id ? people[id].name : 'Org chart' };
}

// The overview's chart on its own tab, with what the overview has no room for: the buying-group filter in the
// address, the source the reporting lines rest on, and the people no reporting line is confirmed for.
// The inspector steps through everyone shown, in the chart's reading order.
export default async function Org({ params, searchParams }: Props) {
  const id = await idOf(params);
  const { filter, keep, source } = await readSearch(searchParams, 'org');
  const keys = orgKeys(filter);
  const loose = orgLoose().filter((k) => keys.includes(k));
  return (
    <>
      {/* The chart is a picture, not a list, so this block moves aside for the inspector instead of sitting under it. */}
      <div className="org-page">
        <div className="toolbar">
          <Chips sectionName="org" total={Object.keys(people)} filter={filter} q="" />
          <p className="toolbar-note">
            Reporting lines from <Src k={orgSource} keep={keep} /> · <When date={evidence[orgSource].date} label={shortDate(evidence[orgSource].date)} />
          </p>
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
