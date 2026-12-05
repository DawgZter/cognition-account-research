// The entry form's preview: the mark of the company the text in the domain field is heading for, beside
// the field and paired with Cognition's. It is decoration. The form never waits for it, reads nothing from
// it and submits the text as typed, with or without it. A guess is only ever drawn: it is never written
// into the field, never submitted and never starts research.
//
// The preview is a small state and the events that move it, kept apart from the component so the rules can
// be checked without a browser:
//   - The ending is guessed while it is typed. A dot after a name is taken as ".com" at once, and each
//     letter after it narrows the guess to the likeliest ending that starts so: ".a" is ".ai".
//   - Letters that start no likely ending are read as written once typing has paused on them: ".ar".
//   - Letters that are a whole ending and also start a likelier one stay the guess, ".co" drawn as ".com",
//     until typing has rested on them for longer. Then they are drawn as written.
//   - Only text typed by key is guessed from. An address that is pasted, dropped or filled in is read as
//     written, as is anything after which the address goes on: "vercel.co/pricing".
//   - The mark is the domain's first letter straight away. The logo takes its place only when it has
//     loaded, so a logo that is slow, missing or blocked leaves a settled letter and never a gap.
//   - A logo belongs to one domain. The moment another is drawn, or none, it is gone, and whatever the
//     browser says about a domain that is no longer the one drawn is ignored.
import { domainLetter, domainLogo, normalizeDomain } from './domain.ts';

// How long typing rests on a domain read as written before it counts, how long on a whole ending that is
// drawn as a likelier one (".co" as ".com") before it is drawn as written, and how long a logo is waited
// for before the letter is left to stand.
export const PREVIEW_MS = { settle: 320, written: 1200, wait: 4000 };

// The endings guessed from their first letters, likeliest first. The guess is the first that starts with
// what is typed after the last dot, so ".c" and ".co" are ".com" and ".ap" is ".app". Kept to the endings
// the companies researched here mostly have. Any other is read as written.
const ENDINGS = ['com', 'ai', 'io', 'dev', 'app', 'net', 'org', 'tech', 'sh', 'xyz'];
// After "name.co." or "name.com." the ending is a country's, and none of the above.
const UNDER = new Map([
  ['co', ['uk', 'jp', 'in', 'nz', 'za', 'kr', 'il']],
  ['com', ['au', 'br', 'mx', 'sg', 'tr', 'cn', 'hk']],
]);

// The domain a text typed by key is heading for, or null when its ending cannot be guessed. Only the
// ending is guessed, and only while the host is the last thing in the text.
export function predictDomain(text: string): string | null {
  // The host, found the way the form's rule finds it.
  let host = text.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  if (host.includes('@')) host = host.slice(host.lastIndexOf('@') + 1);
  host = host.replace(/^www\./, '');
  // A path, a query or a port after the host: it is finished, and is read as written.
  if (/[/?#:]/.test(host)) return null;
  const dot = host.lastIndexOf('.');
  const typed = host.slice(dot + 1);
  if (dot < 1 || !/^[a-z]*$/.test(typed)) return null;
  const name = host.slice(0, dot);
  const before = name.lastIndexOf('.');
  const last = name.slice(before + 1);
  // A dot after what already reads as an ending closes a domain and starts no ".com": "vercel.ai.".
  if (!typed && (last.length === 2 || ENDINGS.includes(last))) return null;
  const ending = ((before > 0 && UNDER.get(last)) || ENDINGS).find((known) => known.startsWith(typed));
  return ending ? normalizeDomain(`${name}.${ending}`) : null;
}

// What the browser calls a change made by a key: a letter, a letter of a composition, or a deletion.
const BY_KEY = /^(insertText$|insertCompositionText$|delete)/;

export type Preview = {
  // The domain drawn: the one the text is heading for, or the one it names as written.
  domain: string | null;
  // The domain the text names as written while a likelier one is drawn in its place. It is drawn if
  // typing rests on it.
  written: string | null;
  // Whether the pairing is on screen. It stays while one domain is edited into another.
  shown: boolean;
  // The domain drawn counts, so its logo may be asked for. A guess counts at once.
  settled: boolean;
  logo: 'waiting' | 'ready' | 'unavailable';
};
export const NO_PREVIEW: Preview = { domain: null, written: null, shown: false, settled: true, logo: 'waiting' };
// `input` is what the browser says changed the text, an input event's `inputType`. Text that arrives with
// none, such as what the field held when the page opened, is read as written.
export type PreviewEvent = { type: 'typed'; text: string; input?: string } | { type: 'paused' | 'loaded' | 'failed'; domain: string };

// Returns the same state when nothing changed, so a key that leaves the domain as it was redraws nothing.
export function previewStep(state: Preview, event: PreviewEvent): Preview {
  if (event.type === 'typed') {
    const guess = BY_KEY.test(event.input ?? '') ? predictDomain(event.text) : null;
    // A dot typed after a name starts its ending, so the name is no longer read as a domain itself.
    const written = guess && /\.\s*$/.test(event.text) ? null : normalizeDomain(event.text);
    // The text names the domain already drawn. It is not guessed past again: ".co" that was rested on
    // stays ".co" through a key that changes nothing.
    if (written && written === state.domain) return state.written ? { ...state, written: null } : state;
    if (guess) {
      const held = written === guess ? null : written;
      if (guess !== state.domain || !state.settled) return { domain: guess, written: held, shown: true, settled: true, logo: 'waiting' };
      return held === state.written ? state : { ...state, written: held };
    }
    return written ? { domain: written, written: null, shown: state.shown, settled: false, logo: 'waiting' } : NO_PREVIEW;
  }
  if (event.type === 'paused') {
    if (event.domain === state.written) return { domain: event.domain, written: null, shown: true, settled: true, logo: 'waiting' };
    return event.domain === state.domain && !state.settled ? { ...state, shown: true, settled: true } : state;
  }
  if (event.domain !== state.domain || !state.settled || state.logo !== 'waiting') return state;
  return { ...state, logo: event.type === 'loaded' ? 'ready' : 'unavailable' };
}
// The preview of text nobody typed by key: what the field holds when the form opens.
export const previewOf = (text: string): Preview => previewStep(NO_PREVIEW, { type: 'typed', text });

// The rest the form counts next, if any: the domain typing has to stay on and for how long. When it is
// over the form says `paused` for that domain. The form drops the count as soon as any of these three
// change, and a `paused` that arrives for a domain no longer waited on changes nothing.
export function previewRest({ domain, written, settled }: Pick<Preview, 'domain' | 'written' | 'settled'>): { domain: string; ms: number } | null {
  if (written) return { domain: written, ms: PREVIEW_MS.written };
  return domain && !settled ? { domain, ms: PREVIEW_MS.settle } : null;
}

// What is drawn for the company. `src` is the logo to ask the browser for, and it is covered by the letter
// until `ready`. `client` is the Logo Link client id the server passed, the one the account's page uses.
export type PreviewMark = { letter: string; src?: string; ready: boolean };
export function previewMark(state: Preview, client: string | undefined): PreviewMark | null {
  if (!state.domain || !state.shown) return null;
  const letter = domainLetter(state.domain);
  const src = state.settled && state.logo !== 'unavailable' ? domainLogo(state.domain, client) : undefined;
  return src ? { letter, src, ready: state.logo === 'ready' } : { letter, ready: false };
}
