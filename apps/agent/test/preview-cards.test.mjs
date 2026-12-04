// The offline browser rehearsal (`npm run preview`) and the model stand-in still read the fictional
// packets in lib/cards.mjs. The Slack channel does not: it shows the saved account record
// (test/slack-account.test.mjs). This keeps the packets' own navigation whole for as long as they exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { accounts, brief, detail, progress } from '../lib/cards.mjs';

test('in the preview packets, every displayed button has a matching account-specific view', () => {
  for (const key of Object.keys(accounts)) {
    const queue = [brief(key)];
    const visited = new Set();
    while (queue.length) {
      const card = queue.pop();
      assert.ok(card.text);
      for (const block of card.blocks.filter((b) => b.type === 'actions')) {
        for (const button of block.elements) {
          if (visited.has(button.action_id)) continue;
          visited.add(button.action_id);
          const target = detail(button.value, button.action_id.slice(4));
          assert.ok(target, button.action_id);
          queue.push(target);
        }
      }
    }
    assert.ok(visited.has('lab_evidence'));
    assert.equal(visited.has('lab_shorter'), key === 'arcwell');
  }
  assert.equal(detail('meridian', 'email'), null);
  assert.equal(detail('__proto__', 'email'), null);
  assert.equal(progress('arcwell', 1, true).blocks[0].tasks[1].status, 'error');
});
