import { Suspense } from 'react';
import { SearchBox } from '../../../../components/client.tsx';
import { Panel, Stay } from '../../../../components/parts.tsx';
import { OpenSeat, PeopleRows, SourceSheet } from '../../../../components/records.tsx';
import { Chips, readSearch, type Search } from '../../../../components/shell.tsx';
import { buyingGroup, contactFields, found, matchPeople, people, to } from '../../../../lib/model.ts';

export const metadata = { title: 'People' };

export default async function People({ searchParams }: { searchParams: Search }) {
  const { q, filter, keep, source } = await readSearch(searchParams, 'people');
  const keys = matchPeople(q, filter);
  const group = keys.filter((k) => buyingGroup.includes(k)),
    others = keys.filter((k) => !buyingGroup.includes(k));
  const contact = contactFields(),
    resolved = contact.filter(found).length;
  return (
    <>
      <div className="toolbar">
        <Chips sectionName="people" total={Object.keys(people)} filter={filter} q={q} />
        <Suspense>
          <SearchBox label="Search people" />
        </Suspense>
      </div>
      <div id="directory" className="stack">
        {!keys.length && <p className="empty">No matching people.</p>}
        {group.length > 0 && (
          <Panel
            title="Buying group"
            kind="people"
            n={group.length}
            action={
              // The same progress the overview shows. It narrows the list to the buying group still short a work
              // email or phone, the same people the overview's and Activity's progress open.
              <Stay className="contact-progress" href={to('people', null, { q, filter: 'gaps' })} replace>
                <span className="bar" aria-hidden="true">
                  <i style={{ width: (resolved / contact.length) * 100 + '%' }} />
                </span>
                Finding contacts
                <span className="quiet">
                  {resolved} of {contact.length} fields
                </span>
              </Stay>
            }
          >
            <PeopleRows keys={group} keep={keep} />
          </Panel>
        )}
        {others.length > 0 && (
          <Panel title="Other contacts" kind="person" n={others.length}>
            <PeopleRows keys={others} head={!group.length} keep={keep} />
          </Panel>
        )}
        {!q.trim() && !filter && <OpenSeat keep={keep} />}
      </div>
      {source && <SourceSheet k={source} closeHref={to('people', null, keep)} />}
    </>
  );
}
