// What a rep sees in Slack for one account: one message, drawn from the saved account record and from
// nothing else. The same function draws it when the rep first names the account, while a run fills the
// record, and after the run closes, so the message is always the record as it stands and every later
// state replaces the earlier one in place.
//
// The message is what a rep acts on and no more: the strongest finding, who to start with and why, and
// the way to the account page, which holds everything else. It carries no grey context lines. The
// company's facts, the rest of the buying group, the tools, the counts and the run's times stay on the
// page. A run that failed, stopped or found nothing says so in the body, in ordinary text.
//
// Nothing here is written for the occasion. A finding's title and summary, a person's name and title, the
// recommendation and its reason are the record's own words, as the account page shows them. A part the
// record does not hold is left out. Contact details are never drawn: they stay on the account page.
//
// The record is read as a rep may read it, by the rule the account page reads it by (standingSignals and
// standingOutreach in lib/signals.ts). A finding that cites a post on X as somebody's own words, on a
// handle only a provider's profile ties to them, is withheld: the card does not show it, lead with it or
// count it. A recommendation that rests on such a finding is withheld whole, so the card shows none of it,
// and not who it named either, as the page shows none. What stands on confirmed evidence is shown as ever,
// and what was withheld is shown again, as it was saved, once the handle is confirmed.
import { createHash } from 'node:crypto';
import { contactOrder } from './roles.ts';
import { leadFinding, namedLead, standingOutreach, standingSignals } from './signals.ts';
import type { Account, Finding, Person, Run, SignalSource } from './store.ts';

// The permanent page for an account. Every message for the account links to it.
export const accountOrigin = (env: NodeJS.ProcessEnv = process.env) => (env.ACCOUNT_PAGE_ORIGIN?.trim() || 'https://cognition-gtm-review.vercel.app').replace(/\/+$/, '');
export const accountUrl = (domain: string, env: NodeJS.ProcessEnv = process.env) => `${accountOrigin(env)}/accounts/${domain}`;

// The controls the message carries. Their clicks arrive at the Slack channel's `onInteraction`.
// `draft` starts the same research as `research` and asks for outreach drafts with it.
export const ACTION = { research: 'account_research', draft: 'account_research_draft', dismiss: 'account_dismiss', open: 'account_open' } as const;

export type Block = { type: string; [key: string]: unknown };
export type SlackMessage = { text: string; blocks: Block[] };
export type ReportOptions = {
  // Draws progress as lines of ordinary text, for a workspace whose Slack refuses the `plan` block.
  plain?: boolean;
  // The rep who named the account asked for outreach drafts with the research. The card then leads with
  // the button that starts both, and keeps the one that starts research alone beside it.
  drafts?: boolean;
  // With `drafts`: what the rep asked for was a draft, with nothing said of research, of a company with
  // nothing to draft from. The offer then says the research comes first, in the same message, so the one
  // button answers the whole ask and nothing is posted beside the card.
  draftAsked?: boolean;
  // Why the last request to start research was refused, shown until the next one is made.
  note?: string;
  env?: NodeJS.ProcessEnv;
  nowMs?: number;
};

// ---------------------------------------------------------------- Text
// Record text is shown as text. Slack reads &, < and > as markup, so a title holding one cannot open a
// link or a mention.
const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (value: string | undefined, max: number) => {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};
const shown = (value: string | undefined, max: number) => esc(clip(value, max));
const link = (url: string, label: string) => `<${url.replace(/[<>|\s]/g, (character) => encodeURIComponent(character))}|${esc(label)}>`;
const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// A source's date at the precision the source gives it: a year, a month or a day, and never finer.
export function shownDate(date: string | undefined) {
  const [year, month, day] = (date ?? '').split('-');
  if (!/^\d{4}$/.test(year ?? '')) return '';
  const name = MONTHS[Number(month) - 1];
  return [day && name ? String(Number(day)) : '', name ?? '', year].filter(Boolean).join(' ');
}

