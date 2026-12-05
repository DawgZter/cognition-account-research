// Enrichment as something the agent asks for. Each step sits behind its own operation: the contact card,
// the reporting tree, the photos a people list arrives with, and the photo pass over the org chart. These
// tests hold the three promises of that arrangement: nothing runs that was not asked for, what a run may
// spend is held however often a step is asked for, and the record can be read back at any point to see
// what is left. Nothing here reaches Deepline, The Org or a photo host: the Deepline CLI is the stub
// script and every request is a replaced fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const agentDir = fileURLToPath(new URL('../agent/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ZOOMINFO_ORG_CHART', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'COMPANY_PEOPLE_PLAY', 'ORG_PHOTO_PASS', 'ORG_PHOTO_BATCHES_PER_RUN', 'ORG_PHOTO_GAP_LOOKUPS', 'RESEARCH_MAX_EMAIL_LOOKUPS', 'RESEARCH_MAX_PHONE_LOOKUPS', 'RESEARCH_MAX_PHOTO_LOOKUPS'])
  delete process.env[name];
Object.assign(process.env, {
  ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'enrichment-test-')), 'accounts'),
  DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'),
  DEEPLINE_STUB_PHOTOS: '1',
  // The roster is the people list, which arrives with photo links. The photo pass runs in this process.
  ORG_CHART_SOURCE: 'deepline',
  // A made-up key, built so it is not a literal anywhere.
  THE_ORG_API_KEY: ['org', 'value', 'for', 'this', 'test'].join('-'),
});

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { cardFieldsInput, enrichmentTools } = await import('../lib/tool-input.ts');

// The Org answers with a two-position chart. Every other host is a photo host answering with a few bytes of image.
const orgCalls = [];
const photoFetches = [];
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const position = (id, fullName, title, managerId) => ({ id, fullName, title, managerId, section: 'orgChart', nodeType: 'position' });
globalThis.fetch = async (url) => {
  if (new URL(url).host === 'api.theorg.com') {
    orgCalls.push(String(url));
    return Response.json({ data: [position('p-1', 'Ada Lovelace', 'Chief Technology Officer', null), position('p-2', 'Grace Hopper', 'VP of Engineering', 'p-1')] });
  }
  photoFetches.push(String(url));
  return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
};

const admit = (domain) => research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000);
const start = async (domain) => assert.equal((await admit(domain)).admitted, true);
const outcome = { recommendation: { person: 'ada-lovelace', rationale: 'Leads engineering and is the most senior contact found.' }, coverage: [{ role: 'Sponsor', status: 'searched', people: ['ada-lovelace'], note: 'Title match only.' }], stopReason: 'One search returned the engineering leaders.' };

test('a pass looks up what it asked for and nothing else, and the end of the run adds nothing', async () => {
  const domain = 'example.com';
  await start(domain);
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await research.publishPerson(domain, { key, relevance: 'Returned by a role search for engineering.' });

  // Reading the roster reads the roster. The list arrived with photo links and none was copied, The Org
  // was not asked for a tree, and no photo pass was started over the rows.
  const summary = await research.loadOrgChart(domain);
  await research.orgPhotosSettled(domain);
  let account = await readAccount(domain);
  assert.equal(summary.status, 'available');
  // A list places nobody in a department. It does say how many of the staff it confirms are in each
  // function, which is what a search plan weighs the size of the engineering team by.
  assert.deepEqual(summary.functions, { Engineering: 4, Sales: 1 });
  assert.deepEqual([summary.listedPhotos.offered, summary.listedPhotos.copied, summary.reportingLines.status], [5, 0, 'not_run']);
  assert.match(summary.listedPhotos.note, /were not copied, because this read did not ask for them/);
  assert.deepEqual([orgCalls.length, photoFetches.length, account.orgTree, account.orgChart.photos, account.orgChart.rows.filter((row) => row.photo).length], [0, 0, undefined, undefined, 0]);

  // One field for one person is one lookup: no phone, and no portrait riding along with the email.
  await research.enrichContact(domain, 'ada-lovelace', ['email']);
  // Recording the outcome records it, looks nothing up, and says what the pass is leaving behind.
  const recorded = await research.finishPass(domain, outcome, 'agent');
  account = await readAccount(domain);
  assert.deepEqual(account.run.lookups, { email: 1, phone: 0 });
  assert.deepEqual([recorded.contacts.found, recorded.contacts.notLookedUp, recorded.contacts.retryable], [1, 3, 3]);
  assert.match(recorded.note, /Recording the outcome looked nothing up/);
  const labels = account.run.steps.map((step) => step.label);
  assert.ok(labels.includes('Look up work email for Ada Lovelace'), labels.join(' | '));
  assert.ok(!labels.some((label) => /^Read reporting lines|^Copy profile photos|^Find profile photo|phone for/.test(label)), labels.join(' | '));

  // The turn ends and the channel closes the run. That is all it does (see the last test): the fields
  // nobody asked for are marked as not looked up, and nothing was started on the way out.
  await research.settleRun(domain, 'completed');
  await research.orgPhotosSettled(domain);
  account = await readAccount(domain);
  assert.deepEqual(account.run.lookups, { email: 1, phone: 0 });
  assert.deepEqual([account.people['ada-lovelace'].phone, account.people['grace-hopper'].email], [{ status: 'skipped', detail: 'Not looked up in this run.' }, { status: 'skipped', detail: 'Not looked up in this run.' }]);
  assert.deepEqual([orgCalls.length, photoFetches.length, account.orgTree, account.orgChart.photos, account.people['ada-lovelace'].photo], [0, 0, undefined, undefined, undefined]);
  // With the run closed, an enrichment step spends nothing however it is asked for.
  for (const late of [() => research.enrichContact(domain, 'ada-lovelace', ['phone']), () => research.completeContacts(domain), () => research.readReportingTree(domain), () => research.enrichRosterPhotos(domain)]) await assert.rejects(late, /No research run is open/);
});

