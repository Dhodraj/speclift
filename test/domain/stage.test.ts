import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { STAGES, inForce, isStage, stageIndex } from '../../src/domain/index.ts';

describe('stages', () => {
  test('run in order, earliest first', () => {
    assert.deepEqual([...STAGES], ['assess', 'declare', 'port', 'gate']);
    assert.ok(stageIndex('assess') < stageIndex('gate'));
  });

  test('a rule is in force at its own stage and every later one', () => {
    assert.ok(inForce('assess', 'assess'));
    assert.ok(inForce('assess', 'gate'));
    assert.ok(!inForce('gate', 'assess'));
    assert.ok(!inForce('declare', 'assess'));
  });

  test('only the four are stages', () => {
    assert.ok(isStage('declare'));
    assert.ok(!isStage('plan'));
  });
});
