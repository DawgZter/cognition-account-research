// Checks for the entry form's preview of the company typed into its domain field. Run with `npm test`.
// No browser is involved: the preview is a state and the events that move it (lib/domain-preview.ts), and
// the form only passes on what the field and the logo's image say.
import assert from 'node:assert/strict';
import test from 'node:test';
import { domainLetter, domainLogo, logoLink, normalizeDomain } from './domain.ts';
import { NO_PREVIEW, PREVIEW_MS, previewMark, previewOf, previewStep, type Preview } from './domain-preview.ts';

delete process.env.GTM_HOSTED_SNAPSHOT;
const { markOf } = await import('./live-model.ts');

const type = (state: Preview, text: string) => previewStep(state, { type: 'typed', text });
// Every key of a text, one after another with no rest between them. Returns the state after each key.
const keys = (state: Preview, text: string) => [...text].map((_, at) => (state = type(state, text.slice(0, at + 1))));
// Typing rests for as long as the form waits before a domain counts.
const pause = (state: Preview) => (state.domain ? previewStep(state, { type: 'paused', domain: state.domain }) : state);
const said = (state: Preview, what: 'loaded' | 'failed', domain = state.domain!) => previewStep(state, { type: what, domain });
// A domain typed, rested on, and its logo loaded.
const ready = (text: string) => said(pause(previewOf(text)), 'loaded');

test('nothing is drawn and no logo is asked for while the domain is still being typed', () => {
  const steps = keys(NO_PREVIEW, 'vercel.com');
  for (const state of steps) assert.equal(previewMark(state, 'client'), null, String(state.domain));
  // "vercel.co" is a domain on the way to "vercel.com". It was never rested on, so it was never looked up.
  assert.deepEqual(steps.map((state) => state.domain).slice(-3), [null, 'vercel.co', 'vercel.com']);
  const typed = steps.at(-1)!;
  assert.deepEqual(typed, { domain: 'vercel.com', shown: false, settled: false, logo: 'waiting' });
  // A rest that was counted for the earlier text says nothing about this one.
  assert.equal(previewStep(typed, { type: 'paused', domain: 'vercel.co' }), typed);
  // Text that names no domain is the form at rest: nothing to draw, and nothing to wait for.
  for (const text of ['', '  ', 'vercel', 'vercel.', 'vercel.c', 'not a domain']) assert.equal(previewOf(text), NO_PREVIEW, text);
  assert.equal(NO_PREVIEW.settled, true);
  assert.ok(PREVIEW_MS.settle >= 200 && PREVIEW_MS.wait > PREVIEW_MS.settle);
});

test('a domain that typing has rested on is paired at once by its letter, and by its logo when that has loaded', () => {
  const rested = pause(previewOf('vercel.com'));
  const mark = previewMark(rested, 'client')!;
  assert.deepEqual([mark.letter, mark.ready], ['V', false]);
  // The logo is the one the account's page will have, from the same service by the same address.
  const logo = new URL(mark.src!);
  assert.deepEqual([logo.origin, logo.searchParams.get('domain'), logo.searchParams.get('publicClientId'), logo.searchParams.get('type'), logo.searchParams.get('theme')], ['https://logos.context.dev', 'vercel.com', 'client', 'icon', 'light']);
  assert.equal(mark.src, logoLink('client', 'vercel.com'));
  assert.deepEqual(previewMark(said(rested, 'loaded'), 'client'), { letter: 'V', src: mark.src, ready: true });
  // With no client id for the logo service the pairing is the letter, and no image is asked for.
  assert.deepEqual(previewMark(rested, undefined), { letter: 'V', ready: false });
  assert.deepEqual(previewMark(said(rested, 'loaded'), undefined), { letter: 'V', ready: false });
  // A rest counted twice changes nothing.
  assert.equal(pause(rested), rested);
});

