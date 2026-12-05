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
//
// The thread status is held to the same rule, and to being sparse: it says what the rep is waiting for,
// when that is something other than thinking, and it says nothing it has no event for.
//
//   A read of the saved account is not shown.  Every answer in an account's thread starts with one, and
//     the answer is what shows for it. “Reading where the account stands” and “Account read” told a rep
//     about bookkeeping.
//   The model's own words are not shown.  Eve's default shows a line of the model's reasoning as it
//     streams, and the first line of what it writes before a tool call. Neither is authored, either can
//     name a key, a version or a tool, and neither says what the rep is waiting for.
//   A task is shown by its title for as long as it runs.  Eve's default changes the status to “Waiting on
//     outreach...” and then “Reviewing outreach's results...”, which is the agent's declared name and
//     Eve's own process. The title set when the task began already says it, so it stays until what
//     comes of the task is in front of the rep: the review of an email, or the reply.
//   A tool that looks outside the saved record keeps its own label, which this repository wrote: a web
//     search, a read of LinkedIn, the competitive reference.
//
// A task's row and status say that the task is running and no more. The steps inside it, such as the
// draft being checked against its sources, are the specialist's own session's events and never reach
// this channel, so no stage is drawn for them: a stage with no event behind it would be a guess.
//
// None of this changes what is recorded. Every event reaches the session's own record and its trace as
// before, and only what Slack is given changes.
import { call as callOf, openInteractions, type CallObservation } from 'eve/events';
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

// The tools whose call is bookkeeping to a rep: a read of the saved record, which every answer makes.
const QUIET = new Set(['review_account']);
const own = (name: string) => name.split('__').filter(Boolean).at(-1) ?? name;
export const isQuiet = (name: string) => QUIET.has(own(name));

// A call that has ended, as Eve's default is handed it. `ended` is the call as the session's record holds
// it. The event itself comes back where nothing of it is this file's to change.
//
//   A task.  Eve's default reads the task off the event, to show the agent's declared name as “Reviewing
//     outreach's results...” when the model next runs, and takes the event's label as the status. It is
//     handed no task and none of the task's own closing words, so the status stays the task's title
//     until what comes of it is in front of the rep. What that is is not known here: after a draft it is
//     the review of the email, which is no reply, so no line is written that names one.
//   A read of the saved account.  Its closing label is bookkeeping, as its opening one is.
type Ended = { readonly scope?: object; readonly data: { readonly label?: string } };
export function settledAs<Event extends Ended>(event: Event, ended: { readonly kind: string; readonly name: string } | undefined): Event {
  if (ended?.kind === 'agent') {
    const { taskId: _task, ...scope } = (event.scope ?? {}) as Record<string, unknown>;
    return { ...event, scope, data: { ...event.data, label: undefined } } as Event;
  }
  if (ended && isQuiet(ended.name)) return { ...event, data: { ...event.data, label: undefined } } as Event;
  return event;
}

// The Slack renderer. Eve's thread status for a call to an agent is that call's label, which is the same
// brief, so Eve's default is handed the call with the authored title in its place. A tool's label is its
// own tool's text in this repository and is left as it is, except for a read of the saved account, which
// is not shown. Of what else Eve shows as status, “Thinking...” and “Writing a reply...” stay, and what
// was Eve's own process or the model's own words is not passed on (see the top of this file).
export const progress: SlackRenderer = {
  events: {
    'call.requested': (event, _ctx, next) => {
      const { capability } = event.data;
      if (capability.kind === 'agent') return next({ ...event, data: { ...event.data, capability: { ...capability, label: taskTitle(capability.name) } } });
      // Not handed on, so Eve's default sets no status for it. The call itself is recorded as ever.
      if (capability.kind === 'tool' && isQuiet(capability.name)) return undefined;
      return next();
    },
    'call.settled': (event, ctx, next) => {
      const changed = settledAs(event, callOf(ctx.view, event.data.callId));
      return changed === event ? next() : next(changed);
    },
    // All that Eve's default does here is set “Waiting on <the agent's name>...”. The task's title is
    // already the status, from the moment the task began.
    'model.settled': () => undefined,
    // The model's reasoning, as it streams. Only the record that announces a part names its kind, and
    // Eve's default follows a part only from that record, so the rest of a reasoning part goes nowhere.
    'content.delta': (event, _ctx, next) => (event.data.kind === 'reasoning' ? undefined : next()),
    // The model's reasoning, whole, and what it wrote before a tool call. Eve's default makes a status
    // of each. A reply is the one part it posts, and that is handed on untouched.
    'content.completed': (event, _ctx, next) => (event.data.kind === 'reasoning' || (event.data.kind === 'text' && event.data.phase !== 'reply') ? undefined : next()),
  },
  taskCard: progressCard,
};
