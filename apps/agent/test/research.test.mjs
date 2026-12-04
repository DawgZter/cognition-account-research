// Domain research against stand-in providers. Nothing here reaches Deepline or ZoomInfo:
// the Deepline CLI and the gtm CLI are stub scripts, and the ZoomInfo API is a replaced fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'research-test-'));
writeFileSync(join(scratch, 'credentials'), JSON.stringify({ access_token: 'test-token', expires_at: 0 }));
Object.assign(process.env, {
  ACCOUNT_STORE_DIR: join(scratch, 'accounts'),
  DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'),
  ZOOMINFO_GTM_CLI: join(fixtures, 'gtm-stub.mjs'),
  ZOOMINFO_CREDENTIALS_FILE: join(scratch, 'credentials'),
  // Below the 230 people the stand-in API reports, so the read has to narrow by department.
  ZOOMINFO_ORG_CHART_MAX_ROWS: '200',
  DEEPLINE_STUB_PHOTOS: '1',
});
// THE_ORG_API_KEY is cleared so no test here asks The Org for a reporting tree. test/org-tree.test.mjs covers that.
for (const name of ['VERCEL', 'ZOOMINFO_ORG_CHART', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY']) delete process.env[name];

const { normalizeDomain, sameSite } = await import('../lib/domain.ts');
const { modelChoice, modelSettings, requestedDomain, scriptedModel } = await import('../lib/model.ts');
const { roleFromTitle } = await import('../lib/roles.ts');
const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { unwrap } = await import('../lib/deepline.ts');

// ZoomInfo's org chart API: 230 people, engineering spread across the listing, no manager field anywhere.
const calls = [];
let companyTotal;
const roster = [
  ['Ada', 'Lovelace', 'Chief Technology Officer', 'C-Suite', 1, 2],
  ['Grace', 'Hopper', 'VP of Engineering', 'Engineering & Technical', 1, 1],
  ['Edsger', 'Dijkstra', 'Head of Developer Productivity', 'Engineering & Technical', 2, 1],
  ['Alan', 'Turing', 'Director of Platform', 'Engineering & Technical', 2, 2],
  ['Joan', 'Clarke', 'VP of Sales', 'Sales', 1, 1],
];
const orgRow = ([firstName, lastName, title, department, orgChartTier, orgChartSubTier, id], i) => ({
  id: id ?? 'zi-' + i,
  type: 'OrgChart',
  attributes: { firstName, lastName, title, department, jobFunction: 'Any', orgChartTier, orgChartSubTier, lastUpdatedDate: '2026-11-02T00:00:00Z', hasDirectPhone: false },
});
// LinkedIn's media host, standing in with a few bytes of image.
const photoFetches = [];
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
globalThis.fetch = async (url, init) => {
  const { searchParams, host } = new URL(url);
  if (host.endsWith('.licdn.com') || host.endsWith('.amazonaws.com') || host === 'media.brand.dev') {
    photoFetches.push(String(url));
    return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
  }
  const body = JSON.parse(init.body);
  calls.push({ host, authorization: init.headers.authorization, type: init.headers['content-type'], size: searchParams.get('page[size]'), page: searchParams.get('page[number]'), attributes: body.data.attributes });
  const department = body.data.attributes.department;
  const all = roster.map(orgRow).filter((row) => !department || department.split(',').includes(row.attributes.department));
  const data = searchParams.get('page[number]') === '1' ? all : [];
  // Without a department filter the company is larger than the row allowance, unless a test says how big it is.
  return Response.json({ data, meta: { page: { number: 1, total: data.length }, totalResults: department ? all.length : (companyTotal ?? 230) } });
};

const STALE = 15 * 60_000;
const admit = (domain) => research.admitRun(domain, (kind) => newRun(kind, 'scripted', 'Scripted pass (no model)'), STALE);
const start = async (domain) => assert.equal((await admit(domain)).admitted, true);

test('a pasted URL, host or work email becomes the bare domain, and anything else is refused', () => {
  for (const input of ['Vercel.com', 'https://www.vercel.com/pricing?x=1', ' vercel.com. ', 'someone@vercel.com', 'http://vercel.com:8080'])
    assert.deepEqual(normalizeDomain(input), { ok: true, domain: 'vercel.com' }, input);
  for (const input of ['', 'vercel', 'ver cel.com', '../etc/passwd', 'a..b.com', '-bad.com', 42]) assert.equal(normalizeDomain(input).ok, false, String(input));
  assert.equal(sameSite('www.vercel.com', 'vercel.com'), true);
  assert.equal(sameSite('vercel.app', 'vercel.com'), false);
});

test('the model choice follows the configured credential and falls back to the scripted pass', () => {
  assert.equal(modelChoice({}).mode, 'scripted');
  assert.deepEqual(modelChoice({ ANTHROPIC_API_KEY: 'x' }), { mode: 'agent', provider: 'anthropic', id: 'claude-opus-5-5', label: 'anthropic/claude-opus-5-5' });
  assert.equal(modelChoice({ ANTHROPIC_API_KEY: 'x', RESEARCH_MODEL: 'scripted' }).mode, 'scripted');
  assert.equal(modelChoice({ RESEARCH_MODEL: 'chatgpt' }).provider, 'chatgpt');
  assert.deepEqual(modelChoice({ RESEARCH_MODEL: 'openai/gpt-6-luna-fast' }), { mode: 'agent', provider: 'gateway', id: 'openai/gpt-6-luna-fast', label: 'openai/gpt-6-luna-fast via AI Gateway' });
  assert.equal(requestedDomain('Research the account at domain vercel.com. This is the first pass.'), 'vercel.com');
  assert.equal(requestedDomain('Research Arcwell'), undefined);
});

test('the research model is GPT-6.2 Sol at medium reasoning on the ultrafast tier, asked for by that name', () => {
  // The label is what the status route reports and what a run record keeps, so it names all three.
  const sol = { mode: 'agent', provider: 'gateway', id: 'openai/gpt-6.2-sol', label: 'openai/gpt-6.2-sol via AI Gateway, medium reasoning, ultrafast tier', reasoning: 'medium', serviceTier: 'ultrafast' };
  // With only a Gateway identity it is the default, and naming it says the same thing.
  assert.deepEqual(modelChoice({ AI_GATEWAY_API_KEY: 'x' }), sol);
  assert.deepEqual(modelChoice({ VERCEL: '1' }), sol);
  assert.deepEqual(modelChoice({ RESEARCH_MODEL: 'openai/gpt-6.2-sol' }), sol);
  assert.deepEqual(modelChoice({ RESEARCH_MODEL: 'gateway:openai/gpt-6.2-sol' }), sol);
  // The same model on an OpenAI key carries the same settings.
  const direct = { mode: 'agent', provider: 'openai', id: 'gpt-6.2-sol', label: 'openai/gpt-6.2-sol, medium reasoning, ultrafast tier', reasoning: 'medium', serviceTier: 'ultrafast' };
  assert.deepEqual(modelChoice({ RESEARCH_MODEL: 'openai:gpt-6.2-sol' }), direct);

  // What goes with each model call: Eve's reasoning field, and the tier as OpenAI's own option. Gateway's
  // unified tier knows only flex and priority and would replace this one, so it is never set.
  const settings = modelSettings(sol);
  assert.deepEqual(settings, { reasoning: 'medium', modelOptions: { providerOptions: { openai: { serviceTier: 'ultrafast' } } } });
  assert.deepEqual(modelSettings(direct), settings);
  assert.equal('gateway' in settings.modelOptions.providerOptions, false);

  // Nothing stands in for the tier. The "-fast" model is a different model and is not chosen or given the
  // settings unless it is named, and any other named model runs as named on its provider's defaults.
  for (const named of ['openai/gpt-6.2-sol-fast', 'openai/gpt-6-luna-fast', 'anthropic/claude-opus-5.5', 'anthropic', 'chatgpt:gpt-6.2-sol']) {
    const choice = modelChoice({ RESEARCH_MODEL: named });
    assert.deepEqual([choice.reasoning, choice.serviceTier, modelSettings(choice)], [undefined, undefined, {}], named);
    assert.doesNotMatch(choice.label, /reasoning|tier/, named);
  }
  // The scripted pass stays the scripted pass, even where a Gateway identity is present.
  assert.deepEqual(modelChoice({ VERCEL: '1', AI_GATEWAY_API_KEY: 'x', RESEARCH_MODEL: 'scripted' }), { mode: 'scripted', label: 'Scripted pass (no model)' });
  assert.deepEqual(modelSettings(modelChoice({ RESEARCH_MODEL: 'scripted' })), {});
});

test('without a model, a research request becomes one call to the scripted pass and other requests explain the local mode', async () => {
  const user = (text) => ({ role: 'user', content: [{ type: 'text', text }] });
  const events = async (prompt, tools) => {
    const { stream } = await scriptedModel.doStream({ prompt, tools });
    const out = [];
    for await (const event of stream) out.push(event);
    return out;
  };
  const tools = [{ name: 'scripted_account_pass' }];
  const live = await events([user('Research the account at domain vercel.com. This is the first pass for this account.')], tools);
  assert.equal(live[0].toolName, 'scripted_account_pass');
  assert.deepEqual(JSON.parse(live[0].input), { domain: 'vercel.com' });
  const question = await events([user('Who should I contact?')], tools);
  assert.match(question.find(event => event.type === 'text-delta').delta, /Configure a reasoning model/);
  assert.equal(question.at(-1).finishReason.unified, 'stop');
});

test('a title supports only a possible role, never ownership, advocacy or approval', () => {
  assert.equal(roleFromTitle('Chief Technology Officer').label, 'Possible sponsor');
  assert.equal(roleFromTitle('Head of Developer Productivity').label, 'Possible evaluator');
  assert.equal(roleFromTitle('Staff Software Engineer').label, 'Practitioner');
  assert.equal(roleFromTitle('VP of Sales').label, 'Contact');
  for (const title of ['Chief Technology Officer', 'Director of Platform Engineering', 'Staff Engineer']) assert.equal(roleFromTitle(title).basis, 'title');
});

test('a photo is used only when it provably belongs to the person', () => {
  const pete = { firstName: 'Pete', lastName: 'Hunt', linkedinUrl: 'https://www.linkedin.com/in/pwhunt' };
  const li = 'https://media.licdn.com/dms/image/v2/abc/photo.jpg';
  const crust = 'https://crustdata-media.s3.us-east-2.amazonaws.com/person/abc123.jpg';
  const candidate = (source, handle, full_name, photo_url, extra = {}) => ({ source, linkedin_url: handle && 'https://www.linkedin.com/in/' + handle, full_name, photo_url, matched_by: 'x', ...extra });
  const company = { domain: 'vercel.com', name: 'Vercel' };
  const pick = (person, candidates) => research.choosePhoto(person, candidates, company);

  // Names: short forms and middle names pass, a different first or family name does not.
  for (const [full, same] of [['Pete Hunt', true], ['Peter Hunt', true], ['Pete W. Hunt', true], ['Pat Hunt', false], ['Pete Hunter', false], ['Hunt', false]]) assert.equal(research.sameName(pete, full), same, full);
  assert.equal(research.sameName({ firstName: 'Mateusz', lastName: 'Woś' }, 'Mateusz Wos'), true);
  assert.equal(research.sameName({ firstName: 'Jeanne', lastName: 'Grosser' }, 'Jeanne DeWitt Grosser'), true);

  // With a saved address, only the profile at that address counts, whichever source returned it.
  assert.equal(pick(pete, [candidate('harvestapi_get_profile', 'pwhunt', 'Pete Hunt', li)]).photo, li);
  assert.equal(pick(pete, [candidate('crustdata_v3_person_search', 'PWHunt', 'Peter Hunt', crust)]).photo, crust);
  assert.match(pick(pete, [candidate('crustdata_v3_person_search', 'pete-hunt-2', 'Pete Hunt', crust)]).why, /not the one at the saved LinkedIn address/);
  assert.match(pick(pete, [candidate('harvestapi_get_profile', 'pwhunt', 'Gary Hooper', li)]).why, /different name/);
  assert.equal(pick(pete, [candidate('harvestapi_get_profile', 'pwhunt', 'Pete Hunt', null)]).why, 'no_photo_returned');
  assert.equal(pick(pete, []).why, 'not_found');

  // Without an address: the only profile with the name at the company, never one of two.
  const row = { firstName: 'Guillermo', lastName: 'Rauch' };
  assert.equal(pick(row, [candidate('crustdata_v3_person_search', 'rauchg', 'Guillermo Rauch', crust)]).photo, crust);
  assert.match(pick(row, [candidate('crustdata_v3_person_search', 'rauchg', 'Guillermo Rauch', crust), candidate('crustdata_v3_person_search', 'guillermo-2', 'Guillermo Rauch', crust)]).why, /2 profiles at vercel\.com share this name/);
  // Context.dev by name: only a confident match in a current role at the company.
  const avatar = 'https://media.brand.dev/pfp/d2d713b5-22bf-5d9c-acef-dce30e415026.png';
  const enriched = (score, companies) => candidate('contextdev_post_people_enrich', 'rauchg', 'Guillermo Rauch', avatar, { match_score: score, current_companies: companies });
  assert.equal(pick(row, [enriched(100, ['Vercel'])]).photo, avatar);
  assert.match(pick(row, [enriched(86, ['Vercel'])]).why, /not confidently in a current role/);
  assert.match(pick(row, [enriched(100, ['Primary Venture Partners'])]).why, /not confidently in a current role/);

  // Only https photo paths on the three sources' media hosts are ever fetched, and never LinkedIn's placeholder.
  for (const url of [li, crust, avatar]) assert.equal(research.safePhotoUrl(url), url);
  for (const url of ['http://media.licdn.com/dms/image/a.jpg', 'https://static.licdn.com/aero-v1/sc/h/ghost', 'https://media.licdn.com/dms/image/ghost-person.jpg', 'https://evil.example/person/a.jpg', 'https://crustdata-media.s3.us-east-2.amazonaws.com/other/a.jpg', 'https://media.brand.dev/logo/abc.png', 'https://media.licdn.com.evil.example/dms/image/a.jpg', 'file:///etc/passwd', null])
    assert.equal(research.safePhotoUrl(url), null, String(url));
});

test('a wrapped CLI result is unwrapped to the object that carries the play fields', () => {
  assert.deepEqual(unwrap({ output: { email: 'a@b.com' } }, ['email']), { email: 'a@b.com' });
  assert.deepEqual(unwrap({ result: { data: [{ contacts: [] }] } }, ['contacts']), { contacts: [] });
  assert.equal(unwrap({ status: 'failed' }, ['email']), null);
});

test('the scripted pass fills the account from the providers and draws no reporting line', async () => {
  const domain = 'example.com';
  await start(domain);
  const result = await research.runScriptedPass(domain);
  // The photo pass over the org chart carries on after the run. Wait for it before reading the result.
  await research.orgPhotosSettled(domain);
  // The same request delivered again finds the run taken and looks nothing up.
  const lookups = JSON.stringify((await readAccount(domain)).run.lookups) + calls.length;
  assert.match((await research.runScriptedPass(domain)).skipped, /Nothing was looked up again/);
  assert.equal(JSON.stringify((await readAccount(domain)).run.lookups) + calls.length, lookups);
  await research.settleRun(domain, 'completed');
  const account = await readAccount(domain);
  assert.deepEqual(result, { resolved: true, people: 4 });
  assert.equal(account.identity.name, 'Example Systems');
  assert.equal(account.run.status, 'completed');

  const people = Object.values(account.people);
  assert.deepEqual(people.map((p) => p.key).sort(), ['ada-lovelace', 'barbara-liskov', 'edsger-dijkstra', 'grace-hopper']);
  assert.ok(people.every((p) => p.publishedAt && p.buyingRole.basis === 'title' && p.evidence.role.length && p.evidence.company.length));
  // Found by two searches, stored once.
  assert.equal(account.people['ada-lovelace'].foundBy.length, 2);
  // With no model, a person's Context is the title the lookup returned and the search question they
  // matched, for the rep to ask. It names no provider and adds no responsibility of its own.
  for (const p of people) assert.equal(p.relevance, `${p.title} at Example Systems. Worth asking: ${p.foundBy[0]}`);
  assert.ok(people.every((p) => p.title && /\?$/.test(p.relevance) && !/Returned for|Deepline|ZoomInfo/.test(p.relevance)));
  const { scriptedContext } = await import('../lib/roles.ts');
  assert.equal(scriptedContext({ title: 'VP of Engineering', question: 'Who could sponsor a change in engineering tooling?' }, 'Acme'), 'VP of Engineering at Acme. Worth asking: Who could sponsor a change in engineering tooling?');
  assert.equal(scriptedContext({ title: 'VP of Engineering' }), 'VP of Engineering.');
  // Email and phone settle independently, and a miss stays visible as a miss.
  assert.deepEqual([account.people['barbara-liskov'].email.status, account.people['barbara-liskov'].phone.status], ['missing', 'found']);
  assert.equal(account.people['barbara-liskov'].email.detail, 'no email found');
  assert.deepEqual([account.people['grace-hopper'].email.status, account.people['grace-hopper'].phone.status], ['found', 'missing']);
  assert.equal(account.people['ada-lovelace'].email.validated, true);
  assert.match(account.people['ada-lovelace'].phone.detail, /not verified/);

  // The org chart comes from the company whose website is exactly the domain, not the first search result.
  const chart = account.orgChart;
  assert.equal(chart.status, 'available');
  assert.deepEqual(chart.company, { id: '900200', name: 'Example Systems', website: 'www.example.com' });
  assert.ok(calls.length >= 2 && calls.every((call) => call.host === 'api.zoominfo.com' && call.authorization === 'Bearer test-token' && call.type === 'application/vnd.api+json' && call.attributes.companyId === '900200'));
  // 230 people exceed the allowance, so the read narrows to the engineering and executive departments it saw.
  assert.equal(chart.filter, 'C-Suite,Engineering & Technical');
  // Every page of the narrowed chart was read in a fixed order, and the totals say what came back.
  assert.deepEqual([chart.fetched.reported, chart.fetched.unique, chart.fetched.repeated, chart.fetched.unnamed, chart.fetched.order, chart.truncated], [4, 4, 0, 0, 'last name', false]);
  assert.deepEqual(chart.rows.map((row) => row.name).sort(), ['Ada Lovelace', 'Alan Turing', 'Edsger Dijkstra', 'Grace Hopper']);
  assert.deepEqual(account.people['edsger-dijkstra'].org, { department: 'Engineering & Technical', jobFunction: 'Any', tier: 2, subTier: 1, lastUpdated: '2026-11-02T00:00:00Z', source: 'ZoomInfo org chart' });
  assert.equal(chart.rows.find((row) => row.name === 'Alan Turing').personKey, undefined);
  assert.deepEqual(chart.reportingLines, []);
  assert.ok(!JSON.stringify(account).includes('test-token'));

  // Portraits come with enrichment: one play run per person, kept only when the profile is provably that person's.
  assert.equal(account.run.lookups.photo, 4);
  const ada = account.people['ada-lovelace'].photo;
  assert.deepEqual([ada.status, ada.file, ada.type, ada.source], ['found', 'ada-lovelace.jpg', 'image/jpeg', 'LinkedIn profile photo']);
  assert.deepEqual(readFileSync(join(scratch, 'accounts', 'photos', domain, 'ada-lovelace.jpg')), jpeg);
  assert.equal(account.people['grace-hopper'].photo.status, 'missing');
  assert.match(account.people['grace-hopper'].photo.detail, /under a different name/);
  assert.ok(!existsSync(join(scratch, 'accounts', 'photos', domain, 'grace-hopper.jpg')));
  // A provider returning no photo is recorded as what was asked, never as the person having none.
  const edsger = account.people['edsger-dijkstra'].photo;
  assert.equal(edsger.status, 'missing');
  assert.match(edsger.detail, /^No photo returned by .*may still have one/);
  assert.deepEqual(edsger.tried, ['harvestapi_get_profile', 'crustdata_v3_person_search', 'contextdev_post_people_enrich']);
  assert.match(account.people['barbara-liskov'].photo.detail, /^Not found by /);

  // Everyone on the org chart is looked up by name, with no contact lookups for them.
  const rowOf = (name) => chart.rows.find((row) => row.name === name);
  assert.deepEqual([rowOf('Alan Turing').photo.status, rowOf('Alan Turing').photo.file, rowOf('Alan Turing').linkedinUrl], ['found', 'org-zi-3.jpg', 'https://www.linkedin.com/in/alan-turing']);
  assert.match(rowOf('Grace Hopper').photo.detail, /2 profiles at example\.com share this name/);
  // A row the index did not settle gets one follow-up, and the record names every source that was asked.
  assert.equal(rowOf('Ada Lovelace').photo.detail, 'Not found by Crustdata’s people index, Context.dev.');
  assert.deepEqual(rowOf('Ada Lovelace').photo.tried, ['crustdata_v3_person_search', 'contextdev_post_people_enrich']);
  assert.ok(chart.rows.every((row) => row.photo?.checkedAt));
  assert.equal(chart.photos.status, 'done');
  assert.deepEqual(research.orgPhotoCounts(account), { total: 4, found: 1, checked: 4, waiting: 0 });
  assert.deepEqual(account.run.lookups.email + account.run.lookups.phone, 8);
  // Only images that passed the identity check were fetched, and no provider link is kept.
  assert.deepEqual([...photoFetches].sort(), ['https://crustdata-media.s3.us-east-2.amazonaws.com/person/alan.jpg', 'https://media.licdn.com/dms/image/stub/ada.jpg']);
  assert.ok(!/licdn\.com|amazonaws\.com|brand\.dev/.test(JSON.stringify(account)));

  assert.equal(account.recommendation.person, 'edsger-dijkstra');
  assert.equal(account.recommendation.basis, 'scripted');
  assert.match(account.recommendation.rationale, /fixed rule/);
  assert.deepEqual(account.coverage.map((entry) => [entry.role, entry.status]), [['Owner of the work', 'waiting'], ['Evaluator', 'searched'], ['Sponsor', 'searched'], ['Approver', 'waiting']]);
});

test('two requests at once admit one run, and a closed run spends nothing', async () => {
  const outcomes = await Promise.all(Array.from({ length: 8 }, () => admit('race.example')));
  assert.equal(outcomes.filter((outcome) => outcome.admitted).length, 1);
  assert.equal(new Set(outcomes.map((outcome) => outcome.run.id)).size, 1);
  // While that run is open, another request joins it and leaves its heartbeat alone.
  const before = (await readAccount('race.example')).run.updatedAt;
  assert.equal((await admit('race.example')).admitted, false);
  assert.equal((await readAccount('race.example')).run.updatedAt, before);
  // An open run that stopped writing is replaced, and recorded as failed.
  await updateAccount('race.example', (account) => {
    account.run.steps.push({ at: account.run.startedAt, label: 'Stuck lookup', status: 'running' });
  });
  const replaced = await research.admitRun('race.example', (kind) => newRun(kind, 'scripted', 'Scripted pass (no model)'), -1);
  assert.equal(replaced.admitted, true);
  assert.equal(replaced.run.kind, 'refresh');
  const account = await readAccount('race.example');
  assert.deepEqual(account.history.map((run) => run.status), ['failed']);

  // Settling an older run by id cannot close the one that replaced it.
  await research.settleRun('race.example', 'completed', { runId: outcomes[0].run.id });
  assert.equal((await readAccount('race.example')).run.status, 'running');
  await research.settleRun('race.example', 'completed');
  // A message that arrives after the run closed reaches no provider.
  const seen = calls.length;
  const late = [() => research.resolveAccount('race.example'), () => research.findPeople('race.example', { question: 'Who leads engineering?', roles: ['VP of Engineering'] }), () => research.loadOrgChart('race.example')];
  for (const call of late) await assert.rejects(call, /No research run is open/);
  assert.match((await research.runScriptedPass('race.example')).skipped, /Nothing was looked up again/);
  assert.equal(calls.length, seen);
  assert.deepEqual((await readAccount('race.example')).people, {});
});

test('an evidence role needs a source, and nothing a model writes becomes a reporting line', async () => {
  const domain = 'example.com';
  const role = (label, basis, rationale = 'Title only.') => ({ label, basis, rationale });
  await assert.rejects(research.publishPerson(domain, { key: 'ada-lovelace', role: role('Champion', 'title'), relevance: 'Leads engineering.' }), /needs a source/);
  await assert.rejects(research.publishPerson(domain, { key: 'nobody', role: role('Practitioner', 'title'), relevance: 'Invented person.' }), /No lookup has returned/);

  // A person known only from the org chart can be published, with ZoomInfo's record as the employment evidence.
  const alan = (await readAccount(domain)).orgChart.rows.find((row) => row.name === 'Alan Turing');
  const published = await research.publishPerson(domain, { orgRowId: alan.id, role: role('Possible evaluator', 'title', 'The title leads the platform group.'), relevance: 'Leads the platform group.' });
  assert.equal(published.key, 'alan-turing');
  const account = await readAccount(domain);
  assert.match(account.people['alan-turing'].evidence.company[0], /ZoomInfo lists this person at Example Systems/);
  assert.equal(account.people['alan-turing'].org.tier, 2);

  // With no LinkedIn address, a person is matched only as the one profile with their name among the company's people.
  const portrait = await research.lookUpPhoto(domain, 'alan-turing');
  assert.deepEqual([portrait.status, portrait.file, portrait.source], ['found', 'alan-turing.jpg', 'LinkedIn profile photo, Crustdata’s copy']);

  // The agent has no way to record who reports to whom: no tool, and no function behind one. The one tool
  // that concerns reporting lines asks The Org to state them, and takes a domain and nothing to write.
  assert.equal(research.recordReportingLine, undefined);
  const tools = readdirSync(new URL('../agent/subagents/buying_group/tools/', import.meta.url));
  assert.ok(tools.includes('publish_person.ts'));
  assert.deepEqual(tools.filter((name) => /report/i.test(name)), ['read_reporting_tree.ts']);
  const { enrichmentTools } = await import('../lib/tool-input.ts');
  assert.deepEqual(Object.keys(enrichmentTools.read_reporting_tree.inputSchema.shape), ['domain']);
  assert.deepEqual(account.orgChart.reportingLines, []);
});

test('a refresh keeps people and found contact details without buying them again', async () => {
  const domain = 'example.com';
  const before = await readAccount(domain);
  const refresh = await admit(domain);
  assert.deepEqual([refresh.admitted, refresh.run.kind], [true, 'refresh']);
  await research.runScriptedPass(domain);
  await research.orgPhotosSettled(domain);
  await research.settleRun(domain, 'completed');
  const after = await readAccount(domain);
  assert.equal(after.history.length, 2);
  assert.equal(after.people['ada-lovelace'].publishedAt, before.people['ada-lovelace'].publishedAt);
  assert.equal(after.people['ada-lovelace'].email.checkedAt, before.people['ada-lovelace'].email.checkedAt);
  // A saved portrait is not read again. The ones that missed are tried once more.
  assert.equal(after.people['ada-lovelace'].photo.checkedAt, before.people['ada-lovelace'].photo.checkedAt);
  assert.equal(after.run.lookups.photo, 3);
  // The org chart rows settled earlier are carried over, so nothing on the chart is looked up again either.
  // Alan was published in between, so his org chart row now shares the published person's portrait.
  assert.equal(after.orgChart.rows.find((row) => row.name === 'Alan Turing').photo.file, 'alan-turing.jpg');
  assert.equal(photoFetches.length, 3);
  // Only the fields that were still missing are looked up again.
  assert.ok(after.run.lookups.email <= 2 && after.run.lookups.phone <= 2);
  assert.deepEqual(after.orgChart.reportingLines, []);
});

test('a domain no provider can place stays unresolved and no one is invented', async () => {
  await start('missing.example');
  assert.deepEqual(await research.runScriptedPass('missing.example'), { resolved: false, people: 0 });
  await research.settleRun('missing.example', 'completed');
  const account = await readAccount('missing.example');
  assert.equal(account.identity.status, 'unresolved');
  assert.deepEqual(account.people, {});
  assert.equal(account.orgChart.status, 'not_run');
  assert.equal(account.gaps.length, 1);
});

test('the org chart is refused when no ZoomInfo company lists the domain as its website', async () => {
  await start('lookalike.com');
  await research.resolveAccount('lookalike.com');
  const seen = calls.length;
  const result = await research.loadOrgChart('lookalike.com');
  assert.equal(result.status, 'unavailable');
  assert.match(result.detail, /none listing it as the website/);
  assert.equal(calls.length, seen);
});

test('a failed provider call leaves an honest error and the run still closes cleanly', async () => {
  const domain = 'failing.example';
  await start(domain);
  process.env.DEEPLINE_STUB_FAIL = 'prebuilt/company-to-contact';
  process.env.ZOOMINFO_ORG_CHART = 'off';
  try {
    const result = await research.runScriptedPass(domain);
    assert.deepEqual(result, { resolved: true, people: 0 });
  } finally {
    delete process.env.DEEPLINE_STUB_FAIL;
    delete process.env.ZOOMINFO_ORG_CHART;
  }
  await research.settleRun(domain, 'failed', { error: 'The turn failed.' });
  const account = await readAccount(domain);
  assert.equal(account.searches.length, 3);
  assert.ok(account.searches.every((search) => /stubbed provider failure/.test(search.error)));
  assert.equal(account.orgChart.status, 'unavailable');
  assert.equal(account.recommendation, undefined);
  assert.match(account.stopReason, /3 of 3 searches failed/);
  assert.equal(account.run.status, 'failed');
  assert.ok(account.run.steps.every((step) => step.status !== 'running'));
});

test('a company within the allowance is read whole, and stays whole on later reads', async () => {
  const domain = 'whole.example';
  process.env.ZOOMINFO_ORG_CHART_MAX_ROWS = '1000';
  companyTotal = roster.length;
  try {
    await start(domain);
    await research.resolveAccount(domain);
    await research.loadOrgChart(domain);
    // Reading the chart reads the chart. No photo is looked up for a row until the pass is launched.
    await research.orgPhotosSettled(domain);
    const read = (await readAccount(domain)).orgChart;
    assert.deepEqual([read.photos, read.rows.some((row) => row.photo)], [undefined, false]);
    const launch = await research.enrichRosterPhotos(domain);
    assert.deepEqual([launch.launched, launch.total, launch.waiting], [true, 5, 5]);
    await research.orgPhotosSettled(domain);
    await research.settleRun(domain, 'completed');
    let chart = (await readAccount(domain)).orgChart;
    // Every department, no filter, and totals that say so.
    assert.deepEqual(chart.rows.map((row) => row.name).sort(), ['Ada Lovelace', 'Alan Turing', 'Edsger Dijkstra', 'Grace Hopper', 'Joan Clarke']);
    assert.deepEqual([chart.filter, chart.truncated, chart.totalReported, chart.fetched.companyTotal, chart.fetched.unique, chart.fetched.order], [undefined, false, 5, 5, 5, 'last name']);
    assert.equal(chart.rows.find((row) => row.name === 'Alan Turing').photo.file, 'org-zi-3.jpg');
    assert.ok(chart.rows.every((row) => row.photo?.checkedAt));
    const fetchedBefore = photoFetches.length;

    // Next refresh: Joan has left, and a second Alan Turing has joined in another department.
    const joan = roster.splice(4, 1)[0];
    roster.push(['Alan', 'Turing', 'Account Executive', 'Sales', 3, 1, 'zi-new']);
    assert.equal((await admit(domain)).admitted, true);
    await research.loadOrgChart(domain);
    // A department read during the same run adds nothing and does not turn the chart back into a partial one.
    await research.loadOrgChart(domain, { department: 'Sales' });
    // The pass is launched for the one row that is new. Everyone settled before stays settled.
    const again = await research.enrichRosterPhotos(domain);
    assert.deepEqual([again.launched, again.waiting], [true, 1]);
    await research.orgPhotosSettled(domain);
    await research.settleRun(domain, 'completed');
    chart = (await readAccount(domain)).orgChart;
    assert.ok(!chart.rows.some((row) => row.name === 'Joan Clarke'));
    assert.deepEqual([chart.rows.length, chart.filter, chart.truncated, chart.totalReported], [5, undefined, false, 5]);
    // The two Alans cannot be told apart by name, so the photo matched by name is withdrawn from both.
    const alans = chart.rows.filter((row) => row.name === 'Alan Turing');
    assert.equal(alans.length, 2);
    assert.ok(alans.every((row) => row.photo.status === 'missing' && /share this name/.test(row.photo.detail)));
    // Nobody settled before was looked up or downloaded again.
    assert.equal(photoFetches.length, fetchedBefore);
    assert.match(chart.rows.find((row) => row.name === 'Ada Lovelace').photo.detail, /^Not found by/);
    roster.pop();
    roster.push(joan);
  } finally {
    delete process.env.ZOOMINFO_ORG_CHART_MAX_ROWS;
    process.env.ZOOMINFO_ORG_CHART_MAX_ROWS = '200';
    companyTotal = undefined;
  }
});

test('a long follow-up phase keeps marking the pass alive until it finishes', async () => {
  const domain = 'whole.example';
  // Send every settled miss back for a follow-up, and make each provider answer slow.
  await updateAccount(domain, (account) => {
    for (const row of account.orgChart.rows) if (row.photo?.status === 'missing' && !/share this name/.test(row.photo.detail)) row.photo = { ...row.photo, tried: ['crustdata_v3_person_search'] };
    account.orgChart.photos = { status: 'done', updatedAt: '2026-12-07T13:15:40.000Z' };
  });
  // Two people sharing a name are never followed up, so they are not waiting.
  const waiting = (await readAccount(domain)).orgChart.rows.filter((row) => row.photo?.status === 'missing' && !/share this name/.test(row.photo.detail) && !row.photo.tried.includes('contextdev_post_people_enrich')).length;
  assert.ok(waiting >= 2);
  process.env.DEEPLINE_STUB_DELAY_MS = '700';
  const marks = new Set();
  const states = new Set();
  let watching = true;
  const watcher = (async () => {
    while (watching) {
      const photos = (await readAccount(domain)).orgChart.photos;
      states.add(photos.status);
      if (photos.status === 'running') marks.add(photos.updatedAt);
      await new Promise((done) => setTimeout(done, 40));
    }
  })();
  try {
    const result = await research.enrichOrgPhotos(domain, { gapLookups: 10, heartbeatMs: 120 });
    assert.equal(result.gaps, waiting);
  } finally {
    watching = false;
    await watcher;
    delete process.env.DEEPLINE_STUB_DELAY_MS;
  }
  // While the slow lookups were in flight, with no result landing, the pass still marked itself alive several times.
  assert.ok(states.has('running'));
  assert.ok(marks.size >= 4, `only ${marks.size} marks`);
  const after = (await readAccount(domain)).orgChart;
  assert.equal(after.photos.status, 'done');
  assert.ok(after.photos.updatedAt > [...marks].sort().at(-1) || after.photos.updatedAt >= [...marks].sort().at(-1));
  // And nothing keeps marking once it is done.
  await new Promise((done) => setTimeout(done, 300));
  assert.deepEqual((await readAccount(domain)).orgChart.photos, after.photos);
});

test('contact details are looked up when they are asked for, within the run’s allowance, each with an explicit outcome', async () => {
  const domain = 'contacts.example';
  process.env.ZOOMINFO_ORG_CHART = 'off';
  // An allowance too small for the group, to see what is said about the fields it does not reach.
  process.env.RESEARCH_MAX_PHONE_LOOKUPS = '2';
  try {
    await start(domain);
    await research.resolveAccount(domain);
    for (const search of [{ question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] }, { question: 'Who uses it?', roles: ['Staff Software Engineer'] }]) await research.findPeople(domain, search);
    for (const key of ['ada-lovelace', 'grace-hopper', 'barbara-liskov']) await research.publishPerson(domain, { key, relevance: 'Returned by a role search for engineering.' });
    // The model asked for one person's email and nothing else. That is all that is looked up: no phone,
    // and no portrait riding along.
    await research.enrichContact(domain, 'ada-lovelace', ['email']);
    let account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.email, account.run.lookups.phone, account.run.lookups.photo], [1, 0, undefined]);
    assert.equal(account.people['ada-lovelace'].photo, undefined);
    assert.ok(!account.run.steps.some((step) => /profile photo/.test(step.label)));

    // Recording the outcome records it. Nothing is looked up, and the caller is told what is being left.
    const outcome = { recommendation: { person: 'grace-hopper', rationale: 'Senior enough to sponsor the purchase.' }, coverage: [{ role: 'Sponsor', status: 'searched', people: ['grace-hopper'], note: 'Title match only.' }], stopReason: 'Two searches returned the same people.' };
    const recorded = await research.finishPass(domain, outcome, 'agent');
    assert.deepEqual(recorded.contacts, { people: 3, fields: 6, found: 1, notFound: 0, failed: 0, notLookedUp: 5, retryable: 5 });
    assert.match(recorded.note, /looked nothing up\. 5 email or phone fields have not been asked for in this run/);
    account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.email, account.run.lookups.phone, account.recommendation.person], [1, 0, 'grace-hopper']);

    // The play for the whole group, asked for by name, hands back how the group stands after each round.
    const rounds = [];
    for await (const round of research.contactRounds(domain, { fields: ['email', 'phone'], priority: ['grace-hopper'] })) rounds.push(round);
    assert.deepEqual(rounds.map((round) => [round.progress.done, round.progress.of, round.found]), [[0, 3, 1], [3, 3, 3]]);
    const finished = rounds.at(-1);
    assert.deepEqual([finished.people, finished.fields, finished.found, finished.missing, finished.failed, finished.notLookedUp], [3, 6, 3, 2, 0, 1]);
    // What the run has left is part of the answer: the phone allowance is spent, and one field can still be asked for.
    assert.deepEqual([finished.allowance.email, finished.allowance.phone, finished.retryable], [{ allowed: 12, used: 3, left: 9 }, { allowed: 2, used: 2, left: 0 }, 1]);
    account = await readAccount(domain);
    // Ada's email was not bought twice, and the person named first had her phone looked up before the allowance ran out.
    assert.deepEqual([account.run.lookups.email, account.run.lookups.phone], [3, 2]);
    assert.deepEqual(account.run.tried.slice(0, 1), ['ada-lovelace:email']);
    const fields = (key) => [account.people[key].email.status, account.people[key].phone.status];
    assert.deepEqual([fields('ada-lovelace'), fields('grace-hopper'), fields('barbara-liskov')], [['found', 'found'], ['found', 'missing'], ['missing', 'skipped']]);
    // A field the allowance did not reach says so, and is not left looking like a lookup still running.
    assert.match(account.people['barbara-liskov'].phone.detail, /This run allows 2 phone lookups and had used them/);
    assert.deepEqual(research.contactOutcomes(account).open.map((entry) => entry.key + ':' + entry.field + ':' + entry.status), ['grace-hopper:phone:missing', 'barbara-liskov:email:missing', 'barbara-liskov:phone:skipped']);
    // Asking again in the same run buys nothing.
    await research.completeContacts(domain, { fields: ['email', 'phone'] });
    account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.email, account.run.lookups.phone, account.run.lookups.photo], [3, 2, undefined]);
    // The portrait is a field of its own, with its own allowance, looked up when it is named.
    const portraits = await research.completeContacts(domain, { fields: ['photo'] });
    account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.email, account.run.lookups.phone, account.run.lookups.photo], [3, 2, 3]);
    assert.deepEqual([portraits.portraits.notLookedUp, portraits.allowance.photo], [0, { allowed: 12, used: 3, left: 9 }]);
    // Recording the outcome again says where the fields stand now, still without looking anything up.
    assert.deepEqual((await research.finishPass(domain, outcome, 'agent')).contacts, { people: 3, fields: 6, found: 3, notFound: 2, failed: 0, notLookedUp: 1, retryable: 1 });
    await research.settleRun(domain, 'completed');

    // A refresh on the existing account retries what was missed, failed or never reached, when it is asked to, and only that.
    delete process.env.RESEARCH_MAX_PHONE_LOOKUPS;
    assert.equal((await admit(domain)).run.kind, 'refresh');
    const again = await research.completeContacts(domain, { fields: ['email', 'phone'] });
    account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.email, account.run.lookups.phone], [1, 2]);
    assert.deepEqual([fields('ada-lovelace'), fields('grace-hopper'), fields('barbara-liskov')], [['found', 'found'], ['found', 'missing'], ['missing', 'found']]);
    assert.deepEqual([again.found, again.missing, again.notLookedUp], [4, 2, 0]);
    await research.settleRun(domain, 'completed');
  } finally {
    delete process.env.ZOOMINFO_ORG_CHART;
    delete process.env.RESEARCH_MAX_PHONE_LOOKUPS;
  }
});

