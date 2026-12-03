// Crawls a running build and checks that every in-app link resolves.
// Usage: node scripts/smoke.mjs [origin]   (default http://127.0.0.1:61234)
const origin = process.argv[2] || 'http://127.0.0.1:61234';
const seen = new Set(['/halden-freight']);
const queue = [...seen];
const failures = [];
const fail = (path, why) => failures.push(path + '  ' + why);

while (queue.length) {
  const path = queue.shift();
  const response = await fetch(origin + path, { redirect: 'manual' });
  if (response.status !== 200) {
    fail(path, 'status ' + response.status);
    continue;
  }
  const html = await response.text();
  const body = html.replace(/<script[\s\S]*?<\/script>/g, '');
  if (/Record not found|\bundefined\b|>null<|\[object Object\]/.test(body)) fail(path, 'renders a missing value');
  if (!/<title>[^<]+ · Halden Freight<\/title>/.test(html)) fail(path, 'title');
  for (const [, src] of body.matchAll(/<img[^>]+src="([^"]+)"/g)) {
    if (!seen.has('asset:' + src)) {
      seen.add('asset:' + src);
      if ((await fetch(origin + src)).status !== 200) fail(path, 'image ' + src);
    }
  }
  for (const [, raw] of body.matchAll(/<a[^>]+href="([^"]+)"/g)) {
    const href = raw.replaceAll('&amp;', '&');
    if (href.startsWith('#')) continue;
    const dest = new URL(href, origin + path);
    if (dest.origin !== origin) {
      // Only vendor comparison pages cite outside pages.
      if (dest.protocol !== 'https:' || !path.includes('/tools/')) fail(path, 'outside link ' + dest.href);
      continue;
    }
    const next = dest.pathname + dest.search;
    if (!seen.has(next)) {
      seen.add(next);
      queue.push(next);
    }
  }
}

// Bookmarks from the first preview and unknown records.
const expectRedirect = async (from, to) => {
  const response = await fetch(origin + from, { redirect: 'manual' });
  const location = response.headers.get('location') || '';
  if (![307, 308].includes(response.status) || new URL(location, origin).pathname + new URL(location, origin).search !== to)
    fail(from, `expected redirect to ${to}, got ${response.status} ${location}`);
};
await expectRedirect('/', '/halden-freight');
await expectRedirect('/index.html', '/halden-freight');
await expectRedirect('/index.html?account=halden-freight&tab=intent&id=staffing', '/halden-freight/intent/staffing');
await expectRedirect('/index.html?account=halden-freight&tab=footprint&id=factory&evidence=build', '/halden-freight/tools/factory?evidence=build');
await expectRedirect('/index.html?account=halden-freight&tab=footprint&q=OpenRouter', '/halden-freight/tools?q=OpenRouter');
await expectRedirect('/index.html?account=halden-freight&tab=intent&id=buildPilot', '/halden-freight/tools/factory');
await expectRedirect('/index.html?account=halden-freight&tab=people&id=marcus&draft=email', '/halden-freight/people/marcus?draft=email');
await expectRedirect('/index.html?account=halden-freight&tab=activity&id=replay', '/halden-freight/activity/replay');
await expectRedirect('/org-chart.html?account=halden-freight&id=marcus', '/halden-freight/org/marcus');
await expectRedirect('/halden-freight/intent/seats', '/halden-freight/tools/devin');
for (const path of ['/other', '/halden-freight/nope', '/halden-freight/people/constructor', '/halden-freight/posts/queue', '/halden-freight?evidence=missing', '/halden-freight?signal=missing', '/halden-freight?person=missing', '/halden-freight?post=build', '/halden-freight/intent/missing']) {
  const response = await fetch(origin + path, { redirect: 'follow' });
  const html = await response.text();
  // Next streams the not-found view for dynamic routes, so the link can arrive in the page payload.
  const wayBack = /href(="|\\":\\")\/halden-freight["\\]/.test(html);
  if (response.status !== 404 || !html.includes('Record not found') || !wayBack) fail(path, 'expected a 404 with a way back, got ' + response.status);
}

const pages = [...seen].filter((entry) => !entry.startsWith('asset:')).length;
console.log(`Checked ${pages} addresses on ${origin}.`);
if (failures.length) {
  console.log(failures.slice(0, 40).join('\n'));
  console.log(failures.length + ' problems');
  process.exit(1);
}
console.log('All links, images, redirects and not-found pages behave.');
