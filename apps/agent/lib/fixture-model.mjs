import { detail, sampleView } from './cards.mjs';

// Deterministic AI SDK model for UX rehearsals. Never calls a model provider.
export const fixtureModel = {
  specificationVersion: /** @type {const} */ ('v3'), provider: 'local-fixture', modelId: 'account-ux',
  supportedUrls: {},
  async doStream({ prompt, tools = [] }) {
    const turns = prompt.filter(m => m.role === 'user').map(m => {
      const body = typeof m.content === 'string' ? m.content :
        (m.content ?? []).filter(p => p.type === 'text').map(p => p.text).join(' ');
      return body.match(/<content>([\s\S]*?)<\/content>/i)?.[1] ?? body;
    });
    const query = turns.at(-1) ?? '';
    const namedAccount = text => text.toLowerCase().match(/\b(arcwell|meridian)\b/)?.[1];
    const requested = namedAccount(query);
    const account = requested ?? turns.map(namedAccount).filter(Boolean).at(-1);
    const view = sampleView(query);
    const tool = requested && !view && tools.find(t => t.name?.split('__').at(-1) === 'research_sample');
    let reply = 'Try “research Arcwell” for a full sample or “research Meridian” for an account with limited evidence.';
    if (account && view) {
      const result = detail(account,view);
      reply = result ? result.blocks.filter(b => b.type === 'header' || b.type === 'section')
        .map(b => b.text.text.replaceAll('*','')).join('\n\n') : 'The sample packet does not support that action. Open the evidence to see what is missing.';
    }
    const events = tool
      ? [{ type: 'tool-call', toolCallId: crypto.randomUUID(), toolName: tool.name, input: JSON.stringify({ account }) }]
      : [{ type: 'text-start', id: 'reply' }, { type: 'text-delta', id: 'reply', delta: reply }, { type: 'text-end', id: 'reply' }];
    const usage = { inputTokens: { total: 0 }, outputTokens: { total: 0 } };
    return { stream: new ReadableStream({ start(controller) {
      for (const event of events) controller.enqueue(event);
      controller.enqueue({ type: 'finish', finishReason: { unified: account && tool ? 'tool-calls' : 'stop' }, usage });
      controller.close();
    } }) };
  },
  async doGenerate() { throw new Error('The interaction fixture supports streaming turns.'); }
};
