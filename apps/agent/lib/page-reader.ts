// How the signals tools fetch a public page: Eve's own web_fetch, called from the tool that was asked to
// read. It takes https addresses only, follows at most ten redirects and checks every address it is sent
// to, so a public name that leads to a private machine is refused. Nothing else in this app fetches an
// address a model supplied. lib/signals.ts decides which addresses are asked for at all, and keeps the
// count of them on the run.
import { webFetch } from 'eve/tools/web_fetch';
import { CRUST_SOURCE, heldCrustPage } from './crust-signals.ts';
import type { HtmlReader, PageReader, SignalDeps } from './signals.ts';

type Fetched = { content?: string; url?: string; truncated?: boolean; contentType?: string };
// The tool's own executor, called with the context of the tool that is reading.
const fetcher = webFetch as unknown as { execute(input: { url: string; format: 'markdown' | 'html'; timeout: number }, ctx: unknown): unknown };
export const pageReader =
  (ctx: unknown): PageReader =>
  async (url) => {
    // Markdown keeps the page's words and its links, which is what a passage and a GitHub link are found in.
    const fetched = (await fetcher.execute({ url, format: 'markdown', timeout: 20 }, ctx)) as Fetched;
    return { content: typeof fetched?.content === 'string' ? fetched.content : '', url: fetched?.url, truncated: Boolean(fetched?.truncated) };
  };
// The same fetch, asked for the page as it was served, for the one reader that needs a page's head
// (lib/x-site-meta.ts). Eve hands back at most 50 KB of it and says when it cut the page short. The
// address it returns is the one that was asked for, not where a redirect led, so that reader looks for a
// move in what the page says about itself.
export const htmlReader =
  (ctx: unknown): HtmlReader =>
  async (url) => {
    const fetched = (await fetcher.execute({ url, format: 'html', timeout: 20 }, ctx)) as Fetched;
    return { content: typeof fetched?.content === 'string' ? fetched.content : '', url: fetched?.url, truncated: Boolean(fetched?.truncated), contentType: typeof fetched?.contentType === 'string' ? fetched.contentType : undefined };
  };
// What a signals tool hands the operation it calls: the reader, and the words the LinkedIn and job-post
// searches still hold on this server for an address (lib/crust-signals.ts), which stand in for a page
// nobody can read signed out. A receipt saved on the record does the same from any server, and is
// looked for first (keepReceipts in lib/signals.ts).
export const signalDeps = (ctx: { abortSignal?: AbortSignal }): SignalDeps => ({
  read: pageReader(ctx),
  readHtml: htmlReader(ctx),
  signal: ctx.abortSignal,
  held: (domain, runId, url) => {
    const page = heldCrustPage(domain, runId, url);
    return page ? { text: page.text, date: page.date, author: page.author, provider: CRUST_SOURCE } : undefined;
  },
});
