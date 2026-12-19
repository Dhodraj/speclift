/** The ledger, tested without a filesystem. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  calibrate,
  contractId,
  deriveCheckId,
  emptyLedger,
  isOpen,
  isSealed,
  list,
  open,
  seal,
  summarise,
  sync,
  timestamp,
  type Ledger,
  type Scenario,
} from '../../src/domain/index.ts';
import { countingHash } from '../support/harness.ts';

const hash = (input: string): string => countingHash.digest(input);
const now = timestamp('2026-09-25T12:00:00Z');

const scenario = (contract: string, title: string, over: Partial<Scenario> = {}): Scenario => ({
  id: deriveCheckId(contractId(contract), title),
  contract: contractId(contract),
  requirement: 'R',
  title,
  slug: title.toLowerCase().replace(/\s+/g, '-'),
  provenance: 'read',
  source: '',
  evidence: '',
  when: ['x'],
  then: ['y'],
  who: [],
  where: [],
  why: '',
  affects: [],
  bindings: [],
  mappings: [],
  blockedBy: [],
  deferredTo: [],
  paths: [],
  supersedes: '',
  supersededBy: '',
  attempt: 0,
  ...over,
});

/** Evidence for accepting a case read from code: the code read again, at named lines. */
const READ_AGAIN = { method: 'read Source.vb:10-20', compared: 'the branch the case describes' };

const seeded = (scenarios: readonly Scenario[], owners: readonly string[] = ['a']): Ledger =>
  sync({
    ledger: { ...emptyLedger(), seal: { ...emptyLedger().seal, salt: 'salt' } },
    scenarios,
    salt: 'salt',
    fraction: 0.25,
    owners: new Set(owners),
    hash,
  }).ledger;

const calibrateAll = (ledger: Ledger): Ledger =>
  ledger.rows.reduce((acc, row) => {
    const next = calibrate(acc, row.id, 'calibrated', '', 'vtest', READ_AGAIN);
    return next.ok ? next.value : acc;
  }, ledger);

describe('sync', () => {
  test('gives every scenario a row', () => {
    const ledger = seeded([scenario('a', 'one'), scenario('a', 'two')]);
    assert.deepEqual(ledger.rows.map((r) => r.id).sort(), ['a:one', 'a:two']);
  });

  test('fans a case out to every contract it affects that has a document', () => {
    const ledger = seeded([scenario('a', 'shared', { affects: ['b', 'nodoc'] })], ['a', 'b']);
    assert.deepEqual(ledger.rows.map((r) => r.id).sort(), ['a:shared', 'b:shared']);
    assert.equal(ledger.rows.find((r) => r.contract === 'b')?.source, 'a');
  });

  test('puts a deferred case on the bar of the contract it waits for, and off its own', () => {
    // A substrate moved first had cases on its bar that needed operations not yet moved.
    const ledger = seeded([scenario('a', 'needs b', { deferredTo: ['b'] })], ['a', 'b']);
    assert.deepEqual(
      ledger.rows.map((r) => [r.id, r.contract, r.source]),
      [['b:needs-b', 'b', 'a']],
    );
  });

  test('leaves a deferred case on its own contract when the one it names has no document', () => {
    const ledger = seeded([scenario('a', 'needs z', { deferredTo: ['z'] })], ['a']);
    assert.deepEqual(ledger.rows.map((r) => r.id), ['a:needs-z']);
  });

  test('a case both deferred and affecting others is on every other bar, once each', () => {
    const ledger = seeded([scenario('a', 'both', { deferredTo: ['b'], affects: ['b', 'c'] })], ['a', 'b', 'c']);
    assert.deepEqual(ledger.rows.map((r) => r.id).sort(), ['b:both', 'c:both']);
  });

  test('keeps a calibration verdict across a resync', () => {
    const first = seeded([scenario('a', 'one')]);
    const marked = calibrate(first, deriveCheckId(contractId('a'), 'one'), 'rejected', 'why', 'vtest');
    assert.ok(marked.ok);
    const again = sync({
      ledger: marked.value,
      scenarios: [scenario('a', 'one')],
      salt: 'salt',
      fraction: 0.25,
      owners: new Set(['a']),
      hash,
    }).ledger;
    assert.equal(again.rows[0]?.calibration, 'rejected');
    assert.equal(again.rows[0]?.note, 'why');
  });

  test('marks a vanished scenario orphaned rather than removing it', () => {
    const first = seeded([scenario('a', 'one'), scenario('a', 'two')]);
    const report = sync({
      ledger: first,
      scenarios: [scenario('a', 'one')],
      salt: 'salt',
      fraction: 0.25,
      owners: new Set(['a']),
      hash,
    });
    assert.deepEqual(report.orphaned.map((r) => r.id), ['a:two']);
    assert.equal(report.ledger.rows.length, 2, 'a check that existed is part of how the port went');
    const visible = list(report.ledger, {});
    assert.ok(visible.ok);
    assert.deepEqual(visible.value.map((r) => r.id), ['a:one']);
  });

  test('does not mutate the ledger it was given', () => {
    const before = seeded([scenario('a', 'one')]);
    const snapshot = JSON.stringify(before);
    sync({
      ledger: before,
      scenarios: [scenario('a', 'two')],
      salt: 'salt',
      fraction: 0.25,
      owners: new Set(['a']),
      hash,
    });
    assert.equal(JSON.stringify(before), snapshot);
  });
});

