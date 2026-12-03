import { defaultSlackAuth, defineSlackRenderer, slackChannel } from 'eve/channels/slack';
import { call } from 'eve/events';
import { accounts, brief, detail, progress, steps } from '../../lib/cards.mjs';

const renderer = defineSlackRenderer({
  taskCard(view, next) {
    const row = view.calls.find(item => item.name.split('__').at(-1) === 'research_sample');
    const key = (row?.input as { account?: string })?.account;
    if (!row || !key || !Object.hasOwn(accounts, key)) return next(view);
    const index = row.state === 'completed' ? steps.length : Math.max(0, steps.indexOf(row.label));
    return progress(key, index, ['cancelled', 'failed'].includes(row.state), 'research_' + row.callId);
  },
  events: {
    async 'call.settled'(event, ctx, next) {
      await next();
      const row = call(ctx.view, event.data.callId);
      if (row?.name.split('__').at(-1) !== 'research_sample' || row.state !== 'completed') return;
      const key = (row.input as { account: string }).account;
      if (!Object.hasOwn(accounts, key)) return;
      const state = ctx.channel.state as { lastBriefCall?: string };
      if (state.lastBriefCall === row.callId) return;
      await ctx.channel.thread.post(brief(key));
      state.lastBriefCall = row.callId;
    }
  }
});

export default slackChannel({
  // The transport override is only used by the loopback integration test.
  ...(process.env.LAB_MOCK_PORT && !process.env.VERCEL
    ? { api: { apiBaseUrl: 'http://127.0.0.1:' + Number(process.env.LAB_MOCK_PORT) + '/api/' } }
    : {}),
  renderers: [renderer],
  onDirectMessage(ctx, message) {
    return { auth: defaultSlackAuth(message, ctx) };
  },
  onAppMention(ctx, message) {
    return { auth: defaultSlackAuth(message, ctx) };
  },
  async onEvent(ctx, event) {
    if (event.type !== 'assistant_thread_started') return;
    const thread = event.assistant_thread as { channel_id?: string; thread_ts?: string } | undefined;
    if (!thread?.channel_id || !thread.thread_ts) return;
    const result = await ctx.slack.request('assistant.threads.setSuggestedPrompts', {
      channel_id: thread.channel_id, thread_ts: thread.thread_ts,
      title: 'Try a sample account',
      prompts: [
        { title: 'Research Arcwell', message: 'Research Arcwell' },
        { title: 'Explore limited evidence', message: 'Research Meridian' }
      ]
    });
    if (!result.ok) throw new Error('Slack could not display the sample prompts: ' + result.error);
  },
  async onInteraction(action, ctx) {
    if (!action.actionId.startsWith('lab_') || !action.value) return;
    const response = detail(action.value, action.actionId.slice(4));
    if (response) await ctx.thread.postEphemeral(action.user.id, response);
  }
});
