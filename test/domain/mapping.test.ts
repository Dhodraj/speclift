import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  contractId,
  mappingProblems,
  summariseMappings,
  type Mapping,
} from '../../src/domain/index.ts';

const mapping = (over: Partial<Mapping> = {}): Mapping => ({
  id: 'MAP-1',
  construct: 'nvl(x, y)',
  from: 'returns y when x is null',
  to: 'coalesce(x, y)',
  hazard: 'nvl evaluates both arguments and coalesce short-circuits',
  assumption: 'testable',
  claim: 'no call site passes a function call as the second argument',
  signature: '',
  affects: [],
  ...over,
});

const known = new Set(['loan_history']);

describe('mappings', () => {
  test('a clean mapping has no problems', () => {
    assert.deepEqual(mappingProblems([mapping()], known), []);
  });

  test('an unclassified assumption is a refusal', () => {
    const found = mappingProblems([mapping({ assumption: '' })], known);
    assert.ok(found.some((p) => /unclassified/.test(p.message)));
  });

  test('a testable assumption needs the claim, as something runnable', () => {
    const found = mappingProblems([mapping({ claim: '' })], known);
    assert.ok(found.some((p) => /needs the claim/.test(p.message)));
  });

  test('an accepted assumption needs a name, because no query can falsify it', () => {
    const found = mappingProblems(
      [mapping({ assumption: 'accepted', claim: 'callers do not rely on it', signature: '' })],
      known,
    );
    assert.ok(found.some((p) => /needs a name against it/.test(p.message)));
  });

  test('construct, from, to and hazard are all required', () => {
    for (const field of ['construct', 'from', 'to', 'hazard'] as const) {
      const found = mappingProblems([mapping({ [field]: '' })], known);
      assert.ok(found.some((p) => p.message === `${field} is required`), field);
    }
  });

  test('affects must name a real contract', () => {
    const found = mappingProblems([mapping({ affects: [contractId('nope')] })], known);
    assert.ok(found.some((p) => /not a contract/.test(p.message)));
  });

  test('a duplicate id is refused', () => {
    assert.ok(
      mappingProblems([mapping(), mapping()], known).some((p) => /duplicate/.test(p.message)),
    );
  });

  test('the summary counts what stands behind each', () => {
    const s = summariseMappings([
      mapping(),
      mapping({ id: 'MAP-2', assumption: 'accepted', signature: 'someone' }),
      mapping({ id: 'MAP-3', assumption: '' }),
    ]);
    assert.deepEqual(s, { total: 3, testable: 1, accepted: 1, unclassified: 1 });
  });
});
