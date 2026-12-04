// The separate lookup every published person passes through, against stand-ins. Nothing here reaches
// Deepline's providers, the profile lookup or the web: the providers are a function answering by action
// and LinkedIn address, the lookup is a replaced request that speaks the protocol, the check that confirms
// a profile is a function, and the Deepline CLI is the stub script. Every person, address and handle is
// invented. These tests hold what the lookup promises: everybody published is looked up once, with or
// without a handle already; a returned address or profile is only a candidate; nothing private is written
// or shown; nobody is paid for twice; and a failure does not leave a person unasked for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
for (const name of ['VERCEL', 'ACCOUNT_STORE', 'RESEARCH_MODEL', 'DEEPLINE_STUB_FAIL', 'THE_ORG_API_KEY', 'PROFILE_LOOKUP_MCP_URL', 'PROFILE_LOOKUP_MCP_TOKEN', 'RESEARCH_MAX_PROFILE_LOOKUPS']) delete process.env[name];
Object.assign(process.env, { ACCOUNT_STORE_DIR: join(mkdtempSync(join(tmpdir(), 'x-discovery-test-')), 'accounts'), DEEPLINE_BIN: join(fixtures, 'deepline-stub.mjs'), ORG_CHART_SOURCE: 'off' });

const { newRun, readAccount, updateAccount } = await import('../lib/store.ts');
const research = await import('../lib/research.ts');
const { ProviderError } = await import('../lib/deepline.ts');
const { attachProfileHandle, candidateHandles, keepHandles, verifiedHandles, xState } = await import('../lib/x-signals.ts');
const { xTools } = await import('../lib/x-tools.ts');
const { checkCandidates } = await import('../lib/x-candidates.ts');
const { aboutSomeoneElse, discoverGroupProfiles, discoveryLabel, EMAIL_STAGES, lookupTie, personalEmailsFor, personalEmailsIn, PROFILE_MCP, profileLookupStatus, readLookup } = await import('../lib/x-discovery.ts');

// The answer of the lookup that ties a handle to a person, as it is saved with the handle.
const TIE = { status: 'found', candidates: 1, anchor: 'linkedin_url', linkedin: 'match', name: 'full', flags: [] };

// A made-up token, built so it is not a literal anywhere.
const TOKEN = ['lookup', 'value', 'for', 'this', 'test'].join('-');
const ENV = { PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url, PROFILE_LOOKUP_MCP_TOKEN: TOKEN };
const domain = 'lookup.example.com';
const linkedin = (slug) => 'https://www.linkedin.com/in/' + slug;
const admit = async (account) => (await research.admitRun(account, (kind) => newRun(kind, 'agent', 'test model'), 900_000)).run.kind;
const publish = (account, key) => research.publishPerson(account, { key, relevance: 'Returned by a role search for engineering.' });
// Everything that must never be written or shown: each address a provider returns, each profile the
// lookup suggests that is not confirmed, and the token.
const PRIVATE = ['mailbox.example', 'grace_other', 'kat_one', 'kat_two', 'ada.private', TOKEN];

// The providers. `later` is a second try, when one of them has more to say, and `recovered` a later run,
// when providers this server could not use are back.
let later = false;
let recovered = false;
const bought = [];
const emails = async (action, input) => {
  const person = String(input.profile ?? input.linkedin_url).split('/').at(-1);
  bought.push(`${person} ${action}`);
  const provider = EMAIL_STAGES.find((stage) => stage.action === action).provider;
  if (person === 'ada-lovelace') return { status_code: 200, profile: { url: linkedin(person), email: ['ada@example.com'], work_email: ['ada@example.com'], personal_email: ['ada@example.com', 'ada.private@mailbox.example'] } };
  if (person === 'grace-hopper')
    return provider === 'contactout' ? { status_code: 200, profile: { personal_email: [] } } : { data: { email: 'grace.h@mailbox.example', email_type: 'personal', emails: [{ email: 'grace.h@mailbox.example', email_type: 'personal' }, { email: 'grace@lookup.example.com', email_type: 'work' }] } };
  if (person === 'barbara-liskov') {
    // An address on the company's own domain is a work address, whatever the provider files it under.
    if (provider === 'contactout') return { profile: { personal_email: ['barbara@lookup.example.com'] } };
    if (provider === 'wiza' && !later) throw new Error('upstream refused barbara.secret@mailbox.example');
    return provider === 'wiza' ? { extractedValues: { personal_email: { values: ['b.liskov@mailbox.example'] } } } : { personal_email: null };
  }
  if (person === 'katherine-johnson') {
    // The first provider answers about another profile altogether. Nothing in that answer is hers.
    if (provider === 'contactout') return { profile: { url: linkedin('katherine-johnson-99'), personal_email: ['kj.other@mailbox.example'] } };
    return provider === 'wiza' ? { data: { emails: [] } } : { personal_email: 'kat.j@mailbox.example' };
  }
  if (recovered && provider === 'contactout') return { profile: { personal_email: ['e.dijkstra@mailbox.example'] } };
  throw new ProviderError('Deepline has no credits left for this action.', 'credits');
};

// The lookup server. It answers the handshake, and one tool, by the name it is asked about.
const lookups = [];
const requests = [];
// What the hosted lookup really answers with: two pieces of text and no structured content. The first is
// a summary in plain words, which can name a handle. The second is the result as JSON. `outcome` builds
// that result with every field the server sends, and `xAccount` one of its candidates.
const outcome = (status, reason, more = {}) => ({
  status,
  reason,
  candidates: [],
  identity: null,
  identifiersUsed: ['expected_name', 'linkedin_url', 'company_domain'],
  flags: [],
  lookups: 1,
  source: { index: 'People Data Labs', via: 'Deepline', action: 'peopledatalabs_enrich_contact', likelihood: null, datasetVersion: null },
  retryable: false,
  notice: 'Candidates come from one professional index record. They are not checked against X and are not proof that the person controls the account. Corroborate independently before relying on one.',
  ...more,
});
const xAccount = (handle) => ({ handle, url: 'https://x.com/' + handle, sourceFields: ['twitter_username'] });
const envelope = (summary, result) => ({ content: [{ type: 'text', text: summary }, { type: 'text', text: JSON.stringify(result, null, 2) }] });
const found = (handle, more = {}) => envelope(`Found one professional X candidate: @${handle}. The index record was matched to the expected person by LinkedIn profile.`, outcome('found', 'x_profile_in_record', { candidates: [xAccount(handle)], ...more }));
const answers = {
  // The handle Ada already has, spelled its own way, and for Grace a profile that is not the one she
  // has, from a record that does not carry the address found for her.
  'Ada Lovelace': () => found('Ada_Builds'),
  'Grace Hopper': () => found('grace_other', { flags: ['email_not_matched'] }),
  'Barbara Liskov': () => (later ? found('barbaraliskov') : envelope('No match: the professional index record for this person states no X account.', outcome('no_match', 'no_x_profile_in_record'))),
  // Edsger's first answer comes from a record the lookup ties to him by name and company, which is not
  // the address the account holds. A later run answers from a record that carries that address. By then a
  // provider has found a personal address for him, which is sent with the request, and the lookup says
  // nothing of it: that is neutral, and no part of the tie.
  'Edsger Dijkstra': () => (recovered ? found('edsger_d', { identity: { anchor: 'linkedin_url', name: 'full', linkedin: 'match', companyDomain: 'past', email: 'not_provided' } }) : found('edsger_d', { identity: { anchor: 'name_and_company', name: 'full', linkedin: 'not_in_record', companyDomain: 'current', email: 'not_provided' } })),
  'Katherine Johnson': () => envelope('Ambiguous: the index record states 2 different X accounts (@kat_one, @kat_two). Do not pick one without independent corroboration.', outcome('ambiguous', 'multiple_x_handles', { candidates: [xAccount('kat_one'), xAccount('kat_two')] })),
};
const server = (answer) => async (address, init) => {
  assert.equal(address, PROFILE_MCP.url, 'the lookup is asked at its one address');
  const body = JSON.parse(init.body);
  requests.push({ method: body.method, authorization: init.headers.authorization, session: init.headers['mcp-session-id'], redirect: init.redirect });
  if (body.method === 'initialize') return Response.json({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'profile lookup', version: '1' } } }, { headers: { 'mcp-session-id': 'session-1' } });
  if (body.method === 'notifications/initialized') return new Response(null, { status: 202 });
  lookups.push(body.params);
  const message = { jsonrpc: '2.0', id: body.id, result: answer(body.params.arguments.expected_name) };
  // One answer comes as an event stream, as the protocol allows.
  return body.params.arguments.expected_name === 'Grace Hopper' ? new Response(`event: message\ndata: ${JSON.stringify(message)}\n\n`, { headers: { 'content-type': 'text/event-stream' } }) : Response.json(message);
};
const http = server((name) => answers[name]());

// The check that confirms a suggested profile. It is handed the candidate and no address.
const checked = [];
let corroborateBarbara = () => {
  throw new Error('fetch failed');
};
const corroborate = async (candidate) => {
  checked.push(candidate);
  if (candidate.handle === 'barbaraliskov') return corroborateBarbara();
  return { verified: false, reason: 'No public page ties this profile to them.' };
};
const read = async () => {
  throw new Error('no page is read here');
};
const deps = { read, http, emails, corroborate, env: ENV, sleep: async () => {} };
const discover = (input = {}, more = {}) => discoverGroupProfiles(domain, input, { ...deps, ...more });
const saved = async (account = domain) => JSON.stringify(await readAccount(account));
const boughtFor = (person) => bought.filter((entry) => entry.startsWith(person + ' ')).map((entry) => entry.split(' ')[1]);
const EVERYBODY = ['ada-lovelace', 'grace-hopper', 'barbara-liskov', 'edsger-dijkstra', 'katherine-johnson'];
const ALL = ['contactout_linkedin_contact_info', 'wiza_reveal_person', 'limadata_find_personal_email'];

