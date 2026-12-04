// The names of the agentic tools in the market and where each leaves a trace in a company's own sources,
// as search terms for the Agentic tools lane. The account agent's own skill file
// (agent/skills/cognition-competition/SKILL.md), imported as text. What is put in front of it for this
// specialist is in lib/signal-guides.ts. The research it is condensed from is read with the specialist's
// competitive_reference tool.
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-competition/SKILL.md?raw';
import { discoveryGuide } from '../../../../lib/signal-guides.ts';

export default defineSkill(discoveryGuide('cognition-competition', guide));
