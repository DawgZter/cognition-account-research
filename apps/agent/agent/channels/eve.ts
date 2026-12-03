// Who may open or continue a session over eve's own HTTP routes. A session can call the research tools,
// which spend provider credits, so no browser is let in: only this Vercel project's own server code, and
// the machine itself on a local dev server. Nothing in the web app talks to these routes. Research is
// started through agent/channels/research.ts, which applies the same rule.
import { localDev, vercelOidc } from 'eve/channels/auth';
import { eveChannel } from 'eve/channels/eve';

export default eveChannel({ auth: [vercelOidc(), localDev()] });
