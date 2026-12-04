import { notFound, redirect } from 'next/navigation';
import type { Search } from '../../../../../components/shell.tsx';
import { has, movedSignals, one, sample } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
export const metadata = { title: 'Signals' };

// Intent was a tab of its own. It is the Signals tab now, and every address under it still lands: the list
// on Signals, a signal on that signal, with whatever the address carried, such as an open source.
// A signal the account does not hold is an unknown record, as it was.
export default async function Intent({ params, searchParams }: Props) {
  const m = await accountFor(params);
  const id = (await params).id;
  // Earlier signal addresses for the sample's tool observations now open the matching tool.
  if (m === sample && id?.length === 1 && has(movedSignals, id[0])) redirect(m.to('tools', movedSignals[id[0]]));
  if (id && (id.length > 1 || !has(m.signals, id[0]))) notFound();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([name, value]) => [name, one(value)]));
  redirect(m.to('signals', id?.[0], query));
}
