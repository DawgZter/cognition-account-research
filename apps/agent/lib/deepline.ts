// Runs Deepline plays through the Deepline CLI.
//
// On a local machine that is the installed `deepline`, which holds the organisation's sign-in. On a
// deployed server there is no sign-in: the CLI packaged with this app is run with the DEEPLINE_API_KEY
// the deployment was given. Either way the key is only ever handed to the CLI through its environment.
// This process never logs it, stores it or sends it anywhere else. Set DEEPLINE_BIN to use another binary.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { playSources } from './play-sources.ts';

export class ProviderError extends Error {
  code: string;
  constructor(message: string, code = 'provider_error') {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
  }
}

type RunOptions = { signal?: AbortSignal; timeoutSeconds?: number; maxCredits?: number };
type Exit = { code: number | null; stderr: string; missing: boolean; timedOut?: boolean };

export function execFile(command: string, args: string[], options: { signal?: AbortSignal; timeoutMs: number; env?: NodeJS.ProcessEnv }) {
  return new Promise<Exit & { stdout: string }>((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], signal: options.signal, env: options.env ?? process.env });
    let stdout = '',
      stderr = '';
    child.stdout.on('data', (chunk) => (stdout = (stdout + chunk).slice(-4_000_000)));
    child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-4000)));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, options.timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: error.message, missing: (error as NodeJS.ErrnoException).code === 'ENOENT', timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, missing: false, timedOut });
    });
  });
}

const readJson = (path: string) => readFile(path, 'utf8').then(JSON.parse, () => null);