test('a refresh reads back what was left, and each step is taken up when it is asked for', async () => {
  const domain = 'example.com';
  assert.equal((await admit(domain)).run.kind, 'refresh');

  // The readback is the record: what is published, how each field stands, and what could still be done.
  let review = await research.reviewAccount(domain);
  assert.deepEqual([review.saved, review.run.kind, review.run.open, review.company.name], [true, 'refresh', true, 'Example Systems']);
  // The company facts a search plan is fitted to, as the lookups returned them.
  assert.deepEqual([review.company.headcount, review.company.industry, review.company.does, review.company.foundedYear, review.company.fundingStage], [420, 'Software', 'Scheduling software for hospitals.', 2012, 'Series C']);
  assert.deepEqual(review.buyingGroup.map((person) => [person.key, person.email, person.phone, person.photo, person.firstContact]), [['ada-lovelace', 'found', 'skipped', 'skipped', true], ['grace-hopper', 'skipped', 'skipped', 'skipped', undefined]]);
  assert.deepEqual([review.contacts.retryable, review.contacts.allowance.phone, review.orgChart.readInThisRun, review.orgChart.photos.waiting, review.reportingTree.askedInThisRun], [3, { allowed: 12, used: 0, left: 12 }, false, 7, false]);
  const wordings = [/org chart was last read on \d{4}-\d\d-\d\d and has not been read in this run/, /^No reporting tree has been asked for in this run/, /^3 email or phone fields of the buying group can still be looked up in this run \(12 email and 12 phone lookups left\)/, /^2 of the buying group have no portrait/, /^7 org chart rows are waiting for a photo lookup and 0 could take a follow-up, and no photo pass is at work\.$/];
  assert.equal(review.outstanding.length, wordings.length, review.outstanding.join(' | '));
  for (const [at, wording] of wordings.entries()) assert.match(review.outstanding[at], wording);
  // Reading it asked no provider and spent nothing.
  assert.deepEqual([orgCalls.length, photoFetches.length, (await readAccount(domain)).run.lookups], [0, 0, { email: 0, phone: 0 }]);

  // The roster again, this time asking for the photos it arrives with.
  const chart = await research.loadOrgChart(domain, { copyPhotos: true });
  assert.deepEqual([chart.listedPhotos.offered, chart.listedPhotos.copied, photoFetches.length], [5, 5, 5]);

  // The reporting tree, once in the run however often it is asked for.
  const tree = await research.readReportingTree(domain);
  assert.deepEqual([tree.status, tree.positions, orgCalls.length], ['available', 2, 1]);
  assert.deepEqual(await research.readReportingTree(domain), tree);
  assert.equal(orgCalls.length, 1);

  // The photo pass over the rows: launched, it returns at once with where the rows stand, and what it
  // starts is counted on the run. Launched again when nothing is left, it starts nothing.
  const launch = await research.enrichRosterPhotos(domain);
  assert.deepEqual([launch.launched, launch.total, launch.found, launch.waiting, launch.followUps, launch.pass, launch.allowance], [true, 7, 5, 0, 2, 'not_started', { batchesLeft: 'all rows', followUpsLeft: 200 }]);
  await research.orgPhotosSettled(domain);
  let account = await readAccount(domain);
  assert.deepEqual([account.orgChart.photos.status, account.run.lookups.orgPhotoBatches, account.run.lookups.orgPhotoGaps], ['done', undefined, 2]);
  assert.equal(account.orgChart.rows.find((row) => row.id === 'dl-alan-turing').photo.status, 'found');
  const again = await research.enrichRosterPhotos(domain);
  assert.deepEqual([again.launched, again.pass, again.found, again.followUps, again.allowance.followUpsLeft], [false, 'done', 6, 0, 198]);
  assert.match(again.note, /Every row on the org chart has been looked up/);
  await research.orgPhotosSettled(domain);
  assert.equal((await readAccount(domain)).run.lookups.orgPhotoGaps, 2);

  // The whole contact card for the group, the person named first leading. Each round hands back where the group stands.
  const rounds = [];
  for await (const round of research.contactRounds(domain, { fields: ['email', 'phone', 'photo'], priority: ['grace-hopper'] })) rounds.push(round);
  assert.deepEqual(rounds.map((round) => [round.progress.done, round.progress.of]), [[0, 2], [2, 2]]);
  const last = rounds.at(-1);
  assert.deepEqual([last.found, last.missing, last.notLookedUp, last.retryable, last.portraits, last.allowance.photo], [3, 1, 0, 0, { found: 1, missing: 1, failed: 0, notLookedUp: 0 }, { allowed: 12, used: 2, left: 10 }]);
  account = await readAccount(domain);
  assert.deepEqual([account.run.lookups.email, account.run.lookups.phone, account.run.lookups.photo], [1, 2, 2]);
  // The allowance was claimed in the order the people were ranked: the one named first, then the rest.
  assert.deepEqual(account.run.tried, ['grace-hopper:email', 'grace-hopper:phone', 'ada-lovelace:phone']);

  // Read back once more: nothing is left that a step in this run could do.
  review = await research.reviewAccount(domain);
  assert.deepEqual([review.outstanding, review.orgChart.readInThisRun, review.orgChart.photos.pass, review.reportingTree.askedInThisRun], [[], true, 'done', true]);
  await research.settleRun(domain, 'completed');
  // After the run the readback still reads, and says nothing more can be looked up until a run is open.
  review = await research.reviewAccount(domain);
  assert.deepEqual([review.run.open, review.outstanding], [false, []]);
  assert.match(review.note, /No research run is open/);
  assert.deepEqual(await research.reviewAccount('nobody.example'), { saved: false, note: 'No account is saved for nobody.example. A record is made when research starts from the account page.' });
});

