// Chooses the model that drives research, and says honestly which kind is in use.
// "agent" is a reasoning model deciding each lookup. "scripted" is a fixed sequence and makes no model call.
import { fixtureModel } from './fixture-model.mjs';

export type ModelChoice = { mode: 'agent' | 'scripted'; label: string; provider?: 'anthropic' | 'openai' | 'chatgpt' | 'gateway'; id?: string };

const DEFAULTS = { anthropic: 'claude-opus-5-5', gateway: 'anthropic/claude-opus-5.5' };

// RESEARCH_MODEL takes "scripted", "anthropic[:id]", "openai[:id]", "chatgpt[:id]" or a Gateway id such as
// "anthropic/claude-opus-5.5". Without it the first available credential decides, and none means scripted.
export function modelChoice(env: NodeJS.ProcessEnv = process.env): ModelChoice {
  const wanted = env.RESEARCH_MODEL?.trim();
  if (wanted) {
    if (wanted === 'scripted') return { mode: 'scripted', label: 'Scripted pass (no model)' };
    const [provider, ...rest] = wanted.split(':');
    const id = rest.join(':') || undefined;
    if (provider === 'anthropic') return { mode: 'agent', provider, id: id ?? DEFAULTS.anthropic, label: 'anthropic/' + (id ?? DEFAULTS.anthropic) };
    if (provider === 'openai' || provider === 'chatgpt') return { mode: 'agent', provider, id, label: provider + '/' + (id ?? 'default') };
    const gateway = provider === 'gateway' && id ? id : wanted;
    return { mode: 'agent', provider: 'gateway', id: gateway, label: gateway + ' via AI Gateway' };
  }
  if (env.ANTHROPIC_API_KEY) return { mode: 'agent', provider: 'anthropic', id: DEFAULTS.anthropic, label: 'anthropic/' + DEFAULTS.anthropic };
  if (env.OPENAI_API_KEY) return { mode: 'agent', provider: 'openai', label: 'openai/default' };
  // A Vercel deployment reaches AI Gateway with the project's own identity, so it needs no key at all.
  if (env.AI_GATEWAY_API_KEY || env.VERCEL_OIDC_TOKEN || env.VERCEL) return { mode: 'agent', provider: 'gateway', id: DEFAULTS.gateway, label: DEFAULTS.gateway + ' via AI Gateway' };
  return { mode: 'scripted', label: 'Scripted pass (no model)' };
}

const lastUserText = (prompt: any[]) => {
  const message = prompt.filter((m) => m.role === 'user').at(-1);
  const body = typeof message?.content === 'string' ? message.content : (message?.content ?? []).filter((p: any) => p.type === 'text').map((p: any) => p.text).join(' ');
  return (body.match(/<content>([\s\S]*?)<\/content>/i)?.[1] ?? body) as string;
};
export const requestedDomain = (text: string) => text.match(/\bdomain\s+([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?=[\s.,]|$)/i)?.[1].replace(/\.$/, '').toLowerCase();

// Stands in for a model when none is configured. A research request becomes one call to the fixed pass.
// Everything else falls through to the sample conversation the Slack starter uses.
export const scriptedModel = {
  ...fixtureModel,
  modelId: 'scripted-pass',
  async doStream(options: { prompt: any[]; tools?: any[] }) {
    const domain = requestedDomain(lastUserText(options.prompt));
    const tool = domain && (options.tools ?? []).find((t) => t.name?.split('__').at(-1) === 'scripted_account_pass');
    if (!tool) return fixtureModel.doStream(options as any);
    const usage = { inputTokens: { total: 0 }, outputTokens: { total: 0 } };
    return {
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'tool-call', toolCallId: crypto.randomUUID(), toolName: tool.name, input: JSON.stringify({ domain }) });
          controller.enqueue({ type: 'finish', finishReason: { unified: 'tool-calls' }, usage });
          controller.close();
        },
      }),
    };
  },
};
