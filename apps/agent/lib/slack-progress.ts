// What a rep sees in a Slack thread while the agent works, apart from its replies: the thread status, and
// the task card Eve posts when a turn hands work to another agent, such as outreach.
//
// Eve's own text for such a task is the task's input and output. Its title is the agent's name and the
// first sentence of the brief the agent was sent, and its closing line is the first sentence of what the
// agent answered. For outreach the brief is the delegation itself (the domain, the person's key, a
// recommendation's version, the rep's words) and the answer opens on the saved record, with its times.
// None of that is written for a rep, and all of it reached the thread: on the card, in the status line
// and in the message's notification text, which is also what a screen reader is given.
//
// So every word here is authored. From Eve's card this keeps the native block, its `block_id`, each
// row's id and status, and a plan's heading, which Eve composes from counts, durations and the agents'
// declared names. A row's title is the task's name and never its input. Under a row there is a line only
// for what a rep would otherwise not know: that it is waiting on them, that it failed, or that it was
// stopped. A request's prompt, an error's message and a task's result are never drawn, in a private
// conversation either. The request has its own card, and the result is the agent's reply.
import { openInteractions, type CallObservation } from 'eve/events';
import type { BlockKitBlock, SlackCardMessage, SlackRenderer, TaskCard } from 'eve/channels/slack';

// The agents a Slack turn hands work to, as a rep is told of them. Any other task is shown by its
// declared name in words, as Eve shows a tool that sets no label.
const TITLES: Record<string, string> = { outreach: 'Drafting outreach' };

export function taskTitle(name: string) {
  const own = name.split('__').filter(Boolean).at(-1) ?? name;
  if (Object.hasOwn(TITLES, own)) return TITLES[own];
  const words = own.split(/[\s_-]+/).filter(Boolean).join(' ').toLowerCase().slice(0, 80);
  return words ? words[0].toUpperCase() + words.slice(1) : 'Task';
}

// Where one task stands, in words. `shown` is the part of the row the words go in, as Eve places them.
// A task that is working or done shows none: the row's own status mark says as much.
type Standing = { text: string; shown?: 'details' | 'output' };
function standing(call: CallObservation, card: TaskCard): Standing {
  switch (call.state) {
    case 'completed':
      return { text: 'Done' };
    case 'failed':
    case 'rejected':
      return { text: 'Failed', shown: 'output' };
    case 'cancelled':
      return { text: call.reason === 'task-cancel' ? 'No longer needed' : 'Stopped', shown: 'output' };
    case 'approval':
      return { text: 'Waiting for approval', shown: 'details' };
    case 'blocked': {
      const kind = openInteractions(card.view, { about: { callId: call.callId } }).at(-1)?.request.kind;
      return { text: kind === 'approval' ? 'Waiting for approval' : kind === 'sign-in' ? 'Waiting for sign-in' : 'Waiting for a response', shown: 'details' };
    }
    default:
      return { text: 'In progress' };
  }
}

// The id Eve gives a call's row (slackTaskId in its channels/slack/task-card.js).
const rowId = (callId: string) => callId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(-200);
const rich = (text: string) => ({ type: 'rich_text', elements: [{ type: 'rich_text_section', elements: [{ type: 'text', text }] }] });

// The task card. Eve decides whether there is one and how it is laid out, and the words are replaced.
// A block this does not know is dropped, and a card with none left is not posted: no card is better
// than one whose text nobody here wrote.
export function progressCard(card: TaskCard, next: (card: TaskCard) => SlackCardMessage | null): SlackCardMessage | null {
  const drawn = next(card);
  if (!drawn) return null;
  const tasks = new Map(card.calls.filter((call) => call.taskId !== undefined).map((call) => [rowId(call.callId), call] as const));
  const said: string[] = [];
  const row = (from: BlockKitBlock) => {
    const call = tasks.get(String(from.task_id));
    // Only the row Eve folds a long turn's finished tasks into has no call of its own.
    const title = call ? taskTitle(call.name) : 'Earlier tasks';
    const state = call ? standing(call, card) : null;
    said.push(state ? `${title}: ${state.text.toLowerCase()}` : title);
    return { task_id: from.task_id, status: from.status, title, ...(state?.shown ? { [state.shown]: rich(state.text) } : {}) };
  };
  const blocks = drawn.blocks.flatMap((block): BlockKitBlock[] => {
    if (block.type === 'task_card') return [{ type: 'task_card', block_id: block.block_id, ...row(block) }];
    if (block.type !== 'plan' || !Array.isArray(block.tasks)) return [];
    const title = typeof block.title === 'string' ? block.title : 'Working';
    said.push(title);
    return [{ type: 'plan', block_id: block.block_id, title, tasks: (block.tasks as BlockKitBlock[]).map(row) }];
  });
  return blocks.length ? { blocks, text: said.join('. ') } : null;
}

// The Slack renderer. Eve's thread status for a call to an agent is that call's label, which is the same
// brief, so Eve's default is handed the call with the authored title in its place. A tool's label is its
// own tool's text in this repository and is left as it is, and so is everything else Eve shows as status:
// “Thinking...”, “Waiting on outreach...”, “Reviewing outreach's results...”.
export const progress: SlackRenderer = {
  events: {
    'call.requested': (event, _ctx, next) => {
      const { capability } = event.data;
      return capability.kind === 'agent' ? next({ ...event, data: { ...event.data, capability: { ...capability, label: taskTitle(capability.name) } } }) : next();
    },
  },
  taskCard: progressCard,
};
