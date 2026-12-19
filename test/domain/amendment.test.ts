import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  append,
  describe as describeError,
  emptyLog,
  isAmendmentKind,
  latest,
  recordedVersion,
  staleness,
  timestamp,
  wasRecorded,
  type Amendment,
  type AmendmentLog,
} from '../../src/domain/index.ts';

const entry = (over: Partial<Amendment> = {}): Amendment => ({
  kind: 'initial',
  from: '',
  to: 'v1111111111',
  at: timestamp('2026-09-25T12:00:00Z'),
  who: 'Sam',
  what: 'the declaration as approved',
  why: 'establishing the version everything downstream is measured against',
  // A change must say what it invalidated; the tests that are not about that say nothing.
  invalidated: over.kind === undefined || over.kind === 'initial' ? [] : ['nothing'],
  ...over,
});

const logOf = (...entries: readonly Amendment[]): AmendmentLog => ({ entries });

const unwrap = (r: ReturnType<typeof append>): AmendmentLog => {
  assert.ok(r.ok, r.ok ? '' : describeError(r.error));
  return r.value;
};

describe('amendments', () => {
  test('only the three kinds are kinds', () => {
    assert.ok(isAmendmentKind('initial'));
    assert.ok(isAmendmentKind('change'));
    assert.ok(isAmendmentKind('withdrawal'));
    assert.ok(!isAmendmentKind('revision'));
  });

  test('an empty log records no version', () => {
    assert.equal(recordedVersion(emptyLog()), '');
    assert.equal(latest(emptyLog()), undefined);
  });

  test('the initial version is recorded once', () => {
    const first = unwrap(append(emptyLog(), entry()));
    assert.equal(recordedVersion(first), 'v1111111111');

    const again = append(first, entry({ to: 'v2222222222' }));
    assert.ok(!again.ok);
    assert.match(describeError(again.error), /recorded once/);
  });

  test('the first entry is the initial version, so a change has something to be a change from', () => {
    const r = append(emptyLog(), entry({ kind: 'change', from: '', to: 'v1111111111' }));
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /the log is empty, so the first entry is the initial version/);
  });

  test('an amendment with no reason is refused', () => {
    const r = append(emptyLog(), entry({ why: '' }));
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /needs a reason/);
  });

  test('an amendment that does not say what changed is refused', () => {
    const r = append(emptyLog(), entry({ what: '' }));
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /what changed/);
  });

  test('an amendment with no target version is refused', () => {
    const r = append(emptyLog(), entry({ to: '' }));
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /version it moves to/);
  });

  test('a withdrawal must name what it invalidated', () => {
    const first = unwrap(append(emptyLog(), entry()));
    const r = append(
      first,
      entry({ kind: 'withdrawal', from: 'v1111111111', to: 'v3333333333', invalidated: [] }),
    );
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /what it invalidated/);

    const named = append(
      first,
      entry({
        kind: 'withdrawal',
        from: 'v1111111111',
        to: 'v3333333333',
        invalidated: ['SC-card_check-0001'],
      }),
    );
    assert.ok(named.ok);
  });

  test('the chain has to be unbroken', () => {
    const first = unwrap(append(emptyLog(), entry()));
    const r = append(first, entry({ kind: 'change', from: 'v9999999999', to: 'v4444444444' }));
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /leaves version 'v9999999999' and the log is at 'v1111111111'/);
  });

  test('every recorded version can be placed later', () => {
    const log = unwrap(
      append(
        unwrap(append(emptyLog(), entry())),
        entry({ kind: 'change', from: 'v1111111111', to: 'v2222222222' }),
      ),
    );
    assert.ok(wasRecorded(log, 'v1111111111'));
    assert.ok(wasRecorded(log, 'v2222222222'));
    assert.ok(!wasRecorded(log, 'v5555555555'));
  });
});

