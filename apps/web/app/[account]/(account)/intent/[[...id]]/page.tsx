import { notFound, redirect } from 'next/navigation';
import { Panel } from '../../../../../components/parts.tsx';
import { NoSignals, SignalHead, SignalRow, SignalSheet, SourceSheet } from '../../../../../components/records.tsx';
import { readSearch, type Search } from '../../../../../components/shell.tsx';
import { has, movedSignals, sample } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const id = (await params).id;
  // Earlier signal addresses for the sample's tool observations now open the matching tool.
  if (m === sample && id?.length === 1 && has(movedSignals, id[0])) redirect(m.to('tools', movedSignals[id[0]]));
  if (id && (id.length > 1 || !has(m.signals, id[0]))) notFound();
  return { m, id: id?.[0] };
};
export async function generateMetadata({ params }: Props) {
  const { m, id } = await load(params);
  return { title: id ? m.signals[id].title : 'Intent' };
}

// Every signal as one table: the strongest first, then the rest by date. The overview lists the head of it.
export default async function Intent({ params, searchParams }: Props) {
  const {
    m: { intentKeys, signals, to },
    id,
  } = await load(params);
  const { source, view } = await readSearch(searchParams);
  const keys = intentKeys();
  return (
    <>
      <Panel title="Signals" kind="intent" n={keys.length}>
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
      {source ? (
        <SourceSheet k={source} closeHref={to('intent')} back={id ? { href: to('intent', id), label: signals[id].title } : undefined} />
      ) : id ? (
        <SignalSheet k={id} view={view} />
      ) : null}
    </>
  );
}
