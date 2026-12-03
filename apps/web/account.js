// Classic scripts keep both the original file:// entry points and a static server usable.
const params = new URLSearchParams(location.search);
const isChart = location.pathname.endsWith('/org-chart.html');
const tab = isChart ? 'org' : params.get('tab') || 'overview';
const id = params.get('id');
const snapshot = params.get('evidence');
const tabs = {
  overview: 'Overview',
  footprint: 'Coding tools',
  intent: 'Intent',
  people: 'People',
  org: 'Org chart',
  posts: 'Posts',
  activity: 'Activity',
};
const counts = {
  intent: Object.keys(signals).length,
  people: Object.keys(people).length,
  posts: posts.length,
};
const entries = Object.entries;
const list = (items, draw) => items.map(draw).join('');
const e = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
function url(section = 'overview', key, source) {
  const q = new URLSearchParams({ account: account.slug });
  if (section !== 'overview' && section !== 'org') q.set('tab', section);
  if (key) q.set('id', key);
  if (source) q.set('evidence', source);
  return (section === 'org' ? 'org-chart.html' : 'index.html') + (q.size ? '?' + e(q.toString()) : '');
}
const link = (label, section, key, cls = 'text-link') =>
  `<a class="${cls}" href="${url(section, key)}">${e(label)}</a>`;
const badge = (label, tone = '') => `<span class="badge ${tone}">${e(label)}</span>`;
const portrait = (p, size = '') =>
  p.photo
    ? `<img class="portrait ${size}" src="assets/profile-${p.photo}.jpg" alt="">`
    : `<span aria-hidden="true" class="portrait initials ${size}">${p.name
        .split(' ')
        .map((n) => n[0])
        .join('')}</span>`;
const personLink = (k) => link(people[k].name, 'people', k);
const symbols = {
  summary: 'M4 6h16M4 12h10M4 18h13',
  intent: 'm13 3-8 11h6l-1 7 9-12h-7z',
  posts: 'M4 5h16v12H9l-5 4z',
  people:
    'M15 20v-2a5 5 0 0 0-10 0v2M17 6a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4M13 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  org: 'M9 3h6v5H9zM2 16h6v5H2zM16 16h6v5h-6zM5 16v-4h14v4M12 8v4',
  footprint: 'm3 7 9-4 9 4-9 4zm0 5 9 4 9-4M3 17l9 4 9-4',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  source: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5',
  copy: 'M8 8h12v13H8zM16 8V3H3v14h5',
};
const icon = (k) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${symbols[k] || symbols.source}"/></svg>`;
const panel = (title, body, kind = 'source', action = '') =>
  `<section class="panel"><header class="panel-head"><h2>${icon(kind)}${title}</h2>${action}</header><div class="surface">${body}</div></section>`;
const more = (label, t, k) => link(label + ' ›', t, k, 'more');
const heading = (title, sub = '') =>
  `<div class="page-title"><h2>${e(title)}</h2>${sub ? `<p>${e(sub)}</p>` : ''}</div>`;
const block = (label, body) => `<div class="block"><h3>${e(label)}</h3><p>${body}</p></div>`;
const paragraph = (text) => `<p class="block">${e(text)}</p>`;
const back = (section, key, label) => link('‹  ' + (label || tabs[section]), section, key, 'back');
const mark =
  '<svg class="company-mark" aria-hidden="true" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="#0e3b43"/><path fill="white" d="M12 12h6v24h-6zm18 0h6v24h-6z"/><path fill="#f2b84b" d="m18 27 12-9v5l-12 9z"/></svg>';
