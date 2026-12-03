import { notFound, redirect } from 'next/navigation';
import { Panel } from '../../../../../components/parts.tsx';
import { NoSignals, SignalHead, SignalRow, SignalSheet, SourceSheet } from '../../../../../components/records.tsx';
import { readSearch, type Search } from '../../../../../components/shell.tsx';
import { has, intentKeys, movedSignals, signals, to } from '../../../../../lib/model.ts';

type Props = { params: Promise<{ id?: string[] }>; searchParams: Search };
const idOf = async (params: Props['params']) => {
  const id = (await params).id;
  // Earlier signal addresses for tool observations now open the matching tool.
  if (id?.length === 1 && has(movedSignals, id[0])) redirect(to('tools', movedSignals[id[0]]));
  if (id && (id.length > 1 || !has(signals, id[0]))) notFound();
  return id?.[0];
};
export async function generateMetadata({ params }: Props) {
  const id = await idOf(params);
  return { title: id ? signals[id].title : 'Intent' };
}

// Every signal as one table: the strongest first, then the rest by date. The overview lists the head of it.
export default async function Intent({ params, searchParams }: Props) {
  const id = await idOf(params);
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