const plain = (text: string) => ({ type: 'plain_text', text, emoji: true });
const section = (text: string): Block => ({ type: 'section', text: { type: 'mrkdwn', text: text.slice(0, 2900) } });
// Something the rep has to know before acting: a run that failed, a request that was refused.
const warning = (title: string, detail?: string): Block => section(`:warning: *${title}*${detail ? '\n' + detail : ''}`);
const actions = (elements: Block[]): Block => ({ type: 'actions', block_id: 'account_actions', elements });
const pageButton = (domain: string, env?: NodeJS.ProcessEnv): Block => ({ type: 'button', action_id: ACTION.open, text: plain('Open account'), url: accountUrl(domain, env) });
const researchButton = (domain: string, label: string, options: { primary?: boolean; drafts?: boolean; confirm?: { researched?: string } } = {}): Block => ({
  type: 'button',
  action_id: options.drafts ? ACTION.draft : ACTION.research,
  value: domain,
  text: plain(clip(label, 70)),
  ...(options.primary ? { style: 'primary' } : {}),
  // A refresh spends a run's lookups again, so Slack asks once more before it is sent. The question is
  // where the rep weighs how old the research is, so the day it was last done is said there.
  ...(options.confirm
    ? {
        confirm: {
          title: plain(clip('Refresh ' + domain + '?', 90)),
          text: plain((options.confirm.researched ? `Last researched ${options.confirm.researched}. ` : '') + 'A refresh rechecks the company, the buying group and public signals, and keeps what is already saved.'),
          confirm: plain('Refresh'),
          deny: plain('Cancel'),
        },
      }
    : {}),
});

// ---------------------------------------------------------------- The record, read for the message
const isOpen = (run: Run) => run.status === 'running' || run.status === 'queued';
// A run still marked open that has saved nothing for twenty minutes has stopped. Every lookup that
// settles writes to the record, so a silence that long is a session that ended without closing its run:
// its deployment was removed, or its turn died where no handler could record it. The account page reads
// such a run the same way and by the same number (STALLED_MS in apps/web/lib/live.ts). It is longer than
// the silence after which a new request replaces the run (STALE_MS in lib/research-start.ts), so the
// button the card then offers always starts one.
export const STALLED_MS = 20 * 60_000;
export const stalled = (run: Run, nowMs = Date.now()) => isOpen(run) && nowMs - Date.parse(run.updatedAt) >= STALLED_MS;
const published = (account: Account) => Object.values(account.people).filter((person) => person.publishedAt);
// The account agent's recommended outreach as a rep may see it, or none. One that rests on a withheld
// finding comes back from standingOutreach with no message, only who it named and that it is withheld.
// That is for the research to know. A rep is shown none of it: its sentences were written from a post
// only a provider's profile attributes, and naming the person here would be the same recommendation
// without its words. A saved reason to write now is handed on only while its source still carries it.
//
// The posts it links are the recommended person's own, as the account holds them on the day it is read
// (standingOutreach hands on no other). Each is drawn as a link to the post and nothing else.
type PostLink = { url: string; date?: string };
function shownOutreach(account: Account, nowMs = Date.now()): { person: string; message: string; whyNow?: string; posts: PostLink[] } | undefined {
  const outreach = standingOutreach(account, nowMs);
  if (!outreach || !('message' in outreach) || typeof outreach.message !== 'string') return undefined;
  const whyNow = (outreach as Record<string, unknown>).whyNow;
  return { person: outreach.person, message: outreach.message, ...(typeof whyNow === 'string' ? { whyNow } : {}), posts: (outreach.posts ?? []).map(({ url, date }) => ({ url, date })) };
}
// The person the record says to start with: the account agent's recommended outreach, or the first
// contact a buying-group pass recorded. Only someone still published counts. The buying-group pass names
// its first contact from the people and their roles and cites no finding, so it stands when the
// recommended outreach is withheld, as it does on the account page.
function firstContact(account: Account, nowMs: number) {
  const outreach = shownOutreach(account, nowMs);
  const fromOutreach = outreach && account.people[outreach.person]?.publishedAt ? account.people[outreach.person] : undefined;
  if (outreach && fromOutreach) return { person: fromOutreach, why: outreach.message, whyNow: outreach.whyNow, posts: outreach.posts };
  const recommended = account.recommendation;
  const fromPass = recommended && account.people[recommended.person]?.publishedAt ? account.people[recommended.person] : undefined;
  return recommended && fromPass ? { person: fromPass, why: recommended.rationale, whyNow: undefined, posts: [] as PostLink[] } : undefined;
}
function group(account: Account) {
  const order = (person: Person) => {
    const at = contactOrder.indexOf(person.buyingRole?.label ?? '');
    return at < 0 ? contactOrder.length : at;
  };
  return published(account).sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}
