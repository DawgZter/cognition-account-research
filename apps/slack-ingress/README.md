# Slack ingress

The Request URL of the Slack app (Account Research Agent), as a Vercel project of its own. Slack calls it over https for events and for button clicks, and it forwards them to the agent's Slack route on the review project's production domain. No machine of ours has to be running.

It exists because the review project is password-protected. Slack cannot pass that protection, and the secret that does must not sit in a URL Slack keeps. This project is public and holds that secret as a setting. It sends it as a header to the agent's route and nowhere else.

```
POST https://<this project's production domain>/api/slack
```

Give Slack that one address for both Event Subscriptions and Interactivity. It stays the same through every release of the agent.

## The target is production

`SLACK_UPSTREAM_URL` is set once, to the agent's Slack route on the review project's production domain:

```
https://cognition-gtm-review.vercel.app/eve/v1/slack
```

Vercel points that domain at whichever deployment is the current production release, so the Slack handler ships with the account pages and the research agent as one release. A release needs no change to this project and no redeploy of it. The next mention or click after a release reaches the new one.

It is never the address of one deployment (`<project>-<hash>-<team>.vercel.app`) or of a branch. Such an address keeps serving the build it names, so Slack would stay on that build, with its code and its settings, after the next release shipped.

What follows from that, for every release of the review project:

| | |
| --- | --- |
| The handler is in every production release | The route is `agent/channels/slack.ts` in the agent's own build. A production deployment made from a commit without it, such as a rollback to a release from before the Slack channel, answers 404. The log here says `NOT DELIVERED … HTTP 404`, and Slack is told not to send it again. |
| The agent reads Production settings | `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` and `SLACK_ALLOWED_CHANNELS` are set on the review project for the Production environment. Production needs its own values even when Preview is configured. A changed setting is read by the next production deployment and not by the current one. |
| Work in flight stays where it started | A research run, and the follower that keeps its card current, carry on in the deployment that started them. They read and write the same account store, so the card and the page keep filling. The first run after a release starts in a session of the new release. Keep the previous production deployment until its runs have closed. A deleted deployment cannot finish them, and the follower that would say so on the card goes with it. The account page then shows such a run as stopped responding, and so does a card opened for the account afterwards, with the button that replaces the run. |
| One bypass secret for every release | The review project's Protection Bypass for Automation secret is the project's, not a deployment's. `SLACK_UPSTREAM_BYPASS_SECRET` changes only when that secret is regenerated. Then set the new value here and redeploy this project. |

## What one request goes through

1. **It is Slack's.** The body is read as the bytes that arrived and checked against `x-slack-signature` with the app's signing secret, and `x-slack-request-timestamp` must be within five minutes. Anything else is answered 401 and nothing in it is read.
2. **It is in scope.** A person's mention or message, a button click, or a submission of the app's own email editor, in a conversation `SLACK_ALLOWED_CHANNELS` names, from the pinned app and workspace when those are set. Anything else is answered 200 and dropped, so Slack does not send it again.
3. **It goes on unchanged.** The same bytes, content type, timestamp and `x-slack-retry-*` headers go to `SLACK_UPSTREAM_URL`. Only the signature is made here, with `SLACK_UPSTREAM_SIGNING_SECRET` over those same bytes. A redirect is not followed.
4. **Slack is answered within 1.5 seconds of the function starting**, or within 2.4 for a submission of the editor. Slack allows three seconds from its own send.

### The email editor

A rep can edit an email in a Slack modal the agent opens (`apps/agent/lib/slack-outreach.ts`). What they submit arrives here as a `view_submission`, and two things about it differ from a click.

A modal's payload names no conversation. The one the editor was opened from is read from `view.private_metadata`, which the agent wrote when it opened the view. Slack returns it inside what it signed, and a person cannot change it. Only the agent's two editor views are forwarded (`outreach_editor` and `outreach_editor_save`). A submission of any other modal is dropped. The agent does not rely on that field: it reads the conversation, the rep and the draft from its own record of the review.

Slack acts on the answer. The agent's answer is what keeps the editor open with the reason under a field, or turns it into “Checking your changes”, so it is passed back byte for byte with its content type, and waited for longer than a click's. If the agent has still not answered at 2.4 seconds, Slack gets 200 with no body, which closes the editor. The submission is seen through after that, and the agent then says the outcome in the rep's review in the thread, where what they typed is kept. An agent that is down is answered as a failure, which leaves the editor open on what was typed.

