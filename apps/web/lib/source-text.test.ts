// Checks for what a source's record shows of the source's own words. Run with
// `node --test lib/source-text.test.ts`. No server is involved and nothing is read but this app's files.
//
// Account search finds a post by any of its words (lib/source-coverage.test.ts), and the row it finds
// opens the source's record. That record used to print only the passage the post is cited for, so a rep
// who searched for the end of a post opened a record that stopped before it. The record now shows the
// post in full where the account holds it, with the cited passage marked in place.
//
// The posts here are made up. The words searched for are in the post and not in its cited passage.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { fullText } from './source-text.ts';

const PASSAGE = 'Agent runs are durable now, retries and all.';
const POST = 'Agent runs are durable now, retries and all.\n\nThe Hermes UI kills me though: every step is a click away.';
const SEARCHED = 'The Hermes UI kills me';
// The part of the text that is marked as the cited passage.
const marked = (full: { text: string; cited?: [number, number] }) => (full.cited ? full.text.slice(full.cited[0], full.cited[1]) : undefined);

test('a post held in full is shown in full, with the passage it is cited for marked in place', () => {
  const full = fullText({ quote: PASSAGE, whole: POST })!;
  assert.equal(full.title, 'Full post');
  // Every word of the post, line breaks kept, so the words a search found it by can be read and copied.
  assert.equal(full.text, POST);
  assert.ok(!PASSAGE.includes(SEARCHED) && full.text.includes(SEARCHED));
  // The passage is the stretch that opens the post, and the words searched for come after it.
  assert.equal(marked(full), PASSAGE);
  assert.equal(full.cited![0], 0);
  assert.ok(full.text.slice(full.cited![1]).includes(SEARCHED));
  // A reply is named as one. Blank space round the captured text is not part of it.
  assert.deepEqual(fullText({ quote: PASSAGE, whole: '  ' + POST + '\n', reply: true }), { ...full, title: 'Full reply' });
});

test('a source that holds no more than its passage shows the passage, as before', () => {
  // No fuller text, or none that is text.
  for (const whole of [undefined, null, '', '   ', 42]) assert.equal(fullText({ quote: PASSAGE, whole }), null, String(whole));
  // The same words, whatever the spacing: a post nothing cites is its own passage already.
  assert.equal(fullText({ quote: POST, whole: POST }), null);
  assert.equal(fullText({ quote: POST.replace(/\s+/g, ' '), whole: POST }), null);
  // A capture that holds less than the passage adds nothing to it.
  assert.equal(fullText({ quote: POST, whole: 'Agent runs are durable now,\nretries and all.' }), null);
});

test('the passage is found as the post writes it', () => {
  // A citation saved on one line, in a post that breaks its lines. What is marked is the post's own text.
  const lines = 'First line.\nSecond  line goes\non here.\nLast.';
  assert.equal(marked(fullText({ quote: 'Second line goes on here.', whole: lines })!), 'Second  line goes\non here.');
  // Straight marks in the citation, curled ones in the post, and the other way round.
  const curled = 'It’s the queue that’s slow, not the model. Don’t @ me.';
  assert.equal(marked(fullText({ quote: "It's the queue that's slow, not the model.", whole: curled })!), 'It’s the queue that’s slow, not the model.');
  assert.equal(marked(fullText({ quote: 'He said “ship it” on Friday', whole: 'He said "ship it" on Friday, and we did.' })!), 'He said "ship it" on Friday');
  // A citation cut short carries the mark of the cut, at either end. The post does not.
  assert.equal(marked(fullText({ quote: 'Agent runs are durable now…', whole: POST })!), 'Agent runs are durable now');
  assert.equal(marked(fullText({ quote: '... retries and all.', whole: POST })!), 'retries and all.');
  // Characters that mean something in a pattern are read as written.
  assert.equal(marked(fullText({ quote: 'costs $5 (per run)? yes.', whole: 'It costs $5 (per run)? yes. Worth it [so far].' })!), 'costs $5 (per run)? yes.');
});

test('a passage the post does not hold word for word is not marked, and the post is still shown', () => {
  assert.deepEqual(fullText({ quote: 'Agent runs are now durable.', whole: POST }), { title: 'Full post', text: POST });
  // No passage at all marks nothing.
  assert.deepEqual(fullText({ quote: '', whole: POST }), { title: 'Full post', text: POST });
  assert.deepEqual(fullText({ whole: POST }), { title: 'Full post', text: POST });
});

test('the source record draws the post in full once, and a signal still quotes the passage', () => {
  const records = readFileSync(resolve(import.meta.dirname, '..', 'components', 'records.tsx'), 'utf8');
  const part = (from: string, to: string) => records.slice(records.indexOf(from), records.indexOf(to));
  const words = part('function SourceWords(', 'function SourceBody(');
  const body = part('function SourceBody(', 'function OverviewSource(');
  assert.ok(words.length > 0 && body.length > 0);

  // The record has one place for the source's words, and it is the only reader of the fuller text.
  assert.match(body, /<SourceWords k=\{k\} \/>/);
  assert.doesNotMatch(body, /sheet-quote|s\.quote/);
  assert.match(words, /const full = fullText\(s\);/);
  assert.doesNotMatch(records, /\.whole\b/);
  // With no fuller text the passage is drawn as it was.
  assert.match(words, /<SheetSec title="Excerpt">\s*<blockquote className="sheet-quote">“\{s\.quote\}”<\/blockquote>\s*<\/SheetSec>/);
  assert.match(words, /if \(!full\) return excerpt;/);
  // With it, the passage is the marked stretch of the post. It is drawn on its own only when it is not found there.
  assert.match(words, /\{!full\.cited && s\.quote && excerpt\}/);
  assert.match(words, /<SheetSec title=\{full\.title\}>/);
  assert.match(words, /“\{full\.text\.slice\(0, from\)\}\s*\{full\.cited && <mark>\{full\.text\.slice\(from, to\)\}<\/mark>\}\s*\{full\.text\.slice\(to\)\}”/);
  // Who wrote it and where it is published are still on the record, above its words.
  assert.match(body, /s\.author \? \['Author', author\] : s\.byline && \['Author', s\.byline\]/);
  assert.match(body, /<a className="btn primary lg" href=\{s\.url\} target="_blank" rel="noreferrer">\s*Open page/);
  assert.ok(body.indexOf("['Author', author]") < body.indexOf('<SourceWords'));

  // A signal's own record quotes the passage its source is cited for, and nothing more of the post.
  assert.match(records, /<SheetSec title="Excerpt">\s*<blockquote className="sheet-quote">“\{evidence\[first\]\.quote\}”<\/blockquote>\s*<\/SheetSec>/);
});