test('a personal address is read only where an answer marks it personal, and the lookup’s answer is read as a candidate at most', () => {
  assert.deepEqual(EMAIL_STAGES.map((stage) => [stage.provider, stage.action, stage.input('L')]), [
    ['contactout', 'contactout_linkedin_contact_info', { profile: 'L', email_type: 'personal', include_phone: false }],
    ['wiza', 'wiza_reveal_person', { linkedin_url: 'L', enrichment_level: 'partial', email_options: 'personal' }],
    ['limadata', 'limadata_find_personal_email', { linkedin_url: 'L' }],
  ]);
  assert.deepEqual(personalEmailsIn({ profile: { email: ['work@acme.example'], work_email: ['work@acme.example'], personal_email: ['One@Mailbox.example', 'not an address'] } }), ['one@mailbox.example']);
  assert.deepEqual(personalEmailsIn({ data: [{ emails: [{ type: 'work', email: 'w@acme.example' }, { type: 'Personal', address: 'two@mailbox.example' }] }] }), ['two@mailbox.example']);
  assert.deepEqual(personalEmailsIn({ output: { extractedValues: { personal_email: { value: 'three@mailbox.example' } } } }), ['three@mailbox.example']);
  // An address with nothing to say it is personal may be a work address, and is not taken.
  for (const answer of [{ email: 'someone@acme.example' }, { emails: ['a@mailbox.example'] }, { profile: { personal_email: [] } }, 'four@mailbox.example', null]) assert.deepEqual(personalEmailsIn(answer), []);
  // An answer that names another LinkedIn profile, and not the one asked about, is somebody else's.
  assert.deepEqual([aboutSomeoneElse({ profile: { url: linkedin('jane-doe-2') } }, 'jane-doe'), aboutSomeoneElse({ profile: { url: linkedin('Jane-Doe') + '/?trk=x' } }, 'jane-doe'), aboutSomeoneElse({ data: { email: 'x@mailbox.example' } }, 'jane-doe')], [true, false, false]);
  assert.equal(aboutSomeoneElse({ results: [{ linkedin: linkedin('someone') }, { linkedin: linkedin('jane-doe') }] }, 'jane-doe'), false);

});

test('an address is taken only from the part of an answer that is about the profile asked for', () => {
  const [mine, other] = [linkedin('expected-engineer'), linkedin('other-engineer')];
  const taken = (answer) => personalEmailsFor(answer, 'expected-engineer');
  const [hers, his] = ['expected@mailbox.example', 'other@mailbox.example'];

  // Two rows, the other person's first. The answer names the asked profile, so it is not about somebody
  // else, and read with no regard to whose they are it holds both addresses. Only hers is taken.
  const rows = { results: [{ linkedin: 'https://linkedin.com/in/other-engineer', personal_email: 'other@example.invalid' }, { linkedin: 'https://linkedin.com/in/expected-engineer', personal_email: 'expected@example.invalid' }] };
  assert.deepEqual([aboutSomeoneElse(rows, 'expected-engineer'), personalEmailsIn(rows), taken(rows)], [false, ['other@example.invalid', 'expected@example.invalid'], ['expected@example.invalid']]);
  // The same whichever way round the rows come, with the rows as the whole answer, and with rows kept
  // under each profile's address.
  assert.deepEqual(taken({ results: [...rows.results].reverse() }), ['expected@example.invalid']);
  assert.deepEqual(taken(rows.results), ['expected@example.invalid']);
  assert.deepEqual(taken({ data: { [other]: { personal_email: his }, [mine]: { personal_email: hers } } }), [hers]);
  // Two rows that are both hers are both hers. A row that names nobody, beside one that names somebody,
  // is nobody's.
  assert.deepEqual(taken({ data: [{ linkedin_url: mine, personal_emails: [hers] }, { linkedin_url: mine + '/', personal_emails: ['second@mailbox.example'] }] }), [hers, 'second@mailbox.example']);
  assert.deepEqual(taken({ data: [{ linkedin_url: mine, personal_emails: [hers] }, { personal_emails: [his] }] }), [hers]);
  assert.deepEqual(taken({ query: { linkedin_url: mine }, data: [{ linkedin_url: other, personal_emails: [his] }, { personal_emails: ['nobodys@mailbox.example'] }] }), []);

  // ContactOut's shape: one profile with its address and its lists. The profile is matched exactly, by
  // the name in its address and nothing looser.
  const contactout = (url, more = {}) => ({ status_code: 200, profile: { ...(url ? { url } : {}), email: ['work@acme.example', hers], work_email: ['work@acme.example'], personal_email: [hers], phone: [], github: [] }, ...more });
  assert.deepEqual([taken(contactout(mine)), taken(contactout(linkedin('Expected-Engineer') + '/?trk=x')), taken(contactout())], [[hers], [hers], [hers]]);
  assert.deepEqual([taken(contactout(other)), taken(contactout(mine + '-2')), taken(contactout(linkedin('expected')))], [[], [], []]);
  // A receipt that repeats what was asked names the right person whoever the record is about. The
  // record's own profile decides, and the repeated question vouches for nothing.
  const asked = { profile: mine, email_type: 'personal', include_phone: false };
  assert.deepEqual([taken(contactout(other, { input: asked })), taken({ result: { input: asked, ...contactout(other) } })], [[], []]);
  assert.deepEqual([taken(contactout(mine, { input: asked })), taken(contactout(undefined, { input: asked }))], [[hers], [hers]]);

  // Wiza's shape: one flat record, with the address it found, that address's type, and a list of them.
  const wiza = (record) => ({ status: { code: 200, message: 'ok' }, type: 'individual_reveal', data: { id: 7, name: 'An Engineer', ...record, email: hers, email_type: 'personal', emails: [{ email: hers, email_type: 'personal', email_status: 'valid' }, { email: 'work@acme.example', email_type: 'work', email_status: 'valid' }] } });
  assert.deepEqual([taken(wiza({ linkedin_profile_url: mine })), taken(wiza({})), taken(wiza({ linkedin_profile_url: other }))], [[hers], [hers], []]);
  // One record that carries the address asked with and another profile's beside it does not say whose
  // the address is. Nothing is taken, wherever in the record the two sit.
  assert.deepEqual([taken(wiza({ linkedin_profile_url: mine, linkedin: other })), taken(wiza({ request: { linkedin_url: mine }, linkedin: other })), taken(wiza({ linkedin_profile_url: mine, similar: [{ linkedin: other }] }))], [[], [], []]);

  // Lima's shape: the address by itself, or a record with a list of them. With no profile named anywhere,
  // the answer is the one person's it was asked for.
  assert.deepEqual([taken({ personal_email: hers }), taken({ data: { personal_emails: [hers, 'second@mailbox.example'] } }), taken({ results: [{ personal_email: hers }] })], [[hers], [hers, 'second@mailbox.example'], [hers]]);
  assert.deepEqual([taken({ data: { linkedin_url: mine, personal_emails: [hers] } }), taken({ input: { linkedin_url: mine }, data: { personal_emails: [hers] } }), taken({ data: { linkedin_url: other, personal_emails: [his] } })], [[hers], [hers], []]);
  // The profile and the address can sit in different parts of one record. The record is still the part
  // the address belongs to.
  assert.deepEqual([taken({ input: { linkedin_url: mine }, result: { profile: { url: other }, contact: { personal_email: his } } }), taken({ input: { linkedin_url: other }, result: { profile: { url: mine }, contact: { personal_email: hers } } })], [[], [hers]]);
  // An address still has to be marked personal, and an entry's own word about whose it is counts.
  assert.deepEqual([taken({ profile: { url: mine, email: [hers] } }), taken({ profile: { url: mine, personal_email: [{ email: his, source: other }] } })], [[], []]);

  // A profile named deeper than the answer is read is still a profile named, and an answer that cannot
  // be read at all gives nothing.
  let deep = { linkedin: other };
  for (let level = 0; level < 10; level++) deep = { inner: deep };
  assert.deepEqual([taken({ input: { linkedin_url: mine }, record: { personal_email: his, deep } }), taken({ input: { linkedin_url: mine }, record: { personal_email: hers } })], [[], [hers]]);
  const loop = { personal_email: hers };
  loop.self = loop;
  assert.deepEqual(taken(loop), []);
});

