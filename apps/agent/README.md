# Research desk

A Slack UX playground for the Cognition account-research take-home. Arcwell and Meridian are fictional. A deterministic fixture model drives real Eve tool calls without an API key or model charges.

## Try the experience

Open the accompanying standalone HTML preview. Choose **Replay run** to see a three-stage progress card update. In Arcwell, open the evidence, request an email draft, switch to LinkedIn, or ask for a shorter version. In Meridian, inspect the evidence gap. The preview uses the same Block Kit card builders as the Slack channel and approximates their layout in the browser.

## Run the project

With Node.js 24 or later, run these commands from the extracted project directory.

```zsh
npm ci
npm run typecheck
npm test
npm run build
npm run preview
```

The last command writes `slack-preview.html`. The integration test starts Eve on loopback, signs Slack events with a temporary test secret, and records outgoing Slack calls on another loopback port. It exercises suggested prompts, thread status, progress cards, results for both accounts, an ephemeral draft, and a subsequent same-thread revision.

## Design choices

Eve owns webhook verification, thread sessions, tool activity, and message delivery. The agent uses Eve's native Slack renderer and interaction hooks. Eve 1.6.1 already includes Chat SDK adapter primitives for verification, formatting, and transport. The only Slack method called by name in application code sets suggested prompts at the start of an assistant thread.

The rep sees one progress card and one actionable brief. Clicking into evidence or a draft opens an ephemeral response for that rep. A typed follow-up is a normal thread reply. Meridian demonstrates the experience when the evidence supports further research but cannot support personal outreach.

## Where to continue

| File | Responsibility |
| --- | --- |
| `agent/channels/slack.ts` | Native Slack thread routing, suggested prompts, progress rendering, button responses |
| `agent/tools/research_sample.ts` | Research stages and tool activity labels |
| `lib/cards.mjs` | Sample account packets, draft variants, and shared Block Kit layouts |
| `lib/fixture-model.mjs` | Deterministic sample commands and thread follow-ups |
| `preview/` | Standalone browser rehearsal |
| `test/slack.test.mjs` | Card navigation and signed webhook integration tests |

For a real research backend, replace the fixture tool and model. Keep the evidence, contact, and draft views independently callable. The shorter draft in this playground is a preset revision. Cross-account preference learning is future business logic.

## Testing in a Slack workspace

The channel supports Eve's portable Slack configuration. A live test requires a dedicated Slack app installed in a test workspace, its signing secret and bot token configured on the Eve host, and a reachable HTTPS endpoint. Use `/eve/v1/slack` for both Event Subscriptions and Interactivity. Enable Agents & AI Apps, subscribe to `assistant_thread_started`, `message.im`, and `app_mention`, and include `assistant:write` for suggested prompts and status. Follow Eve's Slack setup for message scopes and app installation. The local integration test verifies payloads and routing. Workspace availability, client rendering, and mobile Slack behavior require a workspace test.

[Eve Slack setup](https://github.com/vercel/eve/blob/main/docs/channels/slack/index.mdx) · [Eve rendering reference](https://github.com/vercel/eve/blob/main/docs/channels/slack/reference.mdx) · [Slack assistant features](https://docs.slack.dev/tools/bolt-js/concepts/adding-agent-features/) · [Chat SDK structured streaming](https://github.com/vercel/chat/blob/main/apps/docs/content/docs/streaming.mdx)
