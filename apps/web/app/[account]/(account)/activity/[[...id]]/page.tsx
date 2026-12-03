import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RowTools } from '../../../../../components/client.tsx';
import { Lookup, Panel, Portrait, Stay, When } from '../../../../../components/parts.tsx';
import { RunSheet, SourceSheet } from '../../../../../components/records.tsx';
import { readSearch, type Search } from '../../../../../components/shell.tsx';
import { contactFields, found, has, hasRecord, pendingLookups, people, plural, runFor, runs, section, shortDate, to } from '../../../../../lib/model.ts';

type Props = { params: Promise<{ id?: string[] }>; searchParams: Search };
const idOf = async (params: Props['params']) => {
  const id = (await params).id;
  if (id && (id.length > 1 || !(id[0] === 'replay' || has(runs, id[0])))) notFound();
  return id?.[0];
};
export async function generateMetadata({ params }: Props) {
  const id = await idOf(params);
  return { title: id ? runFor(id).name : 'Activity' };
}

// Where the snapshot came from: each research run with what it recorded, beside what enrichment has filled in
// and which lookups are still running.
export default async function Activity({ params, searchParams }: Props) {
  const id = await idOf(params);
  const { source } = await readSearch(searchParams);
  // The replay is listed while it is open. It is a local view of the snapshot, so it is not kept as a run.
  const keys = [...(id === 'replay' ? ['replay'] : []), ...Object.keys(runs)];
  const everyone = Object.values(people),
    contact = contactFields(),
    resolved = contact.filter(found).length,
    waiting = pendingLookups(),
    pending = waiting.reduce((n, [, fields]) => n + fields.length, 0);
  const rows: [string, React.ReactNode][] = [
    [
      'Buying group contact fields',
      // The overview's progress, with the same way on to the buying group still short a work email or phone.
      <>
        <span className="bar" aria-hidden="true">
          <i style={{ width: (resolved / contact.length) * 100 + '%' }} />
        </span>
        <Link className="link" href={to('people', null, { filter: 'gaps' })}>
          {resolved} of {contact.length}
        </Link>
      </>,
    ],
    ['Profile photos', `${everyone.filter((p) => p.photo).length} of ${everyone.length}`],
    ['X profiles', `${everyone.filter((p) => p.handle).length} of ${everyone.length}`],
  ];
  return (
    <>
      <div className="split has-side">
        <div className="split-main">
          <Panel title="Research runs" n={keys.length}>
            <div className="thead run-head" aria-hidden="true">
              <span className="c-time">Time</span>
              <span className="c-run">Run</span>
              <span className="c-main">Result</span>
              <span className="c-by">Status</span>
            </div>
            <ul className="rows">
              {keys.map((k) => {
                const r = runFor(k);
                // The same records the inspector lists: the ones this account still holds.
                const records = r.outputs.filter(([name, key]: [string, string]) => hasRecord(section(name), key)).length;
                return (
                  <li className={'row rowlink run-row' + (id === k ? ' selected' : '') + (k === 'replay' ? ' flash' : '')} key={k}>
                    <span className="c-time">{k === 'replay' ? 'Local replay' : <When date={r.date} label={shortDate(r.date) + ', ' + r.time} />}</span>
                    <span className="c-run">
                      <Stay className="stretch name" href={to('activity', k)} swap={Boolean(id)} aria-current={id === k ? 'true' : undefined}>
                        {r.name}
                      </Stay>
                      <span className="sub">
                        {plural(records, 'record')} · {plural(r.evidence.length, 'source')}
                      </span>
                    </span>
                    <span className="c-main">{r.summary}</span>
                    <span className="c-by">
                      <span className="status">
                        <i className="dot ok" />
                        Completed
                      </span>
                    </span>
                    <RowTools href={to('activity', k)} swap={Boolean(id)} source={to('activity', k, { evidence: r.evidence[0] })} />
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
        <div className="side">
          <Panel
            title="Enrichment"
            meta={
              pending ? (
                <span className="status">
                  <i className="dot blue" />
                  {plural(pending, 'lookup')} pending
                </span>
              ) : (
                'Complete'
              )
            }
          >
            <ul className="kv">
              {rows.map(([label, value]) => (
                <li key={label}>
                  <span className="quiet">{label}</span>
                  <span className="value">{value}</span>
                </li>
              ))}
            </ul>
            {waiting.length > 0 && (
              <>
                <h3 className="group">Pending</h3>
                <ul className="rows">
                  {waiting.map(([k, fields]) => (
                    <li className="row rowlink profile-row" key={k}>
                      <Portrait k={k} size={28} />
                      <span className="grow">
                        <Link className="stretch name" href={to('people', k)} prefetch={false}>
                          {people[k].name}
                        </Link>
                        <span className="sub">{people[k].title}</span>
                      </span>
                      <Lookup>{fields.length > 1 ? 'Email and phone' : fields[0]}</Lookup>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
        </div>
      </div>
      {source ? (
        <SourceSheet k={source} closeHref={to('activity')} back={id ? { href: to('activity', id), label: runFor(id).name } : undefined} />
      ) : id ? (
        <RunSheet k={id} />
      ) : null}
    </>
  );
}