test('the lookup’s real answer is read from its JSON, never from its summary, and anything that does not fit is no answer', () => {
  // What the hosted lookup returned for somebody it holds no record of: a summary, then the result.
  const missing = envelope('No match: the professional index has no record for these identifiers.', outcome('no_match', 'no_index_record'));
  assert.deepEqual([missing.content.length, missing.structuredContent, JSON.parse(missing.content[1].text).status], [2, undefined, 'no_match']);
  assert.deepEqual(readLookup(missing), { outcome: 'no_match', reason: 'no_index_record', flags: [] });
  for (const reason of ['identity_not_corroborated', 'no_x_profile_in_record']) assert.deepEqual(readLookup(envelope('No match.', outcome('no_match', reason))), { outcome: 'no_match', reason, flags: [] });
  assert.deepEqual(readLookup(envelope('No match.', outcome('no_match', 'a_reason_this_server_does_not_know'))), { outcome: 'no_match', flags: [] });

  // One account is a candidate and no more, with the lookup's cautions kept by the names this server knows.
  assert.deepEqual(readLookup(found('jane_doe', { flags: ['name_partial', 'a_flag_this_server_does_not_know', 'email_set_aside'] })), { outcome: 'candidate', handle: 'jane_doe', hints: [], flags: ['name_partial', 'email_set_aside'], anchored: false });
  // The same result as structured content is read the same way, whatever the text beside it says.
  assert.deepEqual(readLookup({ structuredContent: outcome('found', 'x_profile_in_record', { candidates: [xAccount('Jane_Doe')] }), content: [{ type: 'text', text: 'Found one professional X candidate: @somebody_else.' }] }), { outcome: 'candidate', handle: 'Jane_Doe', hints: [], flags: [], anchored: false });
  // Several accounts are an ambiguity, whether the lookup calls it that or calls it found.
  const two = { candidates: [xAccount('a_one'), xAccount('a_two')] };
  assert.deepEqual([readLookup(envelope('Ambiguous: the index record states 2 different X accounts (@a_one, @a_two).', outcome('ambiguous', 'multiple_x_handles', two))), readLookup(envelope('Found.', outcome('found', 'x_profile_in_record', two)))], [{ outcome: 'ambiguous', flags: [] }, { outcome: 'ambiguous', flags: [] }]);

  // The lookup says when it cannot answer, and whether asking again could help. A request it will not
  // take is not one to make again.
  assert.deepEqual(
    [
      readLookup(envelope('Unavailable. The professional index is rate limiting requests. Try again later.', outcome('unavailable', 'rate_limited', { retryable: true, source: null, lookups: 1 }))),
      readLookup(envelope('Unavailable. The professional index rejected the server credential. Retrying will not help until this is fixed.', outcome('unavailable', 'provider_auth', { source: null }))),
      readLookup(envelope('Invalid request. expected_name must be a first and last name.', outcome('invalid_request', 'expected_name_incomplete', { identifiersUsed: [], lookups: 0, source: null }))),
    ],
    [{ outcome: 'error', transient: true, down: true }, { outcome: 'error', transient: false, down: true }, { outcome: 'error', transient: false, refused: true }],
  );
  // A failed call is an error. It may pass unless the result in it says it will not.
  assert.deepEqual([readLookup({ isError: true, content: [{ type: 'text', text: 'it broke' }] }), readLookup({ isError: true, ...envelope('Unavailable.', outcome('unavailable', 'not_configured')) })], [{ outcome: 'error', transient: true }, { outcome: 'error', transient: false }]);

  // Everything else is no answer, and nothing is taken from it: a summary alone, even one that names a
  // handle, a result cut short, two results, a status this server does not know, "found" with nobody in
  // it, a candidate that is not an X handle, or an address that is another account's.
  const summary = { type: 'text', text: 'Found one professional X candidate: @jane_doe. The index record was matched to the expected person by LinkedIn profile.' };
  const json = (value) => ({ type: 'text', text: JSON.stringify(value) });
  for (const result of [
    null,
    {},
    { content: [summary] },
    { content: [summary, { type: 'text', text: JSON.stringify(outcome('found', 'x_profile_in_record', { candidates: [xAccount('jane_doe')] })).slice(0, 80) }] },
    { content: [summary, json(outcome('found', 'x_profile_in_record', { candidates: [xAccount('jane_doe')] })), json(outcome('no_match', 'no_index_record'))] },
    { content: [summary, json([outcome('found', 'x_profile_in_record', { candidates: [xAccount('jane_doe')] })])] },
    { content: [summary, json({ candidates: [xAccount('jane_doe')] })] },
    { content: [summary, json(outcome('verified', 'x_profile_in_record', { candidates: [xAccount('jane_doe')] }))] },
    { content: [summary, json(outcome('found', 'x_profile_in_record'))] },
    { content: [summary, json(outcome('found', 'x_profile_in_record', { candidates: [{ handle: 'not a handle!', url: 'https://x.com/jane_doe' }] }))] },
    { content: [summary, json(outcome('found', 'x_profile_in_record', { candidates: [{ handle: 'jane_doe', url: 'https://x.com/someone_else' }] }))] },
    { content: [summary, json(outcome('found', 'x_profile_in_record', { candidates: [{ handle: 'jane_doe', url: 'https://example.com/jane_doe' }] }))] },
    { content: [summary, json(outcome('found', 'x_profile_in_record', { candidates: ['jane_doe'] }))] },
  ])
    assert.deepEqual(readLookup(result), { outcome: 'error', transient: false }, JSON.stringify(result)?.slice(0, 160));
});

