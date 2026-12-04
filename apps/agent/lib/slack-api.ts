// Slack's Web API for the work that happens outside a Slack request: the follower that keeps an account's
// card current (lib/slack-follow.ts). Inside a request the channel uses the client Eve hands it.
//
// It posts with the app's bot token, the same SLACK_BOT_TOKEN the channel reads, and names no workspace:
// the app is installed in one. An app installed through Vercel Connect, or in several workspaces, would
// resolve its token here the way its channel does.
import type { SlackCall, SlackResult } from './slack-account.ts';

// The loopback test points both the channel and this at its stand-in for Slack. Never on a deployment.
export const mockPort = (env: NodeJS.ProcessEnv = process.env) => (env.LAB_MOCK_PORT && !env.VERCEL ? Number(env.LAB_MOCK_PORT) : null);
export const slackApiBase = (env: NodeJS.ProcessEnv = process.env) => (mockPort(env) ? `http://127.0.0.1:${mockPort(env)}/api/` : 'https://slack.com/api/');

export function botCall(env: NodeJS.ProcessEnv = process.env, http: typeof fetch = fetch): SlackCall {
  return async (operation, body) => {
    const token = env.SLACK_BOT_TOKEN;
    if (!token) return { ok: false, error: 'not_authed' };
    const response = await http(slackApiBase(env) + operation, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    // Slack answers a burst with 429 and no JSON body. The caller looks again in a few seconds.
    if (response.status === 429) return { ok: false, error: 'ratelimited' };
    const result = (await response.json().catch(() => null)) as SlackResult | null;
    return result && typeof result.ok === 'boolean' ? result : { ok: false, error: 'http_' + response.status };
  };
}
