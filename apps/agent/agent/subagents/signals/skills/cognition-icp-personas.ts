// Cognition's ICP guide, for its fit signals as topics to search for. The same file the account agent and
// the buying-group specialist read (agent/skills/cognition-icp-personas/SKILL.md), imported as text. What
// is put in front of it for this specialist is in lib/signal-guides.ts.
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-icp-personas/SKILL.md?raw';
import { discoveryGuide } from '../../../../lib/signal-guides.ts';

export default defineSkill(discoveryGuide('cognition-icp-personas', guide));
