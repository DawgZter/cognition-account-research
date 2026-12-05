import { defineTool } from 'eve/tools';
import { signalTools } from '../../lib/signal-tools.ts';
import { recommendOutreach } from '../../lib/signals.ts';

// The account agent's own synthesis, once both specialists have replied: who to write to and what about.
// It records a short note for the rep and nothing else. No draft is written and no other agent is asked.
//
// Which run or re-evaluation the turn was started for is read from the session's channel, where the
// research channel keeps the id its message carried (`metadata` in agent/channels/research.ts). The model
// is never asked for it and cannot give it: it is no part of the input. The save checks it against the
// record (recommendOutreach in lib/signals.ts). A session on another channel carries none.
const turnFor = (ctx: { channel?: { metadata?: Readonly<Record<string, unknown>> } }) => {
  const id = ctx.channel?.metadata?.runId;
  return typeof id === 'string' && id ? id : undefined;
};
export default defineTool({
  description: signalTools.recommend_outreach.description,
  inputSchema: signalTools.recommend_outreach.inputSchema,
  label: { start: () => 'Recording the recommended outreach', complete: () => 'Outreach recommended' },
  execute: ({ domain, ...outreach }, ctx) => recommendOutreach(domain, outreach, undefined, { turnFor: turnFor(ctx) }),
});
