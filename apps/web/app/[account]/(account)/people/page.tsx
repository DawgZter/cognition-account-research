import { Suspense } from 'react';
import { SearchBox } from '../../../../components/client.tsx';
import { Panel } from '../../../../components/parts.tsx';
import { OpenSeat, PeopleRows, SourceSheet } from '../../../../components/records.tsx';
import { Chips, ContactProgress, readSearch, type Search } from '../../../../components/shell.tsx';
import { accountFor, type AccountParams } from '../../../../lib/scope.ts';

export const metadata = { title: 'People' };

export default async function People({ params, searchParams }: { params: AccountParams; searchParams: Search }) {
  const { account, buyingGroup, matchPeople, people, to } = await accountFor(params);
  const { q, filter, keep, source } = await readSearch(searchParams, 'people');
  const keys = matchPeople(q, filter);
  const group = keys.filter((k) => buyingGroup.includes(k)),
    others = keys.filter((k) => !buyingGroup.includes(k));
  return (
    <>
      <div className="toolbar">
        <Chips sectionName="people" total={Object.keys(people)} filter={filter} q={q} />
        <Suspense>
          <SearchBox label="Search people" />
        </Suspense>
      </div>
      <div id="directory" className="stack">
        {/* A search or a filter that matches nobody says so. An account with nobody yet says that instead. */}
        {!keys.length && <p className="empty">{q.trim() || filter || Object.keys(people).length ? 'No matching people.' : (account.emptyPeople ?? 'No people recorded.')}</p>}
        {group.length > 0 && (
          <Panel
            title="Buying group"
            kind="people"
            n={group.length}
            action={
              // The same progress the overview shows. It narrows the list to the buying group still short a work
              // email or phone, the same people the overview's and Activity's progress open.
              <ContactProgress className="contact-progress" href={to('people', null, { q, filter: 'gaps' })} stay />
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
