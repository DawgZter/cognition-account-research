import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RowTools } from '../../../../../components/client.tsx';
import { Lookup, Panel, Portrait, Stay, When } from '../../../../../components/parts.tsx';
import { RunLog, RunNotice, RunSheet, SourceSheet, runStatusOf } from '../../../../../components/records.tsx';
import { readSearch, type Search } from '../../../../../components/shell.tsx';
import { found, plural, section, shortDate } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
// The open record is a run the account holds. The sample also has the replay a local refresh produces.
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !m.hasRecord('activity', id[0]))) notFound();
  return { m, id: id?.[0] };
};
export async function generateMetadata({ params }: Props) {
  const { m, id } = await load(params);
  return { title: id ? m.runFor(id).name : 'Activity' };
}

// Where the snapshot came from: each research run with what it recorded, beside what enrichment has filled in
// and which lookups are still to settle. An account researched from a domain also keeps a log of its latest
// run, listed under the runs: each lookup as it settled, the role searches, and what the run concluded.
export default async function Activity({ params, searchParams }: Props) {
  const { m, id } = await load(params);
  const { account, activeLookups, contactBusy, contactFields, hasRecord, live, pendingLookups, people, portrait, runFor, runKeys, to, unsupported } = m;
  const { source } = await readSearch(searchParams);
  // The replay is listed while it is open. It is a local view of the snapshot, so it is not kept as a run.
  const keys = runKeys(id);
  // Lookups still to settle are of two kinds, and only one of them is work in progress: `running` are
  // the fields a lookup is out for now, and the rest of `waiting` have not been started.
  const count = (list: [string, string[]][]) => list.reduce((n, [, fields]) => n + fields.length, 0);
  const everyone = Object.keys(people),
    contact = contactFields(),
    resolved = contact.filter(found).length,
    waiting = pendingLookups(),
    running = new Map(activeLookups()),
    pending = count(waiting),
    inFlight = count([...running]);
  const rows: [string, React.ReactNode][] = [];
  if (contact.length)
    rows.push([
      'Buying group contact fields',
      // The overview's coverage, with the same way on to the buying group still short a work email or phone.
      <>
        <span className={'bar' + (contactBusy() ? ' busy' : '')} aria-hidden="true">
          <i style={{ width: (resolved / contact.length) * 100 + '%' }} />
        </span>
        <Link className="link" href={to('people', null, { filter: 'gaps' })}>
          {resolved} of {contact.length}
        </Link>
      </>,
    ]);
  // How the lookups that did not find a value ended, where the account records it.
  for (const [label, value] of (account.enrichment ?? []) as [string, string][]) rows.push([label, value]);
  rows.push(['Profile photos', `${everyone.filter((k) => portrait(k)).length} of ${everyone.length}`]);
  // X handles are looked up with posts, so an account that collects no posts has no count to give.
  if (!unsupported('posts')) rows.push(['X profiles', `${everyone.filter((k) => people[k].handle).length} of ${everyone.length}`]);
  return (
    <>
      <RunNotice />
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
                const status = runStatusOf(r);
                return (
                  <li className={'row rowlink run-row' + (id === k ? ' selected' : '') + (k === 'replay' ? ' flash' : '')} key={k}>
                    <span className="c-time">{k === 'replay' ? 'Local replay' : <When date={r.date} label={shortDate(r.date) + ', ' + r.time} />}</span>
                    <span className="c-run">
                      <Stay className="stretch name" href={to('activity', k)} swap={Boolean(id)} aria-current={id === k ? 'true' : undefined}>
                        {r.name}
                      </Stay>
                      {/* A run with no saved sources says who ran it instead of counting none. */}
                      <span className="sub">
                        {plural(records, 'record')} · {r.sub ?? plural(r.evidence.length, 'source')}
                      </span>
                    </span>
                    <span className="c-main">{r.summary}</span>
                    <span className="c-by">
                      <span className="status">
                        <i className={'dot ' + status.dot} />
                        {status.label}
                      </span>
                    </span>
                    <RowTools href={to('activity', k)} swap={Boolean(id)} source={r.evidence[0] ? to('activity', k, { evidence: r.evidence[0] }) : undefined} />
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
              // Busy only while a lookup is out. Ones that are waiting are counted without the look of
              // work in progress. A researched account with none left says nothing here: the rows below
              // are how its lookups ended, and the run's own status is in the list beside this.
              inFlight ? (
                <span className="status">
                  <i className="dot blue pulse" />
                  {plural(inFlight, 'lookup')} running
                </span>
              ) : pending ? (
                <span className="status">
                  <i className="dot hollow" />
                  {plural(pending, 'lookup')} pending
                </span>
              ) : live ? undefined : (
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
                      <Lookup busy={running.has(k)}>{fields.length > 1 ? 'Email and phone' : fields[0]}</Lookup>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
        </div>
      </div>
      <RunLog />
      {source ? (
        <SourceSheet k={source} closeHref={to('activity')} back={id ? { href: to('activity', id), label: runFor(id).name } : undefined} />
      ) : id ? (
        <RunSheet k={id} />
      ) : null}
    </>
  );
}
