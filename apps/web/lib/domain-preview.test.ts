// Checks for the entry form's preview of the company its domain field is heading for. Run with `npm test`.
// No browser is involved: the preview is a state and the events that move it (lib/domain-preview.ts), and
// the form only passes on what the field and the logo's image say, and counts the rests the state asks for.
import assert from 'node:assert/strict';
import test from 'node:test';
import { domainLetter, domainLogo, logoLink, normalizeDomain } from './domain.ts';
import { NO_PREVIEW, PREVIEW_MS, predictDomain, previewMark, previewOf, previewRest, previewStep, type Preview, type PreviewEvent } from './domain-preview.ts';

delete process.env.GTM_HOSTED_SNAPSHOT;
const { markOf } = await import('./live-model.ts');

// What the browser calls a letter typed by key.
const KEY = 'insertText';
const type = (state: Preview, text: string, input = KEY) => previewStep(state, { type: 'typed', text, input });
const paste = (state: Preview, text: string) => type(state, text, 'insertFromPaste');
// Every key of a text, one after another with no rest between them. Returns the state after each key.
const keys = (state: Preview, text: string) => [...text].map((_, at) => (state = type(state, text.slice(0, at + 1))));
const typed = (text: string) => keys(NO_PREVIEW, text).at(-1)!;
// The rest the form is counting, if it counts one, runs out.
const pause = (state: Preview) => {
  const rest = previewRest(state);
  return rest ? previewStep(state, { type: 'paused', domain: rest.domain }) : state;
};
const said = (state: Preview, what: 'loaded' | 'failed', domain = state.domain!) => previewStep(state, { type: what, domain });
// A domain the field held as written, rested on, and its logo loaded.
const ready = (text: string) => said(pause(previewOf(text)), 'loaded');
// The domain the logo service is asked for, or null when no logo is asked for.
const asked = (state: Preview) => {
  const src = previewMark(state, 'client')?.src;
  return src ? new URL(src).searchParams.get('domain') : null;
};
const drawn = (domain: string, more: Partial<Preview> = {}): Preview => ({ domain, written: null, shown: true, settled: true, logo: 'waiting', ...more });

test('the ending is guessed from the letters typed after the last dot, and only at the end of the host', () => {
  const guesses: [string, string | null][] = [
    // A dot after a name is ".com", and so are the letters on the way to it.
    ['vercel', null],
    ['vercel.', 'vercel.com'],
    ['vercel.c', 'vercel.com'],
    ['vercel.co', 'vercel.com'],
    ['vercel.com', 'vercel.com'],
    // Another letter is the likeliest ending that starts with it.
    ['vercel.a', 'vercel.ai'],
    ['vercel.ai', 'vercel.ai'],
    ['vercel.ap', 'vercel.app'],
    ['vercel.i', 'vercel.io'],
    ['vercel.d', 'vercel.dev'],
    ['vercel.de', 'vercel.dev'],
    ['vercel.n', 'vercel.net'],
    ['vercel.o', 'vercel.org'],
    ['vercel.t', 'vercel.tech'],
    ['vercel.s', 'vercel.sh'],
    ['vercel.x', 'vercel.xyz'],
    // Letters that start no likely ending are not guessed from.
    ['vercel.ar', null],
    ['vercel.z', null],
    ['vercel.comm', null],
    ['vercel.c0', null],
    // The host is found the way the form finds it.
    ['https://www.vercel.', 'vercel.com'],
    ['Someone@Vercel.i', 'vercel.io'],
    [' vercel.c ', 'vercel.com'],
    ['app.vercel.', 'app.vercel.com'],
    ['app.vercel.d', 'app.vercel.dev'],
    ['constructor.', 'constructor.com'],
    // Once the address goes on past the host, the host is finished.
    ['vercel.co/', null],
    ['vercel.co/pricing', null],
    ['vercel.co/a.c', null],
    ['vercel.co:443', null],
    ['vercel.co?x', null],
    ['vercel.co#x', null],
    // A dot after what already reads as an ending starts no ".com".
    ['vercel.com.', null],
    ['vercel.ai.', null],
    ['vercel.co.', null],
    ['bbc.co.uk.', null],
    ['app.', null],
    ['hp.', null],
    ['hp.c', 'hp.com'],
    // After ".co." and ".com." the ending is a country's.
    ['bbc.co.u', 'bbc.co.uk'],
    ['bbc.co.j', 'bbc.co.jp'],
    ['bbc.co.uk', 'bbc.co.uk'],
    ['bbc.co.a', null],
    ['canva.com.a', 'canva.com.au'],
    ['canva.com.ar', null],
    // Nothing that is not a name is given an ending.
    ['', null],
    ['.', null],
    ['www.', null],
    ['not a domain.', null],
    ['-vercel.', null],
  ];
  for (const [text, guess] of guesses) assert.equal(predictDomain(text), guess, JSON.stringify(text));
});