describe('staleness', () => {
  test('nothing can be told from anything until the initial version is recorded', () => {
    const problems = staleness(emptyLog(), 'v1111111111', []);
    assert.equal(problems.length, 1);
    assert.equal(problems[0]?.where, 'amendments.md');
    assert.match(problems[0]?.message ?? '', /no version is recorded/);
  });

  test('a silent edit to the declaration is reported', () => {
    const problems = staleness(logOf(entry()), 'v9be7918382', []);
    assert.equal(problems[0]?.where, 'project.md');
    assert.match(problems[0]?.message ?? '', /was changed and no amendment says what or why/);
  });

  test('a reference against the current version is not stale', () => {
    const problems = staleness(logOf(entry()), 'v1111111111', [
      { where: 'checks.md#SC-card_check-0001', version: 'v1111111111', names: ['SC-card_check-0001'] },
      { where: 'checks.md#SC-card_check-0002', version: '', names: ['SC-card_check-0002'] },
    ]);
    assert.deepEqual(problems, []);
  });

  const changed = (invalidated: readonly string[]): AmendmentLog =>
    logOf(entry(), entry({ kind: 'change', from: 'v1111111111', to: 'v2222222222', invalidated }));
  const ref = { where: 'checks.md#c:case', version: 'v1111111111', names: ['c:case', 'c'] };

  test('a reference an amendment names asks for confirmation, not invalidation', () => {
    for (const named of [['c:case'], ['c'], ['c:other', 'c:case']]) {
      const problems = staleness(changed(named), 'v2222222222', [ref]);
      assert.equal(problems.length, 1, named.join());
      assert.match(problems[0]?.message ?? '', /Confirm it still holds or redo it/);
    }
  });

  test('a reference no amendment names is not asked about again', () => {
    // Every amendment used to mark every older calibration stale. Reconfirming six unrelated
    // verdicts twice in a day is how people learn to reconfirm without reading.
    assert.deepEqual(staleness(changed(['nothing']), 'v2222222222', [ref]), []);
    assert.deepEqual(staleness(changed(['d:case', 'd']), 'v2222222222', [ref]), []);
  });

  test('a reference with no version is held against every amendment that names it', () => {
    // A calibration recorded before versions existed is still checked.
    const noVersion = { ...ref, version: '' };
    assert.equal(staleness(changed(['c']), 'v2222222222', [noVersion]).length, 1);
    assert.match(staleness(changed(['c']), 'v2222222222', [noVersion])[0]?.message ?? '', /before versions were recorded/);
    assert.deepEqual(staleness(changed(['nothing']), 'v2222222222', [noVersion]), []);
    // The initial entry never takes anything back.
    assert.deepEqual(staleness(logOf(entry()), 'v1111111111', [noVersion]), []);
  });

  test('an amendment that never said what it invalidated rules nothing out', () => {
    const problems = staleness(changed([]), 'v2222222222', [ref]);
    assert.equal(problems.length, 1);
  });

  test('a change must say what it invalidated, and nothing is not a list item', () => {
    const first = unwrap(append(emptyLog(), entry()));
    const silent = append(first, entry({ kind: 'change', from: 'v1111111111', to: 'v2', invalidated: [] }));
    assert.ok(!silent.ok);
    assert.match(describeError(silent.error), /must say what it invalidated/);
    const mixed = append(
      first,
      entry({ kind: 'change', from: 'v1111111111', to: 'v2', invalidated: ['nothing', 'c:case'] }),
    );
    assert.ok(!mixed.ok);
    assert.ok(append(first, entry({ kind: 'withdrawal', from: 'v1111111111', to: 'v2', invalidated: ['nothing'] })).ok);
  });

  test('a reference against a version that was never recorded cannot be placed', () => {
    const problems = staleness(logOf(entry()), 'v1111111111', [
      { where: 'checks.md#SC-card_check-0001', version: 'v7777777777', names: [] },
    ]);
    assert.match(problems[0]?.message ?? '', /never a recorded version/);
  });
});
