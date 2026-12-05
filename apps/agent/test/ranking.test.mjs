// Which finding leads an account and who a rep starts with: one decision, recorded by the account agent
// with the recommended outreach, and read from that one record by the Signals list, the overview, the
// people list, the Slack card and the drafting brief. These tests hold the part of it that code can hold,
// offline, through the tool's own input schema and then the library, as the tool file does. A temporary
// store, stand-in pages, no provider and no network.
//
//   held in code   the lead is a finding a rep can raise today, which the recommendation cites. A finding a
//                  published person wrote about their own work is not passed over in silence: leading with
//                  one that is not first-hand takes a deadline the record shows still ahead, or one of the
//                  lead's own sources in the team's voice, named by its address. When the lead is first-hand,
//                  the person recommended is one whose own words it is in, unless a reason is given. The
//                  decision is saved with what the record showed, and every reader takes the lead and the
//                  first contact from it while the recommendation may be shown. A lead that has aged gives
//                  way by itself, and a recommendation written from a retired finding names neither. A
//                  saved account is decided again with no research run: nothing can be looked up, the
//                  findings are untouched, and a draft written for the earlier recommendation is not sent
//   the caller's   which finding leads, whether a passage says a team is held up, and who to recommend.
//                  The code takes each as given and looks for no word in a title or a passage
//
// The account is invented. It has the shape of one that showed the fault: three current findings, all rated
// strong, where an earlier pass named a migration with no day on it to lead, and recommended an engineer on
// it, over the CTO's own account of what was in her way that week. No test can show that a model compares
// two findings the careful way. That takes a research run or a re-evaluation of a saved one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

for (const name of ['VERCEL', 'ACCOUNT_STORE', 'ACCOUNT_STORE_PREFIX', 'RESEARCH_MODEL', 'GITHUB_TOKEN', 'RESEARCH_MAX_SOURCE_READS', 'RESEARCH_MAX_GITHUB_READS']) delete process.env[name];
process.env.ACCOUNT_STORE_DIR = join(mkdtempSync(join(tmpdir(), 'ranking-')), 'accounts');

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const signals = await import('../lib/signals.ts');
const rule = await import('../lib/finding-end.ts');
const { signalTools } = await import('../lib/signal-tools.ts');
const outreach = await import('../lib/outreach.ts');
const { report } = await import('../lib/slack-report.ts');
const { rankingOf, reevaluationKey, reevaluationRequest, settleReevaluation, startReevaluation } = await import('../lib/reevaluate.ts');

// ---------------------------------------------------------------- Stand-in pages and the tools as called
// Dates are counted from the day the tests run, so what is recent stays recent.
const day = (offset) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const inWords = (date) => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
const web = new Map();
const deps = {
  read: async (url) => {
    if (!web.has(url)) throw new Error('The page returned 404.');
    return { content: web.get(url), url };
  },
  http: async () => assert.fail('nothing here asks GitHub or X'),
};
const cite = (url, passage, supports, over = {}) => ({ url, passage, relation: 'company_engineering', supports, ...over });
// Input is parsed by the tool's own schema and handed to the library, which is all a tool file does.
const call = (name, run) => async (domain, input) => {
  const { domain: site, ...rest } = signalTools[name].inputSchema.parse({ domain, ...input });
  return run(site, rest);
};
const publish = call('publish_finding', (site, input) => signals.publishFinding(site, input, deps));
const retire = call('retire_findings', (site, input) => signals.retireFindings(site, input.findings));
const finish = call('finish_signals', (site, input) => signals.finishSignals(site, input));
const recommend = call('recommend_outreach', (site, input) => signals.recommendOutreach(site, input));
// The same call as a turn of an account's session makes it: the tool file hands the save the id that turn
// was started for, a run's or a re-evaluation's, which it reads from the session and never from the model.
const recommendAs = (turnFor) => call('recommend_outreach', (site, input) => signals.recommendOutreach(site, input, undefined, { turnFor }));