// Where a finding comes from and how recent it is, as one link at the end of its summary.
const cite = (source: SignalSource) => link(source.url, [clip(source.publisher, 40) || 'Source', shownDate(source.date)].filter(Boolean).join(' · '));

// ---------------------------------------------------------------- Progress
// The parts of a run, each read from the record: what is saved says how far the run has come. Nothing
// here is a timer or a guess. The scripted pass collects no public signals, so it has no such part.
type Part = { id: string; title: string; status: 'pending' | 'in_progress' | 'complete' | 'error' };
export function progress(account: Account): Part[] {
  const run = account.run;
  const inRun = (at?: string) => Boolean(at && at >= run.startedAt);
  const identity = account.identity;
  const resolved = identity.status === 'resolved';
  const people = published(account).length;
  // The findings a rep may read: a withheld one is not counted, since the card and the page show one fewer.
  const standing = standingSignals(account);
  const signals = standing?.runId === run.id ? standing : undefined;
  const findings = signals?.findings.length ?? 0;
  // A recommendation that is withheld names nobody here either.
  const outreach = shownOutreach(account) ? account.outreach : undefined;
  const lead = outreach?.runId === run.id ? account.people[outreach.person] : inRun(account.recommendation?.at) ? account.people[account.recommendation!.person] : undefined;
  const parts: Part[] = [
    {
      id: 'company',
      title: resolved && identity.name ? 'Company · ' + clip(identity.name, 60) : identity.status === 'unresolved' || identity.status === 'error' ? 'Company · not resolved' : 'Company',
      status: resolved ? 'complete' : identity.status === 'pending' ? 'in_progress' : 'error',
    },
    {
      id: 'people',
      title: people ? 'Buying group · ' + count(people, 'person', 'people') : 'Buying group',
      // A buying-group pass records its outcome, with a stop reason, when it has finished.
      status: account.stopReason ? 'complete' : resolved ? 'in_progress' : 'pending',
    },
  ];
  if (run.mode === 'agent')
    parts.push({
      id: 'signals',
      title: findings ? 'Public signals · ' + count(findings, 'finding') : 'Public signals',
      status: !signals ? 'pending' : signals.status === 'pending' ? 'in_progress' : signals.status === 'error' ? 'error' : 'complete',
    });
  parts.push({ id: 'contact', title: lead ? 'First contact · ' + clip(lead.name, 60) : 'First contact', status: lead ? 'complete' : 'pending' });
  return parts;
}
// Progress without the `plan` block: the same parts as lines of ordinary text, each once it has begun.
const MARK = { complete: '✓', in_progress: '→', pending: '', error: '✕' } as const;
function progressBlocks(account: Account, options: ReportOptions): Block[] {
  const parts = progress(account);
  if (options.plain) return [section(['*Researching*', ...parts.filter((part) => part.status !== 'pending').map((part) => `${MARK[part.status]}  ${esc(part.title)}`)].join('\n'))];
  // The header above it names the account.
  return [{ type: 'plan', block_id: 'account_progress', title: 'Researching', tasks: parts.map((part) => ({ task_id: part.id, title: part.title, status: part.status })) }];
}

