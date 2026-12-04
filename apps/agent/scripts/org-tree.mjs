#!/usr/bin/env node
// Puts The Org's reporting tree into one account that is already saved, without starting research.
//
// With --from it takes the tree from a saved response of The Org's org-chart request, a JSON file with
// the response as the API returned it. Nothing is asked of any provider, so it costs nothing. Without
// --from it reads The Org once for the domain, which needs THE_ORG_API_KEY and is the only call it makes.
//
// It changes the account's reporting tree and nothing else: no person, roster row, contact detail, photo
// or run is added, removed or rewritten, and that is checked before the command reports. It never creates
// an account. It stands aside while research is open for the account, and leaves a tree read more
// recently than the one offered unless --force is given. Without --write it reports what it would save
// and saves nothing. A live read is not made without --write either, so a dry run never spends a call.
//
// Usage: node scripts/org-tree.mjs <domain> [--from <response.json>] [--read-at <date>] [--write] [--force]
//   --from <file>     a saved response of GET /v1.2/companies/org-chart?domain=<domain>&section=orgChart
//   --read-at <date>  when that response was read from The Org (default: when the file was last written)
//   --write           save. Without it, show the tree and what it matches.
//   --force           replace a tree the account holds that was read later than this one
// The account store is chosen as for the apps: the local files (ACCOUNT_STORE_DIR), or the hosted store
// with ACCOUNT_STORE=blob and BLOB_READ_WRITE_TOKEN, under ACCOUNT_STORE_PREFIX.
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { normalizeDomain } from '../lib/domain.ts';
import { seedOrgTree } from '../lib/research.ts';
import { blobPrefix, readAccount, storeDir, storeKind } from '../lib/store.ts';
import { fetchOrgTree, orgTreeEndpoint, parseOrgTree, theOrgStatus } from '../lib/theorg.ts';

const USAGE = 'Usage: node scripts/org-tree.mjs <domain> [--from <response.json>] [--read-at <date>] [--write] [--force]';
const stop = (message, code = 2) => {
  console.error(message);
  process.exit(code);
};
const args = process.argv.slice(2);
const valued = ['--from', '--read-at'];
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const unknown = args.filter((arg) => arg.startsWith('--') && ![...valued, '--write', '--force'].includes(arg));
if (unknown.length) stop(`Unknown option ${unknown.join(', ')}.\n${USAGE}`);
const named = args.filter((arg, at) => !arg.startsWith('--') && !valued.includes(args[at - 1]));
// One account a command, named in full. There is no "every account" form.
if (named.length !== 1) stop(USAGE);
const target = normalizeDomain(named[0]);
if (!target.ok) stop(target.error);
const domain = target.domain;
const write = args.includes('--write');
const force = args.includes('--force');
const file = option('--from');
if (args.includes('--from') && (!file || file.startsWith('--'))) stop('--from needs the path of a saved response.\n' + USAGE);
if (args.includes('--read-at') && !file) stop('--read-at says when a saved response was read, so it needs --from.');

const where = storeKind() === 'blob' ? `the hosted store under “${blobPrefix()}/”` : `the local files in ${storeDir()}`;
const before = await readAccount(domain);
if (!before) stop(`${domain}: no saved account in ${where}. A tree is added to an account research has already made.`, 1);

let result;
let from;
if (file) {
  let body;
  try {
    body = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    stop(`${file} could not be read as JSON: ${String(error?.message ?? error).slice(0, 200)}`);
  }
  const parsed = parseOrgTree(body);
  if (!parsed) stop(`${file} is not a response of The Org’s org-chart request: it has no list of positions under “data”.`);
  if (!parsed.nodes.length) stop(`${file} holds no positions.`, 1);
  const stated = option('--read-at');
  const readAt = stated ? new Date(stated) : (await stat(file)).mtime;
  if (Number.isNaN(readAt.getTime())) stop(`“${stated}” is not a date. Use a form such as 2026-12-08 or 2026-12-08T14:30:00Z.`);
  if (readAt.getTime() > Date.now() + 60_000) stop(`${readAt.toISOString()} is in the future. A response cannot have been read then.`);
  result = { status: 'available', ...parsed, endpoint: orgTreeEndpoint(domain), attempts: 0 };
  from = { origin: 'file', file: basename(file), readAt: readAt.toISOString() };
} else {
  if (!theOrgStatus().ready) stop('THE_ORG_API_KEY is not set. Set it for this command to read The Org, or pass --from with a saved response.');
  if (!write) {
    console.log(`${domain}: would read The Org once for this domain and save the tree to ${where}. Nothing is requested or written without --write.`);
    process.exit(0);
  }
  result = await fetchOrgTree(domain);
  from = { origin: 'api' };
  if (result.status !== 'available') stop(`${domain}: ${result.detail} Nothing was written.`, 1);
}

