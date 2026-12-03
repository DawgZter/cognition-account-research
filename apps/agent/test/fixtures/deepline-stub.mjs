#!/usr/bin/env node
// Stands in for the Deepline CLI in local tests. Answers the plays the research tools call with
// invented data for example.com, and writes the result and receipt files the way the CLI does.
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
// A play run from its file is addressed by path. The stub answers it by file name.
const play = args[1].endsWith('.play.ts') ? args[1].split('/').at(-1) : args[1];
const input = JSON.parse(flag('--input') ?? '{}');
const person = (first, last, title) => ({
  first_name: first,
  last_name: last,
  title,
  email: first === 'Ada' ? 'ada@example.com' : null,
  linkedin_url: `https://www.linkedin.com/in/${first}-${last}`.toLowerCase(),
  location: 'London, United Kingdom',
  source: 'stub',
  role_match_status: 'matched',
  role_match_evidence: [`Current title “${title}” matches the requested roles.`],
  company_match_evidence: ['Current employer domain is example.com.'],
  identity_evidence: [],
  confidence: 'high',
  needs_review: false,
});
const byRole = (roles) =>
  /chief|vp/i.test(roles.join()) ? [person('Ada', 'Lovelace', 'Chief Technology Officer'), person('Grace', 'Hopper', 'VP of Engineering')]
  : /productivity|platform/i.test(roles.join()) ? [person('Edsger', 'Dijkstra', 'Head of Developer Productivity')]
  : [person('Barbara', 'Liskov', 'Staff Software Engineer'), person('Ada', 'Lovelace', 'Chief Technology Officer')];