test('what a company does is read from its own lookup, and a failed recheck keeps what the account already has', async () => {
  const domain = 'contacts.example';
  let account = await readAccount(domain);
  // The description is the provider's own text with its source, kept apart from the company facts.
  assert.deepEqual([account.identity.description, account.identity.summary, account.identity.descriptionSource], ['Example Systems builds scheduling software that hospitals use to plan operating theatres and staff rotas.', 'Scheduling software for hospitals.', 'PredictLeads company record']);
  const described = account.identity.describedAt;
  // A provider that fails on a refresh, as one out of credits does, leaves the resolved company and its
  // description as they were. The failure is the step's result on Activity.
  process.env.ZOOMINFO_ORG_CHART = 'off';
  process.env.DEEPLINE_STUB_FAIL = 'prebuilt/company-to-info';
  try {
    await admit(domain);
    const result = await research.resolveAccount(domain);
    assert.deepEqual([result.resolved, result.kept, result.name], [true, true, 'Example Systems']);
    account = await readAccount(domain);
    assert.deepEqual([account.identity.status, account.identity.name, account.identity.headcount, account.identity.describedAt], ['resolved', 'Example Systems', 420, described]);
    assert.match(account.identity.detail, /The latest recheck did not confirm this company \(.*stubbed provider failure\)\. The facts shown are from the lookup on \d{4}-\d\d-\d\d/);
    const step = account.run.steps.find((entry) => /Resolve the company/.test(entry.label));
    assert.deepEqual([step.status, /stubbed provider failure.* The company facts already on the page were kept\./.test(step.detail)], ['failed', true]);
    // The description was read within the month, so no lookup was spent on it again.
    assert.ok(!account.run.steps.some((entry) => /Read what/.test(entry.label)));
    await research.settleRun(domain, 'completed');
  } finally {
    delete process.env.DEEPLINE_STUB_FAIL;
    delete process.env.ZOOMINFO_ORG_CHART;
  }
  // A company the provider holds without a description has none, and the step says so.
  const none = await readAccount('whole.example');
  assert.equal(none.identity.description, undefined);
  // A domain that never resolved still reads as unresolved: there was nothing to keep.
  assert.equal((await readAccount('missing.example')).identity.status, 'unresolved');
});

