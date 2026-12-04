// POST /api/slack: the Request URL the Slack app is given, for Event Subscriptions and for Interactivity.
// Every rule is in lib/ingress.js. Any other method is answered 405 by Vercel.
import { handle } from '../lib/ingress.js';

export function POST(request) {
  return handle(request);
}