test('a dot is drawn as .com at once, and the keys on the way to .com ask for that one logo', () => {
  const steps = keys(NO_PREVIEW, 'vercel.com');
  assert.deepEqual(steps.map((state) => state.domain), [null, null, null, null, null, null, 'vercel.com', 'vercel.com', 'vercel.com', 'vercel.com']);
  for (const state of steps.slice(0, 6)) assert.equal(previewMark(state, 'client'), null);
  // The dot: the pairing is on screen and the logo is asked for, with no rest waited for.
  const dot = steps[6];
  assert.deepEqual(dot, { domain: 'vercel.com', written: null, shown: true, settled: true, logo: 'waiting' });
  assert.deepEqual([previewMark(dot, 'client')!.letter, previewMark(dot, 'client')!.ready, asked(dot)], ['V', false, 'vercel.com']);
  assert.equal(previewRest(dot), null);
  // "vercel.c" changes nothing. "vercel.co" is a domain as written, held back while ".com" is drawn.
  assert.equal(steps[7], dot);
  assert.deepEqual(steps[8], drawn('vercel.com', { written: 'vercel.co' }));
  assert.deepEqual(steps[9], dot);
  assert.deepEqual(steps.slice(6).map(asked), ['vercel.com', 'vercel.com', 'vercel.com', 'vercel.com']);
  // A logo that loaded at the dot is kept through the letters that follow.
  let loaded = said(dot, 'loaded');
  assert.deepEqual(['vercel.c', 'vercel.co', 'vercel.com'].map((text) => (loaded = type(loaded, text)).logo), ['ready', 'ready', 'ready']);
  assert.deepEqual(loaded, drawn('vercel.com', { logo: 'ready' }));
  // Text that names no domain and starts no ending is the form at rest: nothing to draw or wait for.
  for (const text of ['', '  ', 'vercel', 'vercel.z', 'hp.', 'not a domain']) assert.equal(type(NO_PREVIEW, text), NO_PREVIEW, text);
  assert.deepEqual([NO_PREVIEW.settled, previewRest(NO_PREVIEW)], [true, null]);
});

test('each letter narrows the guess, and letters that start no likely ending are read as written after a pause', () => {
  const steps = keys(NO_PREVIEW, 'acme.ar');
  assert.deepEqual(steps.slice(4).map((state) => state.domain), ['acme.com', 'acme.ai', 'acme.ar']);
  assert.deepEqual(steps.slice(4, 6).map(asked), ['acme.com', 'acme.ai']);
  // ".ar" is no guess. The pairing stays, back to the letter, and nothing is asked for until typing pauses.
  const ar = steps[6];
  assert.deepEqual(ar, { domain: 'acme.ar', written: null, shown: true, settled: false, logo: 'waiting' });
  assert.deepEqual(previewMark(ar, 'client'), { letter: 'A', ready: false });
  assert.deepEqual(previewRest(ar), { domain: 'acme.ar', ms: PREVIEW_MS.settle });
  assert.equal(asked(pause(ar)), 'acme.ar');
  // The same for an ending the list leaves to be read as written, and for one typed past a guess.
  assert.deepEqual([typed('linear.so').settled, typed('vercel.comp').domain, typed('vercel.comp').settled], [false, 'vercel.comp', false]);
});