const outcome = await seedOrgTree(domain, { result, from, write, force });
if (outcome.reason) stop(`${domain}: ${outcome.reason} Nothing was written.`, 1);
const account = outcome.account;
const tree = account.orgTree;

// ---------------------------------------------------------------- What was saved, or would be
const byId = new Map(tree.nodes.map((node) => [node.id, node]));
const managerOf = (node) => (node.managerId && node.managerId !== node.id ? byId.get(node.managerId) : undefined);
const reports = new Map();
for (const node of tree.nodes) if (managerOf(node)) reports.set(node.managerId, [...(reports.get(node.managerId) ?? []), node]);
const label = (node) => `${node.name ?? 'Nobody named'}${node.title ? ', ' + node.title : ''}`;
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const published = Object.values(account.people).filter((person) => person.publishedAt);
const onTree = new Set(tree.nodes.map((node) => node.personKey).filter(Boolean));
const tops = tree.nodes.filter((node) => !managerOf(node));
console.log(`${domain}: ${write ? 'saved to' : 'would save to'} ${where}${write ? '' : '. Nothing is written without --write'}.`);
console.log(`  Source: ${tree.source}, ${from.origin === 'file' ? `seeded from ${from.file}, read ${tree.checkedAt}` : `read ${tree.checkedAt}`}`);
console.log(`  ${count(tree.nodes.length, 'position')}, ${count(tree.nodes.length - tops.length, 'reporting line')}, ${count(tops.length, 'position')} with no manager stated or none in the response`);
// The tree as it will be drawn, for a look before writing. A large one is summarised by its top.
const seen = new Set();
const lines = [];
const draw = (node, depth) => {
  if (seen.has(node.id) || lines.length >= 80) return;
  seen.add(node.id);
  lines.push(`  ${'  '.repeat(depth)}${depth ? '└ ' : ''}${label(node)}${node.personKey ? '  [person: ' + node.personKey + ']' : node.rowId ? '  [roster row]' : ''}`);
  for (const child of reports.get(node.id) ?? []) draw(child, depth + 1);
};
for (const top of tops) draw(top, 0);
console.log(lines.join('\n') + (seen.size < tree.nodes.length ? `\n  … and ${tree.nodes.length - seen.size} more` : ''));
console.log(`  Matched by whole name: ${count(onTree.size, 'person', 'people')} already on the account, ${count(tree.nodes.filter((node) => node.rowId).length, 'roster row')}`);
const missing = published.filter((person) => !onTree.has(person.key));
if (missing.length) console.log(`  In the buying group and not on the tree, so shown without a reporting line: ${missing.map((person) => person.name).join(', ')}`);

// Everything but the tree is as it was: the record is compared with the one read before the write.
const rest = (record) => {
  const copy = structuredClone(record);
  delete copy.orgTree;
  delete copy.updatedAt;
  delete copy.run.updatedAt;
  return JSON.stringify(copy);
};
if (rest(account) !== rest(before)) stop(`${domain}: something other than the reporting tree differs from the record read before the ${write ? 'write' : 'preview'}. ${write ? 'Another writer may have changed the account at the same moment. Check the account page.' : 'Nothing was written.'}`, 1);
console.log(`  Unchanged: ${count(published.length, 'published person', 'published people')}, ${count(Object.keys(account.people).length, 'person', 'people')} found, ${count(account.orgChart.rows.length, 'roster row')}, every contact detail, photo and run.`);
