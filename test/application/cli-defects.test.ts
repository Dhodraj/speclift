import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { checks, evidenceWritten, HELP } from '../../src/cli/render.ts';
import { checkId, contractId, type CheckRow } from '../../src/domain/index.ts';
import { fromFixture, type Harness, smokePassed } from '../support/harness.ts';

/** Small defects a port run hit in the CLI, each held by what it should have done (R-70). */

const passMove = (h: Harness, dir: string): void => {
  const evidence = `${h.layout.moves}/${dir}/evidence.md`;
  const e = h.files.read(evidence);
  assert.ok(e.ok);
  h.files.write(evidence, e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'));
  const tasks = `${h.layout.moves}/${dir}/tasks.md`;
  const t = h.files.read(tasks);
  assert.ok(t.ok);
  h.files.write(tasks, t.value.replaceAll('- [ ]', '- [x]'));
};

const row = (over: Partial<CheckRow>): CheckRow => ({
  id: checkId('card_check:a-check-of-ten-is-written-as-x'),
  contract: contractId('card_check'),
  source: '',
  provenance: 'read',
  partition: 'tuned',
  calibration: 'uncalibrated',
  note: '',
  calibratedAgainst: '',
  method: '',
  compared: '',
  batch: '',
  ...over,
});

describe('speclift archive', () => {
  test('accepts the move as a path, speclift/moves/<dir>, as its help says', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    passMove(h, '001-card_check');
    smokePassed(h);
    const r = app.archiveMove(h, 'speclift/moves/001-card_check/');
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
    assert.ok(h.files.exists(`${h.layout.archive}/001-card_check`));
  });

  test('brings the ledger level itself after folding a delta', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    passMove(h, '001-card_check');
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: Found while building\n\nThe system SHALL do it.\n\n' +
        '#### Scenario: a new case\n\n- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b\n',
    );
    smokePassed(h);
    const r = app.archiveMove(h, '001-card_check');
    assert.ok(r.ok);
    assert.deepEqual(r.value.synced?.added.map((x) => x.id), ['card_check:a-new-case']);
    assert.ok(app.readView(h).ledger.rows.some((x) => x.id === 'card_check:a-new-case'));
    assert.match(HELP, /speclift archive <move-dir> +folds the behaviour delta into truth, syncs/);
  });
});

describe('speclift move next', () => {
  test('accepts the move as a path too', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const evidence = `${h.layout.moves}/001-card_check/evidence.md`;
    const e = h.files.read(evidence);
    assert.ok(e.ok);
    h.files.write(evidence, e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: failed'));
    assert.ok(app.startNextAttempt(h, 'speclift/moves/001-card_check').ok);
  });
});

describe('speclift amend --invalidates', () => {
  test('accepts a move id, as its message says', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const p = h.files.read(h.layout.project);
    assert.ok(p.ok);
    h.files.write(h.layout.project, `${p.value}\n<!-- changed -->\n`);
    const named = app.amend(h, { kind: 'change', who: 'Riley', what: 'w', why: 'y', invalidates: ['001-card_check'] });
    assert.ok(named.ok, named.ok ? '' : JSON.stringify(named.error));
    const unknown = app.amend(h, { kind: 'change', who: 'Riley', what: 'w', why: 'y', invalidates: ['009-nothing'] });
    assert.ok(!unknown.ok);
    assert.match(JSON.stringify(unknown.error), /not a check, a contract or a move/);
  });
});

describe('the help and the output say what the commands do', () => {
  test('--calibration is in the help for speclift checks list', () => {
    assert.match(HELP, /speclift checks list[^\n]*\n[^\n]*--calibration calibrated\|uncalibrated\|rejected/);
  });

  test('speclift evidence says it writes the pack and the results file', () => {
    assert.match(HELP, /speclift evidence +write the pack, evidence\/pack\.md, and\s+evidence\/results\.md/);
    const said = evidenceWritten('speclift/evidence/pack.md', 'speclift/evidence/results.md');
    assert.match(said, /wrote speclift\/evidence\/pack\.md/);
    assert.match(said, /wrote speclift\/evidence\/results\.md/);
    const h = fromFixture();
    const built = app.buildEvidence(h, '2026-09-29');
    assert.ok(built.ok);
    assert.equal(built.value.results, `${h.layout.evidence}/results.md`);
  });
});

describe('speclift checks list', () => {
  test('prints "from <source>" only on a row that has a source', () => {
    const summary = app.checkSummary(fromFixture());
    const own = checks([row({})], summary);
    assert.ok(!/\bfrom\b/.test(own.split('\n')[0]!), own);
    const fanned = checks([row({ source: 'fine_amount' })], summary);
    assert.match(fanned, /from fine_amount/);
  });

  test('a ledger read from the fixture prints no empty "from"', () => {
    const h = fromFixture();
    const rows = app.listChecks(h, {});
    assert.ok(rows.ok);
    const text = checks(rows.value, app.checkSummary(h));
    assert.ok(!/from\s{2}/.test(text), 'a "from" with nothing after it');
  });
});
