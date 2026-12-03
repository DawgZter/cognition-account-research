#!/usr/bin/env node
// Copies saved accounts from this machine's store into the hosted one (the private Vercel Blob store the
// deployed app and agent share), with the portraits their records name. This is how research done locally,
// such as vercel.com and resend.com, stays available once the hosted app researches for itself.
//
// It reads the local files and writes to the hosted store. Nothing is looked up at any provider, and the
// local files are not changed. An account the hosted store already has is left alone unless --force is
// given, so a record researched or refreshed on the server is never replaced by an older local copy.
// Without --write it only reports what it would do.
//
// Usage: BLOB_READ_WRITE_TOKEN=… node scripts/seed-hosted-store.mjs [domain…] [--write] [--force]
//   domain…   the accounts to copy (default: every account in the local store)
//   --write   copy. Without it, list what would be copied.
//   --force   replace an account the hosted store already has
// ACCOUNT_STORE_DIR picks the local store and ACCOUNT_STORE_PREFIX the place in the hosted one, as for the apps.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { normalizeDomain } from '../lib/domain.ts';
import { blobPrefix, storeDir } from '../lib/store.ts';

const args = process.argv.slice(2);
const write = args.includes('--write');
const force = args.includes('--force');
const from = storeDir();
const prefix = blobPrefix();
const token = process.env.BLOB_READ_WRITE_TOKEN;
if (!token) {
  console.error('BLOB_READ_WRITE_TOKEN is not set. Use the token of the private Blob store connected to the project, for this command only.');
  process.exit(2);
}
const named = args.filter((arg) => !arg.startsWith('--')).map((input) => normalizeDomain(input));
const refused = named.filter((result) => !result.ok);
if (refused.length) {
  console.error(refused.map((result) => result.error).join('\n'));
  process.exit(2);
}
const domains = named.length ? named.map((result) => result.domain) : (await readdir(from).catch(() => [])).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
if (!domains.length) {
  console.error('No saved accounts in ' + from + '.');
  process.exit(2);
}

const blob = await import('@vercel/blob');
const access = 'private';
const PHOTO = /^[a-z0-9-]+\.(jpg|png|webp)$/;
const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
console.log(`${write ? 'Copying' : 'Would copy'} from ${from} to the hosted store under “${prefix}/”.${write ? '' : ' Nothing is written without --write.'}`);
let failed = false;
for (const domain of domains) {
  let text;
  let account;
  try {
    text = await readFile(join(from, domain + '.json'), 'utf8');
    account = JSON.parse(text);
  } catch {
    console.log(`${domain}: no readable local record, skipped`);
    failed = true;
    continue;
  }
  if (account.schema !== 1 || account.domain !== domain) {
    console.log(`${domain}: the local record is not a current account document, skipped`);
    failed = true;
    continue;
  }
  if (account.run?.status === 'running' || account.run?.status === 'queued') {
    console.log(`${domain}: research is still open in the local record. Let it finish, then copy it. Skipped`);
    failed = true;
    continue;
  }
  const path = `${prefix}/${domain}.json`;
  const existing = await blob.head(path, { token }).catch((error) => (error instanceof blob.BlobNotFoundError ? null : Promise.reject(error)));
  if (existing && !force) {
    console.log(`${domain}: already in the hosted store (saved ${existing.uploadedAt.toISOString()}), left as it is. Use --force to replace it.`);
    continue;
  }
  const files = [...new Set([...Object.values(account.people ?? {}).filter((person) => person.publishedAt).map((person) => person.photo), ...(account.orgChart?.rows ?? []).map((row) => row.photo)].filter((photo) => photo?.status === 'found' && PHOTO.test(photo.file ?? '')).map((photo) => photo.file))];
  const summary = `${Object.values(account.people ?? {}).filter((person) => person.publishedAt).length} people, ${account.orgChart?.rows?.length ?? 0} org chart rows, ${files.length} portraits`;
  if (!write) {
    console.log(`${domain}: would copy the record (${Math.round(text.length / 1024)} KB) and ${files.length} portraits · ${summary}${existing ? ' · replaces the hosted copy' : ''}`);
    continue;
  }
  // Portraits first, so the record never names an image that is not there yet.
  let copied = 0;
  const missing = [];
  const queue = [...files];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
        const bytes = await readFile(join(from, 'photos', domain, file)).catch(() => null);
        if (!bytes) {
          missing.push(file);
          continue;
        }
        await blob.put(`${prefix}/photos/${domain}/${file}`, bytes, { access, token, contentType: types[file.split('.').at(-1)], addRandomSuffix: false, allowOverwrite: true });
        copied++;
      }
    }),
  );
  await blob.put(path, text, { access, token, contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
  console.log(`${domain}: copied the record and ${copied} of ${files.length} portraits · ${summary}${missing.length ? ` · ${missing.length} portrait files were not on this machine and will show initials` : ''}`);
}
process.exit(failed ? 1 : 0);
