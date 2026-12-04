// Cognition's use cases and customer proof, for drafting. The account agent's own skill file, imported as
// text (see cognition-messaging.ts beside this file).
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-proof/SKILL.md?raw';
import { outreachGuide } from '../../../../lib/outreach-tools.ts';

export default defineSkill(outreachGuide('cognition-proof', guide));
