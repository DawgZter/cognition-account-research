// What a Slack thread shows of a turn's work, apart from its replies: Eve's task card and its thread
// status, with this repository's words in place of Eve's (lib/slack-progress.ts).
//
// Eve's own text for a task handed to an agent is the task's brief and the first sentence of its result.
// For outreach that put the delegation's arguments, a person's key, a recommendation's version and the
// saved record's times into a thread: on the card, in the status line, and in the message text a
// notification or a screen reader is given. None of it may come back.
//
// The card is drawn here with no server. Eve's default renderer is a stand-in that gives the blocks and
// the text eve 1.6.1 gives for the same calls (its channels/slack/task-card.js), and the session view is
// Eve's own empty one. Nothing here reaches Slack, a provider or a model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { callLabel, emptySessionView } from 'eve/events';

const { isQuiet, progress, progressCard, settledAs, taskTitle } = await import('../lib/slack-progress.ts');
const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// A delegation to outreach and what came of it, shaped as the leak was: all of it is internal.
const BRIEF = 'Draft the email for domain northwind.example to person key p_7f3a9c21 from recommendation version 4, saved 2026-12-08T17:42:11.093Z, and keep it to three lines as the rep asked.';
const RESULT = 'Saved draft d_51c0e7 for p_7f3a9c21 at 2026-12-09T09:14:02.118Z against recommendation version 4.';
const PROMPT = 'Send draft d_51c0e7 to p_7f3a9c21?';
const ERROR = 'No recipient for key p_7f3a9c21 in the record saved 2026-12-08T17:42:11.093Z';
const INTERNAL = /northwind|p_7f3a9c21|d_51c0e7|version 4|2026-12-0|three lines|recommendation|recipient|Send draft/i;

// One call to an agent, as Eve hands it to a task card renderer: a task of the turn, labelled by Eve
// with the agent's name and the first sentence of its brief.
const call = (name, state, more = {}) => ({
  callId: `call_${name}_1`,
  name,
  kind: 'agent',
  taskId: `${name}-4hd8sa`,
  turnId: 'turn_1',
  label: `${name[0].toUpperCase()}${name.slice(1)}: ${BRIEF}`,
  input: { message: BRIEF },
  state,
  startedAt: '2026-12-09T09:13:20.000Z',
  ...more,
});
const card = (calls, state = 'working') => ({ turnId: 'turn_1', since: 0, state, audience: 'private', calls, view: emptySessionView() });

// Eve's default card for those calls: one `task_card` block for one task and a `plan` for several, a row's
// title cut to 80 characters and its line to 100, and the labels whole in the message text.
const rich = (text) => ({ type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [{ type: 'text', text: text.slice(0, 100) }] }] });
const eveStatus = (entry) => (entry.state === 'completed' || entry.reason === 'task-cancel' ? 'complete' : ['failed', 'rejected', 'cancelled'].includes(entry.state) ? 'error' : 'in_progress');
function eveCard(shown, heading = 'Working on 1 task') {
  const tasks = shown.calls.filter((entry) => entry.taskId !== undefined);
  if (!tasks.length) return null;
  const rows = tasks.map((entry) => ({
    status: eveStatus(entry),
    task_id: entry.callId.replace(/[^a-zA-Z0-9_-]/g, '_'),
    title: entry.label.slice(0, 80),
    ...(entry.state === 'approval' || entry.state === 'blocked' ? { details: rich('Waiting for approval: ' + PROMPT) } : {}),
    ...(entry.state === 'completed' ? { output: rich('Done in 42s: ' + RESULT) } : {}),
    ...(entry.state === 'failed' ? { output: rich('Failed after 42s: ' + ERROR) } : {}),
    ...(entry.state === 'cancelled' ? { output: rich(entry.reason === 'task-cancel' ? 'Stopped early since it was no longer needed' : 'Stopped by request') } : {}),
  }));
  const block_id = 'eve_task_card_' + shown.turnId;
  return { blocks: rows.length === 1 ? [{ block_id, type: 'task_card', ...rows[0] }] : [{ block_id, type: 'plan', tasks: rows, title: heading }], text: `${heading}: ${tasks.map((entry) => entry.label).join(', ')}` };
}

