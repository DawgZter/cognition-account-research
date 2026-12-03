import { notFound } from 'next/navigation';
import { More, Panel } from '../../../components/parts.tsx';
import { AccountBrief, NoPosts, NoSignals, NoTools, OrgPanel, OverviewSheet, PeopleRows, PostRow, SignalRow, ToolLine } from '../../../components/records.tsx';
import { ContactProgress, readSearch, type Search } from '../../../components/shell.tsx';
import { has, one, sheetStack, type SheetState } from '../../../lib/model.ts';
import { accountFor, model, type AccountParams } from '../../../lib/scope.ts';

export const metadata = { title: 'Overview' };

// The open record lives in the address: ?signal=deadline, ?signal=deadline&person=marcus, ?post=dates, ?evidence=blog.
// Anything the account does not hold is an unknown record rather than an empty sheet.
async function readSheet(searchParams: Search): Promise<SheetState> {
  const { people, posts, signals } = model();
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
// The buying group is listed whole while it is the handful the sample has. A longer one shows its head.
const GROUP_PREVIEW = 8;

export default async function Overview({ params, searchParams }: { params: AccountParams; searchParams: Search }) {
  const { account, buyingGroup, confirmedTools, intentKeys, overviewPosts, to, unsupported } = await accountFor(params);
  const state = await readSheet(searchParams);
  const { top } = sheetStack(state);
  // The row behind the open sheet stays marked. While any sheet is open, other rows replace it instead of stacking history.
  const mark = (layer: 'signal' | 'person' | 'post') => (top === layer ? state[layer] : top ? ' ' : undefined);
  const feed = overviewPosts();
  const signalList = intentKeys(),
    tools = confirmedTools();
  // A section nothing is collected for has no block here. An account says once, at the foot of its
  // overview, what is not collected, so what it does hold is the first thing on the page.
  const shows = (name: string) => !unsupported(name);
  return (
    <>
      <AccountBrief />
      {(shows('intent') || shows('tools') || shows('posts')) && (
        <div className="overview-grid">
          <div className="stack">
            {shows('intent') && (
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
            )}
            {shows('tools') && (
              <Panel title="Agentic tools" kind="tools" n={tools.length} action={<More href={to('tools')}>All tools</More>}>
                {tools.length ? (
                  <ul className="rows">
                    {tools.slice(0, PREVIEW).map(([k]) => (
                      <ToolLine k={k} key={k} />
                    ))}
                  </ul>
                ) : (
                  <NoTools />
                )}
              </Panel>
            )}
          </div>
          {shows('posts') && (
            <Panel title="Posts and tweets" kind="posts" n={feed.length} action={<More href={to('posts')}>All posts</More>}>
              {feed.length ? (
                <ul className="rows">
                  {feed.slice(0, PREVIEW).map((k) => (
                    <PostRow k={k} compact sheet selected={mark('post')} key={k} />
                  ))}
                </ul>
              ) : (
                <NoPosts />
              )}
            </Panel>
          )}
        </div>
      )}
      <Panel
        title="Buying group"
        kind="people"
        n={buyingGroup.length}
        action={
          <div className="panel-actions">
            {/* Opens the buying group still short a work email or phone, where pending and not found show per person. */}
            <ContactProgress className="contact-progress" href={to('people', null, { filter: 'gaps' })} />
            <More href={to('people')}>All people</More>
          </div>
        }
      >
        {buyingGroup.length ? <PeopleRows keys={buyingGroup.slice(0, GROUP_PREVIEW)} sheet selected={mark('person')} /> : <p className="blank">{account.emptyPeople ?? 'No people recorded.'}</p>}
      </Panel>
      <OrgPanel openHref={to('org')} sheet selected={mark('person')} />
      {account.notCollected && <p className="toolbar-note">{account.notCollected}</p>}
      <OverviewSheet state={state} />
    </>
  );
}
