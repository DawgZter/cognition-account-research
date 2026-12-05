import { defineTool } from 'eve/tools';
import { outreachOptionsTool } from '../../lib/signal-tools.ts';
import { recommendOutreachOptions } from '../../lib/signals.ts';

// The other recommendations the account agent keeps beside the first one, after `recommend_outreach` has
// recorded that. Up to four, each for somebody else and resting on a published finding, or none. It
// records notes for the rep and nothing else. No draft is written and no other agent is asked.
//
// Which run or re-evaluation the turn was started for is read from the session's channel, exactly as
// `recommend_outreach` reads it (`metadata` in agent/channels/research.ts), and never from the model: it is
// no part of the input. The save checks it against the record (recommendOutreachOptions in
// lib/signals.ts), so the others are recorded only by the turn that could record the first. A session on
// another channel carries none.
const turnFor = (ctx: { channel?: { metadata?: Readonly<Record<string, unknown>> } }) => {
  const id = ctx.channel?.metadata?.runId;
  return typeof id === 'string' && id ? id : undefined;
};
export default defineTool({
  description: outreachOptionsTool.description,
  inputSchema: outreachOptionsTool.inputSchema,
  label: { start: () => 'Recording the other recommendations', complete: () => 'Other recommendations recorded' },
  execute: ({ domain, options }, ctx) => recommendOutreachOptions(domain, { options }, undefined, { turnFor: turnFor(ctx) }),
});