test('a task handed to outreach is shown by an authored title in every state, and none of its brief, result, prompt or error reaches the card or its text', () => {
  const states = [
    { state: 'running', status: 'in_progress', text: 'Drafting outreach: in progress' },
    { state: 'completed', more: { output: { message: RESULT }, endedAt: '2026-12-09T09:14:02.000Z' }, of: 'finished', status: 'complete', text: 'Drafting outreach: done' },
    { state: 'failed', more: { error: { code: 'TOOL_FAILED', message: ERROR } }, of: 'finished', status: 'error', line: { output: rich('Failed') }, text: 'Drafting outreach: failed' },
    { state: 'approval', of: 'blocked', status: 'in_progress', line: { details: rich('Waiting for approval') }, text: 'Drafting outreach: waiting for approval' },
    // The empty view holds no open request, so what the task waits on is not known to be an approval.
    { state: 'blocked', of: 'blocked', status: 'in_progress', line: { details: rich('Waiting for a response') }, text: 'Drafting outreach: waiting for a response' },
    { state: 'cancelled', more: { reason: 'turn-cancelled' }, of: 'finished', status: 'error', line: { output: rich('Stopped') }, text: 'Drafting outreach: stopped' },
    { state: 'cancelled', more: { reason: 'task-cancel' }, of: 'finished', status: 'complete', line: { output: rich('No longer needed') }, text: 'Drafting outreach: no longer needed' },
  ];
  for (const { state, more, of, status, line, text } of states) {
    const shown = card([call('outreach', state, more)], of);
    // What Eve draws for this call is the leak, on the card and in its text. Otherwise this proves nothing.
    const eve = eveCard(shown);
    assert.match(JSON.stringify(eve.blocks), INTERNAL, state);
    assert.match(eve.text, INTERNAL, state);

    const message = progressCard(shown, eveCard);
    // The native block, its id for the turn, the row's id and its status are Eve's. Every word is not.
    assert.deepEqual(message, { blocks: [{ type: 'task_card', block_id: 'eve_task_card_turn_1', task_id: 'call_outreach_1', status, title: 'Drafting outreach', ...line }], text }, state);
    assert.doesNotMatch(JSON.stringify(message), INTERNAL, state);
  }
});

test('several tasks keep Eve’s plan and its heading, with a row for each task and no row for a call that is not one', () => {
  const heading = 'Waiting on outreach · 1 of 2 tasks done';
  const shown = card([
    // A tool call of the turn that is no task. Eve gives it no row, and neither does this.
    { callId: 'call_review_1', name: 'review_account', kind: 'tool', turnId: 'turn_1', label: 'Account read', state: 'completed', output: { message: RESULT } },
    call('outreach', 'running'),
    // An id Slack would not take as it is. The row is still matched to its call.
    call('signals', 'completed', { callId: 'toolu:01/ab', output: { message: RESULT } }),
  ]);
  const message = progressCard(shown, (given) => eveCard(given, heading));
  assert.deepEqual(message, {
    blocks: [
      {
        type: 'plan',
        block_id: 'eve_task_card_turn_1',
        title: heading,
        tasks: [
          { task_id: 'call_outreach_1', status: 'in_progress', title: 'Drafting outreach' },
          { task_id: 'toolu_01_ab', status: 'complete', title: 'Signals' },
        ],
      },
    ],
    text: 'Waiting on outreach · 1 of 2 tasks done. Drafting outreach: in progress. Signals: done',
  });
  assert.doesNotMatch(JSON.stringify(message), INTERNAL);
});

test('there is no card where Eve draws none, and nothing Eve wrote is passed on where the card is not one this knows', () => {
  // A turn with no task has no card.
  assert.equal(progressCard(card([]), eveCard), null);
  // A block of a kind this does not rewrite is dropped, and a card with nothing left is not posted.
  const unknown = () => ({ blocks: [{ type: 'section', text: { type: 'mrkdwn', text: BRIEF } }], text: BRIEF });
  assert.equal(progressCard(card([call('outreach', 'running')]), unknown), null);
  // A row with no call of the card behind it, as Eve's row for a long turn's earlier tasks, keeps its id
  // and status and takes none of Eve's words.
  const folded = (shown) => {
    const drawn = eveCard(shown, 'Working on 2 tasks');
    return { ...drawn, blocks: [{ block_id: 'eve_task_card_turn_1', type: 'plan', title: 'Working on 2 tasks', tasks: [{ task_id: 'earlier', status: 'complete', title: BRIEF, output: rich(RESULT) }, drawn.blocks[0]] }] };
  };
  const message = progressCard(card([call('outreach', 'running')]), folded);
  assert.deepEqual(message.blocks[0].tasks, [
    { task_id: 'earlier', status: 'complete', title: 'Earlier tasks' },
    { task_id: 'call_outreach_1', status: 'in_progress', title: 'Drafting outreach' },
  ]);
  assert.equal(message.text, 'Working on 2 tasks. Earlier tasks. Drafting outreach: in progress');
  assert.doesNotMatch(JSON.stringify(message), INTERNAL);
});