// ---------------------------------------------------------------- What went wrong
// When a play returns nothing, the page should say what Deepline said. The CLI reports in three places:
// the receipt it writes, anything it printed as JSON, and its error stream. The receipt often carries only
// a pointer ("See stderr"), with the real reason on the error stream, so all three are read and the
// pointer is dropped. Nothing that could be a credential is ever repeated.
const POINTER = /\(?\s*(please\s+)?(see|check)\s+(the\s+)?(cli\s+)?(stderr|std err|logs?|output)(\s+for\s+(more\s+)?(details|information))?\s*\)?\.?/gi;
// Lines the CLI prints that are not about this run: its banner, hints, and stack frames.
const NOISE = /^(for agents:|version:|auth:|usage:|options:|commands:|run `?deepline|deepline (skills|doctor|update)|at\s+\S+.*\(|at\s+(file|node):|node:internal|\{$|\}$|\^+$)/i;
const TELLING = /error|fail|denied|forbidden|unauthori[sz]ed|not allowed|insufficient|credit|permission|not found|unknown|invalid|must be|required|timed? ?out|quota|limit|paused|refused|rejected|expired|missing|cannot|could not|unable/i;
function redact(text: string, env: NodeJS.ProcessEnv = process.env) {
  let clean = text;
  for (const name of ['DEEPLINE_API_KEY', 'DEEPLINE_INTERNAL_TOKEN', 'BLOB_READ_WRITE_TOKEN']) {
    const secret = env[name];
    if (secret && secret.length >= 8) clean = clean.split(secret).join('[redacted]');
  }
  return clean
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\b((?:api[_-]?key|access[_-]?token|token|secret|authorization|password)["']?\s*[:=]\s*["']?)[^\s"',;}]{6,}/gi, '$1[redacted]');
}
const tidy = (value: unknown) =>
  String(value ?? '')
    // Colour codes, then the pointer to the error stream, then runs of space.
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    .replace(POINTER, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.:,])/g, '$1')
    .replace(/[\s:·-]+$/g, '')
    // Parts are joined into one sentence, which brings its own full stop.
    .replace(/\.$/, '')
    .trim();
// What an error field says, whether it is a sentence or an object with a message, a code and details.
function said(value: unknown, depth = 0): string[] {
  if (!value || depth > 3) return [];
  if (typeof value === 'string') return [tidy(value)].filter(Boolean);
  if (Array.isArray(value)) return value.slice(0, 4).flatMap((item) => said(item, depth + 1));
  if (typeof value !== 'object') return [];
  const record = value as Record<string, unknown>;
  const code = typeof record.code === 'string' || typeof record.code === 'number' ? String(record.code) : typeof record.type === 'string' ? record.type : '';
  const parts = ['message', 'error', 'detail', 'details', 'reason', 'hint', 'cause', 'errors'].flatMap((key) => said(record[key], depth + 1));
  return parts.length ? [parts[0] + (code && !parts[0].includes(code) ? ` [${code}]` : ''), ...parts.slice(1)] : code ? [code] : [];
}
const parsed = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
export type Failure = { receipt?: Record<string, any> | null; result?: unknown; stdout?: string; stderr?: string; code?: number | null; timedOut?: boolean; timeoutSeconds?: number };
export function diagnose(failure: Failure, env: NodeJS.ProcessEnv = process.env) {
  const parts: string[] = [];
  const add = (lines: string[]) => {
    for (const line of lines) if (line && !parts.some((known) => known.includes(line) || line.includes(known))) parts.push(line);
  };
  if (failure.timedOut) add([`no answer within ${failure.timeoutSeconds ?? '?'} seconds, so the run was stopped`]);
  add(said(failure.receipt?.error));
  for (const body of [failure.result, parsed(failure.stdout ?? '')]) {
    const record = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
    if (record) add(said(record.error ?? record.errors));
  }
  // The error stream, without the CLI's banner and stack frames. Lines that name a cause come first.
  const lines = (failure.stderr ?? '').split('\n').map(tidy).filter((line) => line && !NOISE.test(line));
  const telling = lines.filter((line) => TELLING.test(line));
  add((telling.length ? telling : lines).slice(-3));
  const status = typeof failure.receipt?.status === 'string' && !/^(completed|succeeded|success)$/i.test(failure.receipt.status) ? failure.receipt.status : '';
  if (!parts.length && status) parts.push('the run ended as “' + status + '”');
  if (!parts.length) parts.push(failure.code == null ? 'the CLI stopped without a result' : 'the CLI exited with code ' + failure.code + ' and said nothing more');
  return redact(parts.slice(0, 4).join(' · '), env).slice(0, 500);
}
// A code a caller can act on, read from what Deepline said.
function failureCode(diagnostic: string) {
  if (/unauthori[sz]ed|forbidden|permission|not allowed|not permitted|\b40[13]\b|api key/i.test(diagnostic)) return 'not_permitted';
  if (/insufficient|credit|payment|\b402\b|billing/i.test(diagnostic)) return 'credits';
  if (/not found|unknown play|no such play|\b404\b/i.test(diagnostic)) return 'play_missing';
  return 'provider_error';
}

// A play's result can arrive bare or wrapped by the CLI. Find the object that carries the expected fields.
export function unwrap(result: unknown, expect: string[], depth = 0): Record<string, any> | null {
  if (!result || typeof result !== 'object' || depth > 4) return null;
  if (Array.isArray(result)) return result.length ? unwrap(result[0], expect, depth + 1) : null;
  const record = result as Record<string, any>;
  if (expect.some((key) => key in record)) return record;
  for (const key of ['output', 'result', 'outputs', 'data', 'json', 'value', 'rows']) {
    const found = unwrap(record[key], expect, depth + 1);
    if (found) return found;
  }
  return null;
}

export const deployed = (env: NodeJS.ProcessEnv = process.env) => Boolean(env.VERCEL);
// Which play to run: the saved play an override names, or the file kept in this repository.
//
// A local machine runs the file, which the signed-in CLI uploads for the run. A deployed server does not:
// its Deepline key is there to run saved plays and nothing else, so it never sends play code, and a play
// with no override is reported as not set up instead of being attempted. DEEPLINE_ALLOW_PLAY_FILES=1
// lifts that for a server whose key is meant to upload code.
export const PLAY_OVERRIDES = { 'person-profile-photo.play.ts': 'PROFILE_PHOTO_PLAY', 'company-people-photos.play.ts': 'COMPANY_PHOTOS_PLAY', 'company-people.play.ts': 'COMPANY_PEOPLE_PLAY', 'company-profile.play.ts': 'COMPANY_PROFILE_PLAY' } as const;
export type PlayFile = keyof typeof PLAY_OVERRIDES;
export const runsSavedPlaysOnly = (env: NodeJS.ProcessEnv = process.env) => deployed(env) && env.DEEPLINE_ALLOW_PLAY_FILES !== '1';
export async function playRef(file: PlayFile, env: NodeJS.ProcessEnv = process.env) {
  const override = PLAY_OVERRIDES[file];
  const named = env[override]?.trim();
  if (named) return named;
  if (runsSavedPlaysOnly(env))
    throw new ProviderError(`This server runs saved Deepline plays only and does not upload play code. Set ${override} to the name of the saved play for ${file}.`, 'not_configured');
  return playFile(file);
}
// The saved plays this server will run, by setting, and the ones it has no name for. Names only.
export function playStatus(env: NodeJS.ProcessEnv = process.env) {
  const entries = Object.entries(PLAY_OVERRIDES).map(([file, override]) => ({ file, override, name: env[override]?.trim() || null }));
  return { savedOnly: runsSavedPlaysOnly(env), plays: Object.fromEntries(entries.map((entry) => [entry.override, entry.name ?? (runsSavedPlaysOnly(env) ? 'not set' : 'from ' + entry.file)])), missing: runsSavedPlaysOnly(env) ? entries.filter((entry) => !entry.name).map((entry) => entry.override) : [] };
}
// A play kept in this repository, run from its file without saving a named play in the organisation.
// The file is found under the agent app wherever the server was started. A deployed function carries no
// source tree, so a server allowed to run files writes the play out from the copy compiled into it
// (lib/play-sources.ts) and runs that.
export async function playFile(name: string) {
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    for (const candidate of [join(dir, 'plays', name), join(dir, 'apps', 'agent', 'plays', name)]) if (existsSync(candidate)) return candidate;
    if (dirname(dir) === dir) break;
  }
  const source = playSources[name];
  if (!source) throw new ProviderError(`The play file ${name} was not found under apps/agent/plays.`, 'play_missing');
  const dir = join(tmpdir(), 'deepline-plays');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), source);
  return join(dir, name);
}
// The CLI packaged with this app, as the script Node runs. Null when the package is not installed.
export function packagedCli() {
  const tried: string[] = [];
  try {
    tried.push(join(dirname(createRequire(import.meta.url).resolve('deepline')), 'cli', 'index.mjs'));
  } catch {
    /* Not resolvable from here. The walk below looks beside the server. */
  }
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    tried.push(join(dir, 'node_modules', 'deepline', 'dist', 'cli', 'index.mjs'));
    if (dirname(dir) === dir) break;
  }
  return tried.find((candidate) => existsSync(candidate)) ?? null;
}
// What to run, and with what in front of the CLI's own arguments.
//   DEEPLINE_BIN            that binary, as given
//   a deployed server       the packaged CLI under Node, with the deployment's API key
//   a local machine         `deepline` on PATH, which holds its own sign-in
type Command = { command: string; prefix: string[]; env: NodeJS.ProcessEnv };
export function deeplineCommand(env: NodeJS.ProcessEnv = process.env): Command {
  // The CLI's self-update check takes a lock that intermittently stalls a call, so it is off for these runs.
  const base = { ...env, DEEPLINE_DISABLE_AUTO_UPDATE: env.DEEPLINE_DISABLE_AUTO_UPDATE ?? '1' };
  if (env.DEEPLINE_BIN) return { command: env.DEEPLINE_BIN, prefix: [], env: base };
  if (!deployed(env)) return { command: 'deepline', prefix: [], env: base };
  if (!env.DEEPLINE_API_KEY) throw new ProviderError('Deepline is not configured on this server: DEEPLINE_API_KEY is not set.', 'not_configured');
  const cli = packagedCli();
  if (!cli) throw new ProviderError('The Deepline CLI was not packaged with this server.', 'cli_missing');
  // A function's only writable directory is the temporary one, and the CLI keeps its runtime files under HOME.
  // Nothing is installed or updated from a request: skills, self-update and maintenance are all off.
  const home = join(tmpdir(), 'deepline-home');
  return {
    command: process.execPath,
    prefix: [cli, '--maintenance', 'off'],
    env: { ...base, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), DEEPLINE_SKIP_SELF_UPDATE: '1', DEEPLINE_SKIP_SKILLS_SYNC: '1', CI: '1', NO_COLOR: '1' },
  };
}
// Whether this server can reach Deepline at all, without making a call. Names only, never the key.
export function deeplineStatus(env: NodeJS.ProcessEnv = process.env) {
  if (env.DEEPLINE_BIN) return { ready: true, via: 'DEEPLINE_BIN' };
  if (!deployed(env)) return { ready: true, via: 'the installed deepline CLI and its saved sign-in' };
  if (!env.DEEPLINE_API_KEY) return { ready: false, via: 'DEEPLINE_API_KEY is not set' };
  return packagedCli() ? { ready: true, via: 'the packaged deepline CLI with DEEPLINE_API_KEY' } : { ready: false, via: 'the deepline CLI was not packaged with this server' };
}
export async function runPlay(name: string, input: Record<string, unknown>, expect: string[], options: RunOptions = {}) {
  const run = deeplineCommand();
  const dir = await mkdtemp(join(tmpdir(), 'deepline-'));
  const timeoutSeconds = options.timeoutSeconds ?? 240;
  try {
    if (run.env.HOME !== process.env.HOME && run.env.HOME) await mkdir(run.env.HOME, { recursive: true });
    const args = [...run.prefix, 'run', name, '--input', JSON.stringify(input), '--json-out', join(dir, 'result.json'), '--receipt-out', join(dir, 'receipt.json'), '--timeout', timeoutSeconds + 's'];
    if (options.maxCredits) args.push('--max-credits', String(options.maxCredits));
    const exit = await execFile(run.command, args, { signal: options.signal, timeoutMs: (timeoutSeconds + 20) * 1000, env: run.env });
    if (exit.missing)
      throw new ProviderError('The Deepline CLI is not installed or not on PATH. Install it and sign in, or set DEEPLINE_BIN.', 'cli_missing');
    const receipt = (await readJson(join(dir, 'receipt.json'))) as Record<string, any> | null;
    let result = await readJson(join(dir, 'result.json'));
    if (result == null && typeof receipt?.outputs?.json === 'string') result = await readJson(receipt.outputs.json);
    const output = unwrap(result, expect);
    if (output) return { output, runId: (receipt?.id as string) ?? null, credits: (receipt?.credits as number) ?? null };
    const diagnostic = diagnose({ receipt, result, stdout: exit.stdout, stderr: exit.stderr, code: exit.code, timedOut: exit.timedOut, timeoutSeconds: timeoutSeconds + 20 }, run.env);
    // A play run from a file is named by its file, not by where the file happens to sit on this machine.
    throw new ProviderError(`${name.split('/').at(-1)} did not return a result: ${diagnostic}.`.replace(/\.\.$/, '.'), failureCode(diagnostic));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
