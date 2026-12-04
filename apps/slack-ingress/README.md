# Slack ingress

The Request URL of the Slack app (Account Research Agent), as a Vercel project of its own. Slack calls it over https for events and for button clicks, and it forwards them to the agent's Slack route on the protected review deployment. No machine of ours has to be running.

It exists because the review deployment is password-protected. Slack cannot pass that protection, and the secret that does must not sit in a URL Slack keeps. This project is public and holds that secret as a setting. It sends it as a header to the agent's route and nowhere else.

```
POST https://<this project's production domain>/api/slack
```

Give Slack that one address for both Event Subscriptions and Interactivity.

## What one request goes through

1. **It is Slack's.** The body is read as the bytes that arrived and checked against `x-slack-signature` with the app's signing secret, and `x-slack-request-timestamp` must be within five minutes. Anything else is answered 401 and nothing in it is read.
2. **It is in scope.** A person's mention or message, or a button click, in a conversation `SLACK_ALLOWED_CHANNELS` names, from the pinned app and workspace when those are set. Anything else is answered 200 and dropped, so Slack does not send it again.
3. **It goes on unchanged.** The same bytes, content type, timestamp and `x-slack-retry-*` headers go to `SLACK_UPSTREAM_URL`. Only the signature is made here, with `SLACK_UPSTREAM_SIGNING_SECRET` over those same bytes. A redirect is not followed.
4. **Slack is answered within 1.5 seconds of the function starting.** Slack allows three seconds from its own send.

| The agent's route | Slack is told | Then |
| --- | --- | --- |
| Answers 2xx in time | 200, with the agent's own answer | |
| Refuses (4xx, or a redirect) | 502 and `x-slack-no-retry: 1` | Not retried by anyone. The log names the settings to check. |
| Fails (5xx, 429, no connection) | 503, after up to three quick attempts | Slack sends an event again up to three times: almost at once, after a minute and after five. A rep sees the click fail and presses again. |
| Has not answered when the answer is due | 200 | The request in flight is seen through after the response. If it then fails it is retried here, up to three attempts in all, since Slack will not resend. A timeout is not retried: the request may have arrived. |

Slack's handshake for a new Request URL (`url_verification`) takes the same path, so Slack shows the URL as verified only when the agent's route took a request signed here. An agent that is slow to wake does not fail it.

The project reads no account, starts no research and holds no state. The agent still decides everything a rep sees, and still holds its own `SLACK_ALLOWED_CHANNELS`.

## Settings

Set these on this project for Production. Names only are ever logged.

| Setting | Value |
| --- | --- |
| `SLACK_SIGNING_SECRET` | The app's signing secret, from the app's Basic Information page in Slack. Used only to verify what arrives. |
| `SLACK_UPSTREAM_URL` | `https://<the pinned deployment>/eve/v1/slack`. Any other scheme or path, a query or a sign-in is refused. |
| `SLACK_UPSTREAM_SIGNING_SECRET` | The secret the agent's deployment verifies with, which is that deployment's own `SLACK_SIGNING_SECRET`. It can stay what the Socket Mode relay signed with, so the agent needs no change. |
| `SLACK_UPSTREAM_BYPASS_SECRET` | The review project's Protection Bypass for Automation secret. Sent as `x-vercel-protection-bypass`. It has its own name here because Vercel sets `VERCEL_AUTOMATION_BYPASS_SECRET` in a project to that project's own secret. |
| `SLACK_ALLOWED_CHANNELS` | Conversation ids to forward from, separated by commas or spaces. No `*` and no channel names. The pilot is `C0B7C6ZP19A`. |
| `SLACK_TEAM_ID`, `SLACK_APP_ID` | Optional pins. Set, anything from another workspace or app is dropped. |

With a setting missing or malformed the project answers 503 to everything, and its log names what is wrong.

## Deploying it

1. Create a Vercel project from this repository with Root Directory `apps/slack-ingress` and the framework preset Other. It has no dependencies and no build step. [vercel.json](vercel.json) serves only `public/` and gives the function 60 seconds.
2. Leave password protection off for this project. Slack must reach its production domain. Vercel's standard protection of preview deployments can stay on.
3. Add the settings above and deploy to production.
4. In the Slack app's manifest, switch Socket Mode off and give both request URLs:

   ```yaml
   settings:
     event_subscriptions:
       request_url: https://<this project's production domain>/api/slack
     interactivity:
       is_enabled: true
       request_url: https://<this project's production domain>/api/slack
     socket_mode_enabled: false
   ```

   The bot events and scopes stay as they are. Slack sends its handshake when the manifest is saved, and the project's log shows `forwarded url_verification → 200`.
5. Stop the Socket Mode relay. With Socket Mode off it has nothing to receive.

## Reading the log

One line for each request, with the kind of thing, the conversation id and the message ts. It never holds a message, a secret or the agent's address.

| Line | Meaning |
| --- | --- |
| `forwarded app_mention C… <ts> → 200` | Delivered. `(attempt 2)` when it took more than one. |
| `dropped: another conversation` | Verified as Slack's and out of scope. Check `SLACK_ALLOWED_CHANNELS` if this was meant to be answered. |
| `Refused a request with a signature that does not verify.` | Not signed with `SLACK_SIGNING_SECRET`. From Slack, that means the setting is not the app's signing secret. |
| `NOT DELIVERED … HTTP 401` | The agent's route refused it. 401 or 403 is `SLACK_UPSTREAM_SIGNING_SECRET` or `SLACK_UPSTREAM_BYPASS_SECRET`, a redirect is the bypass, and 404 is `SLACK_UPSTREAM_URL`. |
| `NOT DELIVERED … Slack had already been answered` | Lost. A mention can be replayed with the relay's `--replay` in [apps/agent](../agent/README.md#the-socket-mode-relay). A click is pressed again. |

## Tests

```zsh
cd apps/slack-ingress
npm test
```

`test/ingress.test.mjs` signs requests as Slack does and runs them through the handler: the signature and timestamp, the body arriving byte for byte, the scope, the handshake, each answer in the table above, and that no secret reaches a log line or a response. One test goes through `api/slack.js` to a server on loopback with real timers, and takes about two seconds. Nothing reaches Slack, Vercel or the agent.
