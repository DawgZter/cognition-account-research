import { disableTool } from 'eve/tools';

// The account agent has no hosted search. Eve's `web_search` runs inside the model call, so a use of it
// leaves no call of ours to audit, a call that names no mode runs as Parallel's `basic`, and Eve 1.6.1
// takes a provider here and no mode. The agent searches with public_search instead, which runs Parallel
// in turbo mode and returns a receipt (lib/public-search.ts).
//
// The signals specialist and its scouts keep their own `web_search` and their own rule, that nothing is
// published until read_source has read the page (agent/subagents/signals/tools/web_search.ts).
export default disableTool();
