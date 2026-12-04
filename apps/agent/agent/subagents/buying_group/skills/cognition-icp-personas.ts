// The specialist's ICP and persona guide. It is the account agent's own skill file, imported as text: a
// subagent cannot load its parent's skills, and a second copy of the persona details would drift. Edit
// the guide in agent/skills/cognition-icp-personas/SKILL.md and both agents read the change. What is put
// in front of it for the specialist is in lib/persona-guide.ts.
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-icp-personas/SKILL.md?raw';
import { specialistPersonaGuide } from '../../../../lib/persona-guide.ts';

export default defineSkill(specialistPersonaGuide(guide));
