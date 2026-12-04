import { notFound, redirect } from 'next/navigation';
import type { Search } from '../../../../../components/shell.tsx';
import { one } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
export const metadata = { title: 'Signals' };

// Posts was a tab of its own. What an account's people posted is listed on Signals now, and every address
// under the old tab still lands: the list on Signals with its channel, author and search kept, and a post
// on that post, open over the list. A post the account does not hold is an unknown record, as it was.
export default async function Posts({ params, searchParams }: Props) {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !m.posts.includes(id[0]))) notFound();
  const query = Object.fromEntries(Object.entries(await searchParams).map(([name, value]) => [name, one(value)]));
  redirect(m.to('posts', id?.[0], query));
}