test('the photo pass is held to the run’s allowance however many times it is launched', async () => {
  const domain = 'budget.example';
  Object.assign(process.env, { ORG_PHOTO_BATCHES_PER_RUN: '1', ORG_PHOTO_GAP_LOOKUPS: '1' });
  try {
    await start(domain);
    // No photos copied with the read, so every row waits for the pass.
    await research.loadOrgChart(domain);
    const first = await research.enrichRosterPhotos(domain);
    assert.deepEqual([first.launched, first.waiting, first.allowance], [true, 7, { batchesLeft: 1, followUpsLeft: 1 }]);
    // Launched again while the first is at work, it joins that pass and starts no second one.
    await research.enrichRosterPhotos(domain);
    await research.orgPhotosSettled(domain);
    let account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.orgPhotoBatches, account.run.lookups.orgPhotoGaps, account.orgChart.photos.status], [1, 1, 'done']);

    // A row that turns up later in the same run finds the allowance spent, and is left for a refresh.
    await updateAccount(domain, (a) => {
      a.orgChart.rows.push({ id: 'dl-new-person', name: 'Joan Clarke', firstName: 'Joan', lastName: 'Clarke', title: 'Engineer', department: '' });
    });
    const second = await research.enrichRosterPhotos(domain);
    assert.deepEqual([second.launched, second.waiting, second.allowance], [false, 1, { batchesLeft: 0, followUpsLeft: 0 }]);
    assert.match(second.note, /This run’s allowance of 1 photo batch is used\. 1 row is left for a refresh\./);
    await research.orgPhotosSettled(domain);
    account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.orgPhotoBatches, account.run.lookups.orgPhotoGaps, account.orgChart.rows.at(-1).photo], [1, 1, undefined]);
    await research.settleRun(domain, 'completed');

    // A refresh is a new run with its own allowance, and takes the row up when it is asked to.
    assert.equal((await admit(domain)).run.kind, 'refresh');
    const third = await research.enrichRosterPhotos(domain);
    assert.deepEqual([third.launched, third.waiting, third.allowance.batchesLeft], [true, 1, 1]);
    await research.orgPhotosSettled(domain);
    account = await readAccount(domain);
    assert.deepEqual([account.run.lookups.orgPhotoBatches, account.orgChart.rows.at(-1).photo.status], [1, 'missing']);
    await research.settleRun(domain, 'completed');

    // Turned off for the server, a launch starts nothing and says why.
    process.env.ORG_PHOTO_BATCHES_PER_RUN = '0';
    await admit(domain);
    const off = await research.enrichRosterPhotos(domain);
    assert.deepEqual([off.launched, /turned off on this server/.test(off.note)], [false, true]);
    await research.settleRun(domain, 'completed');
  } finally {
    for (const name of ['ORG_PHOTO_BATCHES_PER_RUN', 'ORG_PHOTO_GAP_LOOKUPS']) delete process.env[name];
  }
});

