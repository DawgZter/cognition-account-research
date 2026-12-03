import Link from 'next/link';
import { notFound } from 'next/navigation';
import { More, Panel } from '../../../components/parts.tsx';
import { NoSignals, OrgPanel, OverviewSheet, PeopleRows, PostRow, SignalRow, ToolLine } from '../../../components/records.tsx';
import { readSearch, type Search } from '../../../components/shell.tsx';
import { buyingGroup, confirmedTools, contactFields, found, has, intentKeys, one, overviewPosts, people, posts, sheetStack, signals, to, type SheetState } from '../../../lib/model.ts';

export const metadata = { title: 'Overview' };

// The open record lives in the address: ?signal=deadline, ?signal=deadline&person=marcus, ?post=dates, ?evidence=blog.
// Anything the fixture does not hold is an unknown record rather than an empty sheet.
async function readSheet(searchParams: Search): Promise<SheetState> {
  const { source, sp } = await readSearch(searchParams);
  const [signal, person, post, view] = [one(sp.signal), one(sp.person), one(sp.post), one(sp.view)];
  if ((signal && !has(signals, signal)) || (person && !has(people, person)) || (post && !posts.includes(post))) notFound();
  const state: SheetState = {};
  if (signal) state.signal = signal;
  if (person) state.person = person;
  if (post) state.post = post;
  if (source) state.evidence = source;
  if (view === 'related' && sheetStack(state).top === 'signal') state.view = view;
  return state;
}

// Every block is the head of one tab, in the same shape: a title, a count, a way to the full list, then rows.
// A preview is the first three rows in the order the tab itself uses, whatever the account holds. The count
// beside the title says how many the tab has, and the inspector still steps through all of them.
const PREVIEW = 3;

export default async function Overview({ searchParams }: { searchParams: Search }) {
  const state = await readSheet(searchParams);
  const { top } = sheetStack(state);
  // The row behind the open sheet stays marked. While any sheet is open, other rows replace it instead of stacking history.
  const mark = (layer: 'signal' | 'person' | 'post') => (top === layer ? state[layer] : top ? ' ' : undefined);
  const contact = contactFields(),
    resolved = contact.filter(found).length;
  const feed = overviewPosts();
  const signalList = intentKeys(),
    tools = confirmedTools();
  return (
    <>
      <div className="overview-grid">
        <div className="stack">
          <Panel title="Intent" kind="intent" n={signalList.length} action={signalList.length ? <More href={to('intent')}>All signals</More> : null}>
            {signalList.length ? (
              <ul className="rows">
                {signalList.slice(0, PREVIEW).map((k) => (
                  <SignalRow k={k} brief sheet selected={mark('signal')} key={k} />
                ))}
              </ul>
            ) : (
              <NoSignals />
            )}
          </Panel>
          <Panel title="Agentic tools" kind="tools" n={tools.length} action={<More href={to('tools')}>All tools</More>}>
            {tools.length ? (
              <ul className="rows">
                {tools.slice(0, PREVIEW).map(([k]) => (
                  <ToolLine k={k} key={k} />
                ))}
              </ul>
            ) : (
              <p className="blank">No confirmed tool</p>
            )}
          </Panel>
        </div>
        <Panel title="Posts and tweets" kind="posts" n={feed.length} action={<More href={to('posts')}>All posts</More>}>
          <ul className="rows">
            {feed.slice(0, PREVIEW).map((k) => (
              <PostRow k={k} compact sheet selected={mark('post')} key={k} />
            ))}
          </ul>
        </Panel>
      </div>
      <Panel
        title="Buying group"
        kind="people"
        n={buyingGroup.length}
        action={
          <div className="panel-actions">
            {/* Opens the buying group still short a work email or phone, where pending and not found show per person. */}
            <Link className="contact-progress" href={to('people', null, { filter: 'gaps' })}>
              <span className="bar" aria-hidden="true">
                <i style={{ width: (resolved / contact.length) * 100 + '%' }} />
              </span>
              Finding contacts
              <span className="quiet">
                {resolved} of {contact.length} fields
              </span>
            </Link>
            <More href={to('people')}>All people</More>
          </div>
        }
      >
        <PeopleRows keys={buyingGroup} sheet selected={mark('person')} />
      </Panel>
      <OrgPanel openHref={to('org')} sheet selected={mark('person')} />
      <OverviewSheet state={state} />
    </>
  );
}
