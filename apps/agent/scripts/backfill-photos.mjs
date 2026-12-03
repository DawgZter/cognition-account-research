#!/usr/bin/env node
// Finds profile photos for saved accounts without starting a research run: first the published people,
// then everyone on the org chart, 25 names to a batch. Nothing else is looked up again, and a row that
// was already settled is skipped, so the command can be stopped and run again to carry on.
// Usage: node scripts/backfill-photos.mjs <domain> [domain…] [--batches N] [--gaps N] [--people-only]
//   --batches N   org chart batches to run per account (default: all that remain)
//   --gaps N      Context.dev lookups for rows the index did not settle (default 0)
import { normalizeDomain } from '../lib/domain.ts';
import { enrichOrgPhotos, lookUpPhoto, orgPhotoCounts } from '../lib/research.ts';
import { readAccount } from '../lib/store.ts';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : undefined);
const domains = args.filter((arg, at) => !arg.startsWith('--') && !['--batches', '--gaps'].includes(args[at - 1])).map((input) => normalizeDomain(input)).filter((result) => result.ok).map((result) => result.domain);
if (!domains.length) {
  console.error('Usage: node scripts/backfill-photos.mjs <domain> [domain…] [--batches N] [--gaps N] [--people-only]');
  process.exit(2);
}
for (const domain of domains) {
  const account = await readAccount(domain);
  if (!account) {
    console.log(`${domain}: no saved account`);
    continue;
  }
  if (account.run.status === 'running' || account.run.status === 'queued') {
    console.log(`${domain}: research is running, skipped`);
    continue;
  }
  for (const person of Object.values(account.people).filter((entry) => entry.publishedAt)) {
    if (person.photo?.status === 'found') continue;
    const photo = await lookUpPhoto(domain, person.key);
    console.log(`${domain}: ${person.name}: ${photo.status}${photo.file ? ' → ' + photo.file : ''}${photo.status === 'found' ? ' (' + photo.source + ')' : photo.detail ? ' (' + photo.detail + ')' : ''}`);
  }
  if (args.includes('--people-only')) continue;
  const before = orgPhotoCounts(account);
  console.log(`${domain}: org chart: ${before.total} people, ${before.found} with a photo, ${before.waiting} to look up`);
  const result = await enrichOrgPhotos(domain, {
    maxBatches: option('--batches'),
    gapLookups: option('--gaps') ?? 0,
    onBatch: (counts) => console.log(`${domain}: org chart: ${counts.found} with a photo, ${counts.waiting} to look up`),
  });
  console.log(`${domain}: org chart: ${result.found} of ${result.total} have a photo after ${result.batches} ${result.batches === 1 ? 'batch' : 'batches'}${result.waiting ? `, ${result.waiting} still to look up` : ''} · ${result.credits.toFixed(2)} Deepline credits${result.error ? ' · stopped: ' + result.error : ''}`);
}