test('a task’s title is its declared name in words, and never its input', () => {
  assert.equal(taskTitle('outreach'), 'Drafting outreach');
  assert.equal(taskTitle('buying_group'), 'Buying group');
  assert.equal(taskTitle('crm__sync_accounts'), 'Sync accounts');
  assert.equal(taskTitle('constructor'), 'Constructor');
  assert.equal(taskTitle(''), 'Task');
  // The renderer reads a call's name, state and reason, and nothing a model or a record wrote.
  const lib = source('../lib/slack-progress.ts');
  assert.doesNotMatch(lib, /\bcall\.(?:label|input|output|error)\b|\bfrom\.(?:title|details|output)\b|\.prompt\b|\.message\b/);
});

test('the thread status for a call to an agent is the authored title, and a tool’s own label is left as it is', async () => {
  const handed = [];
  const next = async (changed) => void handed.push(changed);
  const requested = (capability) => ({ type: 'call.requested', data: { callId: 'call_1', owner: { runId: 'run_1' }, capability, input: { message: BRIEF } } });

  // Eve's status for a call is the call's label, and for an agent that is the brief.
  const delegation = requested({ kind: 'agent', name: 'outreach', label: 'Outreach: ' + BRIEF });
  assert.match(callLabel(delegation.data), INTERNAL);
  await progress.events['call.requested'](delegation, {}, next);
  // Eve's default is handed the same call with the authored title, so the status it sets is that title.
  assert.deepEqual(handed[0], { ...delegation, data: { ...delegation.data, capability: { kind: 'agent', name: 'outreach', label: 'Drafting outreach' } } });
  assert.equal(callLabel(handed[0].data), 'Drafting outreach');
  // The event itself is not changed: only what the rest of the chain renders.
  assert.equal(delegation.data.capability.label, 'Outreach: ' + BRIEF);

  // A tool that looks outside the saved record keeps its own tool's text, and the rest of the chain gets
  // the event as it came.
  await progress.events['call.requested'](requested({ kind: 'tool', name: 'public_search', label: 'Searching the web' }), {}, next);
  assert.deepEqual(handed.slice(1), [undefined]);
});