test('a logo that fails or takes too long leaves the letter, and is asked for again only when the domain is typed again', () => {
  const rested = pause(previewOf('vercel.com'));
  // The image's own error and the form giving up on a slow one are the same event.
  const without = said(rested, 'failed');
  assert.deepEqual(previewMark(without, 'client'), { letter: 'V', ready: false });
  // An image that arrives after it was given up on is not drawn in late.
  assert.equal(said(without, 'loaded'), without);
  // And one that has loaded is not taken away by the wait running out.
  const loaded = said(rested, 'loaded');
  assert.equal(said(loaded, 'failed'), loaded);
  // Nothing is heard from an image before typing has rested: none has been asked for.
  const typing = previewOf('vercel.com');
  assert.equal(said(typing, 'loaded'), typing);
  // Clearing the field and typing the domain again asks again.
  const again = pause(type(type(without, ''), 'vercel.com'));
  assert.equal(previewMark(again, 'client')!.src, logoLink('client', 'vercel.com'));
});

test('a logo is only ever drawn for the domain the field names now', () => {
  const co = ready('vercel.co');
  assert.equal(previewMark(co, 'client')!.ready, true);
  // One more key makes it another company. The pairing stays, back to the letter, with nothing asked for
  // until typing rests again.
  const com = type(co, 'vercel.com');
  assert.deepEqual(com, { domain: 'vercel.com', shown: true, settled: false, logo: 'waiting' });
  assert.deepEqual(previewMark(com, 'client'), { letter: 'V', ready: false });
  // Whatever is heard about the earlier domain's image is ignored.
  assert.equal(said(com, 'loaded', 'vercel.co'), com);
  assert.equal(said(com, 'failed', 'vercel.co'), com);
  const rested = pause(com);
  assert.equal(new URL(previewMark(rested, 'client')!.src!).searchParams.get('domain'), 'vercel.com');
  assert.equal(said(rested, 'loaded', 'vercel.co'), rested);
  // Text that stops naming a domain takes the pairing away at once.
  assert.equal(type(said(rested, 'loaded'), 'vercel.c'), NO_PREVIEW);
  assert.equal(previewMark(NO_PREVIEW, 'client'), null);
});

test('a key that leaves the domain as it was changes nothing, and only the domain reaches the logo service', () => {
  const shown = ready('vercel.com');
  // The same state object, so the form redraws nothing and asks for nothing.
  for (const text of ['vercel.com/', 'vercel.com/pricing', 'https://www.vercel.com/pricing?plan=pro', 'Vercel.com ', 'someone@vercel.com']) assert.equal(type(shown, text), shown, text);
  // The preview names the domain by the rule the form is submitted under.
  for (const text of ['Vercel.com', 'https://www.vercel.com/pricing', 'someone@vercel.com']) assert.equal(previewOf(text).domain, normalizeDomain(text));
  // An address typed with a person's name in it sends the logo service the company's domain and no more.
  const src = previewMark(ready('Someone.Private@vercel.com/path?token=secret'), 'client')!.src!;
  assert.equal(new URL(src).searchParams.get('domain'), 'vercel.com');
  assert.doesNotMatch(src, /someone|private|token|secret|path/i);
});

test('the preview and the account’s own page draw the same mark for a domain', () => {
  const account = (domain: string) => ({ domain, identity: {} }) as any;
  const client = process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
  try {
    process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = 'client';
    for (const domain of ['vercel.com', 'turso.tech', 'chainguard.dev']) {
      const mark = previewMark(ready(domain), 'client')!;
      assert.deepEqual(markOf(account(domain)), { logo: mark.src }, domain);
    }
    // A site whose own icon the app keeps is drawn with it, with or without the logo service.
    assert.deepEqual([domainLogo('turso.tech', 'client'), domainLogo('turso.tech', undefined), domainLogo('www.Chainguard.dev', undefined)], ['/turso-icon.png', '/turso-icon.png', '/chainguard-icon.png']);
    assert.deepEqual(previewMark(ready('turso.tech'), undefined), { letter: 'T', src: '/turso-icon.png', ready: true });
    // Without the service an account is its letter on its page, and the same letter in the preview.
    delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
    assert.equal(domainLogo('vercel.com', undefined), undefined);
    assert.deepEqual(markOf(account('vercel.com')), { letter: previewMark(pause(previewOf('vercel.com')), undefined)!.letter });
  } finally {
    if (client === undefined) delete process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
    else process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = client;
  }
  assert.deepEqual(['vercel.com', '1password.com', 'x.ai'].map(domainLetter), ['V', '1', 'X']);
});