describe('calibration', () => {
  test('a rejection needs a reason', () => {
    const ledger = seeded([scenario('a', 'one')]);
    const rejected = calibrate(ledger, deriveCheckId(contractId('a'), 'one'), 'rejected', '', 'vtest');
    assert.ok(!rejected.ok);
    assert.match(JSON.stringify(rejected.error), /needs a reason/);
  });

  test('an unknown check refuses', () => {
    const rejected = calibrate(seeded([]), deriveCheckId(contractId('a'), 'x'), 'calibrated', '', 'vtest');
    assert.ok(!rejected.ok);
  });
});

describe('the seal', () => {
  test('refuses while a held-back check is uncalibrated', () => {
    const ledger = seeded(
      Array.from({ length: 30 }, (_, i) => scenario('a', `case ${i}`)),
    );
    const result = seal(ledger, now, hash);
    assert.ok(!result.ok);
    assert.match(JSON.stringify(result.error), /Calibrate before sealing/);
  });

  test('refuses without a salt', () => {
    const ledger = { ...emptyLedger(), rows: [] };
    assert.ok(!seal(ledger, now, hash).ok);
  });

  test('refuses when nothing is held back', () => {
    const ledger = {
      ...emptyLedger(),
      seal: { ...emptyLedger().seal, salt: 'salt' },
      rows: [],
    };
    const result = seal(ledger, now, hash);
    assert.ok(!result.ok);
    assert.match(JSON.stringify(result.error), /nothing in the held-back partition/);
  });

  test('seals once, and records a digest', () => {
    const ledger = calibrateAll(
      seeded(Array.from({ length: 30 }, (_, i) => scenario('a', `case ${i}`))),
    );
    const sealed = seal(ledger, now, hash);
    assert.ok(sealed.ok);
    assert.ok(isSealed(sealed.value));
    assert.match(sealed.value.seal.digest, /^sha256:[0-9a-f]{16}$/);
    assert.ok(!seal(sealed.value, now, hash).ok, 'sealing twice refuses');
  });

  test('reading the held-back partition refuses once sealed, and is recorded once opened', () => {
    const ledger = calibrateAll(
      seeded(Array.from({ length: 30 }, (_, i) => scenario('a', `case ${i}`))),
    );
    const sealed = seal(ledger, now, hash);
    assert.ok(sealed.ok);

    const blocked = list(sealed.value, { partition: 'held-out' });
    assert.ok(!blocked.ok);
    assert.equal(blocked.error.kind, 'sealed');

    const opened = open(sealed.value, 'a-person', 'gate', now);
    assert.ok(opened.ok);
    assert.ok(isOpen(opened.value));
    assert.equal(opened.value.seal.openings[0]?.who, 'a-person');

    const allowed = list(opened.value, { partition: 'held-out' });
    assert.ok(allowed.ok && allowed.value.length > 0);
  });

  test('opening needs a name, and refuses on an unsealed partition', () => {
    const ledger = seeded([scenario('a', 'one')]);
    assert.ok(!open(ledger, '', 'gate', now).ok);
    assert.ok(!open(ledger, 'someone', 'gate', now).ok);
  });

  test('a second opening is appended, never hidden', () => {
    const ledger = calibrateAll(
      seeded(Array.from({ length: 30 }, (_, i) => scenario('a', `case ${i}`))),
    );
    const sealed = seal(ledger, now, hash);
    assert.ok(sealed.ok);
    const once = open(sealed.value, 'first', 'gate', now);
    assert.ok(once.ok);
    const twice = open(once.value, 'second', 'again', now);
    assert.ok(twice.ok);
    assert.equal(twice.value.seal.openings.length, 2);
  });
});

