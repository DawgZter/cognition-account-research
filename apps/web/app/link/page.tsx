import { cookies } from 'next/headers';
import { LinkBrowser } from '../../components/review-client.tsx';
import { AppShell } from '../../components/shell.tsx';
import { askAgent, hosted } from '../../lib/live.ts';
import { REP_COOKIE, SESSION_SHAPE } from '../../lib/review-copy.ts';

// Where the link a rep is shown in Slack opens, and where a browser is unlinked again.
//
// The deployment's password lets a reviewer read these pages and says nothing of who they are, so nothing
// is sent under it. A send is approved by one rep, from a browser that rep linked to themselves: they ask
// the app in Slack to connect the web app, where every request is signed as them, and open the link it
// shows them alone. The code in that link is behind the `#`, so it reaches this server only when the rep
// presses the button here, in the form's body. Rendering this page takes nothing and changes nothing.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Link this browser', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };

// Whether this browser already holds a session the agent still honours.
async function linked(): Promise<boolean> {
  const session = (await cookies()).get(REP_COOKIE)?.value;
  if (!session || !SESSION_SHAPE.test(session)) return false;
  const reply = await askAgent('/eve/v1/outreach/rep', { method: 'POST', body: { step: 'who', session }, timeoutMs: 4000 });
  return reply?.status === 200 && reply.body?.linked === true;
}

export default async function LinkPage() {
  const snapshot = hosted();
  return (
    <AppShell>
      <main id="content" tabIndex={-1}>
        <div className="wrap body entry">
          <div className="entry-start">
            <h1>Link this browser</h1>
            <LinkBrowser linked={snapshot ? false : await linked()} unavailable={snapshot ? 'This copy is read-only, so nothing is sent from it and no browser is linked here.' : undefined} />
          </div>
        </div>
      </main>
    </AppShell>
  );
}
