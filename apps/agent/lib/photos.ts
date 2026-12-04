// Portraits. Two Deepline plays kept in this repository find them, and this module decides whether a
// photo belongs to the person it is for before copying the image into the account store.
//
//   plays/person-profile-photo.play.ts    one person: LinkedIn profile, then Crustdata's index, then Context.dev
//   plays/company-people-photos.play.ts   a batch of org chart names in Crustdata's index for the company
//
// A source that returns no photo has not shown the person has none, and the record says only what was tried.
import { playRef, ProviderError, runPlay } from './deepline.ts';
import { now, readAccount, startStep, updateAccount, writePhoto, type Account, type OrgRow, type Person, type Photo } from './store.ts';

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
const fold = (value: unknown) => (typeof value === 'string' ? value : '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const failure = (error: unknown) => (error instanceof ProviderError ? error.message : 'Lookup failed: ' + String((error as Error)?.message ?? error).slice(0, 200));
const rethrowAbort = (error: unknown) => {
  if ((error as Error)?.name === 'AbortError') throw error;
};
const allowance = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 ? value : fallback;
};
// ---------------------------------------------------------------- Identity
export const handleOf = (url?: string | null) => {
  const handle = url?.match(/linkedin\.com\/in\/([^/?#]+)/i)?.[1];
  try {
    return handle ? decodeURIComponent(handle).toLowerCase() : null;
  } catch {
    return handle?.toLowerCase() ?? null;
  }
};
type Named = { firstName: string; lastName: string };
// The same name: the first names agree or one is a short form of the other (Pete, Peter), and the family
// name is the profile's last name. A middle name or initial on the profile is fine. Anything else is someone else.
export function sameName(person: Named, fullName?: string | null) {
  const [first, last] = [fold(person.firstName).split(' ')[0], fold(person.lastName)];
  const theirs = fold(fullName).split(' ').filter(Boolean);
  if (!first || !last || theirs.length < 2) return false;
  const lastWords = last.split(' ');
  const family = theirs.slice(-lastWords.length).join(' ');
  if (family !== last && theirs.at(-1) !== lastWords.at(-1)) return false;
  return theirs[0].startsWith(first) || first.startsWith(theirs[0]);
}
export const sameProfile = (person: Named & { linkedinUrl?: string }, profile: { linkedin_url?: unknown; full_name?: unknown }) => {
  const wanted = handleOf(person.linkedinUrl);
  return Boolean(wanted && wanted === handleOf(text(profile.linkedin_url)) && sameName(person, text(profile.full_name)));
};

export type Candidate = {
  source: string;
  linkedin_url: string | null;
  full_name: string | null;
  title?: string | null;
  photo_url: string | null;
  matched_by: string;
  match_status?: string | null;
  match_score?: number | null;
  current_companies?: string[];
  query_name?: string;
};
const SOURCES: Record<string, { label: string; tried: string }> = {
  harvestapi_get_profile: { label: 'LinkedIn profile photo', tried: 'the LinkedIn profile read' },
  crustdata_v3_person_search: { label: 'LinkedIn profile photo, Crustdata’s copy', tried: 'Crustdata’s people index' },
  contextdev_post_people_enrich: { label: 'Context.dev avatar', tried: 'Context.dev' },
};
export type Choice = { candidate: Candidate; photo: string } | { candidate?: Candidate; why: string };
// Chooses the photo that provably belongs to this person, or says why none does.
//
// With a saved LinkedIn address, only a profile at that exact address with the same name counts.
// Without one, the person must be the only profile with that name among the company's current people,
// or a Context.dev match scored 90 or more whose current role is at the company.
export function choosePhoto(person: Named & { linkedinUrl?: string }, candidates: Candidate[], company: { domain: string; name?: string }): Choice {
  const handle = handleOf(person.linkedinUrl);
  const named = candidates.filter((candidate) => sameName(person, candidate.full_name));
  if (!named.length) return { why: candidates.length ? 'A profile was returned under a different name.' : 'not_found' };
  const usable = (candidate: Candidate): Choice => {
    const photo = safePhotoUrl(candidate.photo_url);
    return photo ? { candidate, photo } : { candidate, why: 'no_photo_returned' };
  };
  if (handle) {
    const exact = named.filter((candidate) => handleOf(candidate.linkedin_url) === handle);
    if (!exact.length) return { why: 'A profile was returned, but not the one at the saved LinkedIn address.' };
    const withPhoto = exact.map(usable).find((choice) => 'photo' in choice);
    return withPhoto ?? usable(exact[0]);
  }
  const indexed = named.filter((candidate) => candidate.source === 'crustdata_v3_person_search');
  const distinct = new Set(indexed.map((candidate) => handleOf(candidate.linkedin_url) ?? fold(candidate.full_name)));
  if (distinct.size > 1) return { why: `${distinct.size} profiles at ${company.domain} share this name.` };
  if (indexed.length) return indexed.map(usable).find((choice) => 'photo' in choice) ?? usable(indexed[0]);
  const employer = fold(company.name);
  const enriched = named.find(
    (candidate) => candidate.source === 'contextdev_post_people_enrich' && (candidate.match_score ?? 0) >= 90 && Boolean(employer) && (candidate.current_companies ?? []).some((name) => fold(name) === employer || fold(name).startsWith(employer + ' ')),
  );
  if (enriched) return usable(enriched);
  return { why: named.some((candidate) => candidate.source === 'contextdev_post_people_enrich') ? 'Context.dev found someone with this name, but not confidently in a current role at the company.' : 'not_found' };
}

// ---------------------------------------------------------------- Images
// Before this server fetches anything, the link must be https on a host and path one of the sources uses for photos.
const PHOTO_HOSTS: [RegExp, RegExp][] = [
  [/^media[a-z0-9-]*\.licdn\.com$/, /^\/dms\/image\//],
  [/^crustdata-media\.s3\.us-east-2\.amazonaws\.com$/, /^\/person\/[A-Za-z0-9._-]+$/],
  [/^media\.brand\.dev$/, /^\/pfp\/[0-9a-f]{8}-[0-9a-f-]{27}(\.(png|jpe?g|webp))?$/i],
];
export function safePhotoUrl(url: unknown) {
  try {
    const parsed = new URL(String(url));
    const allowed = parsed.protocol === 'https:' && !parsed.username && PHOTO_HOSTS.some(([host, path]) => host.test(parsed.hostname) && path.test(parsed.pathname));
    // LinkedIn serves a silhouette for a profile with no photo. That is not a portrait.
    return allowed && !/ghost/i.test(parsed.pathname) ? parsed.href : null;
  } catch {
    return null;
  }
}
const imageTypes: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const sniff = (bytes: Buffer) =>
  bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes.subarray(0, 4).toString('latin1') === '\x89PNG' ? 'image/png' : bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : null;
async function savePhoto(domain: string, name: string, url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal: signal ?? AbortSignal.timeout(20_000), redirect: 'error' });
  if (!response.ok) throw new ProviderError(`The photo could not be downloaded (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  // The type comes from the bytes: object stores often label images as generic binary.
  const type = sniff(bytes);
  if (!type) throw new ProviderError('The photo link did not return a JPEG, PNG or WebP image.');
  if (bytes.length > 4_000_000) throw new ProviderError('The photo is larger than 4 MB.');
  const file = `${name}.${imageTypes[type]}`;
  await writePhoto(domain, file, bytes, type);
  return { file, type };
}
const triedList = (attempts: { source: string; outcome: string }[] = []) => attempts.filter((attempt) => attempt.outcome !== 'skipped').map((attempt) => attempt.source);
// What the record says when nothing usable came back. It names the sources asked and never claims the person has no photo.
function missed(tried: string[], why: string): Photo {
  const asked = tried.map((source) => SOURCES[source]?.tried ?? source);
  const sources = asked.length ? asked.join(', ') : 'any source';
  const detail = why === 'not_found' ? `Not found by ${sources}.` : why === 'no_photo_returned' ? `No photo returned by ${sources}. The profile may still have one that only signed-in members can see.` : why;
  return { status: 'missing', source: 'Deepline photo plays', detail, tried };
}

// After a follow-up lookup also comes back empty. A reason that says more than "not found", such as two
// profiles sharing the name, stands. Otherwise the wording is rebuilt so it names every source asked.
function followUpMiss(before: Photo, tried: string[], why: string): Photo {
  const detail = before.detail ?? '';
  if (why === 'no_photo_returned' || /^No photo returned/.test(detail)) return missed(tried, 'no_photo_returned');
  if (/^Not found/.test(detail) || !detail) return missed(tried, why === 'not_found' ? 'not_found' : why);
  return { ...before, tried };
}

// ---------------------------------------------------------------- One person
const settlePhoto = (domain: string, key: string, photo: Photo) =>
  updateAccount(domain, (a) => {
    a.people[key].photo = { ...photo, checkedAt: now() };
  });
// Finds and saves one published person's portrait. Used inside a run, and by the backfill script.
export async function lookUpPhoto(domain: string, key: string, signal?: AbortSignal): Promise<Photo> {
  const account = await readAccount(domain);
  const person = account?.people[key];
  if (!person?.publishedAt) throw new Error(`“${key}” is not a published person at ${domain}.`);
  try {
    const input = { first_name: person.firstName, last_name: person.lastName, company_domain: domain, ...(handleOf(person.linkedinUrl) ? { linkedin_url: person.linkedinUrl } : {}) };
    const { output } = await runPlay(await playRef('person-profile-photo.play.ts'), input, ['candidates', 'photo_found'], { signal, timeoutSeconds: 150, maxCredits: 1 });
    const tried = triedList(output.attempts);
    const choice = choosePhoto(person, Array.isArray(output.candidates) ? output.candidates : [], { domain, name: account!.identity.name });
    const photo: Photo =
      'photo' in choice
        ? { status: 'found', source: SOURCES[choice.candidate.source]?.label ?? choice.candidate.source, tried, ...(await savePhoto(domain, key, choice.photo, signal)) }
        : missed(tried, choice.why);
    return (await settlePhoto(domain, key, photo)).people[key].photo!;
  } catch (error) {
    rethrowAbort(error);
    return (await settlePhoto(domain, key, { status: 'error', source: 'Deepline person-profile-photo', detail: failure(error) })).people[key].photo!;
  }
}
// A photo read from the signed-in LinkedIn profile itself, for when no provider returns one. It passes
// the same identity and download checks as a provider's answer. The link is used once and not kept.
export type ConfirmedPhoto = { profile: string; name: string; photo_url: string; source?: string };
export async function saveConfirmedPhoto(domain: string, key: string, confirmed: ConfirmedPhoto, signal?: AbortSignal): Promise<Photo> {
  const person = (await readAccount(domain))?.people[key];
  if (!person?.publishedAt) throw new Error(`“${key}” is not a published person at ${domain}.`);
  if (!sameProfile(person, { linkedin_url: confirmed.profile, full_name: confirmed.name }))
    throw new Error(`The profile given (${confirmed.profile}, ${confirmed.name}) is not the profile saved for ${person.name}.`);
  const picture = safePhotoUrl(confirmed.photo_url);
  if (!picture || !/licdn\.com$/.test(new URL(picture).hostname)) throw new Error('The photo is not an https link on LinkedIn’s media host.');
  const saved = await savePhoto(domain, key, picture, signal);
  return (await settlePhoto(domain, key, { status: 'found', source: 'LinkedIn · signed-in profile', ...saved })).people[key].photo!;
}
// Portrait lookups one run may start for the buying group.
export const portraitAllowance = () => allowance('RESEARCH_MAX_PHOTO_LOOKUPS', 12);
// Inside a run: once per person, within the run's allowance. A saved portrait is never bought again.
// Nothing calls this on a person's behalf: a portrait is looked up when a caller asks for that field.
export async function enrichPhoto(domain: string, person: Person, signal?: AbortSignal) {
  if (person.photo?.status === 'found') return;
  const max = portraitAllowance();
  let granted = false;
  await updateAccount(domain, (a) => {
    granted = false;
    const current = a.people[person.key].photo;
    if (current?.status === 'found' || (current?.checkedAt && current.checkedAt >= a.run.startedAt)) return false;
    if ((a.run.lookups.photo ?? 0) >= max) {
      a.people[person.key].photo = { status: 'skipped', detail: `Not looked up. This run allows ${max} photo lookups.`, checkedAt: now() };
      return;
    }
    a.run.lookups.photo = (a.run.lookups.photo ?? 0) + 1;
    granted = true;
  });
  if (!granted) return;
  const done = await startStep(domain, `Find profile photo for ${person.name}`, 'Deepline person-profile-photo');
  const photo = await lookUpPhoto(domain, person.key, signal);
  await done(photo.status === 'error' ? 'failed' : 'done', photo.status === 'found' ? `Found · ${photo.source}` : photo.detail);
}

// ---------------------------------------------------------------- Everyone on the org chart
// Org chart rows carry a name and title and no profile address, so they are resolved in bulk against the
// company's indexed people, 25 names to a play run. Each row is settled once and remembered, so a pass can
// stop after any batch and the next one carries on with the rows that are left.
const rowFile = (row: OrgRow) => 'org-' + row.id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const rowNamed = (row: OrgRow): Named => ({ firstName: row.firstName, lastName: row.lastName });
const pending = (account: Account) =>
  account.orgChart.rows
    .filter((row) => !row.photo?.checkedAt && row.firstName && row.lastName)
    .sort((a, b) => (a.tier || 99) - (b.tier || 99) || (a.subTier || 99) - (b.subTier || 99));
export function orgPhotoCounts(account: Account) {
  const rows = account.orgChart.rows;
  return { total: rows.length, found: rows.filter((row) => row.photo?.status === 'found').length, checked: rows.filter((row) => row.photo?.checkedAt).length, waiting: pending(account).length };
}
async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}
export type OrgPhotoOptions = {
  maxBatches?: number;
  batchSize?: number;
  gapLookups?: number;
  heartbeatMs?: number;
  signal?: AbortSignal;
  onBatch?: (counts: ReturnType<typeof orgPhotoCounts>) => void;
  // Stop starting new lookups after this moment (epoch ms). What is left stays waiting for the next call.
  // A deployed function has a fixed lifetime, so a durable pass works in slices that each end well inside it.
  deadlineAt?: number;
  // Names the pass. A pass that finds a different one at work on the account leaves the rows to it.
  worker?: string;
  // Seconds a single play may take. Shorter inside a slice than for a command left running in a terminal.
  playTimeoutSeconds?: number;
  // The research run the pass was launched in. Each batch and follow-up lookup it starts is counted on
  // that run, so launching again in the same run cannot spend past the run's allowance. Only the operator's
  // own command (`npm run photos`) starts a pass outside a run. It names none and is held to the flags it was given.
  runId?: string;
};
export type OrgPhotoResult = ReturnType<typeof orgPhotoCounts> & { batches: number; credits: number; gaps?: number; gapsLeft?: number; error?: string; yielded?: boolean };
// A pass is alive while it keeps writing: it marks itself at least every 30 seconds.
const PASS_ALIVE_MS = 3 * 60_000;
const heldByAnother = (account: Account, worker?: string) => {
  const state = account.orgChart.photos;
  return Boolean(state?.status === 'running' && state.worker && state.worker !== worker && Date.now() - Date.parse(state.updatedAt) < PASS_ALIVE_MS);
};
const running = (worker?: string) => ({ status: 'running' as const, updatedAt: now(), ...(worker ? { worker } : {}) });
// Whether a pass is at work on the account now: marked as running, and not silent for longer than a live pass can be.
export const orgPhotoPassAlive = (account: Account, nowMs = Date.now()) => {
  const state = account.orgChart.photos;
  return Boolean(state?.status === 'running' && nowMs - Date.parse(state.updatedAt) < PASS_ALIVE_MS);
};
// Counts one batch or one follow-up lookup on the run a pass was launched in, while that is still the
// account's run. The count is made on the record itself, in the write that starts the lookup.
const spend = (account: Account, runId: string | undefined, kind: 'orgPhotoBatches' | 'orgPhotoGaps') => {
  if (runId && account.run.id === runId) account.run.lookups[kind] = (account.run.lookups[kind] ?? 0) + 1;
};
const ENRICH = 'contextdev_post_people_enrich';
// Rows the index did not settle that one more lookup could: not yet asked of Context.dev, and not a shared name.
const gapRows = (account: Account) =>
  account.orgChart.rows.filter((row) => row.photo?.status === 'missing' && !row.photo.tried?.includes(ENRICH) && !/share this name on|org chart share/.test(row.photo.detail ?? ''));
// The page keeps re-reading while `photos.updatedAt` is recent. Follow-up lookups can run for many minutes
// and a single one can be slow, so the pass also marks itself alive on a timer, not only when a result lands.
export async function enrichOrgPhotos(domain: string, options: OrgPhotoOptions = {}): Promise<OrgPhotoResult> {
  const beat = setInterval(() => {
    void updateAccount(domain, (a) => {
      if (a.orgChart.photos?.status !== 'running' || heldByAnother(a, options.worker)) return false;
      a.orgChart.photos = running(options.worker);
    }).catch(() => undefined);
  }, options.heartbeatMs ?? 30_000);
  try {
    return await runOrgPhotoPass(domain, options);
  } finally {
    clearInterval(beat);
  }
}
// Brings the rows' portraits in line with what the account already holds. It asks no provider and fetches
// nothing: both steps only read the record. A pass does it before it looks anything up, and a caller that
// finds no row left to look up does it too, so a row is kept right whether or not a pass has work.
export async function reconcileRowPortraits(domain: string) {
  // A row for someone already published reuses that person's portrait. Nothing is looked up twice.
  await updateAccount(domain, (a) => {
    let reused = false;
    for (const row of a.orgChart.rows) {
      const photo = row.personKey ? a.people[row.personKey]?.photo : undefined;
      if (photo?.status === 'found' && row.photo?.file !== photo.file) {
        row.photo = { ...photo };
        row.linkedinUrl ??= a.people[row.personKey!].linkedinUrl;
        reused = true;
      }
    }
    return reused ? undefined : false;
  });

  // A chart that grew can gain a second person with a name already matched. A photo matched by name alone
  // can no longer be told apart between them, so it is withdrawn from both. A row tied to a published
  // person keeps its portrait: that one was matched on the person's own profile. Rows from Deepline's
  // people index are each a profile of their own, photo included, so two of them sharing a name is no doubt at all.
  await updateAccount(domain, (a) => {
    if (a.orgChart.provider === 'deepline') return false;
    const names = a.orgChart.rows.map((row) => fold(row.name));
    let withdrawn = false;
    for (const row of a.orgChart.rows) {
      const own = row.photo?.status === 'found' && row.photo.file?.startsWith('org-');
      if (own && names.filter((name) => name === fold(row.name)).length > 1) {
        row.photo = { status: 'missing', source: 'Deepline photo plays', detail: 'Two people on this org chart share this name.', tried: row.photo!.tried, checkedAt: now() };
        withdrawn = true;
      }
    }
    return withdrawn ? undefined : false;
  });
}
async function runOrgPhotoPass(domain: string, options: OrgPhotoOptions): Promise<OrgPhotoResult> {
  const batchSize = Math.min(25, Math.max(1, options.batchSize ?? 25));
  const worker = options.worker;
  const inTime = () => !options.deadlineAt || Date.now() < options.deadlineAt;
  let account = await readAccount(domain);
  if (!account || account.orgChart.status !== 'available') return { ...orgPhotoCounts(account ?? ({ orgChart: { rows: [] } } as unknown as Account)), batches: 0, credits: 0 };
  if (heldByAnother(account, worker)) return { ...orgPhotoCounts(account), batches: 0, credits: 0, yielded: true };

  await reconcileRowPortraits(domain);

  let batches = 0;
  // Deepline credits the plays reported for this pass, for the caller to show.
  let credits = 0;
  for (; batches < (options.maxBatches ?? Infinity) && inTime(); batches++) {
    account = (await readAccount(domain))!;
    const rows = pending(account).slice(0, batchSize);
    if (!rows.length) break;
    await updateAccount(domain, (a) => {
      a.orgChart.photos = running(worker);
      spend(a, options.runId, 'orgPhotoBatches');
    });
    const settled = new Map<string, { photo: Photo; linkedinUrl?: string }>();
    try {
      const names = [...new Set(rows.map((row) => row.name))];
      const { output, credits: spent } = await runPlay(await playRef('company-people-photos.play.ts'), { company_domain: domain, names }, ['profiles', 'unmatched'], { signal: options.signal, timeoutSeconds: options.playTimeoutSeconds ?? 240, maxCredits: 2 });
      credits += spent ?? 0;
      const profiles: Candidate[] = (Array.isArray(output.profiles) ? output.profiles : []).map((profile: Candidate) => ({ ...profile, source: 'crustdata_v3_person_search' }));
      // Two rows with one name cannot be told apart by name, so neither takes the photo. The whole chart is
      // checked, not just this batch, since the other row may sit in another one.
      const roster = account.orgChart.rows.map((row) => fold(row.name));
      const shared = new Set(names.filter((name) => roster.filter((other) => other === fold(name)).length > 1));
      await pool(rows, 5, async (row) => {
        const tried = ['crustdata_v3_person_search'];
        if (shared.has(row.name)) return void settled.set(row.id, { photo: missed(tried, 'Two people on this org chart share this name.') });
        // A row that already names its profile only takes that profile's photo.
        const choice = choosePhoto({ ...rowNamed(row), linkedinUrl: row.linkedinUrl }, profiles.filter((profile) => profile.query_name === row.name), { domain, name: account!.identity.name });
        const linkedinUrl = text(choice.candidate?.linkedin_url);
        if (!('photo' in choice)) return void settled.set(row.id, { photo: missed(tried, choice.why), linkedinUrl });
        try {
          settled.set(row.id, { photo: { status: 'found', source: SOURCES.crustdata_v3_person_search.label, tried, ...(await savePhoto(domain, rowFile(row), choice.photo, options.signal)) }, linkedinUrl });
        } catch (error) {
          rethrowAbort(error);
          settled.set(row.id, { photo: { status: 'error', source: SOURCES.crustdata_v3_person_search.label, detail: failure(error), tried }, linkedinUrl });
        }
      });
    } catch (error) {
      rethrowAbort(error);
      // The batch stays unsettled, so the next pass tries it again.
      await updateAccount(domain, (a) => {
        a.orgChart.photos = { status: 'paused', updatedAt: now(), error: failure(error) };
      });
      return { ...orgPhotoCounts((await readAccount(domain))!), batches, credits, error: failure(error) };
    }
    account = await updateAccount(domain, (a) => {
      for (const row of a.orgChart.rows) {
        const result = settled.get(row.id);
        if (!result) continue;
        row.photo = { ...result.photo, checkedAt: now() };
        if (result.linkedinUrl) row.linkedinUrl ??= result.linkedinUrl;
      }
      a.orgChart.photos = running(worker);
    });
    options.onBatch?.(orgPhotoCounts(account));
  }

  // Gaps: a row the index did not settle gets one more lookup, a bounded number per pass. When the index
  // found the profile but no photo, the profile itself is read first. Otherwise Context.dev is asked by
  // name and company, and its answer is used only as a confident match in a current role there.
  const gaps = inTime() ? gapRows((await readAccount(domain))!).slice(0, options.gapLookups ?? 0) : [];
  if (gaps.length)
    await updateAccount(domain, (a) => {
      a.orgChart.photos = running(worker);
    });
  let looked = 0;
  await pool(gaps, 3, async (row) => {
    // Out of time: the row stays as it was, so the next slice takes it.
    if (!inTime()) return;
    looked++;
    let photo: Photo;
    const before = row.photo!;
    try {
      const input = { first_name: row.firstName, last_name: row.lastName, company_domain: domain, sources: row.linkedinUrl ? ['profile', 'enrich'] : ['enrich'], ...(row.linkedinUrl ? { linkedin_url: row.linkedinUrl } : {}) };
      const { output, credits: spent } = await runPlay(await playRef('person-profile-photo.play.ts'), input, ['candidates', 'photo_found'], { signal: options.signal, timeoutSeconds: Math.min(120, options.playTimeoutSeconds ?? 120), maxCredits: 1 });
      credits += spent ?? 0;
      const tried = [...new Set([...(before.tried ?? []), ...triedList(output.attempts), ENRICH])];
      const choice = choosePhoto({ ...rowNamed(row), linkedinUrl: row.linkedinUrl }, Array.isArray(output.candidates) ? output.candidates : [], { domain, name: account!.identity.name });
      photo =
        'photo' in choice
          ? { status: 'found', source: SOURCES[choice.candidate.source]?.label ?? choice.candidate.source, tried, ...(await savePhoto(domain, rowFile(row), choice.photo, options.signal)) }
          : followUpMiss(before, tried, choice.why);
    } catch (error) {
      rethrowAbort(error);
      photo = { ...before, tried: [...(before.tried ?? []), ENRICH], detail: `${before.detail ?? ''} The follow-up lookup failed: ${failure(error)}`.trim() };
    }
    await updateAccount(domain, (a) => {
      const target = a.orgChart.rows.find((entry) => entry.id === row.id);
      if (target) target.photo = { ...photo, checkedAt: now() };
      // Each follow-up that lands also says the pass is still going.
      a.orgChart.photos = running(worker);
      spend(a, options.runId, 'orgPhotoGaps');
    });
  });
  const after = await updateAccount(domain, (a) => {
    // Inside a slice the pass is still going: the caller decides when it is over.
    if (options.deadlineAt) a.orgChart.photos = running(worker);
    else a.orgChart.photos = { status: pending(a).length ? 'paused' : 'done', updatedAt: now() };
  });
  return { ...orgPhotoCounts(after), batches, credits, gaps: looked, gapsLeft: gapRows(after).length };
}
// Ends a pass that worked in slices: done when no row is waiting, paused when some are.
export async function finishOrgPhotoPass(domain: string, worker: string | undefined, error?: string) {
  return updateAccount(domain, (a) => {
    if (heldByAnother(a, worker)) return false;
    a.orgChart.photos = { status: pending(a).length || error ? 'paused' : 'done', updatedAt: now(), ...(error ? { error } : {}) };
  });
}
// Copies the photos a people list arrived with. Each link came with the row's own profile, so there is
// no identity to decide: the picture is that profile's. Rows not reached before the deadline stay waiting
// and the photo pass looks them up by name later. A row the list held without a photo is recorded as asked.
export async function saveListedPhotos(domain: string, links: Map<string, string>, options: { deadlineAt?: number; signal?: AbortSignal } = {}) {
  const account = await readAccount(domain);
  if (!account) return { saved: 0 };
  const tried = ['crustdata_v3_person_search'];
  const settled = new Map<string, Photo>();
  const rows = account.orgChart.rows.filter((row) => row.photo?.status !== 'found' && !row.photo?.checkedAt);
  await pool(rows, 6, async (row) => {
    if (options.deadlineAt && Date.now() >= options.deadlineAt) return;
    const link = safePhotoUrl(links.get(row.id));
    if (!link) return void settled.set(row.id, missed(tried, 'no_photo_returned'));
    try {
      settled.set(row.id, { status: 'found', source: SOURCES.crustdata_v3_person_search.label, tried, ...(await savePhoto(domain, rowFile(row), link, options.signal)) });
    } catch (error) {
      rethrowAbort(error);
      settled.set(row.id, { status: 'error', source: SOURCES.crustdata_v3_person_search.label, detail: failure(error), tried });
    }
  });
  if (settled.size)
    await updateAccount(domain, (a) => {
      for (const row of a.orgChart.rows) {
        const photo = settled.get(row.id);
        if (photo && row.photo?.status !== 'found') row.photo = { ...photo, checkedAt: now() };
      }
    });
  return { saved: [...settled.values()].filter((photo) => photo.status === 'found').length };
}
// Whether a pass has anything left to do for the account: rows waiting, or gaps a follow-up could settle.
export function orgPhotoWork(account: Account | null, gapLookups: number) {
  if (!account || account.orgChart.status !== 'available') return { waiting: 0, gaps: 0 };
  return { waiting: pending(account).length, gaps: gapLookups > 0 ? gapRows(account).length : 0 };
}

// The pass a process that stays up leaves running. It is started by a caller that chose to: the roster
// photo tool, the scripted pass, a script. It keeps going after the run it was launched in has finished,
// one batch at a time, and each batch is saved as it lands so the page fills in. One pass per account at
// a time: a second launch joins the pass already under way, and rows settled earlier are never looked
// up again.
const underway = new Map<string, Promise<unknown>>();
export function startOrgPhotoPass(domain: string, options: OrgPhotoOptions = {}) {
  const running = underway.get(domain);
  if (running) return running;
  const pass = enrichOrgPhotos(domain, options)
    .catch((error) =>
      updateAccount(domain, (a) => {
        a.orgChart.photos = { status: 'paused', updatedAt: now(), error: failure(error) };
      }).catch(() => undefined),
    )
    .finally(() => underway.delete(domain));
  underway.set(domain, pass);
  return pass;
}
// Resolves when no pass is under way for the account. Tests and scripts wait on it.
export const orgPhotosSettled = (domain: string) => underway.get(domain) ?? Promise.resolve();
