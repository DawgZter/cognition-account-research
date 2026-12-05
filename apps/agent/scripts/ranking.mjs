#!/usr/bin/env node
// Reads back which finding leads one saved account and who a rep starts with, from the saved record.
//
// It prints what the account agent last decided and the comparison it recorded, the findings a rep can
// raise today with whose own words each is in, and what each place a rep reads would show: the Signals
// list, the overview's recommended outreach and the others its pager steps through after it, the first
// contact on the people list, the Slack card, and whether a draft may be shown for the person
// recommended. It is the same reading the agent's
// `GET /eve/v1/research?domain=` returns (rankingOf in lib/reevaluate.ts).
//
// It only reads. No provider is asked, no model is called, and nothing is written, so it is safe to run
// against any store, before and after a re-evaluation or a refresh. It decides nothing: which finding
// leads is the account agent's judgement, made in a research run or a re-evaluation.
//
// Usage: node scripts/ranking.mjs <domain> [--at <date>] [--json]
//   --at <date>  read the record as of that day, such as 2026-12-20, to see what leads once findings age
//   --json       print the whole readback as JSON and nothing else
// The account store is chosen as for the apps: the local files (ACCOUNT_STORE_DIR), or the hosted store
// with ACCOUNT_STORE=blob and BLOB_READ_WRITE_TOKEN, under ACCOUNT_STORE_PREFIX.
import { normalizeDomain } from '../lib/domain.ts';
import { rankingOf } from '../lib/reevaluate.ts';
import { blobPrefix, storeDir, storeKind } from '../lib/store.ts';

const USAGE = 'Usage: node scripts/ranking.mjs <domain> [--at <date>] [--json]';
const stop = (message, code = 2) => {
  console.error(message);
  process.exit(code);
};
const args = process.argv.slice(2);
const unknown = args.filter((arg) => arg.startsWith('--') && !['--at', '--json'].includes(arg));
if (unknown.length) stop(`Unknown option ${unknown.join(', ')}.\n${USAGE}`);
const named = args.filter((arg, at) => !arg.startsWith('--') && args[at - 1] !== '--at');
// One account a command, named in full. There is no "every account" form.
if (named.length !== 1) stop(USAGE);
const target = normalizeDomain(named[0]);
if (!target.ok) stop(target.error);
const domain = target.domain;
const stated = args.includes('--at') ? args[args.indexOf('--at') + 1] : undefined;
if (args.includes('--at') && (!stated || stated.startsWith('--'))) stop('--at needs a day, such as 2026-12-20.\n' + USAGE);
const nowMs = stated ? Date.parse(stated) : Date.now();
if (Number.isNaN(nowMs)) stop(`“${stated}” is not a date. Use a form such as 2026-12-20 or 2026-12-20T14:30:00Z.`);

const where = storeKind() === 'blob' ? `the hosted store under “${blobPrefix()}/”` : `the local files in ${storeDir()}`;
const read = await rankingOf(domain, nowMs);
if (!read) stop(`${domain}: no saved account in ${where}.`, 1);
if (args.includes('--json')) {
  console.log(JSON.stringify(read, null, 2));
  process.exit(0);
}