test('the status is sparse: a read of the saved account, the model’s own words and Eve’s own process are not shown', async () => {
  const handed = [];
  const next = async (changed) => void handed.push(changed === undefined ? 'as it came' : changed);
  const view = emptySessionView();
  const { events } = progress;

  // Every answer in an account's thread starts with a read of the record. It sets no status when it
  // starts, and its closing label is not shown when it ends. The call is still handed on, without it.
  assert.deepEqual([isQuiet('review_account'), isQuiet('crm__review_account'), isQuiet('public_search'), isQuiet('outreach')], [true, true, false, false]);
  await events['call.requested']({ type: 'call.requested', data: { callId: 'call_read', owner: { runId: 'run_1' }, capability: { kind: 'tool', name: 'review_account', label: 'Reading where the account stands' } } }, { view }, next);
  assert.deepEqual(handed, []);
  const read = { type: 'call.settled', scope: { turnId: 'turn_1', runId: 'run_1' }, data: { callId: 'call_read', outcome: 'completed', label: 'Account read', output: { message: RESULT } } };
  assert.deepEqual(settledAs(read, { kind: 'tool', name: 'review_account' }), { ...read, data: { ...read.data, label: undefined } });
  // Any other tool's closing label is its own tool's text, and the event is the one that came.
  assert.equal(settledAs(read, { kind: 'tool', name: 'public_search' }), read);
  assert.equal(settledAs(read, undefined), read);
  // Through the renderer, a call the session's record does not hold goes on as it came.
  await events['call.settled'](read, { view }, next);
  assert.deepEqual(handed.splice(0), ['as it came']);

  // A task that has ended. Eve's default reads the task off the event to say “Reviewing outreach's
  // results...” next, and takes the event's label as the status. It is handed neither: no task, and none
  // of the agent's own closing words. So the status stays the task's title until what comes of it is in
  // front of the rep, which after a draft is the review of the email and no reply at all.
  const task = { kind: 'agent', name: 'outreach' };
  const ended = { type: 'call.settled', scope: { turnId: 'turn_1', taskId: 'outreach-4hd8sa' }, data: { callId: 'call_outreach_1', outcome: 'completed', label: RESULT, output: { message: RESULT } } };
  assert.deepEqual(settledAs(ended, task), { ...ended, scope: { turnId: 'turn_1' }, data: { ...ended.data, label: undefined } });
  // The same however the task ended: failed, or stopped with its turn.
  const failed = { ...ended, data: { ...ended.data, outcome: 'failed', label: ERROR } };
  const stopped = { ...ended, data: { ...ended.data, outcome: 'interrupted', reason: 'turn-cancelled' } };
  assert.deepEqual(settledAs(failed, task), { ...failed, scope: { turnId: 'turn_1' }, data: { ...failed.data, label: undefined } });
  assert.deepEqual(settledAs(stopped, task), { ...stopped, scope: { turnId: 'turn_1' }, data: { ...stopped.data, label: undefined } });
  for (const changed of [settledAs(ended, task), settledAs(failed, task), settledAs(stopped, task)]) assert.doesNotMatch(JSON.stringify([changed.scope, changed.data.label]), /outreach-4hd8sa|Saved draft|No recipient|reply/i);
  // No status of this file's own says what the agent does next: it does not know.
  assert.doesNotMatch(source('../lib/slack-progress.ts'), /label: '[^']/);

  // “Waiting on outreach...” is all Eve's default does when a model run ends, so it is not reached.
  await events['model.settled']({ type: 'model.settled', scope: { turnId: 'turn_1' }, data: { runId: 'run_1', outcome: 'completed' } }, { view }, next);
  // The model's reasoning, as it streams and whole, and what it writes before a tool call.
  await events['content.delta']({ type: 'content.delta', scope: { runId: 'run_1' }, data: { partId: 'part_1', kind: 'reasoning', delta: 'The rep wants p_7f3a9c21' } }, { view }, next);
  await events['content.completed']({ type: 'content.completed', data: { partId: 'part_1', runId: 'run_1', kind: 'reasoning', value: BRIEF, phase: 'narration' } }, { view }, next);
  await events['content.completed']({ type: 'content.completed', data: { partId: 'part_2', runId: 'run_1', kind: 'text', value: 'I will delegate to outreach for p_7f3a9c21.', phase: 'narration' } }, { view }, next);
  assert.deepEqual(handed, []);
  // The reply, and its text as it streams, are Eve's to post and are handed on untouched.
  await events['content.delta']({ type: 'content.delta', scope: { runId: 'run_1' }, data: { partId: 'part_3', kind: 'text', delta: 'Here is' } }, { view }, next);
  await events['content.delta']({ type: 'content.delta', data: { partId: 'part_3', delta: ' the draft.' } }, { view }, next);
  await events['content.completed']({ type: 'content.completed', data: { partId: 'part_3', runId: 'run_1', kind: 'text', value: 'Here is the draft.', phase: 'reply' } }, { view }, next);
  assert.deepEqual(handed, ['as it came', 'as it came', 'as it came']);
  // Nothing here writes a status of its own: what a rep sees is still set by Eve's default alone.
  assert.doesNotMatch(source('../lib/slack-progress.ts'), /startTyping|chat\.postMessage|setStatus/);
});

test('the Slack channel renders with it', () => {
  const channel = source('../agent/channels/slack.ts');
  assert.match(channel, /^import \{ progress \} from '\.\.\/\.\.\/lib\/slack-progress\.ts';$/m);
  assert.match(channel, /\n  renderers: \[\{ received: [^\n]+ \}, progress\],\n/);
  // Nothing else in the channel renders a turn: no hook of its own posts anything when one ends.
  assert.doesNotMatch(channel, /'turn\.settled'|SlackRenderer\b/);
});