test('both agents have the enrichment tools, each paid field is named by the caller, and no turn ends in a lookup', () => {
  const rootTools = readdirSync(join(agentDir, 'tools'));
  const groupTools = readdirSync(join(agentDir, 'subagents', 'buying_group', 'tools'));
  for (const tool of Object.keys(enrichmentTools)) assert.ok(rootTools.includes(tool + '.ts') && groupTools.includes(tool + '.ts'), tool);
  assert.deepEqual(Object.keys(enrichmentTools).sort(), ['enrich_buying_group', 'enrich_roster_photos', 'read_reporting_tree', 'review_account']);

  // A contact lookup has no default that buys something unasked: the fields are required and named.
  const group = enrichmentTools.enrich_buying_group.inputSchema;
  assert.equal(group.safeParse({ domain: 'example.com' }).success, false);
  assert.equal(cardFieldsInput.safeParse([]).success, false);
  assert.equal(cardFieldsInput.safeParse(['email', 'fax']).success, false);
  assert.deepEqual(group.safeParse({ domain: 'https://www.Example.com/about', fields: ['email', 'photo'] }).data, { domain: 'example.com', fields: ['email', 'photo'] });
  // The readback, the tree and the photo pass take a domain and nothing that could be written to the account.
  for (const tool of ['review_account', 'read_reporting_tree', 'enrich_roster_photos']) assert.deepEqual(Object.keys(enrichmentTools[tool].inputSchema.shape), ['domain'], tool);

  // The channel closes the run when a turn settles and does nothing else. Nothing in it starts a lookup.
  const channel = readFileSync(join(agentDir, 'channels', 'research.ts'), 'utf8');
  const settled = channel.slice(channel.indexOf("async 'turn.settled'"), channel.indexOf("async 'session.ended'"));
  assert.ok(settled.length > 200);
  // Each way a turn ends closes the run, then the re-evaluation the turn may have been for instead. Both
  // are bookkeeping on the account record, and they are the only things awaited.
  assert.deepEqual([...settled.matchAll(/await (\w+)\(/g)].map((match) => match[1]), ['settleRun', 'settleReevaluation', 'settleRun', 'settleReevaluation', 'settleRun', 'settleReevaluation']);
  // Closing a re-evaluation is a read and a write of the store and nothing else: it calls no provider,
  // no other library function and no model.
  const reevaluate = readFileSync(fileURLToPath(new URL('../lib/reevaluate.ts', import.meta.url)), 'utf8');
  const closing = reevaluate.slice(reevaluate.indexOf('export async function settleReevaluation('));
  const closes = closing.slice(0, closing.indexOf('\n}\n') + 3);
  assert.ok(closes.length > 200);
  assert.deepEqual([...closes.matchAll(/(?<![.\w])([A-Za-z_]\w*)\(/g)].map((match) => match[1]), ['settleReevaluation', 'readAccount', 'updateAccount', 'now']);
  assert.match(reevaluate, /import \{[^}]*\breadAccount\b[^}]*\bupdateAccount\b[^}]*\} from '\.\/store\.ts';/);
  for (const name of ['completeContacts', 'contactRounds', 'enrichContact', 'readReportingTree', 'loadOrgTree', 'enrichRosterPhotos', 'startOrgPhotoPass', 'ctx.continue']) assert.ok(!channel.includes(name), name);

  // No HTTP route starts or carries on a photo pass. The channel has two routes, to report what this
  // server runs and to admit a research run, and it cannot reach the code that starts a pass at all.
  assert.deepEqual([...channel.matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\('([^']+)'/g)].map((match) => match[1] + ' ' + match[2]), ['GET /eve/v1/research', 'POST /eve/v1/research']);
  for (const name of ['startDurablePhotoPass', 'photo-pass-start', 'photo-pass.ts', 'research/photos', 'enrichOrgPhotos']) assert.ok(!channel.includes(name), name);
  // A durable pass can only be started with a grant: what an open run has left, and the run to count it
  // on. Nothing can ask for one with the server's whole budget, and the only callers are the tools an
  // agent chooses and the scripted play.
  const starter = readFileSync(fileURLToPath(new URL('../lib/photo-pass-start.ts', import.meta.url)), 'utf8');
  assert.match(starter, /export async function startDurablePhotoPass\(domain: string, grant: PhotoGrant\)/);
  assert.match(starter, /export type PhotoGrant = \{ maxBatches: number \| null; gapLookups: number; runId: string \};/);
  assert.match(starter, /account\.run\.id !== runId\) return \{ started: false/);
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const callers = sources(agentDir).filter((file) => readFileSync(file, 'utf8').includes('startDurablePhotoPass')).map((file) => file.slice(agentDir.length)).sort();
  assert.deepEqual(callers, ['subagents/buying_group/tools/enrich_roster_photos.ts', 'tools/enrich_roster_photos.ts', 'tools/scripted_account_pass.ts']);
  // No hook exists to start one either, for the account agent or the specialist. The one schedule is the
  // daily knowledge check, which reads Cognition's own pages and names no account (test/knowledge.test.mjs
  // holds what it can reach). Nothing it starts can call the code that launches a pass: the callers above
  // are the whole list.
  for (const path of ['hooks', 'subagents/buying_group/hooks', 'subagents/buying_group/schedules']) assert.equal(existsSync(join(agentDir, path)), false, path);
  assert.deepEqual(readdirSync(join(agentDir, 'schedules')).filter((name) => !name.startsWith('.')), ['cognition-knowledge.md']);
});