const outputs = {
  'prebuilt/company-to-info': () =>
    input.domain === 'missing.example'
      ? { company_name: null, company_found: false, miss_reason: 'no_match' }
      : { company_name: 'Example Systems', company_domain: input.domain, company_linkedin_url: 'https://www.linkedin.com/company/example', industry: 'Software', headcount: 420, hq_location: 'London', hq_country: 'United Kingdom', founded_year: 2012, total_funding_usd: 90000000, latest_funding_stage: 'Series C', last_funding_date: '2025-03-01', company_found: true, miss_reason: null },
  'prebuilt/company-to-contact': () => ({ contacts: byRole(input.roles), contact_found: true, miss_reason: null }),
  'prebuilt/person-to-email': () =>
    input.first_name === 'Barbara'
      ? { email: null, email_validated: false, miss_reason: 'no_email_found' }
      : { email: `${input.first_name}@${input.domain}`.toLowerCase(), email_source: 'stub', email_route: 'name_domain', email_validated: true, email_validation_status: 'valid', miss_reason: null },
  // One person. Ada's profile has a photo. The address saved for Grace returns someone else. Edsger's profile
  // comes back without a photo. Barbara is found nowhere. Alan has no address and is unique in the company index.
  'person-profile-photo.play.ts': () => {
    const first = input.first_name;
    const name = `${input.first_name} ${input.last_name}`;
    const linkedin_url = input.linkedin_url ?? null;
    const attempts = [{ source: 'harvestapi_get_profile', outcome: linkedin_url ? 'no_photo_returned' : 'skipped' }, { source: 'crustdata_v3_person_search', outcome: 'no_match' }, { source: 'contextdev_post_people_enrich', outcome: 'no_match' }];
    const answer = (candidates) => ({ candidates, attempts, photo_found: candidates.some((c) => c.photo_url), miss_reason: candidates.some((c) => c.photo_url) ? null : 'no_source_returned_a_photo' });
    if (!process.env.DEEPLINE_STUB_PHOTOS || first === 'Barbara') return answer([]);
    if (first === 'Ada') return answer([{ source: 'harvestapi_get_profile', linkedin_url, full_name: name, title: 'CTO', photo_url: 'https://media.licdn.com/dms/image/stub/ada.jpg', matched_by: 'profile_url' }]);
    if (first === 'Grace') return answer([{ source: 'harvestapi_get_profile', linkedin_url, full_name: 'Gary Hooper', title: 'VP', photo_url: 'https://media.licdn.com/dms/image/stub/gary.jpg', matched_by: 'profile_url' }]);
    if (first === 'Edsger') return answer([{ source: 'crustdata_v3_person_search', linkedin_url, full_name: name, title: 'Head', photo_url: null, matched_by: 'exact_name_at_company' }]);
    if (first === 'Alan') return answer([{ source: 'crustdata_v3_person_search', linkedin_url: 'https://www.linkedin.com/in/alan-turing', full_name: 'Alan M. Turing', title: 'Director', photo_url: 'https://crustdata-media.s3.us-east-2.amazonaws.com/person/alan.jpg', matched_by: 'name_words_at_company' }]);
    return answer([]);
  },
  // A batch of org chart names. Alan is unique with a photo, two profiles share Grace's name, and the rest are not indexed.
  'company-people-photos.play.ts': () => {
    const profile = (query_name, handle, photo) => ({ query_name, full_name: query_name, title: 'Stub', linkedin_url: 'https://www.linkedin.com/in/' + handle, photo_url: photo, matched_by: 'exact_name_at_company' });
    const known = {
      'Alan Turing': [profile('Alan Turing', 'alan-turing', 'https://crustdata-media.s3.us-east-2.amazonaws.com/person/alan.jpg')],
      'Grace Hopper': [profile('Grace Hopper', 'grace-hopper', 'https://crustdata-media.s3.us-east-2.amazonaws.com/person/grace.jpg'), profile('Grace Hopper', 'grace-hopper-2', 'https://crustdata-media.s3.us-east-2.amazonaws.com/person/grace2.jpg')],
    };
    const profiles = process.env.DEEPLINE_STUB_PHOTOS ? input.names.flatMap((name) => known[name] ?? []) : [];
    return { profiles, unmatched: input.names.filter((name) => !profiles.some((entry) => entry.query_name === name)), names_searched: input.names.length };
  },
  // Deepline's people index for the company: a plain list, with a photo link for most and no placement for anyone.
  // Two different people share Grace's name, each with their own profile.
  'company-people.play.ts': () => {
    const listed = (full_name, title, handle, photo) => ({ full_name, title, linkedin_url: 'https://www.linkedin.com/in/' + handle, location: 'London, United Kingdom', photo_url: photo ? 'https://crustdata-media.s3.us-east-2.amazonaws.com/person/' + handle + '.jpg' : null });
    const people = input.company_domain === 'empty.example' ? [] : [
      listed('Ada Lovelace', 'Chief Technology Officer', 'ada-lovelace', true),
      listed('Grace Hopper', 'VP of Engineering', 'grace-hopper', true),
      listed('Grace Hopper', 'Account Executive', 'grace-hopper-2', true),
      listed('Alan Turing', 'Director of Platform', 'alan-turing', false),
      listed('Katherine Johnson', 'Staff Software Engineer', 'katherine-johnson', true),
    ].slice(0, input.limit);
    return { people, limit: input.limit, limit_reached: false, miss_reason: people.length ? null : 'no_indexed_people_for_domain' };
  },
  'prebuilt/person-to-phone': () =>
    input.first_name === 'Grace' ? { phone: null, phone_reject_reason: 'no_candidate' } : { phone: '+44 20 7946 0000', phone_source: 'stub', phone_validated: true, phone_validation_status: 'valid', phone_line_type: 'mobile', phone_name_match: null },
};
// Slows each answer so a page can be watched filling in.
if (process.env.DEEPLINE_STUB_DELAY_MS) await new Promise((done) => setTimeout(done, Number(process.env.DEEPLINE_STUB_DELAY_MS)));
if (process.env.DEEPLINE_STUB_FAIL === play && process.env.DEEPLINE_STUB_FAIL_STDERR) {
  // The way the real CLI often fails: the receipt only points at the error stream, where the reason sits
  // among a banner and a stack frame.
  process.stderr.write(['for agents: ensure you are using the /deepline-gtm skill', 'Version: 0.4.42', process.env.DEEPLINE_STUB_FAIL_STDERR, '    at runPlay (file:///opt/deepline/dist/cli/index.mjs:10:5)', ''].join('\n'));
  writeFileSync(flag('--receipt-out'), JSON.stringify({ status: 'failed', id: 'run_stub', error: { message: 'Play run failed. See stderr.' } }));
  process.exit(1);
}
if (process.env.DEEPLINE_STUB_FAIL === play) {
  writeFileSync(flag('--receipt-out'), JSON.stringify({ status: 'failed', id: 'run_stub', error: { message: 'stubbed provider failure' } }));
  process.exit(1);
}
// The real CLI wraps a play's result, so the stub does too.
writeFileSync(flag('--json-out'), JSON.stringify({ output: outputs[play]() }));
writeFileSync(flag('--receipt-out'), JSON.stringify({ status: 'completed', id: 'run_stub', credits: 0, error: null }));
