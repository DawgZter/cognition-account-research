// What a source's record shows of the source's own words. Every source holds the passage it is cited for,
// its `quote`, and that stays what a signal or a tool quotes from it. For a post the account also
// captured in full, the record carries the rest of it as `whole` (lib/live-model.ts), which is what
// account search finds the post by. A rep who opens the source from such a result has to be able to read
// the words they searched for, so the record shows the post in full, and the passage it is cited for is
// marked inside it rather than printed a second time.
//
// Nothing here reads a model or a store: it is given one record and answers from that.

// `text` is the source in full, as it was captured. `cited` is where the cited passage sits in it, as a
// start and an end in `text`, and is left out when the passage is not found there word for word.
export type FullText = { title: string; text: string; cited?: [number, number] };

const words = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

// A passage is found whatever its spacing: a post keeps its line breaks, and a citation is often saved on
// one line. A quotation mark or an apostrophe matches either of its forms, curled or straight, since a
// citation can be saved with the other one. Nothing else is loosened: any other difference is a passage
// the post does not hold as written.
const SINGLE = "['‘’]";
const DOUBLE = '["“”]';
function locate(text: string, passage: string): [number, number] | undefined {
  const pattern = passage
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      word
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/['‘’]/g, SINGLE)
        .replace(/["“”]/g, DOUBLE),
    )
    .join('\\s+');
  if (!pattern) return undefined;
  const found = new RegExp(pattern).exec(text);
  return found ? [found.index, found.index + found[0].length] : undefined;
}
// A citation cut short is often saved with the mark of the cut, which the post itself does not have.
const uncut = (passage: string) => passage.replace(/^(?:…|\.{3})\s*/, '').replace(/\s*(?:…|\.{3})$/, '');

// The source in full, or null when the record holds no more of it than the passage it is cited for: no
// `whole`, or one that says nothing the passage does not. The record then shows its passage as it always
// did.
export function fullText(record: { quote?: unknown; whole?: unknown; reply?: unknown }): FullText | null {
  const text = words(record.whole),
    passage = words(record.quote);
  if (!text || flat(passage).includes(flat(text))) return null;
  const cited = locate(text, passage) ?? locate(text, uncut(passage));
  // A reply answers somebody else, whose words the account does not hold, and is named as one.
  return { title: record.reply ? 'Full reply' : 'Full post', text, ...(cited ? { cited } : {}) };
}
