// Cognition's product guide, for drafting. The account agent's own skill file, imported as text (see
// cognition-messaging.ts beside this file).
import { defineSkill } from 'eve/skills';
import guide from '../../../skills/cognition-products/SKILL.md?raw';
import { outreachGuide } from '../../../../lib/outreach-tools.ts';

export default defineSkill(outreachGuide('cognition-products', guide));