// The buying group is seeded as saved records. Who is found and published is another specialist's work.
const AT = new Date(Date.now() - 2 * 864e5).toISOString();
const keyOf = (name) => name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
const person = (name, title) => ({ key: keyOf(name), name, firstName: name.split(' ')[0], lastName: name.split(' ').slice(1).join(' '), title, source: 'test', foundBy: [], evidence: { role: [], company: [], identity: [] }, observedAt: AT, publishedAt: AT, email: { status: 'skipped' }, phone: { status: 'skipped' } });
const admit = async (domain) => assert.equal((await research.admitRun(domain, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).admitted, true);
const open = async (domain, name, ...people) => {
  await admit(domain);
  await updateAccount(domain, (account) => {
    account.identity = { status: 'resolved', source: 'test', name };
    account.people = Object.fromEntries(people.map((entry) => [entry.key, entry]));
  });
};
const close = (domain) => research.settleRun(domain, 'completed');
const [DARA, LEE] = ['dara-quill', 'lee-marsh'];

// The three findings such an account holds, published as the signals research would publish them: a queue
// migration the engineering blog describes, with the engineer it names; the CTO's own note, two days old,
// on what is in her way; and an incident's follow-up from the status page. All three are rated strong.
const said = {
  move: 'The queue team is moving the production queue onto the new store, one account tier at a time.',
  threads: 'I get lost in all of my agent threads, and I am benchmarking another set-up against mine this week.',
  cron: 'The backlog has cleared, and we are still investigating the lookup timeouts behind it.',
  blocked: 'Every tier we move stalls on latency tuning, and the queue team cannot start the next one until it is done.',
};
const TITLES = {
  move: 'The queue team is moving the production queue to a new store',
  threads: 'The CTO is testing alternatives to managing many agent threads',
  cron: 'Scheduler lookup timeouts are still under investigation',
};
const pagesOf = (domain) => ({ MOVE: `https://${domain}/blog/moving-the-queue`, THREADS: `https://${domain}/notes/too-many-agent-threads`, CRON: `https://${domain}/status/scheduler-lookups`, BLOCKED: `https://${domain}/blog/queue-latency`, PLAN: `https://${domain}/engineering/queue-cutover-plan` });
async function researched(domain, name) {
  const at = pagesOf(domain);
  web.set(at.MOVE, `# Moving the queue\n\n${said.move}`);
  web.set(at.THREADS, `# Too many agent threads\n\nBy Dara Quill\n\n${said.threads}`);
  web.set(at.CRON, `Scheduler incident. ${said.cron}`);
  web.set(at.BLOCKED, `# Queue latency\n\n${said.blocked}`);
  await open(domain, name, person('Dara Quill', 'CTO'), person('Lee Marsh', 'Staff Engineer'));
  const move = await publish(domain, { title: TITLES.move, summary: 'The engineering blog says the queue team is moving the production queue to a new store, one account tier at a time.', kind: 'Migration', strength: 'strong', state: 'open', usefulDays: 60, people: [{ name: 'Lee Marsh' }], team: 'queue team', forRep: { changes: ['who', 'what'], whose: 'The queue team, with Lee Marsh named on it', action: 'Ask Lee Marsh which tiers are left and which checks still take manual effort.' }, sources: [cite(at.MOVE, said.move, 'The engineering blog says the queue team is moving the queue.', { date: day(-14) })] });
  const threads = await publish(domain, { title: TITLES.threads, summary: 'Dara Quill says she gets lost in her agent threads and is benchmarking another set-up against her own this week.', kind: 'Tooling', strength: 'strong', state: 'open', usefulDays: 14, people: [{ name: 'Dara Quill' }], forRep: { changes: ['who', 'what', 'when'], whose: 'Dara Quill, in her own agent set-up', action: 'Ask Dara Quill what managing many agent threads still costs her.' }, sources: [cite(at.THREADS, said.threads, 'Dara Quill says she gets lost in her agent threads.', { relation: 'employee_statement', date: day(-2), author: { name: 'Dara Quill', role: 'CTO' } })] });
  const cron = await publish(domain, { title: TITLES.cron, summary: 'The status page says the backlog has cleared and that the lookup timeouts behind it are still being investigated.', kind: 'Incident', strength: 'strong', state: 'open', usefulDays: 14, forRep: { changes: ['what'], whose: 'The engineers investigating the scheduler', action: 'Ask whether the investigation still has open regression work.' }, sources: [cite(at.CRON, said.cron, 'The status page says the timeouts are still being investigated.', { date: day(-9) })] });
  // As the earlier pass ended: the signals research named the migration, and the buying-group pass the
  // engineer the migration names.
  await finish(domain, { top: move.id, stopReason: 'Read the blog, the status page and the notes.' });
  await research.finishPass(domain, { recommendation: { person: LEE, rationale: 'Lee Marsh is named on the queue migration. Ask which checks still take manual effort.' }, coverage: [{ role: 'Owner of the work', status: 'covered', people: [LEE], note: 'Named by the migration write-up.' }], stopReason: 'Title and responsibility searches found nobody else.' }, 'agent');
  return { at, move: move.id, threads: threads.id, cron: cron.id };
}
const leeNote = 'Lee Marsh is named on the queue migration. Ask which tiers are left and which checks still take manual effort.';
const daraNote = 'Dara Quill is the CTO and wrote that she gets lost in her agent threads. Ask what managing many of them still costs her.';
const daraLead = (held) => ({ person: DARA, message: daraNote, findings: [held.threads, held.move], lead: { finding: held.threads, why: 'She describes the friction herself, this week, and can be written to about it.', setAside: [{ finding: held.move, because: 'The migration is under way with no day set and nothing said to be blocked.' }] } });

// ---------------------------------------------------------------- The rule both apps read by
test('whose own words a finding is in is read from the record, and the lead a recommendation was recorded with is asked before the one the research named', () => {
  const own = { relation: 'employee_statement', author: { name: 'Dara Quill', key: DARA } };
  const told = (people, sources) => rule.ownWords({ people, sources }, [DARA, LEE]);
  // First-hand: a published person the finding names wrote one of its sources themselves.
  assert.deepEqual(told([{ name: 'Dara Quill', key: DARA }], [own]), [DARA]);
  assert.deepEqual(told([{ name: 'Dara Quill', key: DARA }], [own, { ...own }]), [DARA]);
  // Not first-hand: the finding names somebody else, the author is not published, the source is not an
  // employee's own statement, the name was never joined to a person, or nobody is named at all.
  assert.deepEqual(
    [
      told([{ name: 'Lee Marsh', key: LEE }], [own]),
      rule.ownWords({ people: [{ name: 'Dara Quill', key: DARA }], sources: [own] }, [LEE]),
      told([{ name: 'Dara Quill', key: DARA }], [{ relation: 'company_engineering', author: { key: DARA } }]),
      told([{ name: 'Dara Quill' }], [{ relation: 'employee_statement', author: { name: 'Dara Quill' } }]),
      told([], [own]),
      told(undefined, [own, null, {}]),
    ],
    [[], [], [], [], [], []],
  );

  // The recommendation's lead is asked first, then the research's, and the first that stands leads.
  const TODAY = Date.UTC(2026, 11, 9);
  const held = (id, date) => ({ id, strength: 'strong', sources: [{ date }] });
  const findings = [held('migration', '2026-11-25'), held('own-words', '2026-12-07'), held('aged', '2026-08-01')];
  const lead = (top) => rule.leadOf(findings, top, TODAY)?.id;
  assert.deepEqual([lead('migration'), lead(['own-words', 'migration']), lead([undefined, 'migration']), lead(['aged', 'migration']), lead(['gone', undefined]), lead([])], ['migration', 'own-words', 'migration', 'migration', 'own-words', 'own-words']);
  // Only a recommendation recorded with its comparison names a lead, or is the account's first contact.
  const legacy = { person: LEE, findings: ['migration'] };
  assert.deepEqual([rule.rankedLead(legacy), rule.ranked(legacy), rule.rankedLead({ ...legacy, ranking: { compared: [] } }), rule.ranked({ ...legacy, ranking: { compared: [] } }), rule.rankedLead({ ...legacy, ranking: { lead: 'own-words' } }), rule.rankedLead(undefined), rule.ranked(null)], [undefined, false, undefined, true, 'own-words', undefined, false]);
});

// ---------------------------------------------------------------- Recording the decision in a research run
const K = 'rank.example.com';

test('a first-hand finding leads and its author is the first contact unless the record shows a deadline or the team’s own word, and every reader takes both from the one saved decision', async () => {
  const held = await researched(K, 'Rankine Queues');
  const { at } = held;

  // What the account agent is shown before it decides: the findings a rep can raise today, with whose own
  // words each is in, and what the page shows meanwhile, which is what the two earlier passes named.
  let review = await research.reviewAccount(K);
  assert.deepEqual(review.ranking.candidates.map((entry) => [entry.finding, entry.stands, entry.ownWords]), [[held.move, 'current', []], [held.threads, 'current', [DARA]], [held.cron, 'current', []]]);
  assert.deepEqual([review.ranking.lead, review.ranking.firstContact, review.ranking.recorded], [{ finding: held.move, title: TITLES.move, namedBy: 'signals' }, { person: LEE, name: 'Lee Marsh', from: 'buying_group' }, undefined]);
  assert.match(review.ranking.note, /When a candidate is first-hand and you lead with one that is not, say in `lead\.setAside` what the record shows for that/);

  // Held in code: the earlier outcome cannot be recorded as it was. Leading with the migration, by naming
  // it or by citing it alone, passes over the CTO's own words, and so does citing nothing.
  const OWED = /the account holds a finding a published person wrote about their own work, which a rep can raise with that person today: “[^”]+” \(in the words of Dara Quill, latest source \d{4}-\d\d-\d\d\)/;
  await assert.rejects(recommend(K, { person: LEE, message: leeNote, findings: [held.move] }), OWED);
  await assert.rejects(recommend(K, { person: LEE, message: leeNote, findings: [held.move, held.threads], lead: { finding: held.move, why: 'The migration names its owners and is work the team has to carry.' } }), OWED);
  await assert.rejects(recommend(K, { person: LEE, message: leeNote }), /leads with no finding a rep can raise today, and the account holds a finding a published person wrote/);
  // A sentence is not a ground, and neither is a ground the record does not show: the migration falls due
  // on no day, and the CTO's note is no source of it.
  const aside = (over) => recommend(K, { person: LEE, message: leeNote, findings: [held.move, held.threads], lead: { finding: held.move, setAside: [{ finding: held.threads, because: 'It is one person’s set-up, and the migration is the team’s work.', ...over }] } });
  await assert.rejects(aside({}), /That the other work is larger, involves more people, names owners or is rated higher is not a ground/);
  await assert.rejects(aside({ ground: 'deadline' }), /does not fall due on a day still ahead: its `timing` is `current`/);
  await assert.rejects(aside({ ground: 'team_blocker', source: at.THREADS }), /A team’s own word that it is held up has to be one of “[^”]+”’s own sources/);
  await assert.rejects(aside({ ground: 'team_blocker' }), /has to be one of “[^”]+”’s own sources/);
  // The lead is a finding the recommendation cites, and one that can be raised today.
  await assert.rejects(recommend(K, { person: DARA, message: daraNote, findings: [held.threads], lead: { finding: held.move } }), /is named to lead and is not among `findings`/);
  await assert.rejects(recommend(K, { person: DARA, message: daraNote, findings: [held.threads], lead: { finding: 'never-published' } }), /is not a published finding/);
  assert.equal((await readAccount(K)).outreach, undefined);

  // Held in code: whoever said it is who a rep starts with. Naming a colleague on her words takes a reason.
  const onHerWords = 'Lee Marsh keeps the agent set-up the CTO describes running. Ask him which of her threads end up with him.';
  await assert.rejects(recommend(K, { person: LEE, message: onHerWords, findings: [held.threads], lead: { finding: held.threads } }), /is in Dara Quill’s own words, and you recommended Lee Marsh\. Whoever said it at first hand is who the rep starts with/);
  const reason = 'Lee Marsh runs the set-up she describes day to day, and is who would trial anything new.';
  assert.equal((await recommend(K, { person: LEE, message: onHerWords, findings: [held.threads], lead: { finding: held.threads, contactWhy: reason } })).leads, held.threads);
  assert.deepEqual([(await readAccount(K)).outreach.ranking.contactWhy, signals.firstContact(await readAccount(K))], [reason, { person: LEE, from: 'recommendation' }]);

  // The caller's, and held to the record: a team's own word that it is held up can still put the migration
  // first. The research adds the page that says so to the migration, the agent names that page, and it is
  // saved with its passage beside the decision.
  await publish(K, { id: held.move, title: TITLES.move, summary: 'The engineering blog says the queue team is moving the production queue to a new store, and that each tier stalls on latency tuning.', kind: 'Migration', strength: 'strong', state: 'open', usefulDays: 60, people: [{ name: 'Lee Marsh' }], team: 'queue team', forRep: { changes: ['who', 'what'], whose: 'The queue team, with Lee Marsh named on it', action: 'Ask Lee Marsh what the latency tuning is holding up.' }, sources: [cite(at.MOVE, said.move, 'The engineering blog says the queue team is moving the queue.', { date: day(-14) }), cite(at.BLOCKED, said.blocked, 'The engineering blog says each tier stalls on latency tuning.', { date: day(-3) })] });
  const stalled = 'The queue team says every tier stalls and it cannot start the next one.';
  const blocked = await recommend(K, { person: LEE, message: leeNote, findings: [held.move, held.threads], lead: { finding: held.move, setAside: [{ finding: held.threads, because: stalled, ground: 'team_blocker', source: at.BLOCKED }] } });
  assert.deepEqual([blocked.leads, (await readAccount(K)).outreach.ranking.setAside], [held.move, [{ finding: held.threads, because: stalled, ground: 'team_blocker', source: at.BLOCKED, passage: said.blocked, date: day(-3) }]]);
  // And so can a deadline: a day one of the lead's own passages states that is still ahead.
  const DUE = day(10);
  const due = `The old queue is switched off on ${inWords(DUE)}.`;
  web.set(at.PLAN, `# Queue cutover plan\n\n${due}`);
  const cutover = await publish(K, { title: 'The old queue is switched off on a set day', summary: 'The cutover plan sets the day the old queue is switched off, after which every account is on the new store.', kind: 'Deadline', strength: 'moderate', date: DUE, forRep: { changes: ['when'], whose: 'The queue team', action: 'Write before the day the old queue is switched off.' }, sources: [cite(at.PLAN, due, 'The cutover plan sets the day the old queue is switched off.', { date: day(-40) })] });
  assert.equal(cutover.timing.stands, 'due');
  const dated = await recommend(K, { person: LEE, message: leeNote, findings: [cutover.id, held.threads], lead: { finding: cutover.id, setAside: [{ finding: held.threads, because: 'The old queue goes on a stated day that is still ahead.', ground: 'deadline' }] } });
  assert.deepEqual([dated.leads, (await readAccount(K)).outreach.ranking.setAside[0].date], [cutover.id, DUE]);

  // The decision as a careful comparison of this account makes it: the CTO's own words lead, and she is
  // who a rep starts with. It is saved with what the record showed of every finding that stood.
  const saved = await recommend(K, daraLead(held));
  assert.deepEqual([saved.recorded, saved.person, saved.findings, saved.leads], [true, DARA, [held.threads, held.move], held.threads]);
  let account = await readAccount(K);
  const ranking = account.outreach.ranking;
  assert.deepEqual([ranking.lead, ranking.basis, ranking.setAside, ranking.contactWhy, account.outreach.runId], [held.threads, 'research', [{ finding: held.move, because: 'The migration is under way with no day set and nothing said to be blocked.' }], undefined, account.run.id]);
  // `compared` is the set of what stood, each with what the record showed of it. It is saved in the order
  // the findings are held, which moves when one is published again and decides nothing, so it is read
  // here by id. What leads, and the order a rep is shown, are checked below from what each reader returns.
  const byId = (rows) => [...rows].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  assert.deepEqual(byId(ranking.compared.map((entry) => [entry.finding, entry.stands, entry.ownWords, typeof entry.until, typeof entry.latestSource])), byId([[held.move, 'current', [], 'string', 'string'], [held.threads, 'current', [DARA], 'string', 'string'], [held.cron, 'current', [], 'string', 'string'], [cutover.id, 'due', [], 'string', 'string']]));

  // Held in code: every reader takes the lead and the first contact from that record. What the two earlier
  // passes named is saved as they named it, and no longer decides either.
  assert.deepEqual([account.signals.top, account.recommendation.person, signals.namedLead(account), signals.firstContact(account)], [held.move, LEE, held.threads, { person: DARA, from: 'recommendation' }]);
  // The Signals list, as the agents read it and as the page orders it: her finding first, the rest by date.
  const listed = signals.signalsReadback(account).findings.map((entry) => [entry.id, entry.strongest]);
  assert.deepEqual([listed[0], listed.slice(1).some(([, strongest]) => strongest)], [[held.threads, true], false]);
  // The people list: she leads the buying group and is marked as the first contact.
  review = await research.reviewAccount(K);
  assert.deepEqual(review.buyingGroup.map((entry) => [entry.key, entry.firstContact]), [[DARA, true], [LEE, undefined]]);
  assert.deepEqual([review.ranking.lead, review.ranking.firstContact, review.ranking.recorded.lead, review.ranking.recorded.shown], [{ finding: held.threads, title: TITLES.threads, namedBy: 'recommendation' }, { person: DARA, name: 'Dara Quill', from: 'recommendation' }, held.threads, true]);
  // The Slack card: her finding is the signal, and she is who to start with.
  assert.deepEqual(report(account).text.split('\n').slice(1, 3), [TITLES.threads, 'Start with Dara Quill, CTO']);
  await close(K);
  // The drafting brief, read with no run open: the same finding leads, to the same person.
  const brief = await outreach.outreachBrief(K);
  assert.deepEqual([brief.contact.key, brief.findings[0].id, brief.findings[0].strongest, brief.findings.filter((entry) => entry.strongest).length], [DARA, held.threads, true, 1]);

  // ---- Freshness: the lead is read on the day, by the rule every finding is read by
  // Twenty days on, with nothing researched and nothing saved, her note has run out of its fourteen days
  // and the day the old queue went has passed. The migration, which the research named and which still
  // stands, leads by itself. The recommendation is still the saved one, so she is still who to start with.
  account = await readAccount(K);
  const later = Date.now() + 20 * 864e5;
  assert.deepEqual([signals.leadFinding(signals.standingSignals(account), later, signals.namedLead(account, later)).id, signals.firstContact(account, later).person, signals.signalsReadback(account, later).findings[0].id], [held.move, DARA, held.move]);

  // ---- Retired evidence: what rested on a retired finding names neither a lead nor a first contact
  await admit(K);
  await retire(K, { findings: [{ id: held.threads, reason: 'She wrote later that she settled on one set-up, so nothing is left for a rep to raise.' }] });
  await finish(K, { top: held.move, stopReason: 'Ran every lane again and put each held finding to the test.' });
  account = await readAccount(K);
  // Held in code: the recommendation is on the record as it was saved, and is withheld whole, so its lead
  // is no longer asked and its person is no longer the first contact. The research's finding leads, and
  // the buying-group pass's contact stands, until the account agent records one again.
  assert.deepEqual([account.outreach.person, account.outreach.ranking.lead, signals.standingOutreach(account).message, signals.namedLead(account), signals.firstContact(account)], [DARA, held.threads, undefined, undefined, { person: LEE, from: 'buying_group' }]);
  const card = report(account).text;
  assert.deepEqual([card.includes(TITLES.move), card.includes('Start with Lee Marsh'), card.includes('Dara Quill'), card.includes(TITLES.threads)], [true, true, false, false]);
  await research.settleRun(K, 'cancelled');
});

// ---------------------------------------------------------------- Deciding again for a saved account
const L = 'saved.example.com';
const THROUGH = { provider: 'Prose', status: 'kept', at: AT, asks: 1, parts: { email: { result: 'unchanged' }, linkedin: { result: 'unchanged' } } };

test('a saved account is decided again with no research run: nothing can be looked up, the findings are untouched, and a draft for the earlier recommendation is not sent', async () => {
  const held = await researched(L, 'Saville Queues');
  // The recommendation as it was saved before the two were one decision: the engineer, on the migration,
  // with no comparison beside it.
  await updateAccount(L, (account) => void (account.outreach = { person: LEE, message: leeNote, findings: [held.move], at: AT, runId: account.run.id }));
  await close(L);
  const before = await readAccount(L);
  // A draft written for that recommendation, which has come through Prose and could be sent.
  const draftsFile = join(process.env.ACCOUNT_STORE_DIR, 'outreach', L + '.json');
  mkdirSync(dirname(draftsFile), { recursive: true });
  writeFileSync(draftsFile, JSON.stringify({ domain: L, drafts: [{ id: `${LEE}-v1`, person: LEE, version: 1, recommendationKey: signals.recommendationKey(signals.savedOutreach(before, LEE)), at: AT, to: { name: 'Lee Marsh', title: 'Staff Engineer' }, email: { subject: 'A question about the queue move', body: 'Lee, a question about the tiers that are left.' }, linkedin: 'Lee, a short note about the queue move.', findings: [held.move], feedback: [], polish: THROUGH }], requests: [] }, null, 2));
  const savedDrafts = readFileSync(draftsFile, 'utf8');

  // ---- Read back before: what each place a rep reads shows, from the record as it was saved
  const was = await rankingOf(L);
  assert.deepEqual([was.lead, was.firstContact, was.recorded, typeof was.notRanked], [{ finding: held.move, title: TITLES.move, namedBy: 'signals' }, { person: LEE, name: 'Lee Marsh', from: 'buying_group' }, undefined, 'string']);
  assert.deepEqual([was.surfaces.signals[0], was.surfaces.slack.slice(1, 3), was.surfaces.overview.person, was.surfaces.people.firstContact, was.surfaces.draft], [{ id: held.move, title: TITLES.move, leads: true }, [TITLES.move, 'Start with Lee Marsh, Staff Engineer'], LEE, LEE, { ready: true, id: `${LEE}-v1` }]);
  assert.deepEqual([(await outreach.latestDraft(L)).ready, (await outreach.outreachContact(L)).person], [true, LEE]);
  assert.equal(await rankingOf('nobody.example.com'), null);

  // ---- Asking for it
  // Held in code: with no run and no re-evaluation open, nothing is recorded.
  await assert.rejects(recommend(L, daraLead(held)), /No research run is open for saved\.example\.com/);
  const sent = [];
  const deliver = async (message, id) => (sent.push({ message, id }), { sessionId: 'session-1' });
  // It is the agent's judgement, so a server with no model starts none, and it never creates an account.
  process.env.RESEARCH_MODEL = 'scripted';
  assert.deepEqual([(await startReevaluation(L, deliver)).status, sent.length], [503, 0]);
  process.env.RESEARCH_MODEL = 'openai/gpt-6.2-sol';
  assert.deepEqual([(await startReevaluation('nobody.example.com', deliver)).status, sent.length], [404, 0]);
  const asked = await startReevaluation(L, deliver);
  assert.deepEqual([asked.ok, asked.started, asked.sessionId, sent.length, sent[0].id, reevaluationKey(asked.id)], [true, true, 'session-1', 1, asked.id, 'reevaluation:' + asked.id]);
  assert.equal(sent[0].message, reevaluationRequest(L));
  assert.match(sent[0].message, /^Re-evaluate the recommended outreach for the saved account at domain saved\.example\.com\. This is not research and no run is open: look nothing up, delegate to nobody and draft nothing\. Call review_account/);
  // A second request while it is open joins it and sends nothing.
  assert.deepEqual([await startReevaluation(L, deliver), sent.length], [{ ok: true, started: false, domain: L, id: asked.id }, 1]);
  let account = await readAccount(L);
  assert.deepEqual([account.reevaluation.id, account.reevaluation.before, account.reevaluation.sessionId, account.reevaluation.closedAt, signals.reevaluating(account)], [asked.id, { person: LEE, lead: held.move, findings: [held.move] }, 'session-1', undefined, true]);

  // ---- What it lets through, and what it does not
  // Held in code: it is no research run. The run is as it closed, so every lookup, read and publish is
  // refused as it is for any account with no run open, and nothing is spent.
  assert.deepEqual([account.run.id, account.run.status, account.run.finishedAt, account.run.lookups, account.history], [before.run.id, 'completed', before.run.finishedAt, before.run.lookups, before.history]);
  const NO_RUN = /No research run is open for saved\.example\.com/;
  await assert.rejects(research.resolveAccount(L), NO_RUN);
  await assert.rejects(research.findPeople(L, { question: 'Who runs the platform team?', roles: ['Platform Engineering'] }), NO_RUN);
  await assert.rejects(research.enrichContact(L, DARA, ['email']), NO_RUN);
  await assert.rejects(research.readReportingTree(L), NO_RUN);
  await assert.rejects(signals.readSource(L, held.at.MOVE, deps), NO_RUN);
  await assert.rejects(publish(L, { title: 'A finding nobody researched in this turn', summary: 'Tried inside a re-evaluation, to show that publishing a finding is refused there.', kind: 'Engineering work', strength: 'weak', forRep: { changes: ['what'], whose: 'Nobody in particular', action: 'Nothing: this is tried to show the refusal.' }, sources: [cite(held.at.MOVE, said.move, 'The engineering blog says the queue is moving.')] }), NO_RUN);
  await assert.rejects(retire(L, { findings: [{ id: held.cron, reason: 'Tried inside a re-evaluation, to show that it is refused.' }] }), NO_RUN);
  await assert.rejects(finish(L, { top: held.threads, stopReason: 'Tried inside a re-evaluation, to show that it is refused.' }), NO_RUN);
  // The account agent reads the record, and is told what kind of turn this is.
  const review = await research.reviewAccount(L);
  assert.deepEqual([review.run.open, review.outstanding, review.ranking.reevaluation.open, review.ranking.candidates.map((entry) => entry.ownWords)], [false, [], true, [[], [DARA], []]]);
  assert.match(review.note, /a re-evaluation of the saved record is\. Nothing can be looked up\. recommend_outreach records the recommendation again/);
  // Held in code: the one thing it records is held to the same comparison as in a research run. Its own
  // turn records it, under the id the request was delivered with (the next test holds who cannot).
  await assert.rejects(recommendAs(asked.id)(L, { person: LEE, message: leeNote, findings: [held.move] }), /in the words of Dara Quill/);
  assert.deepEqual((await readAccount(L)).outreach, before.outreach);
  const saved = await recommendAs(asked.id)(L, daraLead(held));
  assert.deepEqual([saved.person, saved.leads], [DARA, held.threads]);
  account = await readAccount(L);
  assert.deepEqual([account.outreach.person, account.outreach.ranking.lead, account.outreach.ranking.basis, account.outreach.runId, typeof account.reevaluation.recordedAt], [DARA, held.threads, 'reevaluation', asked.id, 'string']);

  // ---- How it ends
  // A research turn names its run when it ends, and a run's id closes no re-evaluation.
  assert.equal(await settleReevaluation(L, before.run.id, 'completed'), null);
  assert.equal((await readAccount(L)).reevaluation.closedAt, undefined);
  await settleReevaluation(L, asked.id, 'completed', { summary: 'Dara Quill is the first contact, on her own account of her agent threads.' });
  account = await readAccount(L);
  assert.deepEqual([account.reevaluation.outcome, typeof account.reevaluation.closedAt, account.reevaluation.summary, signals.reevaluating(account)], ['recorded', 'string', 'Dara Quill is the first contact, on her own account of her agent threads.', false]);
  // Closed, it records nothing more, and closing it again changes nothing.
  await assert.rejects(recommend(L, { person: LEE, message: leeNote, findings: [held.move, held.threads], lead: { finding: held.threads, contactWhy: 'Tried after the re-evaluation closed, to show that it is refused.' } }), NO_RUN);
  assert.equal(await settleReevaluation(L, asked.id, 'failed', { error: 'A late end.' }), null);

  // Held in code: nothing but the recommendation and the note of the re-evaluation changed. Every finding,
  // source, person and the two earlier passes' own choices are as the research left them.
  assert.deepEqual([account.signals, account.people, account.recommendation, account.identity, account.searches, account.coverage], [before.signals, before.people, before.recommendation, before.identity, before.searches, before.coverage]);
  assert.deepEqual([account.signals.top, account.signals.findings.map((entry) => entry.confirmedAt)], [held.move, before.signals.findings.map((entry) => entry.confirmedAt)]);

  // ---- Read back after: one decision, on every place a rep reads
  const now = await rankingOf(L);
  assert.deepEqual([now.lead, now.firstContact, now.recorded.lead, now.recorded.basis, now.recorded.shown, now.notRanked, now.reevaluation.outcome, now.reevaluation.open], [{ finding: held.threads, title: TITLES.threads, namedBy: 'recommendation' }, { person: DARA, name: 'Dara Quill', from: 'recommendation' }, held.threads, 'reevaluation', true, undefined, 'recorded', false]);
  assert.deepEqual([now.surfaces.signals[0], now.surfaces.slack.slice(1, 3), now.surfaces.overview.person, now.surfaces.overview.message, now.surfaces.overview.findings, now.surfaces.people.firstContact], [{ id: held.threads, title: TITLES.threads, leads: true }, [TITLES.threads, 'Start with Dara Quill, CTO'], DARA, daraNote, [held.threads, held.move], DARA]);
  assert.equal(now.surfaces.signals.filter((entry) => entry.leads).length, 1);
  // Held in code: the draft written for the engineer is not hers and not the recommendation's any more. It
  // is kept, is not sent, and no longer says who “him” is: the person the record recommends now does.
  assert.equal(readFileSync(draftsFile, 'utf8'), savedDrafts);
  assert.deepEqual([now.surfaces.draft.ready, /^No draft is saved for “dara-quill”/.test(now.surfaces.draft.note)], [false, true]);
  const stale = await outreach.latestDraft(L, LEE);
  assert.deepEqual([stale.ready, /^The latest draft to Lee Marsh is not sent\. It was written for a recommendation that has since changed or been withdrawn\./.test(stale.note)], [false, true]);
  assert.deepEqual([(await outreach.latestDraft(L)).ready, (await outreach.outreachContact(L)).person], [false, DARA]);

  // ---- When it stands aside, and when it stops waiting
  // Research records the recommendation itself, so nothing is re-evaluated while a run is open.
  await admit(L);
  const refused = await startReevaluation(L, deliver);
  assert.deepEqual([refused.ok, refused.status, /^Research is open for saved\.example\.com, and it records the recommended outreach itself/.test(refused.error), sent.length], [false, 409, true, 1]);
  await research.settleRun(L, 'cancelled');
  // A delivery that fails closes what it opened, and says so.
  const failed = await startReevaluation(L, async () => assert.fail('the session is not reachable'));
  account = await readAccount(L);
  assert.deepEqual([failed.ok, failed.status, account.reevaluation.outcome, signals.reevaluating(account), account.outreach.person], [false, 502, 'failed', false, DARA]);
  // One whose turn never reported an end is read as closed after fifteen minutes.
  const left = { reevaluation: { id: 'left-open', startedAt: '2026-12-09T10:00:00.000Z', before: {} } };
  const started = Date.parse(left.reevaluation.startedAt);
  assert.deepEqual([signals.REEVALUATION_OPEN_MS, signals.reevaluating(left, started + 60_000), signals.reevaluating(left, started + signals.REEVALUATION_OPEN_MS), signals.reevaluating({})], [15 * 60_000, true, false, false]);
  delete process.env.RESEARCH_MODEL;
});

// ---------------------------------------------------------------- A re-evaluation's turn that outlives it
const M = 'late.example.com';

test('each turn records only as what it was started for: a re-evaluation’s turn that outlives it records nothing in the research run that follows', async () => {
  const held = await researched(M, 'Lately Queues');
  await close(M);
  const first = (await readAccount(M)).run.id;
  process.env.RESEARCH_MODEL = 'openai/gpt-6.2-sol';
  try {
    const asked = await startReevaluation(M, async () => ({ sessionId: 'session-late' }));
    assert.deepEqual([asked.ok, asked.started], [true, true]);
    // Its turn, as the tool calls for it: every call carries the re-evaluation's id.
    const late = recommendAs(asked.id);

    // ---- While it is open, only its own turn records in it
    // Held in code: a call that carries no id, as from a session on another channel, and one that carries
    // another, as from a research turn that ended late, record nothing.
    // Each refusal is checked as the whole of the error's own message: assert.rejects puts a pattern to
    // the error as a string, which begins with its name.
    const says = (pattern) => (error) => (assert.match(error.message, pattern), true);
    const NOT_ITS_TURN = says(/^No research run is open for late\.example\.com\. A re-evaluation of the saved record is open, and only its own turn records in it\.$/);
    await assert.rejects(recommend(M, daraLead(held)), NOT_ITS_TURN);
    await assert.rejects(recommendAs(first)(M, daraLead(held)), NOT_ITS_TURN);
    await assert.rejects(recommendAs('never-asked-for')(M, daraLead(held)), NOT_ITS_TURN);
    assert.deepEqual([(await readAccount(M)).outreach, (await readAccount(M)).reevaluation.recordedAt], [undefined, undefined]);

    // ---- Its turn never reports an end, and its fifteen minutes run out
    // The note is still open on the record, as nothing closed it. It is read as ended.
    await updateAccount(M, (account) => void (account.reevaluation = { ...account.reevaluation, startedAt: new Date(Date.now() - signals.REEVALUATION_OPEN_MS).toISOString() }));
    let account = await readAccount(M);
    assert.deepEqual([account.reevaluation.id, account.reevaluation.closedAt, signals.reevaluating(account)], [asked.id, undefined, false]);
    const OVER = says(/^This turn was asked to re-evaluate late\.example\.com, and that re-evaluation is over: its turn was closed, or its time ran out\. Nothing was recorded, and what the account holds now stands\. Ask for the re-evaluation again\.$/);
    await assert.rejects(late(M, daraLead(held)), OVER);

    // ---- Research is admitted, and the old turn is still running
    // A refresh may start once the re-evaluation has run out of time, and one does.
    const admitted = await research.admitRun(M, (kind) => newRun(kind, 'agent', 'test model'), 900_000);
    assert.deepEqual([admitted.admitted, admitted.held, admitted.run.kind], [true, undefined, 'refresh']);
    // Held in code: the old turn records now, with a run open that it did not do. Without its id this was
    // saved as research, in that run. It is refused, and neither the run nor the re-evaluation shows it.
    await assert.rejects(late(M, daraLead(held)), OVER);
    await assert.rejects(late(M, { person: LEE, message: leeNote, findings: [held.move] }), OVER);
    account = await readAccount(M);
    assert.deepEqual([account.outreach, account.reevaluation.recordedAt, account.run.id, account.run.status], [undefined, undefined, admitted.run.id, 'running']);
    // A turn started for the run before this one is refused as well, and so is an id nothing was started for.
    const OTHER_RUN = says(/^This turn was started for another run of late\.example\.com than the one open now, and records nothing in it\.$/);
    await assert.rejects(recommendAs(first)(M, daraLead(held)), OTHER_RUN);
    await assert.rejects(recommendAs('never-asked-for')(M, daraLead(held)), OTHER_RUN);
    assert.equal((await readAccount(M)).outreach, undefined);

    // ---- The run's own turn records, as research
    const saved = await recommendAs(admitted.run.id)(M, daraLead(held));
    account = await readAccount(M);
    assert.deepEqual([saved.leads, account.outreach.person, account.outreach.ranking.basis, account.outreach.runId, account.reevaluation.recordedAt], [held.threads, DARA, 'research', admitted.run.id, undefined]);
    // And a caller with no turn of its own records in the open run as it always did.
    await recommend(M, { person: LEE, message: 'Lee Marsh keeps the agent set-up the CTO describes running. Ask him which of her threads end up with him.', findings: [held.threads], lead: { finding: held.threads, contactWhy: 'Lee Marsh runs the set-up she describes day to day, and is who would trial anything new.' } });
    account = await readAccount(M);
    assert.deepEqual([account.outreach.person, account.outreach.ranking.basis, account.outreach.runId], [LEE, 'research', admitted.run.id]);

    // ---- The old turn ends at last
    // Its end closes the re-evaluation as one that recorded nothing, and leaves the run and what research
    // recorded in it alone. Closed, its id is refused as it was when it had only run out of time.
    await settleReevaluation(M, asked.id, 'completed');
    account = await readAccount(M);
    assert.deepEqual([account.reevaluation.outcome, typeof account.reevaluation.closedAt, account.run.status, account.outreach.person, account.outreach.runId], ['unchanged', 'string', 'running', LEE, admitted.run.id]);
    await assert.rejects(late(M, daraLead(held)), OVER);
    await close(M);
    // With nothing open, a call with no id is told what it always was.
    await assert.rejects(recommend(M, daraLead(held)), says(/^No research run is open for late\.example\.com\.$/));
    await assert.rejects(late(M, daraLead(held)), OVER);
    assert.equal((await readAccount(M)).outreach.person, LEE);
  } finally {
    delete process.env.RESEARCH_MODEL;
  }
});

// The tool file is where the id comes from, and it is no part of what a model can send.
test('the id a recommendation is recorded under is read from the session’s channel, and the tool’s input has no field for it', () => {
  const here = fileURLToPath(new URL('..', import.meta.url));
  const tool = readFileSync(join(here, 'agent', 'tools', 'recommend_outreach.ts'), 'utf8');
  const channel = readFileSync(join(here, 'agent', 'channels', 'research.ts'), 'utf8');
  // The research channel projects the id its message carried, and that id only.
  assert.match(channel, /metadata: \(state\) => \(state\.runId \? \{ runId: state\.runId \} : \{\}\),/);
  // The tool reads it there and hands it to the save, beside the input and never from it.
  assert.match(tool, /const id = ctx\.channel\?\.metadata\?\.runId;/);
  assert.match(tool, /execute: \(\{ domain, \.\.\.outreach \}, ctx\) => recommendOutreach\(domain, outreach, undefined, \{ turnFor: turnFor\(ctx\) \}\),/);
  const fields = Object.keys(signalTools.recommend_outreach.inputSchema.shape);
  for (const name of ['turnFor', 'runId', 'reevaluation', 'run', 'by']) assert.ok(!fields.includes(name), name);
  // A field by such a name in the input is dropped by the schema before the library sees it.
  const parsed = signalTools.recommend_outreach.inputSchema.parse({ domain: M, person: DARA, message: daraNote, turnFor: 'smuggled', runId: 'smuggled', reevaluation: 'smuggled' });
  assert.deepEqual(Object.keys(parsed).sort(), ['domain', 'message', 'person']);
});

// ---------------------------------------------------------------- What the agents are told, and what no code names
test('the agents are told the one rule, a re-evaluation is its own request, and no account is named anywhere', () => {
  const here = fileURLToPath(new URL('..', import.meta.url));
  const read = (...path) => readFileSync(join(here, ...path), 'utf8');
  const root = read('agent', 'instructions.md');
  const guide = read('agent', 'subagents', 'signals', 'instructions.md');
  // The account agent decides the lead when it records, from what the record shows, and is told the two
  // things that can put another finding ahead of a first-hand one.
  assert.match(root, /It is also where the account’s one decision on which finding leads is made, in `lead`/);
  assert.match(root, /\*\*Which finding leads is decided here, once\.\*\* `review_account` returns `ranking`/);
  assert.match(root, /A first-hand finding, in the words of somebody on the account about their own work, leads, and that person is who you recommend/);
  assert.match(root, /A deadline, when your lead’s `timing` is `due`\. Or the team’s own word that it is held up, when one of your lead’s own sources says so and you name that source/);
  assert.match(root, /never get past a refusal by citing nothing/);
  // The buying-group pass's contact is a fallback, and the research's strongest a proposal.
  assert.match(root, /It is who to name when no finding points at somebody else, and it is never a reason to pass over a finding that does/);
  assert.match(root, /The finding `signals` named strongest is its proposal/);
  assert.doesNotMatch(root, /Usually this is the first contact `buying_group` recommended/);
  assert.match(guide, /That one finding is a team’s and the other one person’s does not settle it either/);
  assert.match(guide, /a finding a published person wrote about their own work comes before one that is not first-hand, unless the record shows a deadline still ahead for the other or the team’s own word/);
  // A re-evaluation is not research, and the agent is told what it may call.
  const section = root.slice(root.indexOf('## Re-evaluating a saved account'), root.indexOf('## The daily knowledge check'));
  assert.ok(section.length > 400);
  assert.match(section, /is not a research request\. No run is open and none is needed/);
  assert.match(section, /Call nothing else\. Do not call `resolve_account`, do not delegate to `buying_group`, `signals` or `outreach`, do not ask for enrichment and do not search/);
  assert.match(section, /Publish, retire and confirm nothing/);
  // The tool says the same, and its input names the lead and nothing a rep could send.
  const tool = signalTools.recommend_outreach;
  assert.match(tool.description, /the account’s one decision on which finding a rep raises first and who they start with/);
  // The others kept beside it are decided in the same turn, by their own tool (test/outreach-options.test.mjs).
  assert.match(tool.description, /It works inside a research run, and inside a re-evaluation of a saved account, where it and the others `recommend_outreach_options` keeps beside it are the only things recorded/);
  assert.match(section, /Once it has answered, call `recommend_outreach_options`, as “Other recommendations” above describes\. The first recommendation and the others kept beside it are the only things recorded in this turn/);
  assert.deepEqual(Object.keys(tool.inputSchema.shape.lead.unwrap().shape), ['finding', 'why', 'setAside', 'contactWhy']);
  const parses = (lead) => tool.inputSchema.safeParse({ domain: K, person: DARA, message: daraNote, lead }).success;
  assert.deepEqual([parses({ finding: 'a' }), parses({ finding: 'a', setAside: [{ finding: 'b', because: 'The other work is larger.', ground: 'bigger' }] }), parses({ finding: 'a', setAside: [{ finding: 'b', because: 'The team says it is held up.', ground: 'team_blocker', source: 'https://example.com/blog/held-up' }] }), parses({})], [true, false, true, false]);

  // Only the literal `true` asks for a re-evaluation, so a request that meant one can never start research.
  const channel = read('agent', 'channels', 'research.ts');
  assert.match(channel, /if \(body && 'reevaluate' in body\) \{\s+if \(body\.reevaluate !== true \|\| body\.outreach !== undefined\) return json\(/);
  assert.ok(channel.indexOf("'reevaluate' in body") < channel.indexOf('await startResearch('));
  assert.match(channel, /await settleReevaluation\(domain, own\.runId, 'completed', \{ summary \}\);/);
  // One place opens one, and one records in it.
  const sources = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sources(join(dir, entry.name)) : entry.name.endsWith('.ts') ? [join(dir, entry.name)] : []));
  const files = [...sources(join(here, 'agent')), ...sources(join(here, 'lib'))];
  const naming = (pattern) => files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => file.slice(here.length).replace(/^\//, '')).sort();
  assert.deepEqual(naming(/\bstartReevaluation\(/), ['agent/channels/research.ts', 'lib/reevaluate.ts']);
  assert.deepEqual(naming(/\breevaluating\(/), ['lib/reevaluate.ts', 'lib/research.ts', 'lib/signals.ts']);

  // The rule is the same for every account. None is named in what an agent is told or in the code that
  // holds it, on the agent's side or the page's: the fixture above is in this file alone, and so is every
  // name from the account that showed the fault.
  const webLib = join(here, '..', 'web', 'lib');
  const held = [
    ['account agent instructions', root],
    ['signals instructions', guide],
    ...['finding-end.ts', 'reevaluate.ts', 'research.ts', 'signal-tools.ts', 'signals.ts', 'slack-report.ts', 'store.ts', 'tool-input.ts', 'outreach.ts'].map((name) => ['lib/' + name, read('lib', name)]),
    ['agent/channels/research.ts', channel],
    ...['finding-end.ts', 'live-model.ts', 'live.ts', 'ranking.ts'].map((name) => ['web lib/' + name, readFileSync(join(webLib, name), 'utf8')]),
  ];
  for (const [name, text] of held) assert.doesNotMatch(text, /inngest|farrelly|lambright|\bhermes\b|foundationdb|valkey|scylla|Dara Quill|Lee Marsh|rank\.example|saved\.example/i, name);
});
