// Builds the model instance for agent.ts files from the choice in lib/model.ts.
import { anthropic } from 'eve/models/anthropic';
import { chatgpt, openai } from 'eve/models/openai';
import { modelChoice, modelSettings, scriptedModel } from './model.ts';
import { portableHistory } from './portable-history.ts';

// With no model credential the agent runs the scripted pass, so the page still fills with provider data.
// The account agent and the buying-group specialist both spread this, so they run the same model with
// the same reasoning effort and service tier.
//
// The model asked of OpenAI on a key sends each request whole and stores nothing there, so a session
// that began through Gateway carries on (lib/portable-history.ts). Gateway's own route is as it was.
export function agentModel() {
  const choice = modelChoice();
  // Eve budgets the full tool catalog before the local scripted adapter can select its fixed pass.
  if (choice.mode === 'scripted') return { model: scriptedModel as any, modelContextWindowTokens: 131_072 };
  const settings = modelSettings(choice);
  if (choice.provider === 'gateway') return { model: choice.id!, ...settings };
  const build = { anthropic, openai, chatgpt }[choice.provider!];
  const model = build(choice.id);
  return { model: (choice.provider === 'openai' ? portableHistory(model) : model) as any, modelContextWindowTokens: 200_000, ...settings };
}