// ---------------------------------------------------------------- The parts of the report
// The finding that leads: its title, what it adds up to, and one source a rep can open and quote.
function findingBlocks(finding: Finding | undefined): Block[] {
  if (!finding) return [];
  const source = finding.sources[0];
  return [section(`*${shown(finding.title, 160)}*\n${[shown(finding.summary, 500), source ? cite(source) : ''].filter(Boolean).join('  ')}`)];
}
// Where a linked post is, as a reader would name it, for the words of its link.
const postedOn = (url: string) => {
  const host = /^https:\/\/(?:www\.)?([^/]+)/i.exec(url)?.[1]?.toLowerCase() ?? '';
  return host === 'x.com' || host === 'twitter.com' ? 'X' : host.endsWith('linkedin.com') ? 'LinkedIn' : 'Post';
};
// Who to start with, what to write about, the posts of theirs that explain it, each a link to the post,
// and the reason to write now while it stands.
function contactBlocks(first: NonNullable<ReturnType<typeof firstContact>>): Block[] {
  const posts = first.posts.map((post) => link(post.url, [postedOn(post.url), shownDate(post.date)].filter(Boolean).join(' · '))).join('  ');
  const lines = [`*Start with ${shown(first.person.name, 80)}*${first.person.title ? '  ·  ' + shown(first.person.title, 100) : ''}`, [shown(first.why, 500), posts].filter(Boolean).join('  ')];
  if (first.whyNow) lines.push('*Why now*  ' + shown(first.whyNow, 280));
  return [section(lines.filter(Boolean).join('\n'))];
}
// Only when the record recommends no one: who the buying group holds, on one line. The page lists them.
const GROUP_NAMES = 3;
function groupBlocks(account: Account): Block[] {
  const people = group(account);
  if (!people.length) return [];
  const names = people.slice(0, GROUP_NAMES).map((person) => [shown(person.name, 60), shown(person.title, 60)].filter(Boolean).join(', '));
  const more = people.length - names.length;
  return [section(`*Buying group · ${count(people.length, 'person', 'people')}*\n${[...names, more > 0 ? `${more} more` : ''].filter(Boolean).join('  ·  ')}`)];
}
// How a closed run ended, when that is not simply "with something to act on". At most one is shown.
// `holds` says the message has a finding, a first contact or a buying group below it.
function outcomeBlocks(account: Account, holds: boolean): Block[] {
  const { run, identity } = account;
  // Only a run that is no longer at work is given an outcome, so one still marked open here has stopped
  // reporting (stalled, above). Nothing closed it, and the next request replaces it.
  if (isOpen(run)) return [section('*Research stopped responding*\nNothing has been saved for twenty minutes. Starting it again replaces this run.')];
  if (run.status === 'failed') return [warning('Research failed', run.error ? shown(run.error, 300) : undefined)];
  if (run.status === 'cancelled') return [section('*Research stopped*' + (holds ? '' : '\nIt was stopped before a finding or a contact was saved.'))];
  if (identity.status !== 'resolved') return [section(`*${identity.status === 'error' ? 'Company lookup failed' : 'Company not identified'}*${identity.detail ? '\n' + shown(identity.detail, 300) : ''}`)];
  return holds ? [] : [section('*Nothing to act on yet*\nResearch finished without a finding or a contact.')];
}
// Why the last request to start research was refused, in the server's own words.
const noteBlocks = (note: string | undefined): Block[] => (note ? [warning('Research did not start', shown(note, 400))] : []);