test('".co" is drawn as ".com" until typing has rested on it, and then as written', () => {
  const held = typed('vercel.co');
  assert.deepEqual(held, { domain: 'vercel.com', written: 'vercel.co', shown: true, settled: true, logo: 'waiting' });
  assert.deepEqual([asked(held), previewRest(held)], ['vercel.com', { domain: 'vercel.co', ms: PREVIEW_MS.written }]);
  // The guess's logo loading meanwhile leaves the rest as it was.
  const loaded = said(held, 'loaded');
  assert.deepEqual([loaded.logo, previewRest(loaded)], ['ready', { domain: 'vercel.co', ms: PREVIEW_MS.written }]);
  // The rest runs out: ".co" is drawn, by its letter until its own logo has loaded.
  const co = pause(loaded);
  assert.deepEqual(co, { domain: 'vercel.co', written: null, shown: true, settled: true, logo: 'waiting' });
  assert.deepEqual([asked(co), previewMark(co, 'client')!.ready, previewRest(co)], ['vercel.co', false, null]);
  // It is not guessed past again by a key that leaves it ".co".
  for (const text of ['vercel.co ', 'vercel.co/', 'vercel.co/pricing', 'vercel.co.']) assert.equal(type(co, text), co, text);
  // One more letter and it is ".com". A letter taken away from ".com" holds ".co" back again, and the
  // logo already loaded for ".com" stays.
  const com = type(co, 'vercel.com');
  assert.deepEqual(com, drawn('vercel.com'));
  assert.deepEqual(type(said(com, 'loaded'), 'vercel.co', 'deleteContentBackward'), drawn('vercel.com', { written: 'vercel.co', logo: 'ready' }));
  assert.equal(type(co, 'vercel.c', 'deleteContentBackward').domain, 'vercel.com');
  // Going on past the host says it is finished: ".co" as written, after the short pause.
  const path = type(held, 'vercel.co/');
  assert.deepEqual(path, { domain: 'vercel.co', written: null, shown: true, settled: false, logo: 'waiting' });
  assert.deepEqual(previewRest(path), { domain: 'vercel.co', ms: PREVIEW_MS.settle });
  // Any whole ending that also starts a likelier one goes the same way.
  assert.deepEqual([typed('sap.de').domain, typed('sap.de').written, pause(typed('sap.de')).domain], ['sap.dev', 'sap.de', 'sap.de']);
  assert.ok(PREVIEW_MS.settle >= 200 && PREVIEW_MS.written >= 1000 && PREVIEW_MS.written <= 2000 && PREVIEW_MS.wait > PREVIEW_MS.written);
});

test('a rest that is no longer counted, and a logo for a domain no longer drawn, change nothing', () => {
  const held = typed('vercel.co');
  // The "m" came before the rest ran out. A rest counted for ".co" that arrives late is not ".co" drawn.
  const com = type(held, 'vercel.com');
  assert.equal(previewRest(com), null);
  assert.equal(previewStep(com, { type: 'paused', domain: 'vercel.co' }), com);
  // A pause counted for letters since typed past says nothing about the text now.
  const arg = type(typed('acme.ar'), 'acme.arg');
  assert.deepEqual([arg.domain, arg.settled], ['acme.arg', false]);
  assert.equal(previewStep(arg, { type: 'paused', domain: 'acme.ar' }), arg);
  // Nor does a rest on the guess itself, which already counts.
  assert.equal(previewStep(held, { type: 'paused', domain: 'vercel.com' }), held);
  // While ".com" is drawn, nothing is heard as ".co"'s logo. Once ".co" is drawn, nothing as ".com"'s.
  assert.equal(said(held, 'loaded', 'vercel.co'), held);
  const co = pause(held);
  for (const what of ['loaded', 'failed'] as const) assert.equal(said(co, what, 'vercel.com'), co, what);
  // Back at ".com" its logo is asked for again. ".co" having loaded says nothing about it.
  const again = type(said(co, 'loaded'), 'vercel.com');
  assert.deepEqual([again.logo, asked(again), previewMark(again, 'client')!.ready], ['waiting', 'vercel.com', false]);
  assert.equal(said(again, 'loaded', 'vercel.co'), again);
  // A guess whose logo was given up on is its letter. The domain as written is still asked for after its rest.
  const without = said(held, 'failed');
  assert.deepEqual(previewMark(without, 'client'), { letter: 'V', ready: false });
  assert.equal(said(without, 'loaded'), without);
  assert.equal(asked(pause(without)), 'vercel.co');
  // Nothing is heard from an image before a domain read as written counts: none has been asked for.
  const ar = typed('acme.ar');
  assert.equal(said(ar, 'loaded'), ar);
  assert.equal(said(ar, 'loaded', 'acme.ai'), ar);
});

