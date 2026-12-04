// The way in to drafting, apart from research. A rep's request for drafts, or their feedback on one, is
// posted here for an account that is already researched, and the saved drafts are read back from here.
// The account page calls none of this.
//
// It starts no research run and spends no provider credit: the turn it starts reads the saved records.
// It takes the same callers as the research routes, this project's own server code or the machine itself
// on a local dev server, because the turn runs a model.
//
// Research and drafts in one request is the research route's `outreach: true` (agent/channels/research.ts).
import { defineChannel, GET, POST } from 'eve/channels';
import { localDev, routeAuth, vercelOidc } from 'eve/channels/auth';
import { normalizeDomain, sessionAddress } from '../../lib/domain.ts';
import { modelChoice } from '../../lib/model.ts';
import { outreachReadback } from '../../lib/outreach.ts';
import { outreachRequest } from '../../lib/outreach-tools.ts';
import { proseStatus } from '../../lib/prose.ts';
import { readAccount } from '../../lib/store.ts';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const authenticate = (request: Request) => routeAuth(request, [vercelOidc(), localDev()]);
const said = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export default defineChannel({
  routes: [
    // The drafts and feedback saved for an account. Reads the records and nothing else.
    GET('/eve/v1/outreach', async (request) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const result = normalizeDomain(new URL(request.url).searchParams.get('domain'));
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      // Whether the optional polish is set up. A name of a setting only, never a credential.
      return json({ ok: true, polish: proseStatus().via, ...(await outreachReadback(result.domain)) });
    }),
    POST('/eve/v1/outreach', async (request, { from }) => {
      const caller = await authenticate(request);
      if (caller instanceof Response) return caller;
      const body = (await request.json().catch(() => null)) as { domain?: unknown; person?: unknown; note?: unknown; feedback?: unknown } | null;
      const result = normalizeDomain(body?.domain);
      if (!result.ok) return json({ ok: false, error: result.error }, 400);
      const domain = result.domain;
      if (modelChoice().mode === 'scripted') return json({ ok: false, domain, error: 'Drafting needs a model, and this server runs the scripted pass (RESEARCH_MODEL).' }, 503);
      const account = await readAccount(domain);
      if (account?.identity.status !== 'resolved')
        return json({ ok: false, domain, error: `No research is saved for ${domain}. Research it first, or post { "domain": "${domain}", "outreach": true } to /eve/v1/research for research and drafts together.` }, 409);
      const person = said(body?.person, 80);
      if (person && !account.people[person]?.publishedAt) return json({ ok: false, domain, error: `“${person}” is not a published person at ${domain}.` }, 400);
      const feedback = said(body?.feedback, 400);
      const message = outreachRequest(domain, { person: person || undefined, note: said(body?.note, 400) || undefined, feedback: feedback || undefined });
      try {
        // One drafting session an account on this release, so feedback reaches the session that drafted.
        const delivery = await from(sessionAddress(domain)).send(message, { auth: null });
        return json({ ok: true, domain, kind: feedback ? 'feedback' : 'draft', sessionId: delivery.sessionId, read: '/eve/v1/outreach?domain=' + domain }, 202);
      } catch (error) {
        return json({ ok: false, domain, error: 'The agent session could not start: ' + String((error as Error)?.message ?? error).slice(0, 300) }, 502);
      }
    }),
  ],
});
