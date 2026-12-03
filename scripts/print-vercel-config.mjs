#!/usr/bin/env node
// Prints the service graph vercel.ts hands to Vercel, to read before a deploy. Needs `npm run setup` first.
// Usage: npm run vercel:config
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
process.chdir(root);
const { default: config } = await import(pathToFileURL(join(root, 'vercel.ts')).href);
console.log(JSON.stringify(config, null, 2));
