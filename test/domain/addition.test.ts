import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  ADDITION_KINDS,
  additionProblems,
  contractId,
  isAdditionKind,
  stubsInSlot,
  summariseAdditions,
  type Addition,
} from '../../src/domain/index.ts';

const addition = (over: Partial<Addition> = {}): Addition => ({
  id: 'ADD-1',
  what: 'target/main.ts, the composition root',
  kind: 'scaffolding',
  why: 'SLOT-1 needs one place where an adapter is chosen',
  reachable: false,
  slot: '',
  fromMove: contractId('card_check'),
  ...over,
});

const slots = new Set(['SLOT-1']);

describe('what the target gained that nothing asked for', () => {
  test('only the four kinds are kinds', () => {
    for (const kind of ADDITION_KINDS) assert.ok(isAdditionKind(kind));
    assert.ok(!isAdditionKind('helper'));
    assert.ok(!isAdditionKind(''));
  });

  test('scaffolding out of reach is clean', () => {
    assert.deepEqual(additionProblems([addition()], slots), []);
  });

  test('anything a caller can reach is refused, whatever it is called', () => {
    for (const kind of ['scaffolding', 'double', 'insertion-stub'] as const) {
      const found = additionProblems(
        [addition({ kind, reachable: true, slot: kind === 'insertion-stub' ? 'SLOT-1' : '' })],
        slots,
      );
      const message = found.find((p) => /a caller can reach this/.test(p.message))?.message ?? '';
      assert.match(message, /a capability needs a contract/, kind);
    }
  });

  test('a capability is refused even out of reach, because it is not a port', () => {
    const found = additionProblems([addition({ kind: 'capability' })], slots);
    assert.equal(found.length, 1);
    assert.match(found[0]!.message, /how a port quietly becomes a rewrite/);
  });

  test('an addition with no reason is refused', () => {
    const found = additionProblems([addition({ why: '' })], slots);
    assert.match(found[0]!.message, /indistinguishable from a mistake/);
  });

  test('an insertion stub names the slot it proves, and the slot must exist', () => {
    assert.match(
      additionProblems([addition({ kind: 'insertion-stub' })], slots)[0]!.message,
      /must name the slot it proves/,
    );
    assert.match(
      additionProblems([addition({ kind: 'insertion-stub', slot: 'SLOT-9' })], slots)[0]!.message,
      /not declared/,
    );
    assert.deepEqual(
      additionProblems([addition({ kind: 'insertion-stub', slot: 'SLOT-1' })], slots),
      [],
    );
  });

  test('only an insertion stub may name a slot', () => {
    const found = additionProblems([addition({ kind: 'double', slot: 'SLOT-1' })], slots);
    assert.match(found[0]!.message, /Only an insertion stub proves a slot/);
  });

  test('the stubs standing in a slot can be found, so a measurement can name them', () => {
    const found = stubsInSlot(
      [
        addition({ id: 'ADD-1' }),
        addition({ id: 'ADD-2', kind: 'insertion-stub', slot: 'SLOT-1' }),
        addition({ id: 'ADD-3', kind: 'insertion-stub', slot: 'SLOT-2' }),
      ],
      'SLOT-1',
    );
    assert.deepEqual(
      found.map((a) => a.id),
      ['ADD-2'],
    );
  });

  test('the summary counts what a reviewer needs before anything else', () => {
    const s = summariseAdditions([
      addition(),
      addition({ id: 'ADD-2', kind: 'double', reachable: true }),
      addition({ id: 'ADD-3', kind: 'capability' }),
    ]);
    assert.equal(s.total, 3);
    assert.equal(s.reachable, 1);
    assert.equal(s.byKind.scaffolding, 1);
    assert.equal(s.byKind.capability, 1);
  });
});