// ---------------------------------------------------------------- Messages
// Before any record exists: the domain, and the one control that starts research. The page has nothing
// to show yet, so no link is offered.
//
// When the rep asked for outreach drafts with the research, the control that leads starts both, and the
// one that starts research alone stays beside it: the rep's own press decides which, whatever was read
// into their message.
//
// When what the rep asked for was a draft, and nothing of research, the offer is still this one message.
// It says what stands in the way and what the button does about it: the company has not been researched,
// and one press researches it and then writes the draft they asked for. Nothing else is posted for that
// ask. The sentence is authored and holds none of the rep's words.
const RESEARCH_FIRST = 'I can research it and then write the draft you asked for.';
export function proposal(domain: string, options: ReportOptions = {}): SlackMessage {
  const start = options.drafts
    ? [researchButton(domain, 'Research and draft outreach', { primary: true, drafts: true }), researchButton(domain, 'Research only')]
    : [researchButton(domain, 'Research', { primary: true })];
  const first = options.drafts && options.draftAsked ? ' ' + RESEARCH_FIRST : '';
  return {
    text: first ? `${domain} has not been researched yet.${first}` : options.drafts ? `${domain} has not been researched yet. Research it and draft outreach?` : `${domain} has not been researched yet. Research it?`,
    blocks: [section(`*${esc(domain)}* has not been researched yet.${first}`), ...noteBlocks(options.note), actions([...start, { type: 'button', action_id: ACTION.dismiss, value: domain, text: plain('Not now') }])],
  };
}
// A card the rep turned down. Nothing was researched, and the message says who decided.
export function dismissed(domain: string, userId?: string): SlackMessage {
  const by = userId?.replace(/[^A-Z0-9]/gi, '');
  return { text: `${domain} was not researched.`, blocks: [section(`*${esc(domain)}* was not researched.${by ? ` Dismissed by <@${by}>.` : ''}`)] };
}
// The account as the record holds it.
export function report(account: Account, options: ReportOptions = {}): SlackMessage {
  const nowMs = options.nowMs ?? Date.now();
  const domain = account.domain;
  const run = account.run;
  // At work: open, and still saving. A run that has stopped reporting is shown as stopped, with the
  // button that replaces it, where an open run offers none.
  const silent = stalled(run, nowMs);
  const open = isOpen(run) && !silent;
  const identity = account.identity;
  const resolved = identity.status === 'resolved';
  const name = resolved && identity.name ? identity.name : domain;
  // The finding that leads today, by the rule the account page reads it by (leadFinding). One that has
  // run out of days or is resolved stays on the page as a record and is not shown here as the signal.
  // It is chosen among the findings a rep may read, so a withheld one never leads: when the research
  // named one that is now withheld, the best of what stands on confirmed evidence leads in its place.
  // The finding the recommended outreach was recorded to lead with is asked first (namedLead), so the
  // signal shown here and the person to start with below it come from the one saved decision, as they do
  // on the account page. A recommendation that is withheld, or was saved before a lead was kept, names none.
  const finding = leadFinding(standingSignals(account), nowMs, namedLead(account, nowMs));
  const first = firstContact(account, nowMs);
  const body = [...findingBlocks(finding), ...(first ? contactBlocks(first) : groupBlocks(account))];
  // A request that was admitted and then failed is refused with the failed run's own error. The outcome
  // already says it, so it is not said a second time as a refusal.
  const note = !open && run.status === 'failed' && clip(options.note, 400) === clip(run.error, 400) ? undefined : options.note;
  // A company that was never identified is researched again as if for the first time. Anything else is
  // a refresh, which Slack confirms first.
  const researched = { researched: run.status === 'completed' ? shownDate((run.finishedAt ?? run.updatedAt).slice(0, 10)) : undefined };
  const again = resolved ? researchButton(domain, 'Refresh', { confirm: researched }) : researchButton(domain, 'Research again');
  // The rep asked for drafts with it, of an account that is already saved: the same run, with drafts.
  const withDrafts = !options.drafts ? [] : [resolved ? researchButton(domain, 'Refresh and draft outreach', { drafts: true, confirm: researched }) : researchButton(domain, 'Research again and draft outreach', { drafts: true })];
  const blocks: Block[] = [
    { type: 'header', text: plain(clip(name, 140)) },
    ...(open ? progressBlocks(account, options) : outcomeBlocks(account, body.length > 0)),
    ...body,
    ...noteBlocks(note),
    actions([pageButton(domain, options.env), ...(open ? [] : [...withDrafts, again])]),
  ];
  // What a notification or a screen reader gets: the account, how it stands, the finding, who to start
  // with, and the page.
  const status = open ? 'Researching' : silent ? 'Research stopped responding' : run.status === 'failed' ? 'Research failed' : run.status === 'cancelled' ? 'Research stopped' : !resolved ? 'Company not identified' : 'Researched';
  const text = [`${name} · ${status}`, finding ? clip(finding.title, 200) : '', first ? 'Start with ' + [clip(first.person.name, 80), clip(first.person.title, 100)].filter(Boolean).join(', ') : '', note ? 'Research did not start: ' + clip(note, 200) : '', accountUrl(domain, options.env)]
    .filter(Boolean)
    .join('\n');
  return { text, blocks };
}
// The message for an account, whichever state it is in. `null` is a domain no run has ever been started for.
export const accountMessage = (domain: string, account: Account | null, options: ReportOptions = {}): SlackMessage => (account ? report(account, options) : proposal(domain, options));

// What a message shows, reduced to a comparison: the message is sent to Slack again only when this changes.
export const fingerprint = (message: SlackMessage) => createHash('sha256').update(JSON.stringify(message.blocks)).digest('hex').slice(0, 24);