test('a position the index types as contract or freelance is an engagement, not staff, whatever its title', async () => {
  const { employmentOf, nonEmployee, toRow } = await import('../lib/people.ts');
  const listed = (type, extra = {}) => ({ full_name: 'Rex Walls', title: 'Maintenance Contractor', position_title: 'Maintenance Contractor', position_started: '2025-01-01', position_function: 'Operations', position_seniority: 'Senior', position_employment_type: type, position_is_default: true, position_at_domain: true, current_employers: 1, ...extra });
  // The index marks the position as his main and only one. Its employment type still says he is not employed there.
  const contract = employmentOf(listed('Contract'), 'example.com');
  assert.deepEqual([contract.status, contract.employmentType, contract.function], ['affiliated', 'Contract', 'Operations']);
  assert.match(contract.detail, /“Maintenance Contractor” at example\.com, since 2025-01-01 with the employment type “Contract”\. That is a contract or freelance engagement with the company, not a place on its staff\./);
  for (const type of ['Freelance', 'contractor', 'Independent Contractor', 'CONTRACT']) assert.equal(employmentOf(listed(type), 'example.com').status, 'affiliated', type);
  // Only the type decides. The same title on a full-time position is staff, and a type that is not stated changes nothing.
  for (const type of ['Full-time', 'Part-time', 'Internship', 'Self-employed', null]) assert.equal(employmentOf(listed(type), 'example.com').status, 'current', String(type));
  assert.equal(employmentOf({ ...listed('Full-time'), title: 'Contract Manager', position_title: 'Contract Manager' }, 'example.com').status, 'current');
  assert.deepEqual([nonEmployee('Contract'), nonEmployee('Contract Manager'), nonEmployee(undefined)], [true, false, false]);
  // The saved row keeps the type, and cannot be published on the list's word alone.
  const row = toRow(listed('Contract'), 'example.com');
  assert.deepEqual([row.employment.status, row.employment.employmentType], ['affiliated', 'Contract']);
  await admit('contractor.example');
  await updateAccount('contractor.example', (account) => {
    // As an earlier version of the play saved it: a contract position marked as current.
    account.orgChart = { ...account.orgChart, status: 'available', provider: 'deepline', source: 'Deepline people index', rows: [{ ...row, employment: { ...row.employment, status: 'current' } }] };
  });
  await assert.rejects(research.publishPerson('contractor.example', { orgRowId: row.id, relevance: 'Maintains the building.' }), /employment type “Contract”, which is a contract or freelance engagement and not a place on the staff/);
  assert.deepEqual((await readAccount('contractor.example')).people, {});
  await research.settleRun('contractor.example', 'completed');
});
