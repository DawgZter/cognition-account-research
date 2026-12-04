import { noReply } from 'eve/tools/no_reply';

// Ends a turn without a reply. It is for one case: a Slack message that mentions nobody and is not
// clearly meant for the agent, in the channel or in a thread (lib/slack-ambient.ts). Such a message
// reaches the agent as a quiet turn, and this is how the turn ends with nothing in the thread. The
// account agent alone has it. A research run, a draft and the daily knowledge check always end in an
// answer.
export default noReply;
