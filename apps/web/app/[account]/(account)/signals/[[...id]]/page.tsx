import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PickBox, SearchBox } from '../../../../../components/client.tsx';
import { More, Panel, Portrait, Stay, type Keep } from '../../../../../components/parts.tsx';
import { NoSignals, PostRow, PostSheet, SignalHead, SignalRow, SignalSheet, SourceSheet } from '../../../../../components/records.tsx';
import { Chips, readSearch, type Search } from '../../../../../components/shell.tsx';
import { has, one, plural } from '../../../../../lib/model.ts';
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

// Everything that bears on when and why to reach out, on one tab. First the signals as one table: the
// strongest current one, then the rest by date. The overview lists the head of it. Then, where the account
// holds them, what its people posted in public, newest first. A signal is this tab's own record, at
// /signals/<key>. A post opens over the tab, at /signals?post=<key>.
//
// The posts narrow three ways at once: by channel, by one author, and by a search. All three live in the
// address, so the inspector steps through exactly what is listed and closes back to it. The author is
// chosen from the list beside the posts, or from a menu where there is no room for that list. Changing any
// one of the three keeps the other two.
export default async function Signals({ params, searchParams }: Props) {
  const { m, id } = await load(params);
  const { intentKeys, matchPosts, people, postAuthors, posts, sheetLabel, signals, to } = m;
  const { q, filter, keep: list, source, view, sp } = await readSearch(searchParams, 'posts');
  const keys = intentKeys();
  const post = one(sp.post);
  if (post && !posts.includes(post)) notFound();
  const authors = postAuthors();
  // An author the account has no posts for falls back to everyone, as an unknown filter does.
  const author = authors.some(([k]) => k === one(sp.author)) ? one(sp.author) : '';
  const keep: Keep = author ? { ...list, author } : list;
  const listed = matchPosts(q, filter, author);
  // Each control counts what it would show inside the other two, so no count promises posts the list will not
  // have: a channel counts within the author and the search, an author within the channel and the search.
  const within = matchPosts(q, '', author);
  const byAuthor = authors.map(([k]): [string, number] => [k, matchPosts(q, filter, k).length]);
  // A source opens as a layer on the record under it, and closes back to that record's list.
  const under = post ? { href: to('posts', post, keep), label: sheetLabel('post', post) } : id ? { href: to('signals', id), label: signals[id].title } : undefined;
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
      {posts.length > 0 && (
        <>
          <div className="toolbar">
            <Chips sectionName="posts" total={within} filter={filter} q={q} keep={author ? { author } : undefined} />
            <div className="post-tools">
              <Suspense>
                {/* Under the two-column layout the author list has no place beside the posts, so this stands in for it. */}
                <PickBox
                  label="Author"
                  name="author"
                  path={to('posts')}
                  value={author}
                  options={[['', `All authors (${matchPosts(q, filter).length})`], ...byAuthor.map(([k, n]): [string, string] => [k, `${people[k].name} (${n})`])]}
                />
                <SearchBox label="Search posts" />
              </Suspense>
            </div>
          </div>
          <div className="split has-side">
            <div className="split-main" id="post-results">
              <Panel
                title={author ? people[author].name : 'Posts'}
                kind="posts"
                n={listed.length}
                action={
                  // A chosen author names the list. The way back to everyone sits beside the way on to their page.
                  author ? (
                    <div className="panel-actions">
                      <Stay className="chip-link facet-clear" href={to('posts', null, list)} replace>
                        All authors
                      </Stay>
                      <More href={to('people', author)}>Open profile</More>
                    </div>
                  ) : null
                }
              >
                {listed.length ? (
                  <ul className="rows">
                    {listed.map((k) => (
                      <PostRow k={k} selected={post} keep={keep} key={k} />
                    ))}
                  </ul>
                ) : (
                  <p className="blank">No matching posts.</p>
                )}
              </Panel>
            </div>
            {/* Choosing an author narrows the list in place. Choosing them again shows everyone. */}
            <div className="side facet">
              <Panel title="Authors" kind="person" n={authors.length}>
                <ul className="rows">
                  {byAuthor.map(([k, n]) => (
                    <li className={'row rowlink profile-row' + (author === k ? ' selected' : n ? '' : ' empty')} key={k}>
                      <Portrait k={k} size={28} />
                      <span className="grow">
                        <Stay className="stretch name" href={to('posts', null, { ...list, author: author === k ? null : k })} replace aria-current={author === k ? 'true' : undefined}>
                          {people[k].name}
                        </Stay>
                        <span className="sub">{people[k].title}</span>
                      </span>
                      <span className="quiet">{plural(n, 'post')}</span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </div>
        </>
      )}
      {source ? (
        <SourceSheet k={source} closeHref={to('signals', null, keep)} back={under} />
      ) : post ? (
        <PostSheet k={post} keep={keep} keys={listed} />
      ) : id ? (
        <SignalSheet k={id} view={view} />
      ) : null}
    </>
  );
}
