// What a person's own homepage states about their X account in its metadata (lib/x-site-meta.ts). Nothing
// here reaches the web: the reader is a stand-in, and the other two ways a page or a host could be asked
// throw. The people, their sites and every handle are invented. The two shapes that matter are the ones
// real sites have: a homepage titled with the person's name whose only tag is the site's own account, and
// one that names its author's account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MAX_SOURCE_READS']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-site-meta-test-')), 'accounts') });

const { emptyAccount, newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const { headMeta, judgeSiteMeta, siteStatesHandle, siteMetaLimits } = await import('../lib/x-site-meta.ts');

const page = (head, body = '<body><h1>Notes</h1></body>') => `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n${head}\n</head>\n${body}\n</html>`;
const NAME = 'Edsger Dijkstra';
const HOME = 'https://edsger.example.dev/';
const titled = '<title>Edsger Dijkstra</title>';
const siteTag = (handle) => `<meta name="twitter:site" content="${handle}">`;
const creatorTag = (handle) => `<meta name="twitter:creator" content="${handle}">`;
const judge = (head, handle = 'edsgerwd', names = [NAME]) => judgeSiteMeta(headMeta(page(head)), { site: new URL(HOME), names, handle });

test('only the head of a page is read, as the page wrote it', () => {
  const html = page(
    [
      '<title>Edsger Dijkstra &ndash; Notes</title>',
      '<!-- <meta name="twitter:site" content="@commented_out"> -->',
      `<script>const sample = '<meta name="twitter:site" content="@in_a_script">';</script>`,
      '<noscript><meta name="twitter:creator" content="@in_noscript"></noscript>',
      // Either attribute order, either quote, and no quote at all.
      `<meta content='@EdsgerWD' name=twitter:site />`,
      '<meta property="twitter:creator" content="https://twitter.com/edsgerwd">',
      '<meta name="twitter:site:id" content="12345">',
      '<meta property="og:site_name" content="Edsger&#39;s notes">',
      '<meta name="author" content="Edsger Dijkstra">',
      '<link rel="canonical" href="https://edsger.example.dev/">',
      '<link rel="me noopener" href="https://x.com/edsgerwd">',
      '<link rel="me" href="https://mastodon.example/@edsger">',
      '<meta property="og:url" content="https://edsger.example.dev/">',
    ].join('\n'),
    '<body><p>A card is written like this: <meta name="twitter:site" content="@in_the_body"></p></body>',
  );
  assert.deepEqual(headMeta(html), {
    complete: true,
    calls: [
      { field: 'title', value: 'Edsger Dijkstra – Notes' },
      { field: 'og:site_name', value: 'Edsger\'s notes' },
    ],
    authors: ['Edsger Dijkstra'],
    handles: [
      { field: 'twitter:site', handle: 'EdsgerWD' },
      { field: 'twitter:creator', handle: 'edsgerwd' },
      { field: 'rel=me', handle: 'edsgerwd' },
    ],
    addresses: ['https://edsger.example.dev/'],
  });

  // A page written without the tags that open and close a head, as a minifier leaves it. The head ends
  // at the first thing that can only stand in a body.
  const minified = '<!doctype html><html lang=en><meta charset=utf-8><title>Edsger Dijkstra</title><meta name=twitter:creator content=@edsgerwd><link rel=stylesheet href=/style.css><h1>Notes</h1><meta name=twitter:site content=@in_the_body>';
  assert.deepEqual(headMeta(minified), { complete: true, calls: [{ field: 'title', value: 'Edsger Dijkstra' }], authors: [], handles: [{ field: 'twitter:creator', handle: 'edsgerwd' }], addresses: [] });

  // A head the reader cut short was not read to its end, whatever was seen before the cut.
  const cut = '<html><head><title>Edsger Dijkstra</title><meta name="twitter:site" content="@edsgerwd"><style>body{';
  assert.equal(headMeta(cut, true).complete, false);
  assert.equal(headMeta('<html><head><title>Edsger Dijkstra</title><meta name="twitter:site" content="@edsgerwd', true).complete, false);
  assert.equal(headMeta('<html><head>' + '<meta name="generator" content="x">'.repeat(siteMetaLimits.tags + 1) + '</head>').complete, false);
  assert.equal(headMeta('x'.repeat(siteMetaLimits.chars + 1)).complete, true);
  assert.equal(headMeta('<head><title>Edsger Dijkstra</title>' + ' '.repeat(siteMetaLimits.chars)).complete, false);

  // A tag that holds a template's placeholder, a name, or nothing, states no account.
  for (const value of ['@username', 'your_handle', 'Edsger Dijkstra', '', '@', 'https://x.com/home', 'https://example.dev/edsgerwd']) assert.deepEqual(headMeta(page(siteTag(value))).handles, [], value);
  for (const value of ['@edsgerwd', 'edsgerwd', ' @edsgerwd ', 'https://x.com/edsgerwd', 'twitter.com/edsgerwd', 'https://twitter.com/intent/follow?screen_name=edsgerwd'])
    assert.deepEqual(headMeta(page(siteTag(value))).handles, [{ field: 'twitter:site', handle: 'edsgerwd' }], value);
  assert.equal(headMeta(page('<meta http-equiv="refresh" content="0; url=https://elsewhere.example.net/">')).refresh, 'https://elsewhere.example.net/');
});

test('a homepage that names the person and states one X account says whose that account is', () => {
  const url = HOME;
  // The site is titled with their name and its one tag is the site's own account.
  assert.deepEqual(judge(titled + siteTag('@edsgerwd')), {
    said: 'theirs',
    url,
    fields: ['twitter:site'],
    shown: 'The homepage of edsger.example.dev gives its title as “Edsger Dijkstra”, and its metadata (twitter:site) states x.com/edsgerwd and no other X account.',
  });
  // The handle is compared whatever its letters, and however the candidate was written.
  for (const handle of ['EdsgerWD', '@edsgerwd', 'https://x.com/edsgerwd']) assert.equal(judge(titled + siteTag('@edsgerwd'), handle).said, 'theirs', handle);
  // The title may carry more than the name, set off from it, or go on as theirs.
  for (const title of ['Edsger Dijkstra | Notes on build systems', 'Home · Edsger Dijkstra', 'Edsger Dijkstra - Engineer', 'Edsger Dijkstra’s notes', 'Edsger Dijkstra: notes'])
    assert.deepEqual(judge(`<title>${title}</title>` + creatorTag('edsgerwd')).fields, ['twitter:creator'], title);
  assert.equal(judge('<title>Notes</title><meta property="og:site_name" content="Edsger Dijkstra">' + siteTag('@edsgerwd')).said, 'theirs');
  // Every tag that states an account states the same one.
  assert.deepEqual(judge(titled + siteTag('@edsgerwd') + creatorTag('@EdsgerWD') + '<link rel="me" href="https://x.com/edsgerwd">').fields, ['twitter:site', 'twitter:creator', 'rel=me']);
  // A page that names them only as its author is theirs for the account it gives its author.
  assert.deepEqual(judge('<title>Buildwright</title><meta name="author" content="Edsger Dijkstra">' + creatorTag('@edsgerwd')), {
    said: 'theirs',
    url,
    fields: ['twitter:creator'],
    shown: 'The homepage of edsger.example.dev names “Edsger Dijkstra” as its author, and its metadata (twitter:creator) states x.com/edsgerwd and no other X account.',
  });
  // A name the caller's own chain shows for them counts. One it does not show is not guessed at.
  assert.equal(judge('<title>E. W. Dijkstra</title>' + siteTag('@edsgerwd'), 'edsgerwd', [NAME, 'E. W. Dijkstra']).said, 'theirs');
  assert.equal(judge('<title>E. W. Dijkstra</title>' + siteTag('@edsgerwd')).said, 'nothing');
  // An author written a little differently is not somebody else.
  assert.equal(judge(titled + '<meta name="author" content="Edsger W. Dijkstra">' + siteTag('@edsgerwd')).said, 'theirs');
  // The site's address written with www, or without a host at all, is still this site.
  assert.equal(judge(titled + siteTag('@edsgerwd') + '<link rel="canonical" href="https://www.edsger.example.dev/"><meta property="og:url" content="/">').said, 'theirs');

  // Their homepage states a different account, plainly made from their name. That refuses the candidate,
  // and the refusal names no account.
  const another = judge(titled + siteTag('@edsger_d'));
  assert.deepEqual(another, { said: 'another', url, fields: ['twitter:site'], reason: 'Their own homepage states a different X account in its metadata.' });
  assert.equal(JSON.stringify(another).includes('edsger_d'), false);
});

test('a page that does not say unambiguously says nothing, either way', () => {
  const nothing = (head, reason, handle, names) => {
    const said = judge(head, handle, names);
    assert.equal(said.said, 'nothing', head);
    assert.match(said.reason, reason, head);
    assert.deepEqual(Object.keys(said), ['said', 'reason']);
  };
  // A handle a site template left in the tag is no account of theirs, so it does not refuse the candidate.
  nothing(titled + siteTag('@themeforge'), /states one other X account, and nothing but the tag ties that account to them/);
  nothing(titled + creatorTag('@themeforge'), /states one other X account/);
  // The site's account and the author's differ: the page does not say which is the person's.
  nothing(titled + siteTag('@notes_weekly') + creatorTag('@edsgerwd'), /more than one X account/);
  nothing(titled + siteTag('@edsgerwd') + '<link rel="me" href="https://twitter.com/edsger_d">', /more than one X account/);
  // Somebody else is named as its author.
  nothing(titled + '<meta name="author" content="Grace Hopper">' + siteTag('@edsgerwd'), /names somebody else as its author/);
  nothing(titled + '<meta name="author" content="Edsger Dijkstra"><meta property="article:author" content="Grace Hopper">' + siteTag('@edsgerwd'), /names somebody else as its author/);
  // Nothing names them, or the name is only mentioned.
  nothing('<title>Notes on build systems</title>' + siteTag('@edsgerwd'), /Nothing in the page’s metadata names them/);
  nothing('<title>An interview with Edsger Dijkstra</title>' + siteTag('@edsgerwd'), /Nothing in the page’s metadata names them/);
  nothing('<title>Edsger</title>' + siteTag('@edsgerwd'), /Nothing in the page’s metadata names them/);
  nothing(titled + siteTag('@edsgerwd'), /No full name was given/, 'edsgerwd', ['Edsger']);
  // A site called something else states its own account, which may be a project's.
  nothing('<title>Buildwright</title><meta name="author" content="Edsger Dijkstra">' + siteTag('@buildwright'), /the site is not called by their name/, 'buildwright');
  // The page gives its own address somewhere else, or sends a browser on: it was reached through this
  // address and is not this site's page.
  nothing(titled + siteTag('@edsgerwd') + '<link rel="canonical" href="https://medium.example.net/@edsger">', /gives its own address on another site/);
  nothing(titled + siteTag('@edsgerwd') + '<meta property="og:url" content="https://notes.edsger.example.dev/">', /gives its own address on another site/);
  nothing(titled + siteTag('@edsgerwd') + '<meta http-equiv="refresh" content="0;URL=\'https://elsewhere.example.net/\'">', /gives its own address on another site/);
  // No account stated, and no handle to look for.
  nothing(titled, /states no X account/);
  nothing(titled + siteTag('@edsgerwd'), /The candidate is not an X handle/, 'not a handle');

  // A head that was cut short may have said otherwise further down.
  const cut = judgeSiteMeta(headMeta('<html><head><title>Edsger Dijkstra</title><meta name="twitter:site" content="@edsgerwd"><style>body{', true), { site: new URL(HOME), names: [NAME], handle: 'edsgerwd' });
  assert.deepEqual(cut, { said: 'nothing', reason: 'The page’s head was not read to its end, so what it states is not known whole.' });
});

// ---------------------------------------------------------------- Reading
// The reader the tools hand in, as a stand-in: the page as it was served, the address that was asked
// for, and whether it was cut short. Nothing else may be asked.
const web = new Map();
const asked = [];
const readHtml = async (url) => {
  asked.push(url);
  const served = web.get(url);
  if (!served) throw new Error('getaddrinfo ENOTFOUND');
  if (served.abort) throw Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
  return { content: served.content, url: served.url ?? url, truncated: Boolean(served.truncated), contentType: served.contentType ?? 'text/html; charset=utf-8' };
};
const never = async () => {
  throw new Error('This check reads no page as markdown and asks no host directly.');
};
const deps = { read: never, http: never, readHtml };
const start = (domain) => updateAccount(domain, () => {}, () => emptyAccount(domain, { ...newRun('first', 'agent', 'test model'), status: 'running' }));
const lookups = async (domain) => (await readAccount(domain)).run.lookups;
const about = (site, handle = 'edsgerwd') => ({ site, names: [NAME], handle });
const own = page(titled + siteTag('@edsgerwd'));

test('the homepage is read once in a run, through the reader it was handed, and only when the address is a site of their own', async () => {
  const domain = 'sitemeta.example.com';
  asked.length = 0;
  web.clear();
  web.set(HOME, { content: own });
  await start(domain);

  assert.deepEqual(await siteStatesHandle(domain, about('https://edsger.example.dev'), deps), {
    said: 'theirs',
    url: HOME,
    fields: ['twitter:site'],
    shown: 'The homepage of edsger.example.dev gives its title as “Edsger Dijkstra”, and its metadata (twitter:site) states x.com/edsgerwd and no other X account.',
  });
  // A second candidate for the same site, and the same site written another way, ask for nothing more.
  assert.equal((await siteStatesHandle(domain, about(HOME, 'edsger_w'), deps)).said, 'another');
  assert.equal((await siteStatesHandle(domain, about(new URL('https://www.edsger.example.dev/#about')), deps)).said, 'theirs');
  assert.deepEqual(asked, [HOME]);
  // It counts as one page read of the run, and shows on Activity as one.
  let account = await readAccount(domain);
  assert.deepEqual([account.run.lookups.sourceReads, account.run.lookups.xSiteMetaReads], [1, 1]);
  assert.deepEqual(account.run.steps.map((step) => [step.label, step.status, step.source]), [['Read edsger.example.dev', 'done', 'edsger.example.dev']]);

  // An address that is not the homepage of a host of their own is refused before anything is asked:
  // not https, a page within a site, a host many people share, the company's own site, a private name.
  const refused = [
    ['http://edsger.example.dev/', /Only https pages are read/],
    ['https://edsger.example.dev/about', /a page within a site/],
    ['https://edsger.example.dev/?page=2', /a page within a site/],
    ['https://medium.com/', /a host many people share/],
    ['https://edsger.substack.com/', /a host many people share/],
    ['https://github.com/', /a host many people share/],
    ['https://sitemeta.example.com/', /the company’s own site/],
    ['https://blog.sitemeta.example.com/', /the company’s own site/],
    ['https://10.0.0.8/', /not a public host name/],
    ['https://localhost/', /not a public host name/],
    ['https://user:secret@other.example.dev/', /carries a sign-in/],
    ['https://other.example.dev:8443/', /a port of its own/],
    [undefined, /full https address/],
  ];
  for (const [site, reason] of refused) {
    const said = await siteStatesHandle(domain, about(site), deps);
    assert.equal(said.said, 'nothing', String(site));
    assert.match(said.reason, reason, String(site));
  }
  // With no reader for a page as it was served, nothing is fetched some other way.
  const blind = await siteStatesHandle(domain, about('https://other.example.dev/'), { read: never, http: never });
  assert.deepEqual(blind, { said: 'unread', reason: 'This check was handed no reader for a page as it was served, and no other fetch is used in its place.' });
  assert.deepEqual(asked, [HOME]);
  account = await readAccount(domain);
  assert.deepEqual([account.run.lookups.sourceReads, account.run.lookups.xSiteMetaReads, account.run.steps.length], [1, 1, 1]);
  // Nothing of what was read is written to the record.
  assert.equal(JSON.stringify(account).includes('edsgerwd'), false);

  // A read that was stopped is the caller's to hear about.
  web.set('https://slow.example.dev/', { abort: true });
  await assert.rejects(siteStatesHandle(domain, about('https://slow.example.dev/'), deps), { name: 'AbortError' });
});

test('reading is bounded by the caller’s allowance, the run’s and this check’s own, and a failed read is not repeated', async () => {
  const domain = 'sitemeta-bounds.example.com';
  asked.length = 0;
  web.clear();
  web.set(HOME, { content: own });
  // What Eve's fetch hands back for an answer that was not a success: the status, then the body.
  web.set('https://gone.example.dev/', { content: 'Request failed with status code: 404\n\n' + own });
  web.set('https://data.example.dev/', { content: '{"twitter:site":"@edsgerwd"}', contentType: 'application/json' });
  await start(domain);

  // The caller's own allowance is asked first, and a refusal costs nothing and is not kept.
  const spent = 'This run has already read 6 pages for this check.';
  assert.deepEqual(await siteStatesHandle(domain, about(HOME), { ...deps, allow: async () => spent }), { said: 'unread', reason: spent });
  assert.deepEqual([asked, (await lookups(domain)).sourceReads], [[], undefined]);
  assert.equal((await siteStatesHandle(domain, about(HOME), { ...deps, allow: async () => '' })).said, 'theirs');

  // A page that could not be read says nothing about the handle, whatever its body holds.
  const gone = { said: 'unread', reason: 'Their homepage could not be read: The site answered 404.' };
  assert.deepEqual(await siteStatesHandle(domain, about('https://gone.example.dev/'), deps), gone);
  assert.deepEqual(await siteStatesHandle(domain, about('https://gone.example.dev/'), deps), gone);
  assert.deepEqual(await siteStatesHandle(domain, about('https://data.example.dev/'), deps), { said: 'unread', reason: 'Their homepage could not be read: The address did not return a web page.' });
  assert.deepEqual(await siteStatesHandle(domain, about('https://unknown.example.dev/'), deps), { said: 'unread', reason: 'Their homepage could not be read: getaddrinfo ENOTFOUND.' });
  assert.deepEqual(asked, [HOME, 'https://gone.example.dev/', 'https://data.example.dev/', 'https://unknown.example.dev/']);

  // This check's own allowance is used up, and a fifth site is not asked for.
  web.set('https://fifth.example.dev/', { content: own });
  assert.deepEqual(await siteStatesHandle(domain, about('https://fifth.example.dev/'), deps), { said: 'unread', reason: `This run has already read ${siteMetaLimits.reads} homepages for their metadata.` });
  assert.equal(asked.length, 4);
  const account = await readAccount(domain);
  assert.deepEqual([account.run.lookups.sourceReads, account.run.lookups.xSiteMetaReads], [4, 4]);
  assert.deepEqual(account.run.steps.map((step) => step.status), ['done', 'failed', 'failed', 'failed']);
});

test('a page reached by a redirect, a run with no page reads left, and a run that is over', async () => {
  const domain = 'sitemeta-run.example.com';
  const limited = { ...deps, env: { RESEARCH_MAX_SOURCE_READS: '1' } };
  asked.length = 0;
  web.clear();
  web.set(HOME, { content: own });
  // A reader that says it ended on another site is taken at its word, whatever that page states.
  web.set('https://moved.example.dev/', { content: own, url: 'https://somewhere-else.example.net/' });
  await start(domain);

  const moved = await siteStatesHandle(domain, about('https://moved.example.dev/'), limited);
  assert.deepEqual(moved, { said: 'nothing', reason: 'The address led to another site, so the page is not read as this site’s own.' });
  // The run's own allowance of page reads is the one every other read counts on.
  assert.deepEqual(await siteStatesHandle(domain, about(HOME), limited), { said: 'unread', reason: 'This run allows 1 page reads and has used them.' });
  assert.deepEqual([asked, (await lookups(domain)).sourceReads, (await lookups(domain)).xSiteMetaReads], [['https://moved.example.dev/'], 1, 1]);

  // Nothing is read outside an open run, or for an account that does not exist.
  await updateAccount(domain, (account) => {
    account.run.status = 'completed';
  });
  const closed = { said: 'unread', reason: 'No research run is open for this account.' };
  assert.deepEqual(await siteStatesHandle(domain, about(HOME), deps), closed);
  assert.deepEqual(await siteStatesHandle('sitemeta-nobody.example.com', about(HOME), deps), closed);
  assert.equal(asked.length, 1);
});

test('the check fetches nothing itself, and the tools hand it Eve’s own fetch', () => {
  const text = (file) => readFileSync(new URL('../lib/' + file, import.meta.url), 'utf8');
  const helper = text('x-site-meta.ts');
  // No fetch of its own, no host asked directly, and no second resolver: it imports no lookup and no
  // other check, and reads GitHub and X nowhere.
  assert.doesNotMatch(helper, /\bfetch\(|deps\.http|from 'eve|https:\/\/api\./);
  assert.deepEqual([...helper.matchAll(/from '(\.\/[a-z-]+\.ts)'/g)].map((match) => match[1]).sort(), ['./signals.ts', './store.ts', './x-handles.ts', './x-search.ts']);
  const reader = text('page-reader.ts');
  assert.ok(reader.includes("fetcher.execute({ url, format: 'html', timeout: 20 }, ctx)"));
  assert.ok(reader.includes('readHtml: htmlReader(ctx),'));
  // The reader every other page is read through is as it was.
  assert.ok(reader.includes("fetcher.execute({ url, format: 'markdown', timeout: 20 }, ctx)"));
});
