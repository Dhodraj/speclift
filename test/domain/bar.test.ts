import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  ORPHANED,
  barFor,
  barIsEmpty,
  borrowedOnBar,
  checkId,
  contractId,
  excludedFromBar,
  visibleOnBar,
  type Calibration,
  type CheckRow,
  type Excuse,
  type Ledger,
  type Partition,
} from '../../src/domain/index.ts';

const row = (
  slug: string,
  over: {
    partition?: Partition;
    calibration?: Calibration;
    source?: string;
    note?: string;
    contract?: string;
  } = {},
): CheckRow => ({
  id: checkId(`${over.contract ?? 'c'}:${slug}`),
  contract: contractId(over.contract ?? 'c'),
  source: over.source ?? '',
  provenance: 'read',
  partition: over.partition ?? 'tuned',
  calibration: over.calibration ?? 'calibrated',
  note: over.note ?? '',
  calibratedAgainst: '',
  method: '',
  compared: '',
  batch: '',
});

const ledgerOf = (...rows: readonly CheckRow[]): Ledger => ({
  seal: {
    fraction: 0.25,
    salt: 's',
    sealedAt: '2026-09-28T00:00:00Z',
    heldOutCount: 0,
    digest: '',
    openings: [],
  },
  rules: [],
  rows,
});

/** One row in every state, so the partition is exercised end to end. */
const every = ledgerOf(
  row('agrees'),
  row('borrowed', { source: 'other' }),
  row('excused'),
  row('sealed', { partition: 'held-out' }),
  row('sealed-and-excused', { partition: 'held-out' }),
  row('rejected', { calibration: 'rejected' }),
  row('rejected-and-excused', { calibration: 'rejected' }),
  row('untried', { calibration: 'uncalibrated' }),
  row('gone', { note: ORPHANED }),
  row('elsewhere', { contract: 'other' }),
);

const excuses: readonly Excuse[] = [
  {
    id: 'BRK-1',
    covers: ['c:excused', 'c:sealed-and-excused', 'c:rejected-and-excused'],
    expect: 'the target does otherwise',
  },
];

describe('the bar', () => {
  test('every row for the contract lands in exactly one bucket', () => {
    // This is the property that makes a fifth wrong derivation impossible. Total: no row
    // for the contract is missing. Disjoint: none appears twice.
    const bar = barFor(every, contractId('c'), excuses);
    const placed = [
      ...bar.must.map((r) => r.id),
      ...bar.mustDiffer.map((d) => d.row.id),
      ...bar.excluded.map((e) => e.row.id),
    ].map(String);

    const expected = every.rows.filter((r) => r.contract === 'c').map((r) => String(r.id));
    assert.deepEqual([...placed].sort(), [...expected].sort(), 'total');
    assert.equal(new Set(placed).size, placed.length, 'disjoint');
  });

  test('a row for another contract is not on this bar at all', () => {
    const bar = barFor(every, contractId('c'), excuses);
    assert.ok(!visibleOnBar(bar).has('other:elsewhere'));
    assert.ok(!bar.excluded.some((e) => String(e.row.id) === 'other:elsewhere'));
  });

  test('what the target must agree with, and what it must differ from', () => {
    const bar = barFor(every, contractId('c'), excuses);
    assert.deepEqual(
      bar.must.map((r) => String(r.id)),
      ['c:agrees', 'c:borrowed'],
    );
    assert.deepEqual(
      bar.mustDiffer.map((d) => [String(d.row.id), d.by]),
      [['c:excused', [{ id: 'BRK-1', expect: 'the target does otherwise' }]]],
    );
  });

  test('a case two breaks cover keeps both, in the order they are declared (R-90)', () => {
    // The bar kept one break per case, so a brief showed only the last break's `expect` and a
    // target could be built to that break alone.
    const two: readonly Excuse[] = [
      { id: 'BRK-1', covers: ['c:excused'], expect: 'three fraction digits' },
      { id: 'BRK-3', covers: ['c:excused', 'c:excused'], expect: 'the year moves 1900 later' },
    ];
    const bar = barFor(ledgerOf(row('excused')), contractId('c'), two);
    assert.deepEqual(bar.mustDiffer.map((d) => [String(d.row.id), d.by]), [
      [
        'c:excused',
        [
          { id: 'BRK-1', expect: 'three fraction digits' },
          { id: 'BRK-3', expect: 'the year moves 1900 later' },
        ],
      ],
    ]);
  });

  test('the sealed partition never reaches the builder, even when a break covers it', () => {
    // The brief once printed every held-back case. The excused list is a second route to
    // the builder and the sealed partition has to be closed on that one too.
    const bar = barFor(every, contractId('c'), excuses);
    assert.ok(!visibleOnBar(bar).has('c:sealed'));
    assert.ok(!visibleOnBar(bar).has('c:sealed-and-excused'));
    assert.equal(excludedFromBar(bar, 'held-out'), 2);
  });

  test('a check that has not earned trust verifies neither agreement nor a difference', () => {
    const bar = barFor(every, contractId('c'), excuses);
    assert.ok(!visibleOnBar(bar).has('c:rejected-and-excused'));
    assert.equal(excludedFromBar(bar, 'rejected'), 2);
    assert.equal(excludedFromBar(bar, 'uncalibrated'), 1);
    assert.equal(excludedFromBar(bar, 'orphaned'), 1);
  });

  test('a borrowed case is on the bar, and says so', () => {
    const bar = barFor(every, contractId('c'), excuses);
    assert.deepEqual(
      borrowedOnBar(bar).map((r) => String(r.id)),
      ['c:borrowed'],
    );
  });

  test('a bar is empty only when nothing is left in either direction', () => {
    // The gate used to refuse only when every check was rejected. A contract whose every
    // check was held back or excused was verified against nothing and passed.
    const allHeld = ledgerOf(row('a', { partition: 'held-out' }), row('b', { partition: 'held-out' }));
    assert.ok(barIsEmpty(barFor(allHeld, contractId('c'), [])));

    const allExcused = ledgerOf(row('a'), row('b'));
    const both: Excuse = { id: 'BRK-1', covers: ['c:a', 'c:b'], expect: 'x' };
    assert.ok(!barIsEmpty(barFor(allExcused, contractId('c'), [both])), 'a difference is a check');

    assert.ok(!barIsEmpty(barFor(ledgerOf(row('a')), contractId('c'), [])));
  });
});
