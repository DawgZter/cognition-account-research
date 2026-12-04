// Builds the model instance for agent.ts files from the choice in lib/model.ts.
import { anthropic } from 'eve/models/anthropic';
import { chatgpt, openai } from 'eve/models/openai';
import { modelChoice, modelSettings, scriptedModel } from './model.ts';

// With no model credential the agent runs the scripted pass, so the page still fills with provider data.
// The account agent and the buying-group specialist both spread this, so they run the same model with
// the same reasoning effort and service tier.
export function agentModel() {
  const choice = modelChoice();
  if (choice.mode === 'scripted') return { model: scriptedModel as any, modelContextWindowTokens: 32768 };
  const settings = modelSettings(choice);
  if (choice.provider === 'gateway') return { model: choice.id!, ...settings };
  const build = { anthropic, openai, chatgpt }[choice.provider!];
  return { model: build(choice.id) as any, modelContextWindowTokens: 200_000, ...settings };
}