test('the lookup is one fixed address and one tool, and a server set up any other way asks nothing', async () => {
  assert.equal(profileLookupStatus(ENV).ready, true);
  assert.ok(!JSON.stringify(profileLookupStatus(ENV)).includes(TOKEN));
  assert.equal(profileLookupStatus({ ...ENV, PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url + '/' }).ready, true);
  assert.deepEqual([profileLookupStatus({}).via, profileLookupStatus({ PROFILE_LOOKUP_MCP_URL: PROFILE_MCP.url }).via], ['PROFILE_LOOKUP_MCP_URL is not set', 'PROFILE_LOOKUP_MCP_TOKEN is not set']);
  for (const url of ['https://elsewhere.example/api/mcp', 'http://niamonx-profile-mcp.vercel.app/api/mcp', PROFILE_MCP.url + '?next=1', PROFILE_MCP.url.replace('/api/mcp', '/api/other'), 'https://user:pass@niamonx-profile-mcp.vercel.app/api/mcp', 'niamonx'])
    assert.equal(profileLookupStatus({ ...ENV, PROFILE_LOOKUP_MCP_URL: url }).ready, false, url);

  // Five published people. Two of them already have a verified handle from an earlier step.
  assert.equal(await admit(domain), 'first');
  await research.resolveAccount(domain);
  await research.findPeople(domain, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await research.findPeople(domain, { question: 'Who are the engineers?', roles: ['Staff Software Engineer'] });
  await research.findPeople(domain, { question: 'Who runs developer productivity?', roles: ['Head of Developer Productivity'] });
  await updateAccount(domain, (account) => {
    account.people['katherine-johnson'] = { ...structuredClone(account.people['grace-hopper']), key: 'katherine-johnson', name: 'Katherine Johnson', firstName: 'Katherine', lastName: 'Johnson', title: 'Staff Software Engineer', linkedinUrl: linkedin('katherine-johnson') };
  });
  for (const key of EVERYBODY) await publish(domain, key);
  // Each stands on an independent public page, saved as the check that confirms a profile saves one. A
  // handle a provider's profile states would be a candidate, and no check on what the lookup suggests
  // (the test near the end of this file holds that).
  for (const [person, name, handle] of [['ada-lovelace', 'Ada Lovelace', 'ada_builds'], ['grace-hopper', 'Grace Hopper', 'gracehopper']])
    await updateAccount(domain, (account) => void keepHandles(account, [{ handle, owner: 'person', person: name, evidence: { kind: 'anchor', url: 'https://github.com/' + person, anchor: 'GitHub profile', shown: `${name} gives x.com/${handle} as their X account.`, person } }]));

  // No lookup address, or one that is not the trusted address: nobody is looked up, nothing is bought,
  // and everybody is listed as still to be looked up, the two with a handle among them.
  for (const [more, said] of [
    [{ env: {} }, /PROFILE_LOOKUP_MCP_URL is not set/],
    [{ env: { ...ENV, PROFILE_LOOKUP_MCP_URL: 'https://elsewhere.example/api/mcp' } }, /is not the profile lookup this server trusts/],
  ]) {
    const result = await discover({}, more);
    assert.deepEqual(
      [result.status, result.people.map((person) => [person.key, person.outcome, person.email, person.next, person.handle])],
      ['unavailable', [['ada-lovelace', 'not_looked_up', 'not_asked', 'lookup', 'ada_builds'], ['grace-hopper', 'not_looked_up', 'not_asked', 'lookup', 'gracehopper'], ['barbara-liskov', 'not_looked_up', 'not_asked', 'lookup', undefined], ['edsger-dijkstra', 'not_looked_up', 'not_asked', 'lookup', undefined], ['katherine-johnson', 'not_looked_up', 'not_asked', 'lookup', undefined]]],
    );
    assert.match(result.note, said);
  }
  assert.deepEqual([bought, requests, checked, discoveryLabel({ status: 'unavailable' })], [[], [], [], 'Profile lookup is unavailable']);
});

test('all five published people are looked up once, the two with a handle included, and each ends with an outcome of their own', async () => {
  const result = await discover();
  assert.deepEqual([result.status, result.asked, result.allowance], ['done', EVERYBODY, { allowed: 12, used: 5 }]);

  // Each provider is asked only while nobody before it returned a personal address for that person.
  assert.deepEqual(EVERYBODY.map(boughtFor), [ALL.slice(0, 1), ALL.slice(0, 2), ALL, ALL, ALL]);
  // One handshake, then one call per person, each to the one tool, with the token in a header, the
  // session the server gave, and no redirect followed.
  assert.deepEqual(requests.map((request) => request.method), ['initialize', 'notifications/initialized', ...Array(5).fill('tools/call')]);
  assert.ok(requests.every((request) => request.authorization === 'Bearer ' + TOKEN && request.redirect === 'manual'));
  assert.deepEqual(requests.slice(1).map((request) => request.session), Array(6).fill('session-1'));
  assert.deepEqual([...new Set(lookups.map((call) => call.name))], ['find_professional_x_profile']);
  // Everybody is asked about by their own name and LinkedIn address, and with their own address only.
  // Ada's known work address is not her personal one, so the next the provider gave is sent. Barbara's
  // only address is on the company's domain, and the address in the answer about another Katherine is
  // not hers: neither is sent.
  assert.deepEqual(Object.fromEntries(lookups.map((call) => [call.arguments.expected_name, call.arguments])), {
    'Ada Lovelace': { expected_name: 'Ada Lovelace', linkedin_url: linkedin('ada-lovelace'), company_domain: domain, email: 'ada.private@mailbox.example' },
    'Grace Hopper': { expected_name: 'Grace Hopper', linkedin_url: linkedin('grace-hopper'), company_domain: domain, email: 'grace.h@mailbox.example' },
    'Barbara Liskov': { expected_name: 'Barbara Liskov', linkedin_url: linkedin('barbara-liskov'), company_domain: domain },
    'Edsger Dijkstra': { expected_name: 'Edsger Dijkstra', linkedin_url: linkedin('edsger-dijkstra'), company_domain: domain },
    'Katherine Johnson': { expected_name: 'Katherine Johnson', linkedin_url: linkedin('katherine-johnson'), company_domain: domain, email: 'kat.j@mailbox.example' },
  });

  // The two who already had a handle keep it. For Ada the lookup suggested the same handle, which
  // confirms it. For Grace it suggested another profile, which is dropped. Neither goes to the check:
  // the handle they have is the check. Of the three without one, a single suggested profile goes to it,
  // with no address, and what the lookup thinks of its own match counts for nothing.
  assert.deepEqual(checked.map((candidate) => [candidate.person.key, candidate.handle, candidate.profileUrl, candidate.hints, candidate.company]), [['edsger-dijkstra', 'edsger_d', 'https://x.com/edsger_d', [], { domain, name: 'Example Systems' }]]);
  assert.ok(!JSON.stringify(checked).includes('mailbox.example'));
  assert.deepEqual(result.people.map((person) => [person.key, person.outcome, person.email, person.next, person.handle]), [
    ['ada-lovelace', 'confirmed_existing', 'candidate', 'none', 'ada_builds'],
    ['grace-hopper', 'kept_existing', 'candidate', 'none', 'gracehopper'],
    ['barbara-liskov', 'no_match', 'error', 'retry_by_name', undefined],
    ['edsger-dijkstra', 'candidate_unconfirmed', 'unavailable', 'retry_by_name', undefined],
    ['katherine-johnson', 'ambiguous', 'candidate', 'none', undefined],
  ]);
  assert.deepEqual(result.people.slice(0, 3).map((person) => person.detail), [
    'They already had a verified X handle, and a separate profile lookup suggested the same one.',
    'They already had a verified X handle, which stands. A separate profile lookup suggested a different profile, which is not used. The address found for them is not one the record carries.',
    'A profile lookup found no professional X profile for them. Their record states no X account. The search for an address to look up by did not finish, so this is tried again.',
  ]);
  const account = await readAccount(domain);
  assert.deepEqual(xState(account).handles.map((entry) => [entry.handle, entry.evidence.kind]), [['ada_builds', 'anchor'], ['gracehopper', 'anchor']]);
  assert.deepEqual(xState(account).discovery.map((entry) => [entry.key, entry.outcome, entry.email, entry.tried, entry.settled, entry.attempts, entry.handle]), [
    ['ada-lovelace', 'confirmed_existing', 'candidate', ['contactout: candidate'], true, 1, 'ada_builds'],
    ['grace-hopper', 'kept_existing', 'candidate', ['contactout: none', 'wiza: candidate'], true, 1, undefined],
    ['barbara-liskov', 'no_match', 'error', ['contactout: none', 'wiza: error', 'limadata: none'], false, 1, undefined],
    ['edsger-dijkstra', 'candidate_unconfirmed', 'unavailable', ['contactout: unavailable', 'wiza: unavailable', 'limadata: unavailable'], false, 1, undefined],
    ['katherine-johnson', 'ambiguous', 'candidate', ['contactout: none', 'wiza: none', 'limadata: candidate'], true, 1, undefined],
  ]);
  // The lookup's caution about Grace's record is kept by its name, and nobody else has one.
  assert.deepEqual(xState(account).discovery.map((entry) => entry.flags), [undefined, ['email_not_matched'], undefined, undefined, undefined]);
  // Nothing private is in the tool's answer or anywhere on the record: no address, no profile that was
  // not confirmed, no token, and none of what a provider said when it failed. The contact card is untouched.
  for (const secret of [...PRIVATE, 'edsger_d']) assert.ok(!JSON.stringify(result).includes(secret) && !(await saved()).includes(secret), secret);
  assert.deepEqual([account.people['ada-lovelace'].email.value, account.people['grace-hopper'].email.value, account.run.lookups.xProfileLookups, xState(account).discovering], ['ada@example.com', undefined, 5, undefined]);
  assert.deepEqual(account.run.steps.filter((step) => step.source === 'Profile lookup').map((step) => [step.label, step.status, step.detail]), [['Look up 5 buying-group people for a professional X profile', 'done', '2 with a verified handle, 3 without, 2 left open']]);
  assert.equal(discoveryLabel(result), '5 people looked up, 3 of the buying group without a handle');
});

test('a repeat asks nothing, a lookup left open is resumed by name without paying twice, and a refresh takes up what a failure left', async () => {
  const [paid, asked] = [bought.length, lookups.length];
  // Called again, with everybody looked up: nothing is asked and nothing is bought, and everybody is listed.
  const again = await discover();
  assert.deepEqual([again.status, again.people.map((person) => person.key), bought.length, lookups.length, again.allowance.used], ['nothing_to_do', EVERYBODY, paid, asked, 5]);
  // Naming somebody whose lookup settled changes nothing.
  assert.equal((await discover({ retry: ['ada-lovelace', 'katherine-johnson', 'nobody'] })).status, 'nothing_to_do');
  assert.deepEqual([bought.length, lookups.length], [paid, asked]);

  // Named, Barbara is resumed. The two providers that answered for her are not asked again. Only the one
  // that failed is, and this time it has an address. The lookup has a profile, and the check that would
  // confirm it fails: still not hers, and still open.
  later = true;
  const second = await discover({ retry: ['barbara-liskov'] });
  assert.deepEqual([second.status, second.asked, second.allowance.used], ['done', ['barbara-liskov'], 6]);
  assert.deepEqual(boughtFor('barbara-liskov').slice(3), ['wiza_reveal_person']);
  assert.deepEqual(lookups.at(-1).arguments, { expected_name: 'Barbara Liskov', linkedin_url: linkedin('barbara-liskov'), company_domain: domain, email: 'b.liskov@mailbox.example' });
  assert.deepEqual(second.people.find((person) => person.key === 'barbara-liskov'), { key: 'barbara-liskov', name: 'Barbara Liskov', outcome: 'awaiting_corroboration', email: 'candidate', detail: 'A profile lookup suggested an X profile, and the check that could confirm it did not finish.', next: 'retry_by_name' });
  assert.ok(!JSON.stringify(second).includes('barbaraliskov') && !(await saved()).includes('barbaraliskov'));

  // Resumed once more, the check confirms it. No provider is asked at all, and the address found a
  // moment ago is the one the lookup is given.
  corroborateBarbara = () => ({ verified: true, anchor: { kind: 'conference page', url: 'https://conf.example.org/speakers/barbara-liskov', shown: 'Barbara Liskov (@barbaraliskov), Staff Software Engineer at Example Systems' } });
  const third = await discover({ retry: ['barbara-liskov'] });
  assert.deepEqual([boughtFor('barbara-liskov').length, lookups.at(-1).arguments.email], [4, 'b.liskov@mailbox.example']);
  assert.deepEqual(third.people.find((person) => person.key === 'barbara-liskov'), { key: 'barbara-liskov', name: 'Barbara Liskov', outcome: 'verified', email: 'candidate', detail: 'A profile lookup suggested an X handle, and an independent public page confirms it is theirs.', handle: 'barbaraliskov', next: 'none' });
  let account = await readAccount(domain);
  const hers = xState(account).handles.at(-1);
  assert.deepEqual([hers.handle, hers.owner, hers.person, hers.evidence], ['barbaraliskov', 'person', 'Barbara Liskov', { kind: 'anchor', url: 'https://conf.example.org/speakers/barbara-liskov', anchor: 'conference page', shown: 'Barbara Liskov (@barbaraliskov), Staff Software Engineer at Example Systems', person: 'barbara-liskov' }]);
  const lookedUp = (key) => xState(account).discovery.find((entry) => entry.key === key);
  assert.deepEqual([lookedUp('barbara-liskov').tried, lookedUp('barbara-liskov').attempts, lookedUp('barbara-liskov').settled], [['contactout: none', 'wiza: candidate'], 3, true]);
  for (const secret of [...PRIVATE, 'edsger_d']) assert.ok(!JSON.stringify(third).includes(secret) && !(await saved()).includes(secret), secret);

  // A refresh is a new run. Whoever settled is left alone. Edsger, whose providers could not be used
  // last time, is taken up again without being named, so a failure does not leave him unasked for good.
  // The providers are back, and the first of them has an address: the other two are not asked. This
  // time the lookup answers from a record that carries the LinkedIn address the account holds for him,
  // and that is the tie: no public page is read, and the check is not asked.
  await research.settleRun(domain, 'completed');
  assert.equal(await admit(domain), 'refresh');
  recovered = true;
  const [before, calls, checks] = [bought.length, lookups.length, checked.length];
  const refreshed = await discover();
  assert.deepEqual([refreshed.status, refreshed.asked, refreshed.allowance.used, bought.slice(before), lookups.length - calls], ['done', ['edsger-dijkstra'], 1, ['edsger-dijkstra contactout_linkedin_contact_info'], 1]);
  assert.deepEqual(refreshed.people.map((person) => [person.key, person.outcome, person.next, person.handle]), [
    ['ada-lovelace', 'confirmed_existing', 'none', 'ada_builds'],
    ['grace-hopper', 'kept_existing', 'none', 'gracehopper'],
    ['barbara-liskov', 'verified', 'none', 'barbaraliskov'],
    ['edsger-dijkstra', 'verified', 'none', 'edsger_d'],
    ['katherine-johnson', 'ambiguous', 'none', undefined],
  ]);
  account = await readAccount(domain);
  assert.deepEqual([lookedUp('edsger-dijkstra').tried, lookedUp('edsger-dijkstra').attempts, lookedUp('edsger-dijkstra').email], [['contactout: candidate'], 1, 'candidate']);
  const his = xState(account).handles.at(-1);
  // What is saved with it is what the tie was, and nothing private: who was asked about, by which
  // address and name, the one handle the answer named, and the answer in the words that count.
  assert.deepEqual([checked.length - checks, his.handle, his.owner, his.person, his.evidence], [0, 'edsger_d', 'person', 'Edsger Dijkstra', { kind: 'lookup', person: 'edsger-dijkstra', linkedinUrl: linkedin('edsger-dijkstra'), name: 'Edsger Dijkstra', handle: 'edsger_d', match: TIE }]);
  assert.equal(refreshed.people.find((person) => person.key === 'edsger-dijkstra').detail, 'A profile lookup answered with their X handle, from a record carrying the LinkedIn address the account holds for them and their full name.');
  // Called once more at the end of the pass, with nobody new: a no-op.
  assert.deepEqual([(await discover()).status, bought.length, lookups.length], ['nothing_to_do', before + 1, calls + 1]);
  for (const secret of PRIVATE) assert.ok(!JSON.stringify(refreshed).includes(secret) && !(await saved()).includes(secret), secret);
  await research.settleRun(domain, 'cancelled');
  await assert.rejects(discover(), /No research run is open/);
});

test('a lookup that cannot be asked buys nothing, keeps what was learned, and says so without repeating what it was told', async () => {
  const other = 'refused.example.com';
  assert.equal(await admit(other), 'first');
  await research.findPeople(other, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await publish(other, 'ada-lovelace');
  const paid = bought.length;
  const refusing = async () => new Response(`no such token ${TOKEN} for ada.private@mailbox.example`, { status: 401 });
  const result = await discoverGroupProfiles(other, {}, { ...deps, http: refusing });
  assert.deepEqual(result.people, [{ key: 'ada-lovelace', name: 'Ada Lovelace', outcome: 'lookup_error', email: 'not_asked', detail: 'The profile lookup did not finish. The lookup refused this server’s token. Check PROFILE_LOOKUP_MCP_TOKEN.', next: 'retry_by_name' }]);
  let record = await readAccount(other);
  assert.deepEqual([bought.length, record.run.steps.at(-1).status, xState(record).discovery[0].email], [paid, 'failed', 'not_asked']);
  for (const secret of PRIVATE) assert.ok(!JSON.stringify(result).includes(secret) && !JSON.stringify(record).includes(secret), secret);

  // A server that fails is tried again before it is given up on. The address is bought once, here.
  const tries = [];
  const failing = async (address, init) => {
    const body = JSON.parse(init.body);
    tries.push(body.method);
    if (body.method === 'initialize') return Response.json({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-06-18' } });
    return body.method === 'tools/call' ? new Response('down', { status: 503 }) : new Response(null, { status: 202 });
  };
  const down = await discoverGroupProfiles(other, { retry: ['ada-lovelace'] }, { ...deps, http: failing });
  assert.deepEqual([tries, down.people[0].outcome, down.people[0].email, down.people[0].detail, bought.length], [['initialize', 'notifications/initialized', 'tools/call', 'tools/call'], 'lookup_error', 'candidate', 'The profile lookup did not finish. It can be asked again.', paid + 1]);
  // A redirect is not followed. What the providers already answered is kept through the failure, and
  // after three tries in a run a name no longer resumes it.
  const moved = await discoverGroupProfiles(other, { retry: ['ada-lovelace'] }, { ...deps, http: async () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/api/mcp' } }) });
  assert.match(moved.people[0].detail, /answered with a redirect, which this server does not follow\. It has been tried as often as it will be in this run\.$/);
  record = await readAccount(other);
  assert.deepEqual([moved.people[0].next, xState(record).discovery[0].email, xState(record).discovery[0].tried, xState(record).discovery[0].attempts], ['none', 'candidate', ['contactout: candidate'], 3]);
  assert.equal((await discoverGroupProfiles(other, { retry: ['ada-lovelace'] }, deps)).status, 'nothing_to_do');

  // The next run takes her up again by itself, with a lookup that answers. The provider that already
  // answered is not paid a second time, and its address is still the one the lookup is given.
  await research.settleRun(other, 'completed');
  assert.equal(await admit(other), 'refresh');
  const next = await discoverGroupProfiles(other, {}, deps);
  assert.deepEqual([next.status, next.asked, bought.length, lookups.at(-1).arguments.email], ['done', ['ada-lovelace'], paid + 1, 'ada.private@mailbox.example']);
  // The profile it suggests is confirmed by nothing, so it is not hers and is not shown.
  assert.deepEqual(next.people, [{ key: 'ada-lovelace', name: 'Ada Lovelace', outcome: 'candidate_unconfirmed', email: 'candidate', detail: 'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used.', next: 'none' }]);
  assert.ok(!JSON.stringify(next).includes('Ada_Builds') && !(await saved(other)).includes('Ada_Builds'));
});

test('a lookup that says it cannot answer is taken at its word: asked again when that could help, and not when it could not', async () => {
  const down = 'down.example.com';
  assert.equal(await admit(down), 'first');
  await research.findPeople(down, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  await publish(down, 'ada-lovelace');
  const [paid, calls] = [bought.length, lookups.length];
  const answering = (result, summary) => server(() => envelope(summary, result));
  const ask = (http, input = {}) => discoverGroupProfiles(down, input, { ...deps, http });

  // It cannot answer and says asking again will not help: it is asked once, and the person stays open.
  const broken = await ask(answering(outcome('unavailable', 'provider_auth', { source: null }), 'Unavailable. The professional index rejected the server credential. Retrying will not help until this is fixed.'));
  assert.deepEqual([broken.people[0].outcome, broken.people[0].email, broken.people[0].next, broken.people[0].detail, lookups.length - calls], ['lookup_error', 'candidate', 'retry_by_name', 'The profile lookup did not finish. The lookup says it cannot answer until it is put right on its side.', 1]);
  // It cannot answer for now and says asking again may help: it is asked twice before it is left.
  const busy = await ask(answering(outcome('unavailable', 'rate_limited', { retryable: true, source: null }), 'Unavailable. The professional index is rate limiting requests. Try again later.'), { retry: ['ada-lovelace'] });
  assert.deepEqual([busy.people[0].outcome, busy.people[0].next, busy.people[0].detail, lookups.length - calls], ['lookup_error', 'retry_by_name', 'The profile lookup did not finish. It can be asked again.', 3]);
  // It will not take the request as it stands: that is not asked again, by name or in a later run.
  const refused = await ask(answering(outcome('invalid_request', 'linkedin_url_invalid', { identifiersUsed: [], lookups: 0, source: null }), 'Invalid request. linkedin_url must be a linkedin.com/in/ profile URL.'), { retry: ['ada-lovelace'] });
  assert.deepEqual([refused.people[0].outcome, refused.people[0].next, refused.people[0].detail], ['lookup_error', 'none', 'The profile lookup did not finish. The lookup would not take the request as it stands for them, so it is not made again.']);
  assert.equal((await ask(http, { retry: ['ada-lovelace'] })).status, 'nothing_to_do');
  // Through all of it the address was bought once, and nothing the lookup said is on the record.
  assert.equal(bought.length, paid + 1);
  for (const secret of [...PRIVATE, 'provider_auth', 'rate_limited', 'linkedin_url_invalid', 'People Data Labs']) assert.ok(!(await saved(down)).includes(secret), secret);
});

test('one person’s result is only ever theirs: a profile suggested for two people is nobody’s, and with no check it waits', async () => {
  const shared = 'shared.example.com';
  assert.equal(await admit(shared), 'first');
  await research.findPeople(shared, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(shared, key);
  const same = server(() => found('shared_handle'));
  const sure = async () => ({ verified: true, anchor: { kind: 'personal site', url: 'https://someone.example.dev/', shown: 'On X as @shared_handle.' } });

  // With no check to confirm a profile, everybody is still looked up once, and what the lookup suggested
  // waits: it is nobody's handle, and it is not shown.
  const paid = bought.length;
  const waiting = await discoverGroupProfiles(shared, {}, { ...deps, http: same, corroborate: undefined });
  assert.deepEqual(waiting.people.map((person) => [person.key, person.outcome, person.email, person.next, person.detail]), [
    ['ada-lovelace', 'awaiting_corroboration', 'candidate', 'retry_by_name', 'A profile lookup suggested an X profile, and the check that could confirm it did not finish. This server has no check that could confirm it yet.'],
    ['grace-hopper', 'awaiting_corroboration', 'candidate', 'retry_by_name', 'A profile lookup suggested an X profile, and the check that could confirm it did not finish. This server has no check that could confirm it yet.'],
  ]);
  assert.equal(bought.length, paid + 3);

  // Resumed with a check that would confirm anything: the same profile for two people is neither's.
  // Nobody is paid a second time for what they already answered.
  const resumed = await discoverGroupProfiles(shared, { retry: ['ada-lovelace', 'grace-hopper'] }, { ...deps, http: same, corroborate: sure });
  assert.deepEqual(resumed.people.map((person) => [person.key, person.outcome, person.next, person.handle]), [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined], ['grace-hopper', 'candidate_unconfirmed', 'none', undefined]]);
  assert.match(resumed.people[0].detail, /The same profile was suggested for more than one person\.$/);
  assert.deepEqual([bought.length, xState(await readAccount(shared)).handles], [paid + 3, []]);
  for (const result of [waiting, resumed]) assert.ok(!JSON.stringify(result).includes('shared_handle'));
  assert.ok(!(await saved(shared)).includes('shared_handle'));
});

test('a provider’s answer about several people gives a person only their own address, and one that does not say whose it is goes on to the next provider', async () => {
  const mixed = 'rows.example.com';
  assert.equal(await admit(mixed), 'first');
  await research.findPeople(mixed, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(mixed, key);
  const paid = [];
  const answering = async (action, input) => {
    const asked = String(input.profile ?? input.linkedin_url);
    const person = asked.split('/').at(-1);
    const provider = EMAIL_STAGES.find((stage) => stage.action === action).provider;
    paid.push(`${person} ${provider}`);
    // Ada: two rows, and the first is somebody else's. Hers is the second.
    if (person === 'ada-lovelace') return { results: [{ linkedin: linkedin('unrelated-engineer'), personal_email: 'unrelated@mailbox.example' }, { linkedin: asked, personal_email: 'ada.private@mailbox.example' }] };
    // Grace: a receipt that repeats her address over a record of somebody else, then one record that
    // carries her address and another profile's together, then her own address by itself.
    if (provider === 'contactout') return { result: { input, status_code: 200, profile: { url: linkedin('unrelated-engineer'), personal_email: ['unrelated@mailbox.example'] } } };
    if (provider === 'wiza') return { data: { linkedin_profile_url: asked, linkedin: linkedin('unrelated-engineer'), email: 'unrelated.two@mailbox.example', email_type: 'personal' } };
    return { personal_email: 'grace.h@mailbox.example' };
  };
  const calls = lookups.length;
  const result = await discoverGroupProfiles(mixed, {}, { ...deps, emails: answering, http: server(() => envelope('No match: the professional index has no record for these identifiers.', outcome('no_match', 'no_index_record'))) });

  // Ada's first provider is the only one asked for her. All three are asked for Grace.
  assert.deepEqual([paid.filter((entry) => entry.startsWith('ada-lovelace ')), paid.filter((entry) => entry.startsWith('grace-hopper '))], [['ada-lovelace contactout'], ['grace-hopper contactout', 'grace-hopper wiza', 'grace-hopper limadata']]);
  // Each is looked up with her own address, and never with the one that sat beside it.
  assert.deepEqual(Object.fromEntries(lookups.slice(calls).map((call) => [call.arguments.expected_name, call.arguments.email])), { 'Ada Lovelace': 'ada.private@mailbox.example', 'Grace Hopper': 'grace.h@mailbox.example' });
  assert.deepEqual(result.people.map((person) => [person.key, person.outcome, person.email, person.next, person.handle]), [['ada-lovelace', 'no_match', 'candidate', 'none', undefined], ['grace-hopper', 'no_match', 'candidate', 'none', undefined]]);
  // The record keeps how each provider ended, in the same fixed words, and nothing of what any of them said.
  assert.deepEqual(xState(await readAccount(mixed)).discovery.map((entry) => [entry.key, entry.tried, entry.settled]), [['ada-lovelace', ['contactout: candidate'], true], ['grace-hopper', ['contactout: none', 'wiza: none', 'limadata: candidate'], true]]);
  for (const secret of [...PRIVATE, 'unrelated']) assert.ok(!JSON.stringify(result).includes(secret) && !(await saved(mixed)).includes(secret), secret);
});

test('the specialist has one tool for this, which takes no name, address or handle from a model', () => {
  const library = readFileSync(fileURLToPath(new URL('../lib/x-discovery.ts', import.meta.url)), 'utf8');
  // One lookup address, one tool, and neither of the server's wider tools anywhere.
  assert.deepEqual([PROFILE_MCP.url, PROFILE_MCP.tool], ['https://niamonx-profile-mcp.vercel.app/api/mcp', 'find_professional_x_profile']);
  assert.deepEqual([...new Set([...library.matchAll(/'https:\/\/([a-z0-9.-]+)[/']/g)].map((match) => match[1]))], ['niamonx-profile-mcp.vercel.app', 'x.com']);
  assert.doesNotMatch(library, /email_to_profile|get_profile_lookup|tools\/list|console\.|maxCredits/);
  const tool = readFileSync(fileURLToPath(new URL('../agent/subagents/signals/tools/discover_x_profiles.ts', import.meta.url)), 'utf8');
  assert.ok(tool.includes('execute: ({ domain, retry }, ctx) => discoverGroupProfiles(domain, { retry }, {'));
  assert.deepEqual(Object.keys(xTools.discover_x_profiles.inputSchema.shape), ['domain', 'retry']);
  assert.match(xTools.discover_x_profiles.description, /You never see an address, a profile that was not confirmed, or what a provider said/);
  assert.match(xTools.discover_x_profiles.description, /people who already have a verified handle as well as people who have none/);
  const guide = readFileSync(fileURLToPath(new URL('../agent/subagents/signals/instructions.md', import.meta.url)), 'utf8');
  assert.ok(guide.includes('**`discover_x_profiles`**'));
  assert.match(guide, /It takes no names and covers everyone who has not been looked up/);
  // The specialist is told to call it once the group is published, and once more at the end for whoever is new.
  assert.match(guide, /as soon as `review_account` lists published people/);
  assert.match(guide, /Call it once more at the end of the pass, before `finish_signals`/);
});

test('a lookup that ties its record to the person by the LinkedIn address the account holds is the tie, and anything weaker still goes to the check', async () => {
  const site = 'anchored.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  // Ada's record carries the very address the account holds for her, and her full name, and the lookup
  // raised no caution. Grace's was matched by name and company, which is not the address.
  const answers = {
    'Ada Lovelace': () => found('ada_tied', { identity: { anchor: 'linkedin_url', name: 'full', linkedin: 'match', companyDomain: 'past', email: 'matched' } }),
    'Grace Hopper': () => found('grace_named', { identity: { anchor: 'name_and_company', name: 'full', linkedin: 'not_in_record', companyDomain: 'current', email: 'matched' } }),
  };
  const seen = [];
  const judge = async (candidate) => {
    seen.push(candidate.person.key + ' ' + candidate.handle);
    return { verified: false, reason: 'No public page ties this profile to them.' };
  };
  const result = await discoverGroupProfiles(site, {}, { ...deps, http: server((name) => answers[name]()), corroborate: judge });

  // Ada's handle stands on the lookup. It is shown, it is settled, and no public page was read for it.
  assert.deepEqual(result.people.find((person) => person.key === 'ada-lovelace'), { key: 'ada-lovelace', name: 'Ada Lovelace', outcome: 'verified', email: 'candidate', detail: 'A profile lookup answered with their X handle, from a record carrying the LinkedIn address the account holds for them and their full name.', handle: 'ada_tied', next: 'none' });
  // Grace's goes to the check like any other candidate, and with nothing independent it is used for nothing.
  assert.deepEqual(result.people.find((person) => person.key === 'grace-hopper'), { key: 'grace-hopper', name: 'Grace Hopper', outcome: 'candidate_unconfirmed', email: 'candidate', detail: 'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used.', next: 'none' });
  assert.deepEqual(seen, ['grace-hopper grace_named']);
  // What is saved for Ada is the handle, who it is for, and the address that tied it: the one already on her.
  assert.deepEqual(xState(await readAccount(site)).handles.map((entry) => [entry.handle, entry.owner, entry.person, entry.evidence]), [['ada_tied', 'person', 'Ada Lovelace', { kind: 'lookup', person: 'ada-lovelace', linkedinUrl: linkedin('ada-lovelace'), name: 'Ada Lovelace', handle: 'ada_tied', match: TIE }]]);
  for (const secret of [...PRIVATE, 'grace_named']) assert.ok(!JSON.stringify(result).includes(secret) && !(await saved(site)).includes(secret), secret);
});

// The lookup's own word that its record is the person's, in an answer with every field the server sends.
const TIED = { anchor: 'linkedin_url', name: 'full', linkedin: 'match', companyDomain: 'current', email: 'matched' };
const tying = (more = {}, handle = 'jane_doe') => outcome('found', 'x_profile_in_record', { candidates: [xAccount(handle)], identity: TIED, ...more });

test('the lookup ties a handle by one account, the exact LinkedIn address, the full name and a stated, empty list of cautions: any of those missing, null, malformed or unknown is no tie, and what it says beside them is neutral unless it is a contradiction', () => {
  assert.equal(lookupTie(tying()), true);
  assert.deepEqual(readLookup(envelope('Found one professional X candidate.', tying())), { outcome: 'candidate', handle: 'jane_doe', hints: [], flags: [], anchored: true });

  const less = (part) => Object.fromEntries(Object.entries(TIED).filter(([name]) => name !== part));
  // Those four are sufficient. What the lookup says of the employer and of the address it was given
  // does not make the tie: a record with no employer in it, a request that named none, a past one, an
  // address it could not place or was not given, a word of either kind this server has not met, or no
  // word at all. Nor does which identifiers it says it used.
  const neutral = {
    'a former employer': tying({ identity: { ...TIED, companyDomain: 'past' } }),
    'a record that names no employer': tying({ identity: { ...TIED, companyDomain: 'not_in_record' } }),
    'a request that gave no employer': tying({ identity: { ...TIED, companyDomain: 'not_provided' } }),
    'an address it could not place': tying({ identity: { ...TIED, email: 'unknown' } }),
    'no address given': tying({ identity: { ...TIED, email: 'not_provided' } }),
    'all of those at once': tying({ identity: { ...TIED, companyDomain: 'not_in_record', email: 'unknown' } }),
    'no word on the employer': tying({ identity: less('companyDomain') }),
    'no word on the address it was given': tying({ identity: less('email') }),
    'null for both': tying({ identity: { ...TIED, companyDomain: null, email: null } }),
    'no word on what it used': tying({ identifiersUsed: undefined }),
  };
  for (const [why, payload] of Object.entries(neutral)) {
    assert.equal(lookupTie(payload), true, why);
    assert.deepEqual(readLookup(envelope('Found one professional X candidate: @jane_doe.', payload)), { outcome: 'candidate', handle: 'jane_doe', hints: [], flags: [], anchored: true }, why);
  }

  const short = {
    // The cautions have to be stated, as a list, and there have to be none.
    'no list of cautions': tying({ flags: undefined }),
    'null for the cautions': tying({ flags: null }),
    'a word for the cautions': tying({ flags: 'none' }),
    'a record for the cautions': tying({ flags: {} }),
    'a caution this server knows': tying({ flags: ['email_set_aside'] }),
    'a caution this server does not know': tying({ flags: ['a_flag_this_server_does_not_know'] }),
    'a list holding no caution’s name': tying({ flags: [null] }),
    // One account, stated once.
    'the same account listed twice': tying({ candidates: [xAccount('jane_doe'), xAccount('Jane_Doe')] }),
    // The record has to be matched by the address and the full name, and say so.
    'no word on the match': tying({ identity: null }),
    'a list for the match': tying({ identity: [TIED] }),
    'a word for the match': tying({ identity: 'linkedin_url' }),
    'matched by name and company': tying({ identity: { ...TIED, anchor: 'name_and_company' } }),
    'no word on what it was matched by': tying({ identity: less('anchor') }),
    'an address the record does not carry': tying({ identity: { ...TIED, linkedin: 'not_in_record' } }),
    'no word on the address': tying({ identity: less('linkedin') }),
    'part of the name': tying({ identity: { ...TIED, name: 'partial' } }),
    'no word on the name': tying({ identity: less('name') }),
    'true for the name': tying({ identity: { ...TIED, name: true } }),
    // A contradiction stops the tie, with the caution the lookup raises for one and without it.
    'a different employer, with its caution': tying({ identity: { ...TIED, companyDomain: 'mismatch' }, flags: ['employer_conflict'] }),
    'a different employer with no caution raised': tying({ identity: { ...TIED, companyDomain: 'mismatch' } }),
    'an address that did not match, with its caution': tying({ identity: { ...TIED, email: 'not_matched' }, flags: ['email_not_matched'] }),
    'an address that did not match with no caution raised': tying({ identity: { ...TIED, email: 'not_matched' } }),
    // And the answer has to be “found”.
    'an ambiguous answer': { ...tying(), status: 'ambiguous' },
    'no match': { ...tying(), status: 'no_match' },
  };
  for (const [why, payload] of Object.entries(short)) {
    assert.equal(lookupTie(payload), false, why);
    // Read from the lookup's own envelope it is a candidate at most, never a tie.
    const read = readLookup(envelope('Found one professional X candidate: @jane_doe. The index record was matched to the expected person by LinkedIn profile.', payload));
    assert.ok(read.outcome !== 'candidate' || read.anchored === false, why);
  }
  for (const nothing of [null, undefined, 'found', [], [tying()]]) assert.equal(lookupTie(nothing), false);
});

test('the two optional words are held to the lookup’s contract when they are stated: an address it set aside, a word it does not have and a value that is no word are no tie, though the list of cautions is empty', () => {
  const employer = (companyDomain) => tying({ identity: { ...TIED, companyDomain } });
  const address = (email) => tying({ identity: { ...TIED, email } });
  // Every word of the contract that agrees or says nothing leaves the tie, and so does no word at all.
  for (const word of ['current', 'past', 'not_in_record', 'not_provided', null, undefined]) assert.equal(lookupTie(employer(word)), true, 'employer: ' + word);
  for (const word of ['matched', 'unknown', 'not_provided', null, undefined]) assert.equal(lookupTie(address(word)), true, 'address: ' + word);
  const refused = {
    // The lookup that used the address did not lead to the person, so its answer came without it.
    'an address it set aside, with no caution raised': address('set_aside'),
    'an address it set aside, with its caution': tying({ identity: { ...TIED, email: 'set_aside' }, flags: ['email_set_aside'] }),
    // A word the contract does not have, for either.
    'an unknown word for the address': address('probably'),
    'an unknown word for the employer': employer('somewhere'),
    'a word of the other field': employer('matched'),
    'a contract word in another case': address('Matched'),
    // A value that is there and is not a word.
    'true for the address': address(true),
    'a number for the employer': employer(0),
    'an empty word for the address': address(''),
    'a list for the employer': employer(['current']),
    'a record for the address': address({ status: 'matched' }),
  };
  for (const [why, payload] of Object.entries(refused)) {
    assert.equal(lookupTie(payload), false, why);
    // Each is still read as the one account it names: a candidate for the public check, and no tie.
    assert.equal(readLookup(envelope('Found one professional X candidate: @jane_doe.', payload)).anchored, false, why);
    assert.equal(readLookup(envelope('Found one professional X candidate: @jane_doe.', payload)).outcome, 'candidate', why);
  }
});

test('a neutral word about the employer or the address does not stop a tie in the flow, also when a personal address was sent with the request', async () => {
  const site = 'neutral.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  // A personal address is found for each and sent. Ada's record names no employer, and the lookup could
  // not place the address. Grace's answer says no employer and no address were given it. Each matched
  // the LinkedIn address and the full name, named one account and raised no caution.
  const answers = {
    'Ada Lovelace': () => envelope('Found.', tying({ identity: { ...TIED, companyDomain: 'not_in_record', email: 'unknown' } }, 'ada_neutral')),
    'Grace Hopper': () => envelope('Found.', tying({ identity: { ...TIED, companyDomain: 'not_provided', email: 'not_provided' } }, 'grace_neutral')),
  };
  const seen = [];
  const judge = async (candidate) => {
    seen.push(candidate.person.key + ' ' + candidate.handle);
    return { verified: false, reason: 'No public page ties this profile to them.' };
  };
  const calls = lookups.length;
  const result = await discoverGroupProfiles(site, {}, { ...deps, http: server((name) => answers[name]()), corroborate: judge });
  assert.deepEqual(lookups.slice(calls).map((call) => Boolean(call.arguments.email)), [true, true]);
  // Both stand on the lookup, with the same evidence as any tie, and the public check was not asked.
  assert.deepEqual([seen, result.people.map((person) => [person.key, person.outcome, person.next, person.handle])], [[], [['ada-lovelace', 'verified', 'none', 'ada_neutral'], ['grace-hopper', 'verified', 'none', 'grace_neutral']]]);
  for (const person of result.people) assert.equal(person.detail, 'A profile lookup answered with their X handle, from a record carrying the LinkedIn address the account holds for them and their full name.');
  assert.deepEqual(xState(await readAccount(site)).handles.map((entry) => [entry.handle, entry.evidence]), [
    ['ada_neutral', { kind: 'lookup', person: 'ada-lovelace', linkedinUrl: linkedin('ada-lovelace'), name: 'Ada Lovelace', handle: 'ada_neutral', match: TIE }],
    ['grace_neutral', { kind: 'lookup', person: 'grace-hopper', linkedinUrl: linkedin('grace-hopper'), name: 'Grace Hopper', handle: 'grace_neutral', match: TIE }],
  ]);
  assert.deepEqual(verifiedHandles(await readAccount(site)).map((record) => record.handle), ['ada_neutral', 'grace_neutral']);
  for (const secret of PRIVATE) assert.ok(!JSON.stringify(result).includes(secret) && !(await saved(site)).includes(secret), secret);
});

test('an answer that falls short of a tie in the flow goes to the public check and is kept nowhere, and so does one that contradicts the person with no caution raised', async () => {
  const site = 'strict.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  // Ada's answer says everything a tie says, and states no list of cautions at all. Grace's says a tie
  // in every part and that the address sent for her did not match, with no caution raised for it.
  const answers = { 'Ada Lovelace': () => envelope('Found.', tying({ flags: undefined }, 'ada_loose')), 'Grace Hopper': () => envelope('Found.', tying({ identity: { ...TIED, email: 'not_matched' } }, 'grace_loose')) };
  const seen = [];
  const judge = async (candidate) => {
    seen.push(candidate.person.key + ' ' + candidate.handle);
    return { verified: false, reason: 'No public page ties this profile to them.' };
  };
  const calls = lookups.length;
  const result = await discoverGroupProfiles(site, {}, { ...deps, http: server((name) => answers[name]()), corroborate: judge });
  assert.deepEqual(lookups.slice(calls).map((call) => Boolean(call.arguments.email)), [true, true]);
  assert.deepEqual([...seen].sort(), ['ada-lovelace ada_loose', 'grace-hopper grace_loose']);
  assert.deepEqual(result.people.map((person) => [person.key, person.outcome, person.next, person.handle, person.detail]), [
    ['ada-lovelace', 'candidate_unconfirmed', 'none', undefined, 'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used.'],
    ['grace-hopper', 'candidate_unconfirmed', 'none', undefined, 'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used.'],
  ]);
  assert.deepEqual(xState(await readAccount(site)).handles, []);
  for (const secret of [...PRIVATE, 'ada_loose', 'grace_loose']) assert.ok(!JSON.stringify(result).includes(secret) && !(await saved(site)).includes(secret), secret);
});

test('a handle held on an earlier answer of the lookup is held to its later one: tied again it stands, any other finished answer withdraws it to a candidate, and one a public page confirms is never touched', async () => {
  const site = 'again.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  let answers = { 'Ada Lovelace': () => envelope('Found.', tying({}, 'ada_tied')), 'Grace Hopper': () => envelope('Found.', tying({}, 'grace_tied')) };
  let asking = server((name) => answers[name]());
  const seen = [];
  const judge = async (candidate) => {
    seen.push(candidate.person.key + ' ' + candidate.handle);
    return { verified: false, reason: 'No public page ties this profile to them.' };
  };
  const round = () => discoverGroupProfiles(site, {}, { ...deps, http: (address, init) => asking(address, init), corroborate: judge });
  // A month on, in a new run: the outcomes that settled no longer stand, so the lookup is made again.
  const aMonthOn = async () => {
    await research.settleRun(site, 'completed');
    assert.equal(await admit(site), 'refresh');
    await updateAccount(site, (account) => void (account.x.discovery = account.x.discovery.map((entry) => ({ ...entry, at: new Date(Date.parse(entry.at) - 31 * 86_400_000).toISOString() }))));
  };
  const held = async () => {
    const account = await readAccount(site);
    return [verifiedHandles(account).map((record) => record.handle), candidateHandles(account).map((record) => record.handle), Object.fromEntries(xState(account).handles.map((record) => [record.handle, record.evidence.kind + (record.evidence.withdrawn ? ' withdrawn: ' + record.evidence.withdrawn.why : '')]))];
  };
  const ended = (result) => result.people.map((person) => [person.key, person.outcome, person.handle]);

  // Both are tied by the lookup, and nothing public was read for either.
  const first = await round();
  assert.deepEqual([first.status, ended(first), seen, await held()], ['done', [['ada-lovelace', 'verified', 'ada_tied'], ['grace-hopper', 'verified', 'grace_tied']], [], [['ada_tied', 'grace_tied'], [], { ada_tied: 'lookup', grace_tied: 'lookup' }]]);
  // A public page then confirms Grace's, as the public check saves one. The page becomes her evidence.
  await updateAccount(site, (account) => void keepHandles(account, [{ handle: 'grace_tied', owner: 'person', person: 'Grace Hopper', evidence: { kind: 'anchor', url: 'https://github.com/grace-hopper', anchor: 'GitHub profile', shown: 'Grace Hopper gives x.com/grace_tied as their X account.', person: 'grace-hopper' } }]));

  // The lookup is made again and ties the same handle for Ada, spelled its own way. It is the same
  // handle, so it stands on the new answer, under the spelling the account already holds it by: the
  // record is the same record, as a handle a page confirms is when the lookup suggests it again. For
  // Grace it now finds two accounts, which changes nothing: the page is what her handle stands on.
  await aMonthOn();
  answers = { 'Ada Lovelace': () => envelope('Found.', tying({}, 'Ada_Tied')), 'Grace Hopper': () => envelope('Ambiguous.', outcome('ambiguous', 'multiple_x_handles', { candidates: [xAccount('grace_tied'), xAccount('grace_other')] })) };
  const before = xState(await readAccount(site)).handles[0];
  const second = await round();
  assert.deepEqual([ended(second), seen, await held()], [[['ada-lovelace', 'verified', 'ada_tied'], ['grace-hopper', 'kept_existing', 'grace_tied']], [], [['ada_tied', 'grace_tied'], [], { ada_tied: 'lookup', grace_tied: 'anchor' }]]);
  assert.equal(second.people[1].detail, 'They already had a verified X handle, which stands. A separate profile lookup found more than one profile, and none is used.');
  // What changed is when the tie was made and in which run. Nothing of the answer's own spelling is kept.
  const again = xState(await readAccount(site)).handles[0];
  assert.deepEqual([again.handle, again.evidence, again.verifiedAt >= before.verifiedAt, again.runId !== before.runId, again.runId === (await readAccount(site)).run.id], ['ada_tied', before.evidence, true, true, true]);
  assert.ok(!(await saved(site)).includes('Ada_Tied') && !JSON.stringify(second).includes('Ada_Tied'));

  // A lookup that does not finish says nothing. Her handle stays, and the lookup stays open.
  await aMonthOn();
  asking = async (address, init) => (JSON.parse(init.body).method === 'tools/call' ? new Response('down', { status: 503 }) : http(address, init));
  const third = await round();
  assert.deepEqual([ended(third), third.people.map((person) => person.next), (await held())[0]], [[['ada-lovelace', 'kept_existing', 'ada_tied'], ['grace-hopper', 'kept_existing', 'grace_tied']], ['retry_by_name', 'retry_by_name'], ['ada_tied', 'grace_tied']]);

  // Then it answers with the same handle and a caution of its own. That is no longer a tie, so the tie
  // is withdrawn. The handle goes to the public check, which does not confirm it: it is a candidate,
  // kept on the record with where it came from, and shown to nobody.
  asking = server((name) => answers[name]());
  answers = { 'Ada Lovelace': () => envelope('Found.', tying({ identity: { ...TIED, companyDomain: 'mismatch' }, flags: ['employer_conflict'] }, 'Ada_Tied')), 'Grace Hopper': () => envelope('No match.', outcome('no_match', 'no_x_profile_in_record')) };
  const fourth = await discoverGroupProfiles(site, { retry: ['ada-lovelace', 'grace-hopper'] }, { ...deps, http: (address, init) => asking(address, init), corroborate: judge });
  assert.deepEqual([ended(fourth), seen, await held()], [[['ada-lovelace', 'candidate_unconfirmed', undefined], ['grace-hopper', 'kept_existing', 'grace_tied']], ['ada-lovelace Ada_Tied'], [['grace_tied'], ['ada_tied'], { ada_tied: 'lookup withdrawn: answer_changed', grace_tied: 'anchor' }]]);
  assert.equal(
    fourth.people[0].detail,
    'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used. The record names a different employer. A handle held for them on an earlier answer of this lookup is no longer tied to them by it. It is a candidate again, and is not used unless a public page confirms it.',
  );
  assert.ok(!/ada_tied/i.test(JSON.stringify(fourth)));
  // The public check of candidates takes it up from there, at no provider's cost, and a page that ties
  // it to her makes it hers again, on the page.
  const paid = bought.length;
  const checkedAgain = await checkCandidates(site, { read, corroborate: async () => ({ verified: true, anchor: { kind: 'personal site', url: 'https://ada.example.dev/', shown: 'Ada Lovelace is on X as @ada_tied.' } }) });
  assert.deepEqual([checkedAgain.asked, checkedAgain.people.map((person) => [person.key, person.outcome, person.handle]), bought.length, await held()], [['ada-lovelace'], [['ada-lovelace', 'verified', 'ada_tied']], paid, [['ada_tied', 'grace_tied'], [], { ada_tied: 'anchor', grace_tied: 'anchor' }]]);
  // Nothing private was kept through any of it.
  for (const secret of [...PRIVATE, 'grace_other']) assert.ok(!(await saved(site)).includes(secret), secret);
});

test('a tie saved with less than is asked of one, and one whose person has changed since, is read as a candidate and is not paid for again', async () => {
  const site = 'older.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  const result = await discoverGroupProfiles(site, {}, { ...deps, http: server((name) => envelope('Found.', tying({}, name === 'Ada Lovelace' ? 'ada_tied' : 'grace_tied'))) });
  assert.deepEqual(result.people.map((person) => [person.key, person.outcome, person.handle]), [['ada-lovelace', 'verified', 'ada_tied'], ['grace-hopper', 'verified', 'grace_tied']]);
  // Ada's is cut down to what was first saved for a tie: the word, her key and the address. Grace is
  // given another LinkedIn address on the account, as a later people search can.
  await updateAccount(site, (account) => {
    account.x.handles[0].evidence = { kind: 'lookup', person: 'ada-lovelace', linkedinUrl: linkedin('ada-lovelace') };
    account.people['grace-hopper'].linkedinUrl = linkedin('grace-hopper-2');
  });
  const account = await readAccount(site);
  assert.deepEqual([verifiedHandles(account), candidateHandles(account).map((record) => record.handle)], [[], ['ada_tied', 'grace_tied']]);
  // Nobody is asked or paid for again: the lookup was made. Each is said to hold a candidate, with no
  // handle shown, and the public check is what can confirm it.
  const [paid, calls] = [bought.length, lookups.length];
  const again = await discoverGroupProfiles(site, {}, deps);
  assert.deepEqual([again.status, bought.length, lookups.length], ['nothing_to_do', paid, calls]);
  assert.deepEqual(again.people.map((person) => [person.key, person.outcome, person.next, person.handle]), [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined], ['grace-hopper', 'candidate_unconfirmed', 'none', undefined]]);
  for (const person of again.people) assert.match(person.detail, /^A profile lookup answered with an X handle for them, and what tied it to them no longer holds: .* The handle is a candidate and is not used unless a public page confirms it\.$/);
  assert.ok(!JSON.stringify(again).includes('ada_tied') && !JSON.stringify(again).includes('grace_tied'));
  const waiting = await checkCandidates(site, { read, corroborate: async () => ({ verified: false, reason: 'No public page ties this profile to them.' }) });
  assert.deepEqual([waiting.asked, waiting.people.map((person) => [person.key, person.outcome, person.handle])], [['ada-lovelace', 'grace-hopper'], [['ada-lovelace', 'unconfirmed', undefined], ['grace-hopper', 'unconfirmed', undefined]]]);
});

test('a caution of the lookup’s own, or an address it does not match, is not a tie: the candidate goes to the check', async () => {
  const site = 'untied.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  // Both records carry the address the account holds. Ada's raises a caution of its own about the record
  // it used, and Grace's carries only part of her name, which the lookup flags as well.
  const answers = {
    'Ada Lovelace': () => found('ada_flagged', { identity: { anchor: 'linkedin_url', name: 'full', linkedin: 'match', companyDomain: 'mismatch', email: 'matched' }, flags: ['employer_conflict'] }),
    'Grace Hopper': () => found('grace_partial', { identity: { anchor: 'linkedin_url', name: 'partial', linkedin: 'match', companyDomain: 'current', email: 'matched' }, flags: ['name_partial'] }),
  };
  const seen = [];
  const judge = async (candidate) => {
    seen.push(candidate.person.key + ' ' + candidate.handle);
    return { verified: false, reason: 'No public page ties this profile to them.' };
  };
  const result = await discoverGroupProfiles(site, {}, { ...deps, http: server((name) => answers[name]()), corroborate: judge });

  assert.deepEqual(result.people.map((person) => [person.key, person.outcome, person.next, person.handle]), [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined], ['grace-hopper', 'candidate_unconfirmed', 'none', undefined]]);
  assert.deepEqual(seen, ['ada-lovelace ada_flagged', 'grace-hopper grace_partial']);
  assert.deepEqual(xState(await readAccount(site)).handles, []);
  // The cautions are kept in the server's own words, and nothing of what the lookup suggested is kept.
  assert.deepEqual(xState(await readAccount(site)).discovery.map((entry) => entry.flags), [['employer_conflict'], ['name_partial']]);
  for (const secret of [...PRIVATE, 'ada_flagged', 'grace_partial']) assert.ok(!JSON.stringify(result).includes(secret) && !(await saved(site)).includes(secret), secret);
});

test('a handle only a provider’s profile states is no check on the lookup: the same suggestion confirms nothing, and a saved outcome that said otherwise is read as unconfirmed', async () => {
  const site = 'candidate.example.com';
  assert.equal(await admit(site), 'first');
  await research.findPeople(site, { question: 'Who leads engineering?', roles: ['Chief Technology Officer', 'VP of Engineering'] });
  for (const key of ['ada-lovelace', 'grace-hopper']) await publish(site, key);
  // A provider's profile states a handle for each of them. Ada's is the very one the lookup will suggest,
  // and Grace's is not. Neither is a verified handle: the account holds them as candidates.
  for (const [person, handle] of [['ada-lovelace', 'ada_builds'], ['grace-hopper', 'gracehopper']]) assert.equal((await attachProfileHandle(site, { person, handle, provider: 'Crustdata, through Deepline' })).attached, true);
  const seen = [];
  const judge = async (candidate) => {
    seen.push(candidate.person.key + ' ' + candidate.handle);
    return { verified: false, reason: 'No public page ties this profile to them.' };
  };

  // Two indexes that agree are still one suggestion. Ada is treated as having no handle, so what the
  // lookup suggests goes to the check like anybody's, and with nothing independent it is used for nothing.
  // Grace's two indexes disagree, which settles nothing either.
  const first = await discoverGroupProfiles(site, {}, { ...deps, corroborate: judge });
  assert.deepEqual([first.status, first.asked, [...seen].sort()], ['done', ['ada-lovelace', 'grace-hopper'], ['ada-lovelace Ada_Builds', 'grace-hopper grace_other']]);
  assert.deepEqual(first.people.map((person) => [person.key, person.outcome, person.next, person.handle]), [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined], ['grace-hopper', 'candidate_unconfirmed', 'none', undefined]]);
  assert.equal(first.people[0].detail, 'A profile lookup suggested an X profile, and nothing independent and public ties it to them, so it is not used.');
  // What each holds is still a candidate, with the provider it came from. Nothing became a handle, and
  // no candidate is in the answer.
  assert.deepEqual(xState(await readAccount(site)).handles.map((entry) => [entry.handle, entry.evidence.kind, entry.evidence.provider]), [['ada_builds', 'profile', 'Crustdata, through Deepline'], ['gracehopper', 'profile', 'Crustdata, through Deepline']]);
  for (const hidden of ['ada_builds', 'Ada_Builds', 'gracehopper', 'grace_other']) assert.ok(!JSON.stringify(first).includes(hidden), hidden);

  // An outcome as it was saved while a provider's profile still counted as a verified handle: it says
  // they had one. Read today, they hold a candidate and no more. Nothing is bought or asked again for
  // it: the lookup was made, and the public check of candidates is what can still confirm one.
  await updateAccount(site, (account) => {
    account.x.discovery = account.x.discovery.map((entry) => (entry.key === 'ada-lovelace' ? { ...entry, outcome: 'confirmed_existing', handle: 'ada_builds', detail: 'They already had a verified X handle, and a separate profile lookup suggested the same one.' } : { ...entry, outcome: 'kept_existing', detail: 'They already had a verified X handle, which stands.' }));
  });
  const [paid, calls] = [bought.length, lookups.length];
  const again = await discoverGroupProfiles(site, {}, { ...deps, corroborate: judge });
  assert.deepEqual([again.status, bought.length, lookups.length, seen.length], ['nothing_to_do', paid, calls, 2]);
  assert.deepEqual(again.people.map((person) => [person.key, person.outcome, person.next, person.handle]), [['ada-lovelace', 'candidate_unconfirmed', 'none', undefined], ['grace-hopper', 'candidate_unconfirmed', 'none', undefined]]);
  for (const person of again.people) assert.equal(person.detail, 'The X handle held for them rests on a provider’s profile alone, and nothing independent and public ties it to them, so it is not used. A lookup that suggests the same handle is a second index and not a confirmation.');
  assert.ok(!JSON.stringify(again).includes('verified X handle'));
});
