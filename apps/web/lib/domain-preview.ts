// The entry form's preview: once the text in the domain field has settled on a domain, the company's mark
// appears beside the field, paired with Cognition's. It is decoration. The form never waits for it, reads
// nothing from it and submits the same with or without it.
//
// The preview is a small state and the events that move it, kept apart from the component so the rules can
// be checked without a browser:
//   - Nothing is drawn, and nothing is asked of the logo service, while the text is still changing. A
//     domain counts once typing has paused on it, so "vercel.co" on the way to "vercel.com" is never
//     looked up and never flashes another company's logo.
//   - The mark is the domain's first letter straight away. The logo takes its place only when it has
//     loaded, so a logo that is slow, missing or blocked leaves a settled letter and never a gap.
//   - A logo belongs to one domain. The moment the text names another, or none, it is gone.
//   - Whatever the browser says about a domain that is no longer the one typed is ignored.
import { domainLetter, domainLogo, normalizeDomain } from './domain.ts';

// How long typing rests on a domain before it counts, and how long a logo is waited for before the letter
// is left to stand.
export const PREVIEW_MS = { settle: 320, wait: 4000 };

export type Preview = {
  // The domain the text names now, by the rule the form is submitted under.
  domain: string | null;
  // Whether the pairing is on screen. It stays while one domain is edited into another.
  shown: boolean;
  // Typing has paused on this domain, so its logo may be asked for.
  settled: boolean;
  logo: 'waiting' | 'ready' | 'unavailable';
};
export const NO_PREVIEW: Preview = { domain: null, shown: false, settled: true, logo: 'waiting' };
export type PreviewEvent = { type: 'typed'; text: string } | { type: 'paused' | 'loaded' | 'failed'; domain: string };

// Returns the same state when nothing changed, so a key that leaves the domain as it was redraws nothing.
export function previewStep(state: Preview, event: PreviewEvent): Preview {
  if (event.type === 'typed') {
    const domain = normalizeDomain(event.text);
    if (domain === state.domain) return state;
    return domain ? { domain, shown: state.shown, settled: false, logo: 'waiting' } : NO_PREVIEW;
  }
  if (event.domain !== state.domain) return state;
  if (event.type === 'paused') return state.settled ? state : { ...state, shown: true, settled: true };
  if (!state.settled || state.logo !== 'waiting') return state;
  return { ...state, logo: event.type === 'loaded' ? 'ready' : 'unavailable' };
}
export const previewOf = (text: string): Preview => previewStep(NO_PREVIEW, { type: 'typed', text });

// What is drawn for the company. `src` is the logo to ask the browser for, and it is covered by the letter
// until `ready`. `client` is the Logo Link client id the server passed, the one the account's page uses.
export type PreviewMark = { letter: string; src?: string; ready: boolean };
export function previewMark(state: Preview, client: string | undefined): PreviewMark | null {
  if (!state.domain || !state.shown) return null;
  const letter = domainLetter(state.domain);
  const src = state.settled && state.logo !== 'unavailable' ? domainLogo(state.domain, client) : undefined;
  return src ? { letter, src, ready: state.logo === 'ready' } : { letter, ready: false };
}