test('an address that is pasted, dropped or filled in is read as written and never guessed past', () => {
  const field = (text: string) => previewStep(NO_PREVIEW, { type: 'typed', text });
  for (const text of ['vercel.co', 'https://www.vercel.co/pricing', 'someone@vercel.co', ' Vercel.co ']) {
    const arrivals = [paste(NO_PREVIEW, text), field(text), previewOf(text), type(NO_PREVIEW, text, 'insertFromDrop'), type(NO_PREVIEW, text, 'insertReplacementText'), type(NO_PREVIEW, text, 'historyUndo')];
    for (const state of arrivals) {
      assert.deepEqual(state, { domain: 'vercel.co', written: null, shown: false, settled: false, logo: 'waiting' }, text);
      assert.deepEqual(previewRest(state), { domain: 'vercel.co', ms: PREVIEW_MS.settle });
      assert.equal(asked(state), null);
      assert.equal(asked(pause(state)), 'vercel.co');
    }
  }
  // Half a domain that is pasted is given no ending.
  for (const text of ['vercel.', 'vercel.c', 'app.vercel.']) assert.equal(paste(NO_PREVIEW, text).domain, normalizeDomain(text), text);
  assert.equal(paste(NO_PREVIEW, 'vercel.'), NO_PREVIEW);
  // Pasted over a guess, an address takes its place as written.
  assert.deepEqual(paste(typed('vercel.'), 'stripe.co'), { domain: 'stripe.co', written: null, shown: true, settled: false, logo: 'waiting' });
  // Keys after a paste are guessed from, and a pasted ".co" stays ".co" through a key that changes nothing.
  assert.equal(type(paste(NO_PREVIEW, 'vercel'), 'vercel.').domain, 'vercel.com');
  const pasted = pause(paste(NO_PREVIEW, 'vercel.co'));
  assert.equal(type(pasted, 'vercel.co '), pasted);
  assert.deepEqual(type(pasted, 'vercel.com'), drawn('vercel.com'));
  // Every way a key changes the text is typing: letters, letters of a composition, and deletions.
  for (const input of ['insertText', 'insertCompositionText', 'deleteContentBackward', 'deleteContentForward', 'deleteWordBackward', 'deleteByCut']) assert.equal(type(NO_PREVIEW, 'vercel.', input).domain, 'vercel.com', input);
});

