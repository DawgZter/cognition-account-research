import { readFile, writeFile } from 'node:fs/promises';
const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const [html, cards, app] = await Promise.all([read('index.html'), read('../lib/cards.mjs'), read('app.js')]);
await writeFile(process.argv[2] ?? 'slack-preview.html', html.replace('/* PAYLOAD */', () => cards.replace(/^export /gm,'') + '\n' + app));
