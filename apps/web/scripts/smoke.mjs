// Crawls a running build and checks that every in-app link resolves.
// Usage: node scripts/smoke.mjs [origin] [account address ...]   (default http://127.0.0.1:61234)
// The sample account at /halden-freight is always crawled. Name more accounts to crawl them the same way,
// such as /accounts/vercel.com for one researched from a domain: they are drawn by the same pages.
const origin = process.argv[2] || 'http://127.0.0.1:61234';
const sample = '/halden-freight';
const seen = new Set();
const failures = [];
const fail = (path, why) => failures.push(path + '  ' + why);

// Follows every link under one account. The sample's pages are all titled for it, and only its vendor
// comparisons cite outside pages. A researched account links out to the company's own site and profiles.
async function crawl(base) {
  const queue = [base];
  seen.add(base);
  let name = base === sample ? 'Halden Freight' : null;
  while (queue.length) {
    const path = queue.shift();
    const response = await fetch(origin + path, { redirect: 'manual' });
    if (response.status !== 200) {
      fail(path, 'status ' + response.status);
      continue;
    }
    const html = await response.text();
    const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
    if (/Record not found|\bundefined\b|>null<|\[object Object\]|\bNaN\b/.test(body)) fail(path, 'renders a missing value');
    // Every page of an account is titled "<page> · <account>". The overview names the account for the rest.
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1].replaceAll('&amp;', '&') ?? '';
    name ??= title.split(' · ').at(-1);
    if (!title.includes(' · ') || !title.endsWith(' · ' + name)) fail(path, 'title ' + title);
    // No page of another account may show the sample's values.
    if (base !== sample && /Halden|haldenfreight|profile-[a-z0-9]{26}\.jpg/.test(body)) fail(path, 'shows the sample account’s data');
    for (const [, src] of body.matchAll(/<img[^>]+src="([^"]+)"/g)) {
      const address = src.replaceAll('&amp;', '&');
      if (!seen.has('asset:' + address)) {
        seen.add('asset:' + address);
        if (address.startsWith('/') && (await fetch(origin + address)).status !== 200) fail(path, 'image ' + address);
      }
    }
    for (const [, raw] of body.matchAll(/<a[^>]+href="([^"]+)"/g)) {
      const href = raw.replaceAll('&amp;', '&');
      if (href.startsWith('#')) continue;
      const dest = new URL(href, origin + path);
      if (dest.origin !== origin) {
        if (dest.protocol !== 'https:' || (base === sample && !path.includes('/tools/'))) fail(path, 'outside link ' + dest.href);
        continue;
      }
      // The rail and the breadcrumb lead to the entry page, which is checked on its own below.
      if (dest.pathname === '/') continue;
      if (dest.pathname !== base && !dest.pathname.startsWith(base + '/')) {
        fail(path, 'leaves the account for ' + dest.pathname);
        continue;
      }
      const next = dest.pathname + dest.search;
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
}
for (const base of [sample, ...process.argv.slice(3)]) await crawl(base.replace(/\/$/, ''));

// The entry page lists the accounts and always offers the sample.
{
  const response = await fetch(origin + '/');
  const html = await response.text();
  if (response.status !== 200 || !html.includes('name="domain"') || !html.includes('href="' + sample + '"')) fail('/', 'expected the entry page with the domain field and the sample account');
}

