/** The hasher is an adapter, so how well it spreads is its property and not the domain's. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { partitionFor } from '../../src/domain/index.ts';
import { nodeHasher } from '../../src/adapters/node-hasher.ts';

const hash = (input: string): string => nodeHasher.digest(input);

test('sha256 is hex and stable', () => {
  assert.match(hash('a'), /^[0-9a-f]{64}$/);
  assert.equal(hash('a'), hash('a'));
  assert.notEqual(hash('a'), hash('b'));
});

test('the partition lands near the declared fraction', () => {
  for (const fraction of [0.1, 0.25, 0.5] as const) {
    const ids = Array.from({ length: 600 }, (_, i) => `c:case-${i}`);
    const held = ids.filter((id) => partitionFor(hash, 'salt', id, fraction) === 'held-out').length;
    const expected = 600 * fraction;
    assert.ok(
      Math.abs(held - expected) < expected * 0.35,
      `fraction ${fraction}: expected about ${expected}, got ${held}`,
    );
  }
});
