// A session saved through AI Gateway, carried on with the model asked of OpenAI on a key. The request
// read here is the one the OpenAI adapter Eve ships writes for it. Nothing reaches OpenAI: fetch is
// replaced, keeps the request and stops there.
import test from 'node:test';
import assert from 'node:assert/strict';

for (const name of ['VERCEL', 'VERCEL_OIDC_TOKEN', 'AI_GATEWAY_API_KEY', 'ANTHROPIC_API_KEY', 'RESEARCH_MODEL', 'EVE_DEV', 'EVE_DEV_CONTROL_URL', 'EVE_MODEL_KEY_SOURCE']) delete process.env[name];
process.env.OPENAI_API_KEY = 'test-only';

const { agentModel } = await import('../lib/agent-model.ts');
const { portablePrompt } = await import('../lib/portable-history.ts');

const sent = [];
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), body: JSON.parse(init.body) });
  throw new Error('stopped at the request');
};

const user = (text) => ({ role: 'user', content: [{ type: 'text', text }] });
const saved = (itemId, more = {}) => ({ providerOptions: { openai: { itemId, ...more } } });
const search = { objective: 'What Northfield Cargo ships', search_queries: ['Northfield Cargo freight'] };
const found = { search_id: 'search_1', results: [{ url: 'https://northfield.example/about', title: 'About', excerpts: ['Refrigerated cargo across the north.'] }] };
const account = { name: 'Northfield Cargo', people: 12 };
// The step Gateway saved: reasoning by its id alone, the hosted search Gateway ran inside the model call
// (a function call on Gateway's account, so `fc_…`), and one of our own tools.
const gatewayStep = {
  role: 'assistant',
  content: [
    { type: 'reasoning', text: 'Search, then read the record.', ...saved('rs_gateway_1') },
    { type: 'tool-call', toolCallId: 'call_search', toolName: 'web_search', input: search, providerExecuted: true, ...saved('fc_gateway_1') },
    { type: 'tool-result', toolCallId: 'call_search', toolName: 'web_search', output: { type: 'json', value: found }, ...saved('fc_gateway_1') },
    { type: 'tool-call', toolCallId: 'call_read', toolName: 'read_account', input: { domain: 'northfield.example' }, ...saved('fc_gateway_2') },
  ],
};
const history = [
  { role: 'system', content: 'You research accounts.' },
  user('What does Northfield Cargo ship?'),
  gatewayStep,
  { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'call_read', toolName: 'read_account', output: { type: 'json', value: account } }] },
  { role: 'assistant', content: [{ type: 'text', text: 'Northfield Cargo ships refrigerated cargo.', ...saved('msg_gateway_1') }] },
  user('Who runs operations there?'),
  // A later turn, answered on the key: its reasoning came back with encrypted content.
  { role: 'assistant', content: [{ type: 'reasoning', text: 'The record names the operations lead.', ...saved('rs_direct_1', { reasoningEncryptedContent: 'encrypted-on-this-key' }) }, { type: 'text', text: 'Dana Reyes runs operations.', ...saved('msg_direct_1') }] },
  user('And finance?'),
];

test('a session saved through Gateway carries on with the model asked of OpenAI on a key', async () => {
  process.env.RESEARCH_MODEL = 'openai:gpt-6.2-sol';
  const { model, reasoning, modelOptions } = agentModel();
  // Eve reads the provider and the id to treat the model as OpenAI's.
  assert.deepEqual([model.provider.split('.')[0], model.modelId], ['openai', 'gpt-6.2-sol']);

  for (const ask of ['doStream', 'doGenerate']) {
    sent.length = 0;
    // The call ends where fetch stops it. What it wrote before that is what is read.
    await assert.rejects(model[ask]({ prompt: history, reasoning, providerOptions: modelOptions.providerOptions }));
    assert.equal(sent.length, 1, ask);
    const [{ url, body }] = sent;
    const wire = JSON.stringify(body.input);
    assert.match(url, /\/responses$/, ask);

    // Nothing is stored and nothing is asked for by id: no reference, and none of Gateway's ids at all.
    assert.equal(body.store, false, ask);
    assert.deepEqual(body.input.filter((item) => item.type === 'item_reference'), [], ask);
    for (const id of ['fc_gateway_1', 'fc_gateway_2', 'rs_gateway_1', 'msg_gateway_1']) assert.equal(wire.includes(id), false, ask + ' ' + id);

    // Each call goes with what it was asked and what it returned, in the order they happened. The search
    // Gateway ran is a function call and its output like the others.
    const tools = body.input.filter((item) => item.type === 'function_call' || item.type === 'function_call_output');
    assert.deepEqual(tools.map((item) => [item.type, item.call_id]), [['function_call', 'call_search'], ['function_call_output', 'call_search'], ['function_call', 'call_read'], ['function_call_output', 'call_read']], ask);
    assert.deepEqual([tools[0].name, JSON.parse(tools[0].arguments), JSON.parse(tools[1].output)], ['web_search', search, found], ask);
    assert.deepEqual([tools[2].name, JSON.parse(tools[2].arguments), JSON.parse(tools[3].output)], ['read_account', { domain: 'northfield.example' }, account], ask);
    for (const said of ['Northfield Cargo ships refrigerated cargo.', 'Dana Reyes runs operations.', 'And finance?']) assert.equal(wire.includes(said), true, ask + ' ' + said);

    // Reasoning goes only as encrypted content this key can read back, and each response is asked for its own.
    assert.deepEqual(body.input.filter((item) => item.type === 'reasoning').map((item) => [item.id, item.encrypted_content]), [['rs_direct_1', 'encrypted-on-this-key']], ask);
    assert.equal(body.include.includes('reasoning.encrypted_content'), true, ask);

    // The model and how it is asked are as they were.
    assert.deepEqual([body.model, body.reasoning.effort, body.service_tier], ['gpt-6.2-sol', 'medium', 'ultrafast'], ask);
  }
});

test('only a provider call this request no longer offers is rewritten, and Gateway is asked as before', () => {
  // The signals specialist still has OpenAI's own web search: its saved calls are the adapter's to send.
  assert.deepEqual(portablePrompt(history, new Set(['web_search'])), history);
  // A call saved without its result stays as it is, so no function call goes out unanswered.
  const unanswered = [{ role: 'assistant', content: gatewayStep.content.filter((part) => part.type !== 'tool-result') }];
  assert.deepEqual(portablePrompt(unanswered, new Set()), unanswered);
  // The rewrite: the assistant message ends at the search, its result follows as a tool message, and the rest goes on.
  const rewritten = portablePrompt([gatewayStep], new Set());
  assert.deepEqual(rewritten.map((message) => [message.role, message.content.map((part) => [part.type, part.toolCallId ?? null, part.providerExecuted ?? null])]), [
    ['assistant', [['reasoning', null, null], ['tool-call', 'call_search', false]]],
    ['tool', [['tool-result', 'call_search', null]]],
    ['assistant', [['tool-call', 'call_read', null]]],
  ]);

  // Through Gateway the model is its id and the settings are the same two. No `store` is sent there.
  process.env.RESEARCH_MODEL = 'openai/gpt-6.2-sol';
  assert.deepEqual(agentModel(), { model: 'openai/gpt-6.2-sol', reasoning: 'medium', modelOptions: { providerOptions: { openai: { serviceTier: 'ultrafast' } } } });
});
