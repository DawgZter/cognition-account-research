import { defineAgent } from 'eve';
import { fixtureModel } from '../lib/fixture-model.mjs';

export default defineAgent({ model: fixtureModel, modelContextWindowTokens: 32768 });