test('the Cognition knowledge is in place for both agents, as the baseline the daily check adds to and never edits', () => {
  const skills = readdirSync(join(agentDir, 'skills')).filter((name) => name.startsWith('cognition-')).sort();
  assert.deepEqual(skills, ['cognition-company', 'cognition-competition', 'cognition-icp-personas', 'cognition-knowledge-maintenance', 'cognition-messaging', 'cognition-products', 'cognition-proof', 'cognition-sources']);
  for (const name of skills) {
    const text = readFileSync(join(agentDir, 'skills', name, 'SKILL.md'), 'utf8');
    // A description the model chooses the skill by, and the date the facts were read.
    assert.match(text, /^---\r?\ndescription: ".{20,}"\r?\n/, name);
    assert.match(text, /snapshot: "\d{4}-\d\d-\d\d"/, name);
  }
  // The always-on context names every skill, since the skills refer to each other by file name.
  const context = readFileSync(join(agentDir, 'instructions', 'cognition.md'), 'utf8');
  for (const name of skills) assert.ok(context.includes('`' + name + '`'), name);
  assert.match(context, /It describes Cognition, not the account/);

  // The specialist cannot load the account agent's skills. It mounts the personas skill itself, from the
  // same file, and has a method skill for planning with it (test/personas.test.mjs holds both).
  const groupSkills = readdirSync(join(agentDir, 'subagents', 'buying_group', 'skills')).filter((name) => !name.startsWith('.')).sort();
  assert.deepEqual(groupSkills, ['cognition-buying-center', 'cognition-icp-personas.ts']);
  assert.match(context, /`cognition-icp-personas`, the same file, mounted for it unchanged/);

  // Keeping the knowledge current is installed as a daily check that publishes updates beside these files
  // (test/knowledge.test.mjs). The skill describes that, and none of what was once only proposed: no
  // script, no claims registry, and nothing that rewrites a skill.
  const maintenance = readFileSync(join(agentDir, 'skills', 'cognition-knowledge-maintenance', 'SKILL.md'), 'utf8');
  assert.doesNotMatch(maintenance, /proposed and not installed|refresh-cognition-knowledge|claims\.json|eve-dropin/);
  assert.match(maintenance, /\*\*`cognition_knowledge` is the one way to read the current state\.\*\*/);
  assert.match(maintenance, /No agent can edit them/);
  for (const path of ['../scripts/refresh-cognition-knowledge.mjs', '../agent/lib/claims.json', '../lib/claims.json']) assert.equal(existsSync(fileURLToPath(new URL(path, import.meta.url))), false, path);
});
