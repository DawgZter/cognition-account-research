// Cognition's messaging guide, for drafting. It is the account agent's own skill file, imported as text:
// a subagent cannot load its parent's skills, and a second copy would drift. Edit
// agent/skills/cognition-messaging/SKILL.md and both agents read the change. What is put in front of it
// is in lib/outreach-tools.ts.
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-messaging/SKILL.md?raw';
import { outreachGuide } from '../../../../lib/outreach-tools.ts';

export default defineSkill(outreachGuide('cognition-messaging', guide));
