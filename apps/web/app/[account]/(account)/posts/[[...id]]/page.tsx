import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PickBox, SearchBox } from '../../../../../components/client.tsx';
import { More, Panel, Portrait, Stay, type Keep } from '../../../../../components/parts.tsx';
import { NoPosts, PostRow, PostSheet, SourceSheet } from '../../../../../components/records.tsx';
import { Chips, readSearch, type Search } from '../../../../../components/shell.tsx';
import { one, plural } from '../../../../../lib/model.ts';
import { accountFor } from '../../../../../lib/scope.ts';

type Props = { params: Promise<{ account?: string; domain?: string; id?: string[] }>; searchParams: Search };
const load = async (params: Props['params']) => {
  const m = await accountFor(params);
  const id = (await params).id;
  if (id && (id.length > 1 || !m.posts.includes(id[0]))) notFound();
  return { m, id: id?.[0] };
};
export async function generateMetadata({ params }: Props) {
  const { m, id } = await load(params);
  return { title: id ? m.nameFor('posts', id) : 'Posts' };
}

// Everything the account's people said, newest first. The list narrows three ways at once: by channel, by one
// author, and by a search. All three live in the address, so the inspector steps through exactly what is listed
// and closes back to it. The author is chosen from the list beside the posts, or from a menu where there is no
// room for that list. Changing any one of the three keeps the other two.
export default async function Posts({ params, searchParams }: Props) {
  const { m, id } = await load(params);
  const { matchPosts, people, postAuthors, sheetLabel, to, unsupported } = m;
  // Nothing is collected here for this account, so the tab says that instead of offering filters over nothing.
  if (unsupported('posts'))
    return (
      <Panel title="Posts" kind="posts">
        <NoPosts />
      </Panel>
    );
  const { q, filter, keep: list, source, sp } = await readSearch(searchParams, 'posts');
  const authors = postAuthors();
  // An author the account has no posts for falls back to everyone, as an unknown filter does.
  const author = authors.some(([k]) => k === one(sp.author)) ? one(sp.author) : '';
  const keep: Keep = author ? { ...list, author } : list;
  const keys = matchPosts(q, filter, author);
  // Each control counts what it would show inside the other two, so no count promises posts the list will not
  // have: a channel counts within the author and the search, an author within the channel and the search.
  const within = matchPosts(q, '', author);
  const byAuthor = authors.map(([k]): [string, number] => [k, matchPosts(q, filter, k).length]);
  return (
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
            n={keys.length}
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
            {keys.length ? (
              <ul className="rows">
                {keys.map((k) => (
                  <PostRow k={k} selected={id} keep={keep} key={k} />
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
      {source ? (
        <SourceSheet k={source} closeHref={to('posts', null, keep)} back={id ? { href: to('posts', id, keep), label: sheetLabel('post', id) } : undefined} />
      ) : id ? (
        <PostSheet k={id} keep={keep} keys={keys} />
      ) : null}
    </>
  );
}
