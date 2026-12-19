import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  BASELINE_KINDS,
  EVOLUTION_KINDS,
  DEFAULT_KIND_TARGET,
  placesAllowed,
  targetIsDeclared,
  baselineFor,
  describe as describeError,
  emptyEvolvability,
  meetsTarget,
  record,
  regressions,
  targetFor,
  timestamp,
  unmeasured,
  type Measure,
} from '../../src/domain/index.ts';

const measure = (over: Partial<Measure> = {}): Measure => ({
  kind: 'inserting',
  on: 'source',
  what: 'a step that times each query',
  placesChanged: 11,
  slot: 'SLOT-1',
  beside: '',
  takenAt: timestamp('2026-09-25T12:00:00Z'),
  note: '',
  ...over,
});

const put = (measures: readonly Measure[]) =>
  measures.reduce(
    (acc, m) => {
      const next = record(acc, m);
      return next.ok ? next.value : acc;
    },
    emptyEvolvability(),
  );

describe('evolvability', () => {
  test('each kind has a target number, and three of them take a baseline', () => {
    assert.deepEqual([...EVOLUTION_KINDS], ['adding', 'extending', 'inserting', 'rebuilding']);
    assert.deepEqual([...BASELINE_KINDS], ['adding', 'extending', 'inserting']);
    assert.equal(DEFAULT_KIND_TARGET.adding, 0);
    assert.equal(DEFAULT_KIND_TARGET.inserting, 1);
    assert.equal(DEFAULT_KIND_TARGET.rebuilding, 0);
  });

  test('rebuilding is measured on the target only, because the source never used our record', () => {
    const r = record(emptyEvolvability(), measure({ kind: 'rebuilding', on: 'source' }));
    assert.ok(!r.ok);
    assert.match(describeError(r.error), /measured on the target only/);

    const onTarget = record(
      emptyEvolvability(),
      measure({ kind: 'rebuilding', on: 'target', what: 'card_check, deleted and rebuilt', placesChanged: 0 }),
    );
    assert.ok(onTarget.ok);
    assert.ok(meetsTarget(onTarget.value.measures[0]!, {}));
  });

  test('a rebuild that needed a person to answer anything misses the target', () => {
    const r = record(
      emptyEvolvability(),
      measure({ kind: 'rebuilding', on: 'target', what: 'card_check', placesChanged: 2 }),
    );
    assert.ok(r.ok);
    assert.ok(!meetsTarget(r.value.measures[0]!, {}));
  });

  test('rebuilding never shows up as an unmeasured baseline', () => {
    const withBaselines = BASELINE_KINDS.reduce(
      (acc, kind) => {
        const next = record(acc, measure({ kind, on: 'source', slot: 'SLOT-1' }));
        assert.ok(next.ok);
        return next.value;
      },
      emptyEvolvability(),
    );
    assert.deepEqual([...unmeasured(withBaselines)], ['adding', 'extending', 'inserting']);
  });

  test('the framework has defaults and the engineer overrides them', () => {
    // ADR-0005, R-84: the target is the engineer's to specify, and that includes what each kind
    // of evolution may cost in it.
    assert.equal(placesAllowed('adding', {}), 0);
    assert.equal(placesAllowed('adding', { adding: 2 }), 2);
    assert.equal(placesAllowed('rebuilding', { adding: 2 }), 0);

    assert.ok(!targetIsDeclared('adding', {}));
    assert.ok(targetIsDeclared('adding', { adding: 2 }));
    assert.ok(!targetIsDeclared('extending', { adding: 2 }));
  });

  test('a measure is judged against the declared number, not the default', () => {
    const over = measure({ kind: 'adding', on: 'source', placesChanged: 2, slot: '' });
    assert.ok(!meetsTarget(over, {}), 'two places fails the default of zero');
    assert.ok(meetsTarget(over, { adding: 2 }), 'and passes a declared two');
    assert.ok(!meetsTarget(over, { adding: 1 }), 'and fails a declared one');
  });

  test('a declared target of zero is honoured rather than read as absent', () => {
    const one = measure({ kind: 'extending', on: 'source', placesChanged: 1, slot: '' });
    assert.ok(meetsTarget(one, {}), 'one place passes the default of one');
    assert.ok(!meetsTarget(one, { extending: 0 }), 'and fails a declared zero');
    assert.ok(targetIsDeclared('extending', { extending: 0 }));
  });

  test('a baseline is taken once per kind, because it cannot be retaken later', () => {
    const first = record(emptyEvolvability(), measure());
    assert.ok(first.ok);
    const second = record(first.value, measure({ placesChanged: 2 }));
    assert.ok(!second.ok);
    assert.match(JSON.stringify(second.error), /already exists/);
  });

  test('a target measure may be retaken, and the last one counts', () => {
    const e = put([
      measure(),
      measure({ on: 'target', placesChanged: 3, beside: 'the first adapter' }),
      measure({ on: 'target', placesChanged: 1, beside: 'the first adapter' }),
    ]);
    assert.equal(targetFor(e, 'inserting')?.placesChanged, 1);
    assert.equal(baselineFor(e, 'inserting')?.placesChanged, 11);
  });

  test('an inserting measure must name the slot it proves', () => {
    const bad = record(emptyEvolvability(), measure({ slot: '' }));
    assert.ok(!bad.ok);
    assert.match(JSON.stringify(bad.error), /must name the insertion point/);
  });

  test('a measure needs a subject and a whole number of places', () => {
    assert.ok(!record(emptyEvolvability(), measure({ what: '' })).ok);
    assert.ok(!record(emptyEvolvability(), measure({ placesChanged: -1 })).ok);
  });

  test('meeting the target is the comparison, not the raw number', () => {
    assert.ok(meetsTarget(measure({ placesChanged: 1 }), {}));
    assert.ok(!meetsTarget(measure({ placesChanged: 2 }), {}));
    assert.ok(meetsTarget(measure({ kind: 'adding', slot: '', placesChanged: 0 }), {}));
    assert.ok(!meetsTarget(measure({ kind: 'adding', slot: '', placesChanged: 1 }), {}));
  });

  test('a kind with a baseline and no target measure is half an answer', () => {
    const e = put([measure()]);
    assert.deepEqual(unmeasured(e), ['inserting']);
    const both = put([
      measure(),
      measure({ on: 'target', placesChanged: 1, beside: 'the first adapter' }),
    ]);
    assert.deepEqual(unmeasured(both), []);
  });

  test('a target needing more places than the source has got worse', () => {
    const worse = put([measure({ placesChanged: 4 }), measure({ on: 'target', placesChanged: 6, beside: 'the first adapter' })]);
    assert.deepEqual(regressions(worse), ['inserting']);
    const better = put([measure({ placesChanged: 4 }), measure({ on: 'target', placesChanged: 1, beside: 'the first adapter' })]);
    assert.deepEqual(regressions(better), []);
  });

  test('nothing mutates the evolvability it was given', () => {
    const before = put([measure()]);
    const snapshot = JSON.stringify(before);
    record(before, measure({ on: 'target', placesChanged: 1, beside: 'the first adapter' }));
    assert.equal(JSON.stringify(before), snapshot);
  });
});