test('a subdomain is drawn as itself, with nothing drawn for the names on the way to it', () => {
  const steps = keys(NO_PREVIEW, 'app.vercel.com');
  // Up to "app.vercel" nothing is on screen. "app." is no ".com", and no name before the last dot was rested on.
  for (const state of steps.slice(0, 10)) assert.equal(previewMark(state, 'client'), null, String(state.domain));
  assert.deepEqual(steps.slice(10).map(asked), ['app.vercel.com', 'app.vercel.com', 'app.vercel.com', 'app.vercel.com']);
  assert.deepEqual(steps.at(-1), drawn('app.vercel.com'));
  // A name that was rested on is not brought back once its dot is typed: the dot starts an ending.
  const rested = pause(steps[9]);
  assert.equal(asked(rested), 'app.vercel');
  const dot = type(rested, 'app.vercel.');
  assert.deepEqual(dot, drawn('app.vercel.com'));
  assert.equal(previewRest(dot), null);
  // A country's ending under ".co": ".co" is read as written at its dot, and the letter after is the country.
  const uk = keys(NO_PREVIEW, 'bbc.co.uk');
  assert.deepEqual(uk.map((state) => state.domain), [null, null, null, 'bbc.com', 'bbc.com', 'bbc.com', 'bbc.co', 'bbc.co.uk', 'bbc.co.uk']);
  assert.deepEqual(uk.map(asked), [null, null, null, 'bbc.com', 'bbc.com', 'bbc.com', null, 'bbc.co.uk', 'bbc.co.uk']);
  assert.equal(uk[8], uk[7]);
});

// The form's one count, kept the way its effect keeps it: started when what it waits on changes, dropped
// when that changes again. Time is a number here, so the waits are checked to the millisecond. `asks` is
// each domain the logo service was asked for, in order.
function form() {
  let state = NO_PREVIEW;
  let now = 0;
  let due: { at: number; domain: string } | null = null;
  const asks: string[] = [];
  const waitsOn = (preview: Preview) => [preview.domain, preview.written, preview.settled].join();
  const tell = (event: PreviewEvent) => {
    const before = waitsOn(state);
    state = previewStep(state, event);
    const domain = asked(state);
    if (domain && domain !== asks.at(-1)) asks.push(domain);
    if (waitsOn(state) === before) return;
    const rest = previewRest(state);
    due = rest ? { at: now + rest.ms, domain: rest.domain } : null;
  };
  const wait = (ms: number) => {
    const until = now + ms;
    while (due && due.at <= until) {
      const { at, domain } = due;
      due = null;
      now = at;
      tell({ type: 'paused', domain });
    }
    now = until;
  };
  const key = (text: string, input = KEY) => tell({ type: 'typed', text, input });
  return {
    asks,
    get state() {
      return state;
    },
    key,
    wait,
    // Each key of a text, a steady 90 ms apart, with nothing waited after the last.
    keys(text: string) {
      [...text].forEach((_, at) => {
        if (at) wait(90);
        key(text.slice(0, at + 1));
      });
    },
  };
}

test('timing: a guess at once, a short pause for what is read as written, a longer rest before ".co" is drawn', () => {
  // A dot is ".com" with no wait, and resting on it changes nothing.
  const dot = form();
  dot.keys('vercel.');
  assert.deepEqual(dot.state, drawn('vercel.com'));
  dot.wait(60_000);
  assert.deepEqual([dot.state, dot.asks], [drawn('vercel.com'), ['vercel.com']]);

  // ".co" is ".com" until the rest is over, to the millisecond, and ".co" from then on.
  const co = form();
  co.keys('vercel.co');
  co.wait(PREVIEW_MS.written - 1);
  assert.equal(co.state.domain, 'vercel.com');
  co.wait(1);
  assert.deepEqual(co.state, drawn('vercel.co'));
  co.wait(60_000);
  assert.deepEqual([co.state.domain, co.asks], ['vercel.co', ['vercel.com', 'vercel.co']]);

  // An "m" that comes late, but before the rest is over, means ".co" is never drawn or asked for.
  const com = form();
  com.keys('vercel.co');
  com.wait(PREVIEW_MS.written - 1);
  com.key('vercel.com');
  com.wait(60_000);
  assert.deepEqual([com.state, com.asks], [drawn('vercel.com'), ['vercel.com']]);
  // Taking the "m" away starts the rest from the beginning.
  com.key('vercel.co', 'deleteContentBackward');
  com.wait(PREVIEW_MS.written - 1);
  assert.equal(com.state.domain, 'vercel.com');
  com.wait(1);
  assert.equal(com.state.domain, 'vercel.co');

  // ".ar" is read as written after the short pause.
  const ar = form();
  ar.keys('acme.ar');
  assert.deepEqual([ar.state.domain, ar.state.settled, asked(ar.state)], ['acme.ar', false, null]);
  ar.wait(PREVIEW_MS.settle - 1);
  assert.equal(ar.state.settled, false);
  ar.wait(1);
  assert.deepEqual([ar.state.settled, ar.asks], [true, ['acme.com', 'acme.ai', 'acme.ar']]);

  // Typed at a steady pace, a whole domain asks for one logo: its own.
  for (const [text, domain] of [
    ['vercel.com', 'vercel.com'],
    ['app.vercel.com', 'app.vercel.com'],
    ['https://www.vercel.com', 'vercel.com'],
  ]) {
    const whole = form();
    whole.keys(text);
    whole.wait(60_000);
    assert.deepEqual(whole.asks, [domain], text);
  }

  // A pasted ".co" is ".co" after the short pause and stays so.
  const pasted = form();
  pasted.key('vercel.co', 'insertFromPaste');
  pasted.wait(PREVIEW_MS.settle - 1);
  assert.equal(asked(pasted.state), null);
  pasted.wait(60_000);
  assert.deepEqual([pasted.state, pasted.asks], [drawn('vercel.co'), ['vercel.co']]);
});