// Bookmarks from the first preview and unknown records.
const expectRedirect = async (from, to) => {
  const response = await fetch(origin + from, { redirect: 'manual' });
  const location = response.headers.get('location') || '';
  if (![307, 308].includes(response.status) || new URL(location, origin).pathname + new URL(location, origin).search !== to)
    fail(from, `expected redirect to ${to}, got ${response.status} ${location}`);
};
await expectRedirect('/index.html', '/halden-freight');
await expectRedirect('/index.html?account=halden-freight&tab=intent&id=staffing', '/halden-freight/intent/staffing');
await expectRedirect('/index.html?account=halden-freight&tab=footprint&id=factory&evidence=build', '/halden-freight/tools/factory?evidence=build');
await expectRedirect('/index.html?account=halden-freight&tab=footprint&q=OpenRouter', '/halden-freight/tools?q=OpenRouter');
await expectRedirect('/index.html?account=halden-freight&tab=intent&id=buildPilot', '/halden-freight/tools/factory');
await expectRedirect('/index.html?account=halden-freight&tab=people&id=marcus&draft=email', '/halden-freight/people/marcus?draft=email');
await expectRedirect('/index.html?account=halden-freight&tab=activity&id=replay', '/halden-freight/activity/replay');
await expectRedirect('/org-chart.html?account=halden-freight&id=marcus', '/halden-freight/org/marcus');
await expectRedirect('/halden-freight/intent/seats', '/halden-freight/tools/devin');
// Posts have no tab and no list. An address that named one lands on the post as a source of the record
// that rests on it: a signal, failing that a tool, and failing both the Signals list.
await expectRedirect('/halden-freight/posts', '/halden-freight/signals');
await expectRedirect('/halden-freight/posts/dates', '/halden-freight/signals/deadline?evidence=dates');
await expectRedirect('/halden-freight/posts/factory', '/halden-freight/tools/factory?evidence=factory');
await expectRedirect('/halden-freight/posts/metric', '/halden-freight/signals?evidence=metric');
await expectRedirect('/halden-freight/signals?post=dates&filter=x&author=priya', '/halden-freight/signals/deadline?evidence=dates');
await expectRedirect('/halden-freight?post=dates', '/halden-freight?signal=deadline&evidence=dates');
await expectRedirect('/halden-freight?signal=staffing&post=blog', '/halden-freight?signal=staffing&evidence=blog');
for (const path of ['/halden-freight/nope', '/halden-freight/nope/deeper', '/halden-freight/people/marcus/extra', '/halden-freight/people/constructor', '/halden-freight/posts/queue', '/halden-freight?evidence=missing', '/halden-freight?signal=missing', '/halden-freight?person=missing', '/halden-freight?post=build', '/halden-freight/signals?post=build', '/halden-freight/intent/missing']) {
  const response = await fetch(origin + path, { redirect: 'follow' });
  const html = await response.text();
  // Next streams the not-found view for dynamic routes, so the link can arrive in the page payload.
  const wayBack = /href(="|\\":\\")\/halden-freight["\\]/.test(html);
  if (response.status !== 404 || !html.includes('Record not found') || !wayBack) fail(path, 'expected a 404 with a way back, got ' + response.status);
}

// The same holds for every other account crawled: an unknown section or record under it is a 404 inside
// that account, with the way back to its own overview and nothing of the sample's.
for (const base of process.argv.slice(3).map((entry) => entry.replace(/\/$/, ''))) {
  for (const path of [base + '/nope', base + '/nope/deeper', base + '/people/constructor', base + '/org/missing', base + '?person=missing', base + '?evidence=missing']) {
    const response = await fetch(origin + path, { redirect: 'follow' });
    const html = await response.text();
    const wayBack = html.includes('href="' + base + '"') || html.includes('href\\":\\"' + base + '\\"');
    if (response.status !== 404 || !html.includes('Record not found') || !wayBack || /Halden|halden-freight/.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) fail(path, 'expected a 404 with a way back to ' + base + ', got ' + response.status);
  }
}

// An address that names no account is not found either, and leads to the accounts instead of into one.
for (const path of ['/other', '/accounts/not-researched.example', '/accounts/not a domain']) {
  const response = await fetch(origin + encodeURI(path), { redirect: 'follow' });
  const html = await response.text();
  if (response.status !== 404 || !/href(="|\\":\\")\/["\\]/.test(html) || /Halden/.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) fail(path, 'expected a 404 that leads to the accounts, got ' + response.status);
}

const pages = [...seen].filter((entry) => !entry.startsWith('asset:')).length;
console.log(`Checked ${pages} addresses on ${origin}.`);
if (failures.length) {
  console.log(failures.slice(0, 40).join('\n'));
  console.log(failures.length + ' problems');
  process.exit(1);
}
console.log('All links, images, redirects and not-found pages behave.');
