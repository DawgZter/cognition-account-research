import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const base = new URL('http://localhost/preview/');
const script = new vm.Script(
  ['research-data.js', 'account.js']
    .map((name) => readFileSync(new URL(name, import.meta.url), 'utf8'))
    .join('\n'),
);
function render(path) {
  const app = {};
  const document = {
    querySelector: (selector) => (selector === '#app' ? app : null),
    addEventListener() {},
  };
  const context = vm.createContext({ document, URL, URLSearchParams, location: new URL(path, base) });
  script.runInContext(context);
  return { html: app.innerHTML, title: document.title, context };
}

test('every linked account record and portrait resolves from either static entry point', () => {
  const paths = new Set(['index.html', 'org-chart.html', 'index.html?tab=activity&id=replay']);
  for (const path of paths) {
    const { html, title, context } = render(path);
    assert.ok(title?.endsWith(' · Halden Freight'), path);
    assert.ok(!/Record not found|\bundefined\b|>null</.test(html), path);
    assert.match(html, /Finding contacts <b>4 of 10/);
    assert.doesNotMatch(html, /Act now|Slack thread/i);
    for (const [, asset] of html.matchAll(/(?:src)="([^"]+)"/g)) {
      assert.ok(existsSync(new URL(asset, import.meta.url)), asset);
    }
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      const dest = new URL(href.replaceAll('&amp;', '&'), base);
      if (dest.origin !== base.origin) {
        assert.equal(dest.protocol, 'https:');
        const citations = vm.runInContext(
          'vendorComparisons[id]?.references.map(r => r.url) || []',
          context,
        );
        assert.ok(citations.includes(dest.href), 'Unexpected external link on ' + path);
        continue;
      }
      assert.equal(dest.origin, base.origin);
      assert.equal(dest.searchParams.get('account'), 'halden-freight');
      paths.add(dest.pathname.slice(base.pathname.length) + dest.search);
    }
  }
  assert.ok(paths.size > 100);
  console.log('Verified ' + paths.size + ' distinct route addresses.');
});

test('all fixture references resolve and sources retain dates and excerpts', () => {
  const { context } = render('index.html');
  // Check records that may be omitted from a preview or filtered list.
  vm.runInContext(
    `
    for (const record of [...Object.values(signals),...Object.values(people),...Object.values(workflows),...Object.values(toolsUsed),...Object.values(runs)]) {
      for (const key of record.evidence) {
        if (!evidence[key]?.date || !evidence[key]?.quote || !evidence[key]?.path) throw Error('Missing source '+key);
      }
    }
    for (const p of Object.values(people)) {
      if (!workflows[p.workflow] || !p.draft || !p.email || !p.phone || !p.profiles.every(key=>evidence[key])) throw Error(p.name);
    }
    for (const w of Object.values(workflows)) {
      if ((w.owner && !people[w.owner]) || !w.tools.every(key=>toolsUsed[key])) throw Error(w.name);
    }
    for (const key of posts) if (!people[evidence[key]?.author]) throw Error(key);
  `,
    context,
  );
});

test('unknown accounts and malformed record links have a recovery path', () => {
  for (const path of [
    '?tab=nope',
    '?account=other',
    '?tab=people&id=constructor',
    '?tab=posts&id=queue',
    '?evidence=missing',
  ]) {
    const { html } = render(path);
    assert.match(html, /Record not found/);
    assert.match(html, /class="back" href="index.html\?account=halden-freight"/);
  }
});

test('Capy is a vendor comparison outside the account tool inventory', () => {
  const { context, html } = render('?tab=footprint&id=capy');
  assert.match(html, /Halden deployment<\/h3><p>Unconfirmed/);
  assert.match(html, /https:\/\/capy.ai\/features\/cloud-agents/);
  assert.match(html, /https:\/\/capy.ai\/features\/captains/);
  assert.equal(vm.runInContext("Object.hasOwn(toolsUsed,'capy')", context), false);
});

test('Tools defaults to six account records and exposes vendors only on lookup', () => {
  const { html, context } = render('?tab=footprint');
  const inventory = vm.runInContext('Object.entries(toolsUsed)', context);
  assert.equal(inventory.length, 6);
  for (const [key] of inventory) {
    assert.ok(html.includes('tab=footprint&amp;id=' + key + '"'));
  }
  assert.ok(!html.includes('Build-fix tickets') && !html.includes('Capy'));
  const query = render('?tab=footprint&q=cApY').html;
  assert.match(query, /Capy/);
  assert.match(query, /No confirmed use at Halden/);
  assert.doesNotMatch(query, /<table/);
  assert.match(render('?tab=footprint&q=absent').html, /No matching tools/);
});

test('comparison directory and source-linked vendor details are separate from account evidence', () => {
  const { html, context } = render('?tab=footprint&id=comparisons');
  const vendors = vm.runInContext('Object.entries(vendorComparisons)', context);
  assert.equal(vendors.length, 7);
  for (const [key, vendor] of vendors) {
    assert.ok(html.includes(vendor.name));
    const detail = render('?tab=footprint&id=' + key).html;
    assert.match(detail, /Halden deployment<\/h3><p>Unconfirmed/);
    assert.match(detail, /tab=footprint&amp;id=comparisons/);
    for (const source of vendor.references) assert.ok(detail.includes('href="' + source.url + '"'));
    assert.equal(
      vm.runInContext('Object.hasOwn(toolsUsed,' + JSON.stringify(key) + ')', context),
      false,
    );
  }
});

test('pilot feedback comes from Wen’s post and usage-only rows show no feedback', () => {
  const { html, context } = render('?tab=footprint');
  const post = vm.runInContext('evidence[toolsUsed.factory.feedbackPost]', context);
  const excerpt = post.quote.split('\n\n')[0];
  const rows = [...html.matchAll(/<tr><td>([\s\S]*?)<\/tr>/g)].map(match => match[1]);
  assert.equal(rows.length, 6);
  for (const row of rows) {
    if (row.includes('id=factory"')) {
      assert.match(excerpt, /setup time/);
      assert.match(excerpt, /rerun flaky integration tests/);
      assert.ok(row.includes('“' + excerpt + '”'));
      assert.match(row, /tab=posts&amp;id=factory">Wen Li<\/a>/);
    } else {
      assert.match(row, /<td><small>No feedback<\/small><\/td>/);
    }
  }
  assert.ok(render('?tab=posts&id=factory').html.includes(post.quote));
  assert.ok(render('?tab=footprint&id=factory&evidence=factory').html.includes(post.quote));
});