test('a domain the field held as written is paired by its letter once it counts, and by its logo when that has loaded', () => {
  const rested = pause(previewOf('vercel.com'));
  const mark = previewMark(rested, 'client')!;
  assert.deepEqual([mark.letter, mark.ready], ['V', false]);
  // The logo is the one the account's page will have, from the same service by the same address.
  const logo = new URL(mark.src!);
  assert.deepEqual([logo.origin, logo.searchParams.get('domain'), logo.searchParams.get('publicClientId'), logo.searchParams.get('type'), logo.searchParams.get('theme')], ['https://logos.context.dev', 'vercel.com', 'client', 'icon', 'light']);
  assert.equal(mark.src, logoLink('client', 'vercel.com'));
  assert.deepEqual(previewMark(said(rested, 'loaded'), 'client'), { letter: 'V', src: mark.src, ready: true });
  // A guess is asked for by the same address.
  assert.equal(previewMark(typed('vercel.'), 'client')!.src, mark.src);
  // With no client id for the logo service the pairing is the letter, and no image is asked for.
  assert.deepEqual(previewMark(rested, undefined), { letter: 'V', ready: false });
  assert.deepEqual(previewMark(said(rested, 'loaded'), undefined), { letter: 'V', ready: false });
  assert.deepEqual(previewMark(typed('vercel.'), undefined), { letter: 'V', ready: false });
  // A rest counted twice changes nothing.
  assert.equal(pause(rested), rested);
});

test('a logo that fails or takes too long leaves the letter, and is asked for again only when the domain is entered again', () => {
  for (const shown of [pause(previewOf('vercel.com')), typed('vercel.'), typed('vercel.com')]) {
    // The image's own error and the form giving up on a slow one are the same event.
    const without = said(shown, 'failed');
    assert.deepEqual(previewMark(without, 'client'), { letter: 'V', ready: false });
    // An image that arrives after it was given up on is not drawn in late.
    assert.equal(said(without, 'loaded'), without);
    // And one that has loaded is not taken away by the wait running out.
    const loaded = said(shown, 'loaded');
    assert.equal(said(loaded, 'failed'), loaded);
    // A letter on the way to the same domain does not ask again.
    assert.equal(asked(type(without, 'vercel.com')), null);
    // Clearing the field and entering the domain again does, typed or pasted.
    assert.equal(asked(keys(type(without, ''), 'vercel.com').at(-1)!), 'vercel.com');
    assert.equal(asked(pause(paste(paste(without, ''), 'vercel.com'))), 'vercel.com');
  }
  // Nothing is heard from an image before a pasted domain counts: none has been asked for.
  const pasted = paste(NO_PREVIEW, 'vercel.com');
  assert.equal(said(pasted, 'loaded'), pasted);
});