function shell(body) {
  const contacts = buyingGroup.flatMap((key) => [people[key].email, people[key].phone]);
  const resolved = contacts.filter((value) => value.includes('@') || value.startsWith('+')).length;
  return `<header class="mast"><div class="bar wrap"><div class="crumb"><img src="assets/cognition.svg" alt="Cognition"><span>GTM research</span><span aria-hidden="true">›</span>${link(account.name, 'overview', null, 'account-name')}</div>
    <div class="actions"><button data-action="copy">${icon('copy')} Copy link</button><button data-action="refresh">Refresh</button></div></div>
    <div class="wrap"><div class="identity"><div class="profile">${mark}<div><h1>${account.name}</h1><p>${account.description}</p></div></div>
    <a class="progress" href="${url('people')}" title="Email and phone fields for the five-person buying group"><span>Finding contacts <b>${resolved} of ${contacts.length}</b></span><progress value="${resolved}" max="${contacts.length}" aria-label="Buying group contact fields"></progress></a></div>
    <dl class="facts">${list([['Website', account.domain], ...account.facts, ['Coding tools', link('View tools', 'footprint')]], ([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    <nav class="tabs" aria-label="Account sections">${list(entries(tabs), ([k, v]) => `<a href="${url(k)}" ${k === tab ? 'aria-current="page"' : ''}>${v}${counts[k] ? `<span>${counts[k]}</span>` : ''}</a>`)}</nav></div></header>
    <main id="content" class="wrap" tabindex="-1">${body}</main><footer class="wrap">Fictional account data and sample portraits · ${account.snapshot}</footer>`;
}
function sourceLink(k, section = tab, key = id) {
  const s = evidence[k];
  return `<a class="source-row" href="${url(section, key, k)}"><span class="source-icon">${icon('source')}</span><span class="grow"><strong>${s.source}</strong><small>${s.type} · ${s.date}</small></span><span aria-hidden="true">›</span></a>`;
}
const sources = (keys) =>
  panel(
    'Sources',
    list(keys, (k) => sourceLink(k)),
  );
const related = (section, key, title, meta) =>
  `<a class="related" href="${url(section, key)}"><div><strong>${e(title)}</strong><small>${e(meta)}</small></div><span aria-hidden="true">›</span></a>`;
function nameFor(section, key) {
  switch (section) {
    case 'intent':
      return signals[key].title;
    case 'people':
    case 'org':
      return people[key].name;
    case 'posts':
      return people[evidence[key].author].name + ' · ' + evidence[key].source;
    case 'activity':
      return runs[key].name;
    case 'footprint':
      if (key === 'comparisons') return 'Vendor comparisons';
      return (workflows[key] || toolsUsed[key] || vendorComparisons[key]).name;
    default:
      return 'Account overview';
  }
}
function detail(section, title, kicker, lead, main, rail, parent = back(section)) {
  return `${parent}<div class="detail-layout"><div class="stack"><div class="detail-title"><div class="eyebrow">${kicker}</div><h2>${e(title)}</h2><p>${e(lead)}</p></div>${main}</div><aside class="stack">${rail}</aside></div>`;
}
function signalTable(rows) {
  return `<div class="table-wrap"><table><thead><tr><th>Signal</th><th>Type</th><th>Source</th><th>Observed</th></tr></thead><tbody>${list(rows, ([k, s]) => `<tr><td>${link(s.title, 'intent', k, 'row-link')}</td><td>${badge(s.kind)}</td><td>${sourceLinkCompact(s.evidence[0], 'intent', k)}</td><td class="date">${evidence[s.evidence[0]].date}</td></tr>`)}</tbody></table></div>`;
}
function sourceLinkCompact(k, t, key) {
  return `<a class="text-link" href="${url(t, key, k)}">${e(evidence[k].source)}</a>`;
}
function postCard(k, full = false) {
  const s = evidence[k],
    p = people[s.author];
  return `<article class="post"><div class="byline">${portrait(p)}<div>${personLink(s.author)}<small>${s.source === 'X' ? p.handle : s.source}</small></div><time>${s.date}</time></div>
    <a class="post-copy" href="${url('posts', k)}">${e(s.quote)}</a>${full ? `<div class="post-foot">${badge(s.type)}${more('Read post', 'posts', k)}</div>` : ''}</article>`;
}
function peopleTable(rows = entries(people)) {
  return `<div class="table-wrap"><table class="people-table"><thead><tr><th>Person</th><th>Buying role</th><th>Context</th><th>Profiles</th><th>Work email</th><th>Phone</th></tr></thead><tbody>
    ${list(rows, ([k, p]) => `<tr><td><a class="person-row" href="${url('people', k)}">${portrait(p)}<span><strong>${p.name}</strong><small>${p.title}</small></span></a></td><td>${role(p)}</td><td>${p.context}</td><td><div class="profile-links">${list(p.profiles, (source) => sourceLinkCompact(source, 'people', k))}</div></td><td>${p.email}</td><td>${p.phone}</td></tr>`)}</tbody></table></div>`;
}
const role = (p) =>
  badge(
    p.role,
    p.role === 'Champion'
      ? 'mint'
      : p.role === 'Economic buyer'
        ? 'sand'
        : p.role === 'Evaluator'
          ? 'lilac'
          : '',
  );
