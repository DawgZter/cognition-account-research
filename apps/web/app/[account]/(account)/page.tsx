import { notFound, redirect } from 'next/navigation';
import { OutreachPager } from '../../../components/outreach-client.tsx';
import { More, Panel } from '../../../components/parts.tsx';
import { NoSignals, NoTools, OrgPanel, Outreach, OutreachBlock, OverviewSheet, PeopleRows, SignalRow, ToolTile, ToolTiles } from '../../../components/records.tsx';
import { ContactProgress, readSearch, type Search } from '../../../components/shell.tsx';
import { has, one, sheetStack, type SheetState } from '../../../lib/model.ts';
import { accountFor, model, type AccountParams } from '../../../lib/scope.ts';

export const metadata = { title: 'Overview' };

// The open record lives in the address: ?signal=deadline, ?signal=deadline&person=marcus, ?evidence=blog.
// Anything the account does not hold is an unknown record rather than an empty sheet.
// A post is not a record to open here. An address that names one, ?post=dates, is sent on to the post as a
// source: on the signal or the person the address had open, and otherwise on the signal that rests on it.
async function readSheet(searchParams: Search): Promise<SheetState> {
  const { heldPosts, people, postSheetHref, signals } = model();
  const { source, sp } = await readSearch(searchParams);
  const [signal, person, post, view] = [one(sp.signal), one(sp.person), one(sp.post), one(sp.view)];
  if ((signal && !has(signals, signal)) || (person && !has(people, person)) || (post && !heldPosts.includes(post))) notFound();
  if (post) redirect(postSheetHref(post, { signal: signal || undefined, person: person || undefined }));
  const state: SheetState = {};
  if (signal) state.signal = signal;
  if (person) state.person = person;
  if (source) state.evidence = source;
  if (view === 'related' && sheetStack(state).top === 'signal') state.view = view;
  return state;
}

// Every block but one is the head of one tab, in the same shape: a title, a count, a way to the full list,
// then rows. A preview is the first three rows in the order the tab itself uses, whatever the account holds.
// The count beside the title says how many the tab has, and the inspector still steps through all of them.
// The one that is not is Recommended outreach: a person and a short note, with the signals behind it. An
// account can hold up to five of them, each for somebody else, and the block shows one at a time.
const PREVIEW = 3;
// Agentic tools are tiles, not rows: a logo, a name and how firmly the tool is known. Each tool is shown
// once, as on the tab, and a tile opens its record there. Tiles are small, so the block has room for two
// rows of them.
const TOOL_PREVIEW = 8;
// The buying group is listed whole while it is the handful the sample has. A longer one shows its head.
const GROUP_PREVIEW = 8;

export default async function Overview({ params, searchParams }: { params: AccountParams; searchParams: Search }) {
  const { account, buyingGroup, intentKeys, overviewTools, to, unsupported } = await accountFor(params);
  const state = await readSheet(searchParams);
  const { top } = sheetStack(state);
  // The row behind the open sheet stays marked. While any sheet is open, other rows replace it instead of stacking history.
  const mark = (layer: 'signal' | 'person') => (top === layer ? state[layer] : top ? ' ' : undefined);
  const signalList = intentKeys(),
    shownTools = overviewTools();
  // Every account's overview has the same blocks in the same order. A section nothing is collected for keeps
  // its block and says so there in a line. It shows no count, because nothing was counted: a zero would read
  // as a search that found none.
  const counted = (name: string, n: number) => (unsupported(name) ? undefined : n);
  return (
    <>
      <div className="overview-grid">
        <div className="stack">
          <Panel title="Signals" kind="intent" n={counted('intent', signalList.length)} action={signalList.length ? <More href={to('signals')}>All signals</More> : null}>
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
          <Panel title="Agentic tools" kind="tools" n={counted('tools', shownTools.length)} action={<More href={to('tools')}>All tools</More>}>
            {shownTools.length ? (
              <ToolTiles>
                {shownTools.slice(0, TOOL_PREVIEW).map((tool) => (
                  <ToolTile tool={tool} jump key={tool.key} />
                ))}
              </ToolTiles>
            ) : (
              <NoTools />
            )}
          </Panel>
        </div>
        {/* Who to write to and what about, with the signals that rests on. What people posted is read on the
            signal it supports. With more than one recommendation the header carries the arrows that step
            through them. */}
        <OutreachBlock selected={mark('person')}>
          <Panel title="Recommended outreach" kind="mail" action={<OutreachPager />}>
            <Outreach selected={mark('person')} />
          </Panel>
        </OutreachBlock>
      </div>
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
      <OverviewSheet state={state} />
    </>
  );
}