test('one domain typed over another: the pairing stays, and only the domain now drawn has a logo', () => {
  const vercel = said(typed('vercel.com'), 'loaded');
  assert.equal(previewMark(vercel, 'client')!.ready, true);
  // The field is cleared: the pairing goes at once.
  assert.equal(type(vercel, '', 'deleteContentBackward'), NO_PREVIEW);
  assert.equal(previewMark(NO_PREVIEW, 'client'), null);
  // Another name is typed over it. Its dot is its own ".com", back to the letter until its own logo loads.
  const stripe = keys(type(vercel, 's'), 'stripe.').at(-1)!;
  assert.deepEqual(stripe, drawn('stripe.com'));
  assert.deepEqual([previewMark(stripe, 'client')!.letter, previewMark(stripe, 'client')!.ready, asked(stripe)], ['S', false, 'stripe.com']);
  for (const what of ['loaded', 'failed'] as const) assert.equal(said(stripe, what, 'vercel.com'), stripe, what);
  // One ending edited into another keeps the pairing on screen throughout: ".com" and its loaded logo
  // while its letters are taken away, then ".dev" by its letter from the "d".
  const edits: [string, string][] = [
    ['vercel.co', 'deleteContentBackward'],
    ['vercel.c', 'deleteContentBackward'],
    ['vercel.', 'deleteContentBackward'],
    ['vercel.d', KEY],
    ['vercel.de', KEY],
    ['vercel.dev', KEY],
  ];
  let state = vercel;
  const seen = edits.map(([text, input]) => {
    state = type(state, text, input);
    return [state.domain, state.shown, state.logo];
  });
  assert.deepEqual(seen, [
    ['vercel.com', true, 'ready'],
    ['vercel.com', true, 'ready'],
    ['vercel.com', true, 'ready'],
    ['vercel.dev', true, 'waiting'],
    ['vercel.dev', true, 'waiting'],
    ['vercel.dev', true, 'waiting'],
  ]);
  // Text that stops naming or starting a domain takes the pairing away at once.
  assert.equal(type(said(state, 'loaded'), 'vercel', 'deleteWordBackward'), NO_PREVIEW);
});

test('a key that leaves the domain as it was changes nothing, and only the domain reaches the logo service', () => {
  const shown = ready('vercel.com');
  // The same state object, so the form redraws nothing and asks for nothing.
  for (const text of ['vercel.com/', 'vercel.com/pricing', 'https://www.vercel.com/pricing?plan=pro', 'Vercel.com ', 'vercel.com.', 'someone@vercel.com']) {
    assert.equal(type(shown, text), shown, text);
    assert.equal(paste(shown, text), shown, text);
  }
  // What the field held as written is named by the rule the form is submitted under.
  for (const text of ['Vercel.com', 'https://www.vercel.com/pricing', 'someone@vercel.com', 'vercel.co', 'vercel.']) assert.equal(previewOf(text).domain, normalizeDomain(text));
  // An address with a person's name in it sends the logo service the company's domain and no more.
  for (const state of [ready('Someone.Private@vercel.com/path?token=secret'), typed('Someone.Private@vercel.com')]) {
    const src = previewMark(state, 'client')!.src!;
    assert.equal(new URL(src).searchParams.get('domain'), 'vercel.com');
    assert.doesNotMatch(src, /someone|private|token|secret|path/i);
  }
});

test('the preview and the account’s own page draw the same mark for a domain', () => {
  const account = (domain: string) => ({ domain, identity: {} }) as any;
  const client = process.env.NEXT_PUBLIC_LOGO_CLIENT_ID;
  try {
    process.env.NEXT_PUBLIC_LOGO_CLIENT_ID = 'client';
    for (const domain of ['vercel.com', 'turso.tech', 'chainguard.dev']) {
      // Whether the field held it as written or it was typed key by key.
      for (const state of [ready(domain), said(typed(domain), 'loaded')]) assert.deepEqual(markOf(account(domain)), { logo: previewMark(state, 'client')!.src }, domain);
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
