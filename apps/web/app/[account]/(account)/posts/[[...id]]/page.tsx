import { notFound, redirect } from 'next/navigation';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }> };
export const metadata = { title: 'Signals' };

// Posts was a tab of its own, and then a list under Signals. It is neither now: a post is read as a source
// of the signal it supports. Every address under the old tab still lands. The tab itself lands on Signals,
// and a post on the record that rests on it, with the post open as a source: a signal, failing that a tool,
// and failing both the Signals list. What the old list was narrowed by is not carried, since there is no
// list to narrow. A post the account does not hold is an unknown record, as it was.
export default async function Posts({ params }: Props) {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !m.heldPosts.includes(id[0]))) notFound();
  redirect(m.to('posts', id?.[0]));
}
