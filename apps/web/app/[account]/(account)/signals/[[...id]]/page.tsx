import { notFound, redirect } from 'next/navigation';
import { Panel } from '../../../../../components/parts.tsx';
import { NoSignals, SignalHead, SignalRow, SignalSheet, SourceSheet } from '../../../../../components/records.tsx';
import { readSearch, type Search } from '../../../../../components/shell.tsx';
import { has, one } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !has(m.signals, id[0]))) notFound();
  return { m, id: id?.[0] };
};
export async function generateMetadata({ params }: Props) {
  const { m, id } = await load(params);
  return { title: id ? m.signals[id].title : 'Signals' };
}

// Everything that bears on when and why to reach out, as one list: the strongest current signal, then the
// rest by date. The overview lists the head of it. A signal is this tab's own record, at /signals/<key>.
//
// There is no list of posts here. What the account's people posted is part of this list as what its
// signals rest on: a post that bears on what a rep does is a signal's source, shown on that signal with
// its author and its words. A post no signal rests on is not a signal for having been collected, and is
// not listed. An address that opened a post over this tab, /signals?post=<key>, still lands: on the post
// as a source of the record that rests on it. A post the account does not hold is an unknown record.
export default async function Signals({ params, searchParams }: Props) {
  const { m, id } = await load(params);
  const { heldPosts, intentKeys, signals, to } = m;
  const { source, view, sp } = await readSearch(searchParams);
  const post = one(sp.post);
  if (post) {
    if (!heldPosts.includes(post)) notFound();
    redirect(to('posts', post));
  }
  const keys = intentKeys();
  // A source opens as a layer on the signal under it, and closes back to the list.
  const under = id ? { href: to('signals', id), label: signals[id].title } : undefined;
  return (
    <>
      <Panel title="Signals" kind="intent" n={keys.length || undefined}>
        {keys.length ? (
          <>
            <SignalHead owner />
            <ul className="rows">
              {keys.map((k) => (
                <SignalRow k={k} owner selected={id} key={k} />
              ))}
            </ul>
          </>
        ) : (
          <NoSignals />
        )}
      </Panel>
      {source ? <SourceSheet k={source} closeHref={to('signals')} back={under} /> : id ? <SignalSheet k={id} view={view} /> : null}
    </>
  );
}