const draftButtons = (k) =>
  `<div class="actions"><button data-action="draft" data-person="${k}" data-channel="LinkedIn">LinkedIn note</button><button class="primary" data-action="draft" data-person="${k}" data-channel="Email">Draft email</button></div>`;
function overview() {
  const stats = [
    ['Migration deadline', 'June 30', 'deadline'],
    ['Components to upgrade', '214', 'deadline'],
    ['Open engineering roles', '9', 'hiring'],
    ['Changes awaiting review', '61', 'backlog'],
  ];
  const summary = `<div class="brief"><h2>Java 8 migration due June 30, with platform hiring on hold</h2><p>Marcus has 214 Dispatch libraries in scope and no platform backfills this half. The review queue grew from 15 changes to 61 in 12 weeks.</p></div>
    <div class="stats">${list(stats, ([label, value, key]) => `<a href="${url('intent', key)}"><small>${label}</small><strong>${value}</strong></a>`)}</div>
    <div class="note"><b>Coding tools</b><span>Build Tools is piloting ${link('Factory Droid', 'footprint', 'factory')}. The team merged 14 of its first 23 pull requests.</span></div>
    <div class="note"><b>Risk</b><span>${personLink('ingrid')} reviews tools that need source-code access.</span></div>
    <div class="next"><div><small>Next step</small>Ask ${personLink('marcus')} for a first batch that Dispatch can review before June 30.</div>${draftButtons('marcus')}</div>`;
  return `<div class="overview-grid"><div class="stack">${panel('Summary', summary, 'summary')}${panel('Intent ' + badge(counts.intent), signalTable(entries(signals).slice(0, 5)), 'intent', more('All signals', 'intent'))}</div>
    ${panel(
      'Posts ' + badge(posts.length),
      list(posts.slice(0, 4), (k) => postCard(k)),
      'posts',
      more('All posts', 'posts'),
    )}</div>
    ${panel('Buying group ' + badge(buyingGroup.length), peopleTable(buyingGroup.map((k) => [k, people[k]])), 'people', more('All people', 'people'))}
    ${panel('Engineering org chart', chartTree(null, true), 'org', more('Open chart', 'org'))}`;
}
function peopleDirectory() {
  return (
    heading('People') +
    '<label class="search">Search people<input type="search" id="people-search" placeholder="Name, team or role"></label><div id="directory">' +
    directoryGroups('') +
    '</div>'
  );
}
function directoryGroups(query) {
  const matches = entries(people).filter(([, p]) =>
    [p.name, p.title, p.role, p.team].join(' ').toLowerCase().includes(query.toLowerCase().trim()),
  );
  if (!matches.length) return '<p>No matching people.</p>';
  return list(
    [
      ['Buying group', true],
      ['Also at Halden', false],
    ],
    ([title, group]) => {
      const rows = matches.filter(([key]) => buyingGroup.includes(key) === group);
      return rows.length ? panel(title + ' ' + badge(rows.length), peopleTable(rows), 'people') : '';
    },
  );
}
function signalDetail(k) {
  const s = signals[k],
    w = workflows[s.workflow];
  return detail(
    'intent',
    s.title,
    badge(s.kind),
    evidence[s.evidence[0]].source + ' · ' + evidence[s.evidence[0]].date,
    panel(
      'Signal details',
      block('Assessment', e(s.reading)) + block('Unconfirmed', e(s.gap)),
      'intent',
    ) +
      panel(
        'Workflow and contact',
        related('footprint', s.workflow, w.name, w.team) +
          related('people', s.person, people[s.person].name, people[s.person].title),
        'footprint',
      ),
    panel(
      'Sources',
      list(s.evidence, (key) =>
        posts.includes(key)
          ? related('posts', key, nameFor('posts', key), evidence[key].date)
          : sourceLink(key),
      ),
      'source',
    ),
  );
}
function contact(p) {
  return panel(
    'Contact',
    [
      ['Work email', p.email],
      ['Work phone', p.phone],
      ['Personal email', 'Not looked up'],
    ]
      .map(
        ([label, value]) =>
          `<div class="contact-field"><small>${label}</small><strong>${e(value)}</strong></div>`,
      )
      .join(''),
    'people',
  );
}
function personCard(k, chart = false) {
  const p = people[k];
  return `<div class="person-card"><div class="panel-head">${role(p)}<small>${p.team}</small></div><div class="person-intro">
    <div class="profile">${portrait(p, 'large')}<div><h2>${p.name}</h2><p>${p.title}</p></div></div>
    <div class="report-line">${p.manager ? 'Reports to ' + personLink(p.manager) : k === 'priya' ? 'Engineering' : 'Reporting line unconfirmed'}${p.reports ? ' · ' + p.reports + ' reports' : ''}</div></div>
    ${block('Context', p.context)}${chart ? `<div class="card-bottom">${more('View profile', 'people', k)}</div>` : ''}</div>`;
}
function personDetail(k) {
  const p = people[k],
    ownPosts = posts.filter((key) => evidence[key].author === k);
  return `${back('people')}<div class="detail-layout"><div class="stack">${personCard(k)}${panel('Workflow', related('footprint', p.workflow, workflows[p.workflow].name, workflows[p.workflow].team) + block('Open question', p.question), 'summary')}
    ${
      ownPosts.length
        ? panel(
            'Posts',
            list(ownPosts, (key) => postCard(key)),
            'posts',
          )
        : ''
    }
    ${panel(
      'Profiles',
      list(p.profiles, (key) => sourceLink(key)),
      'people',
    )}
    ${panel('Drafts', `<div class="next">${draftButtons(k)}</div>`, 'posts')}</div><aside class="stack">${contact(p)}${sources([...new Set([...p.evidence, 'org'])])}
    ${p.manager || k === 'priya' ? panel('Reporting line', related('org', k, 'View in org chart', p.team), 'org') : ''}</aside></div>`;
}
function chartTree(selected, mini = false) {
  function node(k) {
    const p = people[k];
    return `<a class="node ${k === selected ? 'selected' : ''}" href="${url('org', k)}#selected-person" ${k === selected ? 'aria-current="true"' : ''}>${portrait(p)}<span><strong>${p.name}</strong><small>${p.title}</small>${role(p)}</span></a>`;
  }
  return `<div class="tree ${mini ? 'mini' : ''}"><div class="root">${node('priya')}</div><div class="branches">
    ${list(
      ['marcus', 'dana', null, 'ingrid'],
      (
        k,
      ) => `<div class="branch">${k ? node(k) : '<div class="node unknown"><b>?</b><span><strong>Unknown</strong><small>VP, Product Engineering</small></span></div>'}
      ${list(
        entries(people).filter(([, p]) => k && p.manager === k),
        ([child]) => `<div class="child">${node(child)}</div>`,
      )}</div>`,
    )}</div></div>`;
}
function orgChart(k) {
  return `<div class="chart-layout">${panel('Engineering', chartTree(k), 'org', '<button data-action="branches" aria-expanded="true">Collapse branches</button>')}
    <aside class="stack" id="selected-person">${personCard(k, true)}${contact(people[k])}${panel(
      'Profiles',
      list(people[k].profiles, (key) => sourceLink(key, 'org', k)),
      'people',
    )}${sources(people[k].evidence.slice(0, 1))}${draftButtons(k)}</aside></div>`;
}
function postDetail(k) {
  const s = evidence[k],
    p = people[s.author];
  const connected = entries(signals).filter(([, v]) => v.evidence.includes(k));
  const relevantWorkflows = entries(workflows).filter(([, w]) => w.evidence.includes(k));
  return detail(
    'posts',
    p.name + ' · ' + s.source,
    badge(s.type),
    s.date,
    panel(
      'Post',
      `<div class="quote"><div class="byline">${portrait(p)}<div>${personLink(s.author)}<small>${s.source === 'X' ? p.handle : p.title}</small></div></div><blockquote>${e(s.quote)}</blockquote></div>`,
      'posts',
    ) +
      panel(
        'Notes',
        paragraph(s.context) +
          list(connected, ([key, v]) => related('intent', key, v.title, 'Related signal')),
        'intent',
      ),
    sources([k]) +
      (relevantWorkflows.length
        ? panel(
            'Workflows',
            list(relevantWorkflows, ([key, w]) => related('footprint', key, w.name, w.team)),
            'footprint',
          )
        : ''),
  );
}
function toolResults(query) {
  const term = query.trim().toLowerCase();
  const matches = entries(toolsUsed).filter(([, t]) =>
    [t.name, t.location, t.team, t.mode, t.status].join(' ').toLowerCase().includes(term),
  );
  const references = term
    ? entries(vendorComparisons).filter(([, v]) =>
        [v.name, v.summary].join(' ').toLowerCase().includes(term),
      )
    : [];
  const rows = list(matches, ([key, t]) => {
    const note = evidence[t.feedbackPost];
    const feedback = note
      ? `“${e(note.quote.split('\n\n', 1)[0])}” <small>${link(people[note.author].name, 'posts', t.feedbackPost)}</small>`
      : '<small>No feedback</small>';
    return `<tr><td>${link(t.name, 'footprint', key, 'row-link')}<small>${e(t.mode)}</small></td>
      <td>${e(t.location)}</td><td>${badge(t.status)}</td><td>${feedback}</td></tr>`;
  });
  const inventory = rows
    ? `<div class="table-wrap"><table class="tools-table"><thead><tr>
    <th>Tool</th><th>Where</th><th>Status</th><th>Feedback</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '';
  const comparisons = references.length
    ? `<div class="reference-results"><h3>Vendor comparisons</h3>
    ${list(references, ([key, v]) => related('footprint', key, v.name, 'No confirmed use at Halden'))}</div>`
    : '';
  return inventory + comparisons || '<p class="block">No matching tools.</p>';
}
function footprint() {
  const query = params.get('q') || '';
  return panel(
    'Coding tools',
    `<div class="tool-filter"><input type="search" id="tool-search" aria-label="Search tools"
      placeholder="Search tools" value="${e(query)}"></div><div id="tool-results">${toolResults(query)}</div>`,
    'footprint',
    more('Vendor comparisons', 'footprint', 'comparisons'),
  );
}
function vendorDirectory() {
  return (
    back('footprint') +
    panel(
      'Vendor comparisons',
      list(entries(vendorComparisons), ([key, v]) => related('footprint', key, v.name, v.summary)),
      'footprint',
    )
  );
}
function vendorDetail(v) {
  const w = workflows[v.workflow];
  return detail(
    'footprint',
    v.name,
    badge('Vendor comparison'),
    'Cloud software engineering agents',
    panel(
      'Product capabilities',
      list(v.references, (r) =>
        block(
          r.label,
          e(r.description) +
            ' <a class="text-link" href="' +
            e(r.url) +
            '">' +
            e(r.citation + ' ↗') +
            '</a>',
        ),
      ),
      'footprint',
    ),
    panel(
      'Account',
      block('Halden deployment', 'Unconfirmed') + related('footprint', v.workflow, w.name, w.team),
      'org',
    ),
    back('footprint', 'comparisons', 'Vendor comparisons'),
  );
}
function footprintDetail(k) {
  if (k === 'comparisons') return vendorDirectory();
  if (Object.hasOwn(vendorComparisons, k)) return vendorDetail(vendorComparisons[k]);
  const comparison =
    k === 'remote' || k === 'factory' ? more('Vendor comparisons', 'footprint', 'comparisons') : '';
  const w = workflows[k];
  if (w)
    return detail(
      'footprint',
      w.name,
      badge(w.team),
      w.group + ' · ' + w.mode,
      panel(
        'Workflow details',
        block('Current process', w.today) +
          (w.angle ? block('Proposed pilot', w.angle) : '') +
          block('Replacement or coexistence', w.uncertainty) +
          (w.next ? block('Open question', w.next) : ''),
        'footprint',
      ) +
        panel(
          'Related tools',
          list(w.tools, (key) =>
            related(
              'footprint',
              key,
              toolsUsed[key].name,
              toolsUsed[key].status + ' · ' + toolsUsed[key].mode,
            ),
          ),
          'footprint',
        ),
      (w.owner
        ? panel(
            'Contact',
            related('people', w.owner, people[w.owner].name, people[w.owner].title),
            'people',
          )
        : '') +
        sources(w.evidence) +
        comparison,
    );
  const t = toolsUsed[k];
  return detail(
    'footprint',
    t.name,
    badge(t.status),
    t.team + ' · ' + t.mode,
    panel('Deployment', paragraph(t.scope), 'footprint') +
      panel(
        'Related workflows',
        list(
          entries(workflows).filter(([, v]) => v.tools.includes(k)),
          ([key, v]) => related('footprint', key, v.name, v.fit + ' · ' + v.uncertainty),
        ),
        'footprint',
      ),
    sources(t.evidence) + comparison,
  );
}
// A refresh replays the fixed snapshot. It never advances evidence timestamps.
const replayRun = {
  ...runs.refresh,
  name: 'Account refresh',
  summary: 'Four buying-group contact fields available. Source dates unchanged.',
  steps: ['Loaded the saved Dispatch queue.', 'Recounted work email and phone fields.'],
};
if (tab === 'activity' && id === 'replay') runs.replay = replayRun;
try {
  if (localStorage.getItem('halden-fixture-replayed') === 'yes') runs.replay = replayRun;
} catch {
  /* Read-only file preview. */
}

function activity() {
  return panel(
    'Research runs',
    list(
      entries(runs).sort(([a], [b]) => Number(b === 'replay') - Number(a === 'replay')),
      ([k, r]) =>
        `<a class="run-row" href="${url('activity', k)}"><div class="run-date"><b>${k === 'replay' ? 'Local replay' : r.date}</b><small>${k === 'replay' ? 'Saved snapshot' : r.time + ' CT'}</small></div><div class="grow"><strong>${r.name}</strong><p>${r.summary}</p></div>${badge('Completed', 'mint')}<span>›</span></a>`,
    ),
    'activity',
  );
}
function runDetail(k) {
  const r = runs[k];
  return detail(
    'activity',
    r.name,
    badge('Completed', 'mint'),
    (k === 'replay' ? 'Local replay of ' : 'Recorded run · ') + r.date + ' · ' + r.time + ' CT',
    panel(
      'Run details',
      paragraph(r.summary) + `<ol class="steps">${list(r.steps, (s) => `<li>${s}</li>`)}</ol>`,
      'activity',
    ) +
      panel(
        'Records',
        list(r.outputs, ([t, key]) => related(t, key, nameFor(t, key), tabs[t])),
        'summary',
      ),
    sources(r.evidence),
  );
}
function snapshotDetail(k) {
  const s = evidence[k];
  return `${back(tab, id, id ? nameFor(tab, id) : tabs[tab])}<div class="detail-layout"><div class="stack">${heading(s.source, s.date)}
    ${panel('Excerpt', `<div class="quote">${badge(s.type)}<blockquote>${e(s.quote)}</blockquote><small>${s.author ? personLink(s.author) : s.source}</small></div>`)}
    ${s.context ? panel('Notes', paragraph(s.context), 'summary') : ''}</div><aside class="stack">${panel('Source details', block('Source path', e(s.path)) + block('Date', s.date))}
    ${posts.includes(k) ? panel('Post', related('posts', k, nameFor('posts', k), s.date), 'posts') : ''}</aside></div>`;
}
function screen() {
  const records = {
    intent: signals,
    people,
    org: people,
    posts: Object.fromEntries(posts.map((k) => [k, evidence[k]])),
    activity: runs,
    footprint: { comparisons: true, ...workflows, ...toolsUsed, ...vendorComparisons },
  };
  if (
    (params.has('account') && params.get('account') !== account.slug) ||
    !Object.hasOwn(tabs, tab) ||
    (id !== null && !Object.hasOwn(records[tab] || {}, id)) ||
    (snapshot !== null && !Object.hasOwn(evidence, snapshot))
  ) {
    return heading('Record not found') + back('overview');
  }
  document.title =
    (snapshot ? evidence[snapshot].source : id ? nameFor(tab, id) : tabs[tab]) + ' · ' + account.name;
  if (snapshot) return snapshotDetail(snapshot);
  switch (tab) {
    case 'overview':
      return overview();
    case 'intent':
      return id ? signalDetail(id) : panel('Intent signals', signalTable(entries(signals)), 'intent');
    case 'people':
      return id ? personDetail(id) : peopleDirectory();
    case 'org':
      return orgChart(id || 'marcus');
    case 'posts':
      return id
        ? postDetail(id)
        : panel(
            'Posts',
            `<div class="post-grid">${list(posts, (k) => postCard(k, true))}</div>`,
            'posts',
          );
    case 'activity':
      return id ? runDetail(id) : activity();
    case 'footprint':
      return id ? footprintDetail(id) : footprint();
  }
}

document.querySelector('#app').innerHTML = shell(screen());
const dialog = document.querySelector('#dialog');
function showDialog(title, body) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${e(title)}</h2><button data-action="close" aria-label="Close">×</button></div>${body}`;
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.showModal();
}
document.addEventListener('click', async (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  switch (btn.dataset.action) {
    case 'copy': {
      const address = new URL(url('overview'), location.href).href;
      try {
        await navigator.clipboard.writeText(address);
        const notice = document.querySelector('#notice');
        notice.textContent = 'Account link copied';
        clearTimeout(notice.timer);
        notice.timer = setTimeout(() => (notice.textContent = ''), 2400);
      } catch {
        showDialog(
          'Copy account link',
          `<label>Account address<input readonly value="${e(address)}"></label>`,
        );
        dialog.querySelector('input').select();
      }
      break;
    }
    case 'branches': {
      const collapsed = document.querySelector('.tree').classList.toggle('collapsed');
      btn.textContent = collapsed ? 'Expand branches' : 'Collapse branches';
      btn.setAttribute('aria-expanded', String(!collapsed));
      break;
    }
    case 'refresh': {
      try {
        localStorage.setItem('halden-fixture-replayed', 'yes');
      } catch {
        /* The run URL also works offline with storage disabled. */
      }
      location.assign(
        new URL('index.html?account=' + account.slug + '&tab=activity&id=replay', location.href),
      );
      break;
    }
    case 'draft': {
      const p = people[btn.dataset.person],
        channel = btn.dataset.channel;
      const firstName = p.name.split(' ')[0];
      const text =
        channel === 'Email'
          ? `Hi ${firstName},\n\n${p.draft}\n\n${p.question}`
          : `Hi ${firstName}, ${p.draft} ${p.question}`;
      showDialog(
        channel + ' draft',
        `<div class="draft-meta">${portrait(p)}<div><strong>${p.name}</strong><small>${p.title}</small></div></div><label>Message<textarea readonly rows="8">${e(text)}</textarea></label>`,
      );
      break;
    }
    case 'close':
      dialog.close();
      break;
  }
});

document.querySelector('#people-search')?.addEventListener('input', (event) => {
  document.querySelector('#directory').innerHTML = directoryGroups(event.target.value);
});

document.querySelector('#tool-search')?.addEventListener('input', (event) => {
  const query = event.target.value;
  document.querySelector('#tool-results').innerHTML = toolResults(query);
  const address = new URL(location.href);
  if (query) address.searchParams.set('q', query);
  else address.searchParams.delete('q');
  // Some browsers restrict same-document query changes under file://.
  if (location.protocol !== 'file:') history.replaceState(null, '', address);
});
