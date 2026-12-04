// Chooses the model that drives research, and says honestly which kind is in use.
// "agent" is a reasoning model deciding each lookup. "scripted" is a fixed sequence and makes no model call.
import { fixtureModel } from './fixture-model.mjs';

type Provider = 'anthropic' | 'openai' | 'chatgpt' | 'gateway';
export type ModelChoice = {
  mode: 'agent' | 'scripted';
  label: string;
  provider?: Provider;
  id?: string;
  // Present only on the research model below. Both are sent with every model call, and the label names both.
  reasoning?: 'medium';
  serviceTier?: 'ultrafast';
};

// The research model: GPT-6.2 Sol at medium reasoning on OpenAI's Ultrafast tier. The tier is OpenAI's
// service_tier "ultrafast". It is a tier of its own, apart from priority (which the SDK also accepts as
// "fast") and apart from the "-fast" models in the Gateway catalog. It is asked for by that exact name and
// nothing here swaps it for another: a provider that will not serve it has to say so.
export const RESEARCH = { id: 'gpt-6.2-sol', gateway: 'openai/gpt-6.2-sol', reasoning: 'medium', serviceTier: 'ultrafast' } as const;
const DEFAULTS = { anthropic: 'claude-opus-5-5', gateway: RESEARCH.gateway };
const SCRIPTED: ModelChoice = { mode: 'scripted', label: 'Scripted pass (no model)' };

// The research settings go with GPT-6.2 Sol on OpenAI, whether it is reached through AI Gateway or with
// an OpenAI key. Any other model named in RESEARCH_MODEL runs as named, on its provider's own defaults.
function agent(provider: Provider, id?: string): ModelChoice {
  const name = provider === 'gateway' ? id + ' via AI Gateway' : provider + '/' + (id ?? 'default');
  const research = (provider === 'gateway' && id === RESEARCH.gateway) || (provider === 'openai' && id?.replace(/^openai\//, '') === RESEARCH.id);
  return {
    mode: 'agent',
    provider,
    ...(id ? { id } : {}),
    label: research ? `${name}, ${RESEARCH.reasoning} reasoning, ${RESEARCH.serviceTier} tier` : name,
    ...(research ? { reasoning: RESEARCH.reasoning, serviceTier: RESEARCH.serviceTier } : {}),
  };
}

// RESEARCH_MODEL takes "scripted", "anthropic[:id]", "openai[:id]", "chatgpt[:id]" or a Gateway id such as
// "openai/gpt-6.2-sol". Without it the first available credential decides, and none means scripted.
export function modelChoice(env: NodeJS.ProcessEnv = process.env): ModelChoice {
  const wanted = env.RESEARCH_MODEL?.trim();
  if (wanted) {
    if (wanted === 'scripted') return { ...SCRIPTED };
    const [provider, ...rest] = wanted.split(':');
    const id = rest.join(':') || undefined;
    if (provider === 'anthropic') return agent(provider, id ?? DEFAULTS.anthropic);
    if (provider === 'openai' || provider === 'chatgpt') return agent(provider, id);
    return agent('gateway', provider === 'gateway' && id ? id : wanted);
  }
  if (env.ANTHROPIC_API_KEY) return agent('anthropic', DEFAULTS.anthropic);
  if (env.OPENAI_API_KEY) return agent('openai');
  // A Vercel deployment reaches AI Gateway with the project's own identity, so it needs no key at all.
  if (env.AI_GATEWAY_API_KEY || env.VERCEL_OIDC_TOKEN || env.VERCEL) return agent('gateway', DEFAULTS.gateway);
  return { ...SCRIPTED };
}

// What an agent.ts sets beside its model so each call carries the choice's settings. Reasoning is Eve's
// own field. The tier goes as OpenAI's provider option: Eve and the Gateway client send provider options
// on untouched, and the OpenAI adapter sends this one as service_tier. Gateway's unified
// `gateway.serviceTier` stays unset: it knows only "flex" and "priority", and when present it replaces
// the tier asked of the provider.
export function modelSettings(choice: ModelChoice): { reasoning?: 'medium'; modelOptions?: { providerOptions: { openai: { serviceTier: 'ultrafast' } } } } {
  return {
    ...(choice.reasoning ? { reasoning: choice.reasoning } : {}),
    ...(choice.serviceTier ? { modelOptions: { providerOptions: { openai: { serviceTier: choice.serviceTier } } } } : {}),
  };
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