Opening the editor is a button click like any other, so it needs nothing here. Slack accepts the click's trigger for about three seconds, and that budget is spent on the trip through this project and on the agent.

| The agent's route | Slack is told | Then |
| --- | --- | --- |
| Answers 2xx in time | 200, with the agent's own answer | |
| Refuses (4xx, or a redirect) | 502 and `x-slack-no-retry: 1` | Not retried by anyone. The log names the settings to check. |
| Fails (5xx, 429, no connection) | 503, after up to three quick attempts | Slack sends an event again up to three times: almost at once, after a minute and after five. A rep sees the click fail and presses again. |
| Has not answered when the answer is due | 200 | The request in flight is seen through after the response. If it then fails it is retried here, up to three attempts in all, since Slack will not resend. A timeout is not retried: the request may have arrived. |

Slack's handshake for a new Request URL (`url_verification`) takes the same path, so Slack shows the URL as verified only when the agent's route took a request signed here. An agent that is slow to wake does not fail it.

The project reads no account, starts no research and holds no state. The agent still decides everything a rep sees, and still holds its own `SLACK_ALLOWED_CHANNELS`. A 200 from the agent says the request was taken, not that the app answered: outside the conversations its own setting names, the agent takes the request and does nothing.

## Settings

Set these on this project for Production. Names only are ever logged. A changed setting is read by this project's next production deployment, so redeploy after changing one.

| Setting | Value |
| --- | --- |
| `SLACK_SIGNING_SECRET` | The app's signing secret, from the app's Basic Information page in Slack. Used only to verify what arrives. |
| `SLACK_UPSTREAM_URL` | `https://cognition-gtm-review.vercel.app/eve/v1/slack`: the agent's Slack route on the review project's production domain, and never one deployment's address. Any other scheme or path, a query or a sign-in is refused. |
| `SLACK_UPSTREAM_SIGNING_SECRET` | The secret the agent verifies with, which is the review project's own Production `SLACK_SIGNING_SECRET`. The two must be the same value. |
| `SLACK_UPSTREAM_BYPASS_SECRET` | The review project's Protection Bypass for Automation secret. Sent as `x-vercel-protection-bypass`. It has its own name here because Vercel sets `VERCEL_AUTOMATION_BYPASS_SECRET` in a project to that project's own secret. |
| `SLACK_CHANNEL_MODE` | Set to `CHANNELS` on both hosted services to listen in public and private channels the app has joined. Existing explicit conversation IDs still apply. |
| `SLACK_ALLOWED_CHANNELS` | Conversation ids to forward from, separated by commas or spaces. The word `CHANNELS` in the list forwards from every channel (`C…` or `G…`), which is the channels the app has been added to. It covers no direct message: a `D…` conversation is forwarded only when its own id is listed, as in `CHANNELS D0…`. No `*` and no channel names. The agent's own setting must take the channel too. |
| `SLACK_TEAM_ID`, `SLACK_APP_ID` | Optional pins. Set, anything from another workspace or app is dropped. |

With a setting missing or malformed the project answers 503 to everything, and its log names what is wrong.

The review project holds the other half, for Production, and the agent's [README](../agent/README.md#settings) lists them: `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` and `SLACK_ALLOWED_CHANNELS`, beside what research already needs there.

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

## Moving the target to production

For a project that still forwards to one pinned deployment. The order keeps Slack answered throughout: until the last step, requests go where they went before.

1. On the review project, for the Production environment, set `SLACK_SIGNING_SECRET`, `SLACK_BOT_TOKEN` and `SLACK_ALLOWED_CHANNELS`. Leave `ACCOUNT_PAGE_ORIGIN` unset there, so every card links to the production pages.
2. Deploy the review project to production from a commit that holds the Slack channel. The settings are read by that deployment and not by the one before it.
3. Check the route on the production domain before any Slack traffic depends on it. The relay's check opens no socket and posts Slack's own handshake, signed as this project signs. Set `channel_id` to your allowed Slack conversation ID. Run the check in a shell that already holds the review project's two secrets as `SLACK_SIGNING_SECRET` and `VERCEL_AUTOMATION_BYPASS_SECRET`:

   ```zsh
   cd apps/agent
   SLACK_RELAY_TARGET=https://cognition-gtm-review.vercel.app/eve/v1/slack \
   SLACK_ALLOWED_CHANNELS="$channel_id" \
   npm run slack:socket -- --check
   ```

   `Ready.` means the address is right, the protection lets the request in and the signing secret is the release's. It does not show that the agent answers in the channel: that is `SLACK_ALLOWED_CHANNELS` and `SLACK_BOT_TOKEN` on the review project, and the first mention shows it.