describe('the summary', () => {
  test('counts live rows only, and reports the seal', () => {
    const ledger = calibrateAll(
      seeded(Array.from({ length: 20 }, (_, i) => scenario('a', `case ${i}`))),
    );
    const s = summarise(ledger);
    assert.equal(s.total, 20);
    assert.equal(s.calibrated, 20);
    assert.equal(s.uncalibrated, 0);
    assert.equal(s.tuned + s.heldOut, s.total);
    assert.equal(s.sealed, false);
  });
});

describe('the held-back set is drawn within each requirement', () => {
  // Drawn across the whole port, a seal can hold back requirements whole,
  // because most have one case. The brief drops such a requirement whole, so the builder never
  // learned it existed and the gate would have measured the port against it anyway.
  const drawnWith = (scenarios: readonly Scenario[], fraction: number): Ledger =>
    sync({
      ledger: { ...emptyLedger(), seal: { ...emptyLedger().seal, salt: 'salt' } },
      scenarios,
      salt: 'salt',
      fraction,
      owners: new Set(['a', 'b']),
      hash,
    }).ledger;

  const heldIn = (ledger: Ledger, ids: readonly string[]): number =>
    ledger.rows.filter((r) => ids.includes(r.id as string) && r.partition === 'held-out').length;

  test('the only case of a requirement is never held back', () => {
    const only = Array.from({ length: 40 }, (_, i) =>
      scenario('a', `case ${i}`, { requirement: `R${i}` }),
    );
    const ledger = drawnWith(only, 0.9);
    assert.equal(ledger.rows.filter((r) => r.partition === 'held-out').length, 0);
  });

  test('no requirement loses every case to the seal, even at a fraction of one', () => {
    const pairs = Array.from({ length: 30 }, (_, i) => [
      scenario('a', `first ${i}`, { requirement: `R${i}` }),
      scenario('a', `second ${i}`, { requirement: `R${i}` }),
    ]);
    const ledger = drawnWith(pairs.flat(), 1);
    for (const [first, second] of pairs) {
      assert.equal(heldIn(ledger, [first!.id, second!.id]), 1, first!.requirement);
    }
  });

  test('the draw still holds cases back where a requirement has room', () => {
    const wide = Array.from({ length: 20 }, (_, i) =>
      Array.from({ length: 4 }, (_, j) => scenario('a', `case ${i} ${j}`, { requirement: `R${i}` })),
    ).flat();
    const held = drawnWith(wide, 0.25).rows.filter((r) => r.partition === 'held-out').length;
    assert.ok(held > 0, 'a stratified draw that holds nothing back measures nothing');
  });

  test('a counterexample counts as the tuned case of its requirement', () => {
    const cases = Array.from({ length: 20 }, (_, i) => [
      scenario('a', `recorded ${i}`, { requirement: `R${i}` }),
      scenario('a', `counter ${i}`, { requirement: `R${i}`, provenance: 'counterexample' }),
    ]);
    const ledger = drawnWith(cases.flat(), 1);
    for (const [recorded, counter] of cases) {
      assert.equal(heldIn(ledger, [recorded!.id]), 1, recorded!.requirement);
      assert.equal(heldIn(ledger, [counter!.id]), 0, counter!.requirement);
    }
  });

  test('a borrowed case is drawn within its source requirement', () => {
    const lone = Array.from({ length: 30 }, (_, i) =>
      scenario('a', `shared ${i}`, { requirement: `R${i}`, affects: ['b'] }),
    );
    const ledger = drawnWith(lone, 0.9);
    const borrowed = ledger.rows.filter((r) => (r.contract as string) === 'b');
    assert.equal(borrowed.length, 30);
    assert.ok(borrowed.every((r) => r.partition === 'tuned'));
  });
});
