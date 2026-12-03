#!/usr/bin/env node
// Starts the research agent and the account pages together, wired to each other and to one account store.
// Usage: npm run dev            (agent on 4317, pages on 3000)
//        AGENT_PORT=… WEB_PORT=… ACCOUNT_STORE_DIR=… npm run dev
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const agentDir = join(root, 'apps', 'agent');
const webDir = join(root, 'apps', 'web');
const agentPort = process.env.AGENT_PORT || '4317';
const webPort = process.env.WEB_PORT || '3000';
const store = process.env.ACCOUNT_STORE_DIR || join(root, 'work', 'accounts');

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Node 24 or newer is required. This is ' + process.version + '.');
  process.exit(1);
}
for (const dir of [agentDir, webDir])
  if (!existsSync(join(dir, 'node_modules'))) {
    console.error('Dependencies are missing in ' + dir + '. Run “npm run setup” first.');
    process.exit(1);
  }

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

function start(name, cwd, command, args, env) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (data) => {
      for (const line of String(data).split('\n')) if (line.trim()) console.log(`[${name}] ${line}`);
    });
  child.on('exit', (code) => {
    if (!stopping) console.error(`[${name}] stopped${code ? ' with code ' + code : ''}.`);
    stop(code ?? 1);
  });
  children.push(child);
  return child;
}
const healthy = (url) =>
  fetch(url + '/eve/v1/health', { signal: AbortSignal.timeout(1500) }).then(
    (response) => response.ok,
    () => false,
  );

// Eve allows one dev server per agent. If one is already up, use it instead of failing to start another.
let agentUrl = null;
try {
  const recorded = JSON.parse(readFileSync(join(agentDir, '.eve', 'dev-server-state.v1.json'), 'utf8')).url.replace(/\/$/, '');
  if (await healthy(recorded)) agentUrl = recorded;
} catch {
  /* No dev server has run for the agent. */
}
if (agentUrl) console.log(`Using the agent already running at ${agentUrl}. It keeps its own settings and account store.`);
else {
  agentUrl = 'http://127.0.0.1:' + agentPort;
  // Each account keeps one agent session. --resume wakes the sessions an earlier `npm run dev` left, so a
  // refresh after a restart continues the account's session instead of being refused as dormant.
  start('agent', agentDir, join(agentDir, 'node_modules', '.bin', 'eve'), ['dev', '--no-ui', '--no-default-extensions', '--resume', '--host', '127.0.0.1', '--port', agentPort], { ACCOUNT_STORE_DIR: store });
  for (let i = 0; i < 120 && !stopping && !(await healthy(agentUrl)); i++) await sleep(500);
}
if (!stopping) {
  const state = await fetch(agentUrl + '/eve/v1/research', { signal: AbortSignal.timeout(5000) }).then((r) => r.json(), () => null);
  start('web', webDir, join(webDir, 'node_modules', '.bin', 'next'), ['dev', '--hostname', '127.0.0.1', '--port', webPort], { AGENT_URL: agentUrl, ACCOUNT_STORE_DIR: store });
  console.log(
    [
      '',
      `  Open http://127.0.0.1:${webPort} and enter a company domain.`,
      `  Research: ${state?.mode === 'agent' ? 'agent, using ' + state.model : state ? 'scripted pass with no reasoning model (see README for model settings)' : 'agent not answering yet'}`,
      `  Accounts are saved in ${store}`,
      '  Press Ctrl+C to stop.',
      '',
    ].join('\n'),
  );
}
