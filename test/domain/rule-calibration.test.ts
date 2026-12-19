import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  calibrateRule,
  needsReason,
  ruleUsable,
  summariseRules,
  syncRules,
  type Invariant,
  type RuleRow,
} from '../../src/domain/index.ts';

const invariant = (id: string): Invariant => ({
  id,
  statement: 'SHALL.',
  howChecked: 'grep',
  forbids: '',
});

describe('rule calibration', () => {
  test('gives every declared rule a row', () => {
    const report = syncRules([], [invariant('INV-1'), invariant('INV-2')]);
    assert.deepEqual(report.rows.map((r) => r.id), ['INV-1', 'INV-2']);
    assert.deepEqual(report.added, ['INV-1', 'INV-2']);
    assert.ok(report.rows.every((r) => r.verdict === 'uncalibrated'));
  });

  test('keeps a verdict across a resync, and drops a rule that is gone', () => {
    const first = syncRules([], [invariant('INV-1'), invariant('INV-2')]).rows;
    const marked = calibrateRule(first, 'INV-1', 'holds', '');
    assert.ok(marked.ok);
    const again = syncRules(marked.value, [invariant('INV-1')]);
    assert.equal(again.rows[0]?.verdict, 'holds');
    assert.deepEqual(again.orphaned, ['INV-2']);
  });

  test('an amended rule returns to uncalibrated, because the verdict was about another rule', () => {
    const rows: readonly RuleRow[] = [{ id: 'INV-1', verdict: 'amended', note: 'was too broad' }];
    assert.equal(syncRules(rows, [invariant('INV-1')]).rows[0]?.verdict, 'uncalibrated');
  });

  test('higher-bar and amended each need a reason', () => {
    const rows = syncRules([], [invariant('INV-1')]).rows;
    assert.ok(needsReason('higher-bar'));
    assert.ok(needsReason('amended'));
    assert.ok(!needsReason('holds'));
    assert.ok(!calibrateRule(rows, 'INV-1', 'higher-bar', '').ok);
    assert.ok(!calibrateRule(rows, 'INV-1', 'amended', '').ok);
    assert.ok(calibrateRule(rows, 'INV-1', 'holds', '').ok);
  });

  test('an unknown rule refuses', () => {
    assert.ok(!calibrateRule([], 'INV-9', 'holds', '').ok);
  });

  test('holds, higher-bar and vacuous may all enforce; uncalibrated may not', () => {
    assert.ok(ruleUsable({ id: 'a', verdict: 'holds', note: '' }));
    assert.ok(ruleUsable({ id: 'a', verdict: 'higher-bar', note: 'x' }));
    assert.ok(ruleUsable({ id: 'a', verdict: 'vacuous', note: '' }));
    assert.ok(!ruleUsable({ id: 'a', verdict: 'uncalibrated', note: '' }));
    assert.ok(!ruleUsable({ id: 'a', verdict: 'amended', note: 'x' }));
  });

  test('the summary counts every verdict', () => {
    const s = summariseRules([
      { id: 'a', verdict: 'holds', note: '' },
      { id: 'b', verdict: 'higher-bar', note: 'x' },
      { id: 'c', verdict: 'vacuous', note: '' },
      { id: 'd', verdict: 'uncalibrated', note: '' },
    ]);
    assert.deepEqual(s, { total: 4, holds: 1, higherBar: 1, amended: 0, vacuous: 1, uncalibrated: 1 });
  });
});
