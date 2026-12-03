#!/usr/bin/env node
// Saves a profile photo a person confirmed on the LinkedIn profile itself, for when no provider returns one.
// The JSON file names the profile, the name on it and the photo link. The link is used once to copy the
// image into the account store and is not kept anywhere.
// Usage: node scripts/confirm-photo.mjs <domain> <person key> <confirmed.json>
//   { "profile": "https://www.linkedin.com/in/…", "name": "First Last", "photo_url": "https://media.licdn.com/…", "source": "…" }
import { readFileSync } from 'node:fs';
import { normalizeDomain } from '../lib/domain.ts';
import { saveConfirmedPhoto } from '../lib/research.ts';

const [domainInput, key, file] = process.argv.slice(2);
const domain = normalizeDomain(domainInput);
if (!domain.ok || !key || !file) {
  console.error('Usage: node scripts/confirm-photo.mjs <domain> <person key> <confirmed.json>');
  process.exit(2);
}
try {
  const photo = await saveConfirmedPhoto(domain.domain, key, JSON.parse(readFileSync(file, 'utf8')));
  console.log(`${domain.domain}: ${key}: ${photo.status} → ${photo.file} (${photo.source})`);
} catch (error) {
  console.error(`${domain.domain}: ${key}: not saved. ${error.message}`);
  process.exit(1);
}
