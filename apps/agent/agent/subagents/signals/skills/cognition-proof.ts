// Cognition's use cases and customer stories, as ideas for what to search for. It is the account agent's
// own skill file, imported as text: a subagent cannot load its parent's skills, and a second copy would
// drift. Edit agent/skills/cognition-proof/SKILL.md and both agents read the change. What is put in front
// of it for this specialist is in lib/signal-guides.ts.
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-proof/SKILL.md?raw';
import { discoveryGuide } from '../../../../lib/signal-guides.ts';

export default defineSkill(discoveryGuide('cognition-proof', guide));
