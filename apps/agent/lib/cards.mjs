// Fictional fixtures shared by the Slack channel and the offline preview.
export const accounts = {
  arcwell: {
    name: 'Arcwell', domain: 'arcwell.example', owner: 'Maya Chen',
    role: 'Director of Developer Platform',
    headline: 'Start with the SDK migration.',
    finding: 'Arcwell’s platform team is moving 18 services to SDK v3. The remaining work is repetitive, and each change has a CI acceptance check.',
    angle: 'Ask Maya about a one-service Devin pilot. Her team owns the migration. Budget ownership is still unconfirmed.',
    sources: [
      ['Engineering journal', '“We have 18 services left on SDK v2. Each upgrade follows the same checklist and must pass the v3 contract suite.”'],
      ['Platform team update', '“Maya Chen’s developer platform group owns the SDK migration and its rollout gates.”']
    ]
  },
  meridian: {
    name: 'Meridian', domain: 'meridian.example',
    headline: 'The migration is still a hypothesis.',
    finding: 'A platform job posting mentions modernization. It gives no project, owner, or timeline.',
    angle: 'Look for a named migration or an engineering owner before drafting a personal message.',
    sources: [['Platform engineer opening', '“Help modernize the systems that support our product teams.”']]
  }
};

export const steps = ['Read engineering sources', 'Identify the owner', 'Assess the Devin use case'];
const plain = text => ({ type: 'plain_text', text });
const section = text => ({ type: 'section', text: { type: 'mrkdwn', text } });
const context = text => ({ type: 'context', elements: [{ type: 'mrkdwn', text }] });
const title = text => ({ type: 'header', text: plain(text) });
const actions = elements => ({ type: 'actions', elements });
const button = (text, view, key, primary = false) => ({
  type: 'button', text: plain(text), action_id: 'lab_' + view, value: key,
  ...(primary ? { style: 'primary' } : {})
});
// Slack uses the top-level text for notifications and screen readers.
function card(summary, blocks) {
  const paragraphs = blocks.filter(block => block.type === 'section').map(block => block.text.text.replaceAll('*', ''));
  return { text: [summary, ...paragraphs].join('\n\n'), blocks };
}

export function progress(key, index, failed = false, blockId = 'research_plan') {
  const heading = 'Researching ' + accounts[key].name;
  const tasks = steps.map((label, i) => ({
    task_id: 'step_' + i, title: label,
    status: i < index ? 'complete' : i > index ? 'pending' : failed ? 'error' : 'in_progress'
  }));
  return card(heading + ' · ' + (failed ? 'Interrupted' : steps[index] ?? 'Complete'),
    [{ type: 'plan', block_id: blockId, title: heading, tasks }]);
}

export function brief(key) {
  const a = accounts[key];
  const buttons = [button('View evidence', 'evidence', key)];
  if (a.owner) buttons.push(button('Draft outreach', 'email', key, true));
  else buttons.push(button('What’s missing?', 'gaps', key));
  return card(a.name + ' · ' + a.headline, [
    context(a.name + '  ·  Account brief  ·  Fictional example'),
    title(a.headline), section(a.finding),
    section('*Suggested approach*\n' + a.angle),
    context(a.owner ? a.owner + '  ·  ' + a.role : 'Contact unverified  ·  Outreach on hold'),
    actions(buttons)
  ]);
}

export function detail(key, view) {
  if (!Object.hasOwn(accounts, key)) return null;
  const a = accounts[key];
  if (view === 'evidence') return card(a.name + ' · Evidence', [
    title('Evidence for ' + a.name),
    ...a.sources.map(([source, quote]) => section('*' + source + '*\n' + quote)),
    context('Illustrative excerpts from the sample account packet.')
  ]);
  if (view === 'gaps' && !a.owner) return card('Missing evidence', [
    title('Before reaching out'), section('• Find a dated engineering source naming the project.\n• Confirm who owns it.\n• Identify a bounded task a coding agent could take on.'),
    context('The current job posting only supports a follow-up research question.')
  ]);
  if (!a.owner) return null;
  const drafts = {
    email: ['Email draft', '*Subject*   One service on SDK v3\n\nMaya, your team’s SDK v3 checklist and contract suite look like a good way to scope a Devin trial. Would you be open to picking one of the 18 remaining services and reviewing the PR against your existing checks?'],
    shorter: ['Revised email', '*Subject*   SDK v3 pilot\n\nMaya, would you try Devin on one of the 18 remaining SDK upgrades and judge the PR against your v3 contract suite?'],
    linkedin: ['LinkedIn draft', 'Maya, saw the SDK v3 migration. Would a one-service Devin trial be useful if your contract suite sets the bar for the PR?']
  };
  if (!Object.hasOwn(drafts, view)) return null;
  const controls = view === 'linkedin' ? [button('Email version', 'email', key)] : [button('LinkedIn version', 'linkedin', key)];
  if (view === 'email') controls.push(button('Make it shorter', 'shorter', key));
  return card(drafts[view][0] + ' for ' + a.owner, [
    context(a.owner + '  ·  ' + a.role), title(drafts[view][0]), section(drafts[view][1]),
    context(view === 'shorter' ? 'Revision 2  ·  Applied your request for a shorter email' : 'Draft  ·  For your review'),
    actions(controls)
  ]);
}

export function sampleView(query) {
  const phrases = [
    [/source|evidence/i, 'evidence'], [/short|tight/i, 'shorter'],
    [/linkedin/i, 'linkedin'], [/draft|email/i, 'email'], [/missing|gap/i, 'gaps']
  ];
  return phrases.find(([pattern]) => pattern.test(query))?.[1];
}
