// The mark an agentic tool is shown with: its product's logo, or the first letter of its name.
//
// A logo is asked of the Logo Link service by domain, and a tool is recorded by the name its source gives
// it ("Claude Code", "Cursor Bugbot"). Prefer the researched product domain. For older records,
// use the known product or vendor when it can be identified.
// This is product knowledge, the same for every account. Nothing here is about one account.
import { logoClient, logoLink, normalizeDomain } from './domain.ts';

// The Logo Link service needs a public client id. Without one nothing has a logo, and every mark is a letter.
export function logoUrl(domain: string): string | undefined {
  return logoLink(logoClient(), domain);
}

// A product's domain and the names it goes by, in lower case with spaces for punctuation. `lead` is for a
// name that is also an ordinary word: it counts only as the first word of the tool's name, so "Factory
// Droid" is Factory and "Software factory" is not.
type Entry = [domain: string, names: string, lead?: 'lead'];
const PRODUCTS: Entry[] = [
  ['devin.ai', 'devin|deepwiki'],
  ['windsurf.com', 'windsurf|codeium'],
  ['claude.com', 'claude'],
  ['openai.com', 'codex|chatgpt'],
  ['microsoft.com', 'microsoft copilot|microsoft 365 copilot|m365 copilot|copilot studio'],
  ['github.com', 'copilot|dependabot'],
  ['cursor.com', 'cursor', 'lead'],
  ['cursor.com', 'bugbot'],
  ['grok.com', 'grok'],
  ['factory.com', 'factory', 'lead'],
  ['factory.com', 'droid|droids'],
  ['antigravity.google', 'antigravity'],
  ['jules.google', 'jules', 'lead'],
  ['google.com', 'gemini'],
  ['kiro.dev', 'kiro'],
  ['replit.com', 'replit'],
  ['ampcode.com', 'amp', 'lead'],
  ['ampcode.com', 'ampcode'],
  ['openhands.dev', 'openhands|open hands|opendevin'],
  ['warp.dev', 'warp', 'lead'],
  ['harness.io', 'harness', 'lead'],
  ['augmentcode.com', 'augment', 'lead'],
  ['augmentcode.com', 'augment code'],
  ['ona.com', 'ona', 'lead'],
  ['ona.com', 'gitpod'],
  ['mistral.ai', 'devstral|codestral|mistral vibe'],
  ['poolside.ai', 'poolside'],
  ['capy.ai', 'capy'],
  ['tembo.io', 'tembo'],
  ['jetbrains.com', 'junie'],
  ['zed.dev', 'zed', 'lead'],
  ['cline.bot', 'cline'],
  ['opencode.ai', 'opencode'],
  ['aider.chat', 'aider'],
  ['tabnine.com', 'tabnine'],
  ['sourcegraph.com', 'cody'],
  ['atlassian.com', 'rovo'],
  ['coderabbit.ai', 'coderabbit|code rabbit'],
  ['greptile.com', 'greptile'],
  ['qodo.ai', 'qodo|codiumai'],
  ['graphite.dev', 'graphite', 'lead'],
  ['sourcery.ai', 'sourcery'],
  ['ellipsis.dev', 'ellipsis', 'lead'],
  ['sonarsource.com', 'sonarqube|sonarcloud|sonarsource'],
  ['snyk.io', 'snyk'],
  ['semgrep.dev', 'semgrep'],
  ['linear.app', 'linear', 'lead'],
  ['pagerduty.com', 'pagerduty'],
  ['incident.io', 'incident io'],
  ['resolve.ai', 'resolve ai|resolveai'],
  ['n8n.io', 'n8n'],
  ['zapier.com', 'zapier'],
  ['langchain.com', 'langchain|langgraph|open swe'],
  ['vercel.com', 'v0'],
  ['lovable.dev', 'lovable'],
  ['bolt.new', 'bolt', 'lead'],
  ['openrouter.ai', 'openrouter'],
  ['hone.com', 'hone engines'],
];
// The company behind a tool, for a name that is no product above ("Amazon Q Developer", "GitLab Duo"), and
// for the vendor a tool's record states.
const COMPANIES: Entry[] = [
  ['cognition.com', 'cognition'],
  ['anthropic.com', 'anthropic'],
  ['openai.com', 'openai'],
  ['github.com', 'github'],
  ['microsoft.com', 'microsoft'],
  ['google.com', 'google'],
  ['amazon.com', 'amazon|aws'],
  ['gitlab.com', 'gitlab'],
  ['sourcegraph.com', 'sourcegraph'],
  ['jetbrains.com', 'jetbrains'],
  ['atlassian.com', 'atlassian'],
  ['mistral.ai', 'mistral'],
  ['sentry.io', 'sentry'],
  ['datadoghq.com', 'datadog'],
  ['vercel.com', 'vercel'],
  ['sonarsource.com', 'sonar', 'lead'],
  ['hone.com', 'hone', 'lead'],
];
const listed = (entries: Entry[]) => entries.flatMap(([domain, names, lead]) => names.split('|').map((name) => ({ domain, word: ' ' + name + ' ', lead: Boolean(lead) })));
const products = listed(PRODUCTS),
  companies = listed(COMPANIES);
const fold = (text: string) => ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
// The name that comes first in the text wins, so "Cursor with Claude models" is Cursor.
function match(entries: typeof products, text?: string): string | undefined {
  if (!text) return undefined;
  const folded = fold(text);
  let best: { at: number; domain: string } | undefined;
  for (const { domain, word, lead } of entries) {
    const at = folded.indexOf(word);
    if (at < 0 || (lead && at > 0)) continue;
    if (!best || at < best.at) best = { at, domain };
  }
  return best?.domain;
}
// The domain of the product a tool's name is: the product itself, then the company its name carries, then
// the vendor its record states. Undefined for a name this file does not know.
export function toolDomain(name: string, vendor?: string): string | undefined {
  // The project's own repository names this homepage. Older observations have just the name and vendor.
  if (/^hermes(?: agent)?$/.test(fold(name).trim()) && fold(vendor ?? '').trim() === 'nous research') return 'hermesagent.com';
  return match(products, name) ?? match(companies, name) ?? match(products, vendor) ?? match(companies, vendor);
}

// What a tool is drawn with. The letter is always there: it stands in while no logo is configured, for a
// tool this file does not know, and in the browser when the logo does not load.
export type ToolMark = { logo?: string; letter: string };
export function toolMark(name: string, vendor?: string, productDomain?: string): ToolMark {
  const letter = (name.match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase();
  const domain = productDomain && normalizeDomain(productDomain) === productDomain ? productDomain : toolDomain(name, vendor);
  const logo = domain ? logoUrl(domain) : undefined;
  return logo ? { logo, letter } : { letter };
}