const titleOf = new Map(read.surfaces.signals.map((entry) => [entry.id, entry.title]));
const who = (keys) => (keys.length ? keys.join(', ') : 'nobody on the account');
console.log(`${domain}: read from ${where}, as of ${read.readAt}. Nothing was asked of a provider and nothing was written.`);
console.log(`  Latest research run: ${read.run.kind}, ${read.run.status}${read.run.finishedAt ? ', finished ' + read.run.finishedAt : ''}`);
console.log(`  Lead finding: ${read.lead ? `${read.lead.title}  [${read.lead.finding}], named by ${read.lead.namedBy.replace('_', ' ')}` : 'none. No finding stands today.'}`);
console.log(`  First contact: ${read.firstContact ? `${read.firstContact.name}  [${read.firstContact.person}], from the ${read.firstContact.from.replace('_', '-')}` : 'none'}`);
console.log('  Findings a rep can raise today:');
for (const entry of read.candidates) console.log(`    ${entry.stands}${entry.until ? ' until ' + entry.until.slice(0, 10) : ''} · latest source ${entry.latestSource ?? 'undated'} · first-hand from ${who(entry.ownWords)} · ${titleOf.get(entry.finding) ?? entry.finding}`);
if (!read.candidates.length) console.log('    none');
if (read.recorded) {
  const decided = read.recorded;
  console.log(`  Recorded decision (${decided.basis}, ${decided.at}${decided.shown ? '' : ', not shown: the recommendation is withheld'}):`);
  console.log(`    recommends ${decided.person}, leading with ${decided.lead ?? 'no finding'}${decided.why ? ': ' + decided.why : ''}`);
  for (const entry of decided.setAside ?? []) console.log(`    set aside ${entry.finding}${entry.ground ? ` on ${entry.ground.replace('_', ' ')}${entry.source ? ' (' + entry.source + ')' : entry.date ? ' (' + entry.date + ')' : ''}` : ''}: ${entry.because}${entry.passage ? `\n      the passage named: “${entry.passage}”` : ''}`);
  if (decided.contactWhy) console.log(`    the person is not the one whose words lead: ${decided.contactWhy}`);
} else if (read.notRanked) console.log(`  Recorded decision: none. ${read.notRanked}`);
else console.log('  Recorded decision: none. No recommendation is saved.');
if (read.reevaluation)
  console.log(
    `  Latest re-evaluation: ${read.reevaluation.open ? 'open' : (read.reevaluation.outcome ?? 'ended with no outcome reported')}, started ${read.reevaluation.startedAt}. Before it: first contact ${read.reevaluation.before.person ?? 'none'}, lead ${read.reevaluation.before.lead ?? 'none'}, others shown ${read.reevaluation.before.others?.join(', ') ?? 'none'}. ${
      read.reevaluation.othersRecordedAt ? `Its turn decided the others again at ${read.reevaluation.othersRecordedAt}.` : 'Its turn has not decided the others again, so they are as an earlier turn kept them.'
    }${read.reevaluation.error ? ' ' + read.reevaluation.error : ''}`,
  );
console.log('  What a rep reads:');
console.log(`    Signals       ${read.surfaces.signals.map((entry) => (entry.leads ? '▸ ' : '') + entry.title).join('  |  ') || 'no finding'}`);
console.log(`    Overview      ${read.surfaces.overview ? `${read.surfaces.overview.name}: ${read.surfaces.overview.message}${read.surfaces.overview.whyNow ? '  Why now: ' + read.surfaces.overview.whyNow : ''}` : read.surfaces.overviewWithheld ? 'no recommendation shown. ' + read.surfaces.overviewWithheld : 'no recommendation'}`);
// The others the overview's pager steps through after the first. With none, the block has no pager.
const kept = read.surfaces.othersSaved;
console.log(
  `    Others        ${read.surfaces.others.length ? read.surfaces.others.map((entry) => `${entry.name} [${entry.findings.join(', ')}]`).join('  |  ') : 'none, so the overview shows no pager'}${
    kept && kept.saved !== kept.shown ? `  (${kept.saved} saved, ${kept.shown} shown: the rest are for the first contact, for somebody no longer published, or withheld)` : ''
  }`,
);
console.log(`    People        ${read.surfaces.people ? 'first contact ' + read.surfaces.people.name : 'no first contact marked'}`);
console.log(`    Slack card    ${read.surfaces.slack.join('  |  ')}`);
console.log(`    Draft         ${read.surfaces.draft ? (read.surfaces.draft.ready ? 'a draft for this recommendation may be shown and sent (' + read.surfaces.draft.id + ')' : read.surfaces.draft.note) : 'no recommendation to draft from'}`);
// The four have to agree. When the recorded decision is shown, the lead on Signals is the one it leads
// with while that finding stands, and the person on the overview, the people list and the card is the one.
const people = new Set([read.surfaces.overview?.person, read.surfaces.people?.firstContact].filter(Boolean));
if (read.recorded?.shown && people.size > 1) stop(`${domain}: the overview and the people list name different people. That is a fault in how the record is read. Report it.`, 1);