4. On this project, set `SLACK_UPSTREAM_URL` to `https://cognition-gtm-review.vercel.app/eve/v1/slack`, and `SLACK_UPSTREAM_SIGNING_SECRET` to the value from step 1 if it differs from the pinned deployment's. Redeploy this project to production.
5. Mention the app with a domain nobody has researched, in the pilot channel. The log here shows `forwarded app_mention … → 200`, the card appears in the thread, and Research on it starts the run the account page shows at `/accounts/<domain>`.

A card posted while the pinned deployment was the target still works when that deployment shared production's account store: its thread record is there. One whose record was kept under another `ACCOUNT_STORE_PREFIX` is taken up from the first click on it, and until then a question in its thread is read as a new mention, which opens nothing unless it names a domain. Mention the app with the domain in the channel to give such an account a new card.

## Reading the log

One line for each request, with the kind of thing, the conversation id and the message ts. It never holds a message, a secret or the agent's address.

| Line | Meaning |
| --- | --- |
| `forwarded app_mention C… <ts> → 200` | Delivered. `(attempt 2)` when it took more than one. |
| `forwarded message C… <ts> → 200` | A message that mentions nobody, delivered. The agent decides who it is for and stays silent unless it is clearly meant for the agent, so silence after this line is usually the right outcome. The turn, and how it ended, is in the agent's own log on the review project. |
| No line at all for a message that mentions nobody | Slack did not send it. Such a message is delivered only to an app subscribed to the channel's messages: the bot event `message.channels` with `channels:history`, or `message.groups` with `groups:history` for a private channel, and the app reinstalled after a scope was added. |
| `forwarded … → 200`, and nothing happens in Slack | The agent took it and did not answer. Its own log, on the review project, says why. `A Slack message in C… was ignored: SLACK_ALLOWED_CHANNELS does not name that conversation` is that setting missing from the review project's Production environment. `Slack did not take the account card` is `SLACK_BOT_TOKEN` there, or the app not being a member of the channel. |
| `forwarded view outreach_editor C… → 200` | A submission of the email editor, delivered, with the agent's answer passed back to Slack. `outreach_editor_save` is the editor's Save to Gmail drafts. The conversation is the one the editor was opened from. |
| `dropped: not the app’s editor` | A submission of some other modal. Only the agent's two editor views are forwarded. If the editor itself is dropped with this line, the agent's view ids and `EDITOR_VIEWS` in `lib/ingress.js` have drifted apart. |
| `dropped: another conversation` | Verified as Slack's and out of scope. Check `SLACK_ALLOWED_CHANNELS` if this was meant to be answered. |
| `Refused a request with a signature that does not verify.` | Not signed with `SLACK_SIGNING_SECRET`. From Slack, that means the setting is not the app's signing secret. |
| `NOT DELIVERED … HTTP 401` | The agent's route refused it. 401 or 403 is `SLACK_UPSTREAM_SIGNING_SECRET` or `SLACK_UPSTREAM_BYPASS_SECRET`, and a redirect is the bypass. On a new release, 401 is most often `SLACK_SIGNING_SECRET` missing from the review project's Production environment, or different from the value here. |
| `NOT DELIVERED … HTTP 404` | `SLACK_UPSTREAM_URL` is wrong, or the current production release was built without the Slack channel. |
| `NOT DELIVERED … Slack had already been answered` | Lost. A mention can be replayed with the relay's `--replay` in [apps/agent](../agent/README.md#the-socket-mode-relay). A click is pressed again. |

## Tests

```zsh
cd apps/slack-ingress
npm test
```

`test/ingress.test.mjs` signs requests as Slack does and runs them through the handler: the signature and timestamp, the body arriving byte for byte, the scope, the handshake, a submission of the email editor and the agent's answer to it, each answer in the table above, and that no secret reaches a log line or a response. One test goes through `api/slack.js` to a server on loopback with real timers, and takes about two seconds. Nothing reaches Slack, Vercel or the agent.
