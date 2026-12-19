import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { saveLedger, sealedLogPath } from '../../src/application/ledger-store.ts';
import { maskSealed, open, resultsRequired, timestamp } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * While the held-back partition is sealed, nothing shows or asks for a held-back case
 * (R-75). A run found `speclift checks list` printing every held-back row, a held-back check
 * recalibrated while sealed, and the gate asking for a result on sealed cases it never ran,
 * which it then recorded as "held".
 */

const heldBack = (h: Harness): readonly string[] => {
  const text = h.files.read(h.layout.sealedLedger);
  assert.ok(text.ok);
  return text.value
    .split('\n')
    .filter((l) => l.includes('| held-out |'))
    .map((l) => l.split('|')[1]!.trim());
};

const HELD = 'due_date:an-item-type-with-no-lending-rule';
const TUNED = 'due_date:an-unknown-item-type-answers-with-a-success';

const mentionsAny = (text: string, ids: readonly string[]): readonly string[] =>
  ids.filter((id) => text.includes(id));

describe('speclift checks list while sealed', () => {
  test('never returns a held-back row with no filter', () => {
    const h = fromFixture();
    const listed = app.listChecks(h);
    assert.ok(listed.ok);
    assert.deepEqual(mentionsAny(JSON.stringify(listed.value), heldBack(h)), []);
    assert.ok(listed.value.some((r) => r.id === TUNED));
  });

  test('never returns one filtered by contract or by calibration either', () => {
    const h = fromFixture();
    for (const filter of [{ contract: 'due_date' }, { calibration: 'calibrated' as const }, { includeOrphaned: true }]) {
      const listed = app.listChecks(h, filter);
      assert.ok(listed.ok);
      assert.deepEqual(mentionsAny(JSON.stringify(listed.value), heldBack(h)), [], JSON.stringify(filter));
    }
  });

  test('refuses to list the held-back partition by name', () => {
    const listed = app.listChecks(fromFixture(), { partition: 'held-out' });
    assert.ok(!listed.ok);
  });

  test('returns them once the seal is opened', () => {
    const h = fromFixture();
    const opened = open(app.readView(h).ledger, 'test', 'gate', timestamp('2026-09-29T00:00:00Z'));
    assert.ok(opened.ok);
    assert.ok(saveLedger(h, opened.value).ok);
    const listed = app.listChecks(h, { partition: 'held-out' });
    assert.ok(listed.ok);
    assert.ok(listed.value.some((r) => r.id === HELD));
  });
});

describe('calibrating while sealed', () => {
  test('refuses a held-back check, and changes nothing', () => {
    const h = fromFixture();
    const before = h.files.read(h.layout.sealedLedger);
    const r = app.calibrateCheck(h, { id: HELD, verdict: 'rejected', note: 'why' });
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /sealed/);
    assert.deepEqual(h.files.read(h.layout.sealedLedger), before);
  });

  test('refuses a bulk calibration that includes one', () => {
    const h = fromFixture();
    const r = app.calibrateBulk(h, [
      { id: TUNED, method: 'run', compared: 'the body' },
      { id: HELD, method: 'read Rows.vb:1-9', compared: 'the body' },
    ]);
    assert.ok(!r.ok);
  });
});

describe('results while sealed', () => {
  test('asks for no result on a held-back case, even one a break covers', () => {
    // BRK-2 covers due_date:an-item-type-with-no-lending-rule, which is held back.
    const h = fromFixture();
    const required = resultsRequired(app.readView(h)).map((r) => r.case);
    assert.ok(!required.includes(HELD));
    assert.deepEqual(mentionsAny(required.join('\n'), heldBack(h)), []);
    assert.ok(required.includes('due_date:an-unknown-item-type-answers-with-a-success'));
  });

  test('asks for it as held back once the seal is opened', () => {
    const h = fromFixture();
    const opened = open(app.readView(h).ledger, 'test', 'gate', timestamp('2026-09-29T00:00:00Z'));
    assert.ok(opened.ok);
    assert.ok(saveLedger(h, opened.value).ok);
    assert.ok(resultsRequired(app.readView(h)).some((r) => r.case === HELD && r.kind === 'held-back'));
  });

  test('neither results.md nor the pack names a held-back case', () => {
    const h = fromFixture();
    const built = app.buildEvidence(h, '2026-09-29');
    assert.ok(built.ok);
    const results = h.files.read(`${h.layout.evidence}/results.md`);
    const pack = h.files.read(built.value.path);
    assert.ok(results.ok && pack.ok);
    assert.deepEqual(mentionsAny(results.value, heldBack(h)), []);
    assert.deepEqual(mentionsAny(pack.value, heldBack(h)), []);
    assert.match(pack.value, /\*\*BRK-2\*\*[^]*1 held-back case\(s\), not named while the seal is shut/);
  });

  test('the status blockers do not name one', () => {
    const h = fromFixture();
    assert.deepEqual(mentionsAny(app.reportStatus(h).blockers.join('\n'), heldBack(h)), []);
    const ledger = app.readView(h).ledger;
    assert.equal(maskSealed(ledger, `checks.md#${HELD}: waits`), 'checks.md#a held-back case: waits');
  });
});

describe('the calibration log while sealed', () => {
  test('holds no held-back id, and the lines come back in order when the seal is opened', () => {
    const h = fromFixture();
    const log = (): string => {
      const t = h.files.read(h.layout.calibrationLog);
      assert.ok(t.ok);
      return t.value;
    };
    assert.deepEqual(mentionsAny(log(), heldBack(h)), []);

    const opened = open(app.readView(h).ledger, 'test', 'gate', timestamp('2026-09-29T00:00:00Z'));
    assert.ok(opened.ok);
    assert.ok(saveLedger(h, opened.value).ok);
    const merged = log();
    assert.ok(merged.includes(`\`${HELD}\``));
    const times = merged.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.split(' ')[1]!);
    assert.deepEqual(times, [...times].sort());
    const apart = h.files.read(sealedLogPath(h.layout));
    assert.ok(apart.ok);
    assert.ok(!apart.value.includes(HELD));
  });

  test('sealing moves every line naming a held-back check out of the log', () => {
    const h = fromFixture();
    const view = app.readView(h);
    // Unseal in memory, which merges the lines back, then seal for real.
    assert.ok(saveLedger(h, { ...view.ledger, seal: { ...view.ledger.seal, sealedAt: '' } }).ok);
    const unsealed = h.files.read(h.layout.calibrationLog);
    assert.ok(unsealed.ok && unsealed.value.includes(HELD));
    assert.ok(app.sealPartition(h).ok);
    const sealed = h.files.read(h.layout.calibrationLog);
    assert.ok(sealed.ok);
    assert.deepEqual(mentionsAny(sealed.value, heldBack(h)), []);
  });
});
