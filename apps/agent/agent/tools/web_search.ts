import { webSearch } from 'eve/tools/web_search';

// The account agent's own search, for a question in a Slack thread that the saved record cannot answer.
// It runs through AI Gateway with the project's own identity, as Parallel, the search the agent had by
// default before this file named it.
//
// The fast search is Parallel's `turbo` mode, and it is asked for with each call. Eve builds this tool as
// Gateway's parallelSearch with no settings and takes only a provider here, so a mode cannot be fixed in
// this file. The tool's own input has `mode`, so the message that carries a thread question tells the
// agent to pass "turbo" (agent/channels/slack.ts), and the instructions say the same. A call that leaves
// it out runs as Parallel's `basic`. A model reached with a provider key uses that provider's own
// search, which has no mode.
//
// A search here is a lead for the rep and saves nothing. The signals specialist and its scouts keep
// their own search and their own rule, that nothing is published until read_source has read the page
// (agent/subagents/signals/tools/web_search.ts), and neither is told to search fast.
export default webSearch({ provider: 'parallel' });
