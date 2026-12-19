import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import {
  confidenceReport,
  MODIFIERS,
  SCORE_TABLE,
  scoreOf,
  sealedIds,
  TIERS,
  type Behaviour,
} from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * Confidence is computed from evidence, never estimated (R-81). Each tier and each modifier is
 * reached here by changing the evidence in the fixture, the way an engineer would, and reading
 * the score back.
 */

const behaviour = (h: Harness, kind: Behaviour['kind'], id: string, contract?: string): Behaviour => {
  const report = confidenceReport(app.readView(h));
  const found = report.operations
    .filter((o) => contract === undefined || o.contract === contract)
    .flatMap((o) => o.all)
    .find((b) => b.kind === kind && b.id === id);
  assert.ok(found, `${kind} ${id} is scored`);
  return found;
};

const edit = (h: Harness, path: string, from: string | RegExp, to: string): void => {
  const text = h.files.read(path);
  assert.ok(text.ok);
  const next = text.value.replace(from, to);
  assert.notEqual(next, text.value, `nothing to replace in ${path}`);
  h.files.write(path, next);
};

/** Take a contract's move to verified: its tasks ticked and its attempt recorded as passed. */
const verify = (h: Harness, contract: string): void => {
  assert.ok(app.createMove(h, contract, false).ok);
  const dir = app.readView(h).moves.find((m) => m.move.contract === contract)!.move.id;
  const path = `${h.layout.moves}/${dir}`;
  edit(h, `${path}/tasks.md`, /- \[ \]/g, '- [x]');
  edit(h, `${path}/evidence.md`, /- outcome: .*/, '- outcome: passed');
  assert.equal(app.readView(h).moves.find((m) => m.move.contract === contract)!.move.state, 'verified');
};

describe('the score table is data, in one place', () => {
  test('six tiers, strongest first, and two modifiers, as the engineer set them', () => {
    assert.deepEqual(
      TIERS.map((t) => SCORE_TABLE[t].score),
      [95, 85, 70, 60, 45, 30],
    );
    assert.equal(MODIFIERS['environment-differs'].score, -10);
    assert.equal(MODIFIERS['claim-run'].score, 10);
  });

  test('a score is its tier moved by each modifier, kept within 0 and 100', () => {
    assert.equal(scoreOf('read', []), 60);
    assert.equal(scoreOf('read', ['environment-differs']), 50);
    assert.equal(scoreOf('platform', ['claim-run']), 55);
    assert.equal(scoreOf('live-matched', ['claim-run']), 100);
  });
});

describe('each tier is reached from the evidence', () => {
  const probed = 'due_date:a-dvd-is-due-after-7-days';

  test('95: probed, calibrated by capture, and verified', () => {
    const h = fromFixture();
    h.files.write(`${h.layout.root}/captures/rows.http`, 'HTTP/1.1 200 OK\n\n[]\n');
    assert.ok(
      app.calibrateCheck(h, {
        id: probed,
        verdict: 'calibrated',
        note: '',
        method: 'capture captures/rows.http',
        compared: 'the status line, the headers and the body, byte for byte',
      }).ok,
    );
    assert.equal(behaviour(h, 'case', probed).score, 85, 'captured, and not yet verified');
    verify(h, 'due_date');
    const b = behaviour(h, 'case', probed);
    assert.equal(b.tier, 'live-matched');
    assert.equal(b.score, 95);
    assert.deepEqual(b.actions, []);
  });

  test('85: seen on the live source, not byte compared, with the capture as the way up', () => {
    const b = behaviour(fromFixture(), 'case', probed);
    assert.equal(b.score, 85);
    assert.match(b.lowers.join(' '), /never compared byte for byte/);
    assert.match(b.actions[0]!, /--method "capture <file>"/);
  });

  test('70: read from the source and run in verification', () => {
    const h = fromFixture();
    verify(h, 'card_check');
    const b = behaviour(h, 'case', 'card_check:a-check-of-ten-is-written-as-x');
    assert.equal(b.tier, 'stand-in');
    assert.equal(b.score, 70);
  });

  test('60: read from the source only, and the action says how to see it live', () => {
    const b = behaviour(fromFixture(), 'case', 'due_date:the-item-type-is-bound-as-a-parameter');
    assert.equal(b.score, 60);
    // The probe allowance names due_date, so the way up is a probe inside it.
    assert.match(b.actions[0]!, /as a probe, inside the probe allowance, and record the answer: speclift contract case due_date --provenance probed/);
    // With an allowance that does not name it, nothing may be sent for it, so a probe is not advised,
    // though the source still answers (R-18).
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(h.layout.project, project.value.replace('- contracts: due_date', '- contracts: loan_history'));
    const unnamed = behaviour(h, 'case', 'due_date:the-item-type-is-bound-as-a-parameter').actions.join(' ');
    assert.doesNotMatch(unnamed, /as a probe/);
    assert.match(unnamed, /caller's code or captured traffic.*The source answers, and no probe allowance names due_date: a named person may declare one/);
    // fine_amount is class 3, so the way up is a caller's code or captured traffic.
    assert.match(behaviour(fromFixture(), 'case', 'fine_amount:a-fine-never-exceeds-the-replacement-cost').actions[0]!, /caller's code or captured traffic/);
  });

  test('45: platform knowledge, for a decided mapping and for an item built on it', () => {
    const h = fromFixture();
    assert.equal(behaviour(h, 'mapping', 'MAP-1', 'card_check').score, 45);
    const item = behaviour(h, 'item', 'C-2');
    assert.equal(item.score, 45);
    assert.deepEqual(item.tagged, ['domain/card-check.ts:4']);
  });

  test('30: an undecided mapping, and a declared gap nobody has confirmed', () => {
    const h = fromFixture();
    const map3 = behaviour(h, 'mapping', 'MAP-3', 'card_check');
    assert.equal(map3.score, 30);
    assert.match(map3.actions[0]!, /^decide MAP-3/);
    const gap = behaviour(h, 'item', 'C-1');
    assert.equal(gap.score, 30);
    assert.match(gap.actions[0]!, /speclift confidence confirm C-1 --who NAME/);
  });

  test('a gap confirmed by a person is scored on its basis', () => {
    const h = fromFixture();
    assert.ok(app.confirmItem(h, 'C-1', 'the engineer').ok);
    assert.equal(behaviour(h, 'item', 'C-1').score, 60);
  });

  test('a declared gap with no item is scored as a default, with how to record it', () => {
    const h = fromFixture();
    h.files.write(h.layout.confidence, h.codec.encodeConfidence({ items: [], retired: [], runs: [], differences: [] }));
    const b = behaviour(h, 'gap', 'gap closing-days');
    assert.equal(b.score, 30);
    assert.match(b.actions[0]!, /speclift confidence add --contract fine_amount --gap closing-days/);
  });

  test('an item resolved by a case is scored on that case', () => {
    const h = fromFixture();
    assert.ok(app.resolveItem(h, 'C-2', 'card_check:a-check-of-ten-is-written-as-x').ok);
    verify(h, 'card_check');
    const b = behaviour(h, 'item', 'C-2');
    assert.equal(b.score, 70);
    assert.match(b.lowers[0]!, /resolved by card_check:a-check-of-ten-is-written-as-x/);
  });
});

describe('the modifiers', () => {
  test('minus 10 where verification ran somewhere that differs from production', () => {
    const h = fromFixture();
    assert.ok(!app.recordDifference(h, ['nothing-here'], 'a local database').ok);
    assert.ok(!app.recordDifference(h, ['card_check:a-check-of-ten-is-written-as-x'], '').ok);
    assert.ok(app.recordDifference(h, ['card_check:a-check-of-ten-is-written-as-x'], 'a local database, not production').ok);
    const b = behaviour(h, 'case', 'card_check:a-check-of-ten-is-written-as-x');
    assert.equal(b.score, 50);
    assert.deepEqual(b.modifiers, ['environment-differs']);
    assert.match(b.actions.at(-1)!, /run it where the environment matches production/);
    assert.equal(behaviour(h, 'case', 'card_check:an-empty-string').score, 60, 'only what it names');
  });

  test('a difference named for a contract lowers every behaviour of it', () => {
    const h = fromFixture();
    assert.ok(app.recordDifference(h, ['loan_history'], 'a local database').ok);
    const op = confidenceReport(app.readView(h)).operations.find((o) => o.contract === 'loan_history')!;
    assert.ok(op.all.every((b) => b.modifiers.includes('environment-differs')));
    assert.equal(op.score, 35);
  });

  test("plus 10 where a mapping's testable claim was run, and only a testable one can be", () => {
    const h = fromFixture();
    assert.ok(!app.recordRun(h, 'MAP-2', 'ran it').ok, 'MAP-2 is accepted');
    assert.ok(!app.recordRun(h, 'MAP-1', '').ok);
    assert.ok(app.recordRun(h, 'MAP-1', 'GetACP() on the host returned 1252').ok);
    const b = behaviour(h, 'mapping', 'MAP-1', 'card_check');
    assert.equal(b.score, 55);
    assert.deepEqual(b.actions, []);
  });
});

describe('a declared break is scored on its replacement', () => {
  test('flagged as needing owner acceptance until a person, not a delegation, signs it', () => {
    const h = fromFixture();
    // The fixture's breaks are signed by the engineer; unsigned, they need an owner's acceptance.
    for (const line of ['- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: the engineer', '- signed: the engineer\n\n## Substrate']) {
      edit(h, h.layout.project, line, line.replace('- signed: the engineer', '').replace('\n\n\n', '\n\n'));
    }
    assert.ok(behaviour(h, 'break', 'BRK-1').needsOwnerAcceptance);
    assert.deepEqual(confidenceReport(app.readView(h)).needsOwnerAcceptance, ['BRK-1', 'BRK-2']);

    edit(h, h.layout.project, '- covers: fine_amount:returned-the-day-after-the-due-date', '- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: delegated: keep observed behaviour');
    assert.ok(behaviour(h, 'break', 'BRK-1').needsOwnerAcceptance, 'a delegated signature is not an owner');

    edit(h, h.layout.project, '- signed: delegated: keep observed behaviour', '- signed: the engineer, 2026-09-29');
    assert.ok(!behaviour(h, 'break', 'BRK-1').needsOwnerAcceptance);
    assert.deepEqual(confidenceReport(app.readView(h)).needsOwnerAcceptance, ['BRK-2']);
  });

  test('60 until a result shows it held, 70 when every case held, 30 when one did not', () => {
    const h = fromFixture();
    assert.equal(behaviour(h, 'break', 'BRK-1').score, 60);
    assert.ok(app.recordResult(h, { case: 'fine_amount:returned-the-day-after-the-due-date', outcome: 'held', note: 'bound', break: 'BRK-1' }).ok);
    assert.equal(behaviour(h, 'break', 'BRK-1').score, 70);
    assert.ok(app.recordResult(h, { case: 'fine_amount:returned-the-day-after-the-due-date', outcome: 'did-not-hold', note: 'x', break: 'BRK-1' }).ok);
    assert.equal(behaviour(h, 'break', 'BRK-1').score, 30);
  });

  test('a case a break covers is not scored as a case', () => {
    const report = confidenceReport(app.readView(fromFixture()));
    assert.ok(!report.operations.flatMap((o) => o.all).some((b) => b.kind === 'case' && b.id === 'fine_amount:returned-the-day-after-the-due-date'));
  });
});

describe('operations and the port', () => {
  test("an operation scores its weakest behaviour, the port its weakest operation, and the tiers' shares add up", () => {
    const report = confidenceReport(app.readView(fromFixture()));
    for (const o of report.operations) {
      assert.equal(o.score, Math.min(...o.all.map((b) => b.score)));
      assert.equal(o.shares.reduce((n, s) => n + s.count, 0), o.behaviours);
      assert.ok(o.weakest.length <= 5);
      assert.deepEqual(o.weakest, [...o.weakest].sort((a, b) => a.score - b.score));
    }
    assert.equal(report.score, Math.min(...report.operations.map((o) => o.score)));
    assert.equal(report.score, 30);
    assert.deepEqual(
      report.belowSixty.map((o) => o.contract).sort(),
      ['card_check', 'due_date', 'fine_amount', 'loan_history'],
    );
  });

  test('a held-back case is counted and never named while the seal is shut', () => {
    const h = fromFixture();
    const view = app.readView(h);
    const report = confidenceReport(view);
    assert.ok(report.notScored > 0);
    const text = JSON.stringify(report) + render.confidence(report);
    for (const id of sealedIds(view.ledger)) assert.ok(!text.includes(id), id);
  });
});

describe('speclift confidence', () => {
  test('prints the port, each operation and its weakest items with what lowers and raises each', () => {
    const h = fromFixture();
    // The fixture's breaks are signed by the engineer; unsigned, they need an owner's acceptance.
    for (const line of ['- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: the engineer', '- signed: the engineer\n\n## Substrate']) {
      edit(h, h.layout.project, line, line.replace('- signed: the engineer', '').replace('\n\n\n', '\n\n'));
    }
    const written = app.reportConfidence(h);
    assert.ok(written.ok);
    const text = render.confidence(written.value.report);
    assert.match(text, /^port score 30, from its weakest operation, card_check$/m);
    assert.match(text, /^\d+ behaviour\(s\): 95 0% \| 85 \d+% \| 70 0% \| 60 \d+% \| 45 \d+% \| 30 \d+%$/m);
    assert.match(text, /^breaks needing owner acceptance: BRK-1, BRK-2$/m);
    assert.match(text, /^fine_amount\s+30 /m);
    assert.match(text, /^ {3}30 {2}item C-1: /m);
    assert.match(text, /^ {7}tagged at domain\/closing-days\.ts:1$/m);
    assert.match(text, /^ {7}lowered by: implements the declared gap closing-days/m);
    assert.match(text, /^ {7}to raise it: a person confirms it: speclift confidence confirm C-1 --who NAME/m);
  });

  test("writes CONFIDENCE.md at the target's root, which the tag scan leaves alone", () => {
    const h = fromFixture();
    const written = app.reportConfidence(h);
    assert.ok(written.ok);
    assert.equal(written.value.path, '/port/target/CONFIDENCE.md');
    const md = h.files.read('/port/target/CONFIDENCE.md');
    assert.ok(md.ok);
    assert.match(md.value, /^# Confidence: lending$/m);
    assert.match(md.value, /^\*\*Port score: 30\*\*, from its weakest operation, `card_check`\./m);
    assert.match(md.value, /^## `fine_amount`: 30$/m);
    assert.match(md.value, /^\| 30 \| item \*\*C-1\*\* .*\(tagged at domain\/closing-days\.ts:1\)/m);
    assert.match(md.value, /^## How a score is computed$/m);
    assert.match(md.value, /^\| 95 \| seen on the live source and matched byte for byte/m);
    assert.match(md.value, /^\| -10 \| the verification environment/m);
    assert.match(md.value, /held\\\|did-not-hold/, 'a pipe inside a cell is escaped');
    assert.deepEqual(app.readView(h).target.tags.map((t) => t.where).sort(), ['domain/card-check.ts:4', 'domain/closing-days.ts:1']);
  });

  test('the evidence pack carries the same section near its top', () => {
    const h = fromFixture();
    const built = app.buildEvidence(h, '2026-09-29');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    const at = pack.value.indexOf('## Confidence\n');
    assert.ok(at > 0 && at < pack.value.indexOf('## How much this evidence is worth'));
    assert.match(pack.value, /^\*\*Port score: 30\*\*/m);
    assert.match(pack.value, /^### `card_check`: 30$/m);
  });
});

describe('the gate reports confidence among what the decision rests on', () => {
  test('the port score, the operations below 60 and the breaks needing acceptance, and none of it blocks', () => {
    const h = fromFixture();
    // The fixture's breaks are signed by the engineer; unsigned, they need an owner's acceptance.
    for (const line of ['- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: the engineer', '- signed: the engineer\n\n## Substrate']) {
      edit(h, h.layout.project, line, line.replace('- signed: the engineer', '').replace('\n\n\n', '\n\n'));
    }
    const v = app.validatePort(h, false, 'gate');
    const d = v.decision!;
    assert.equal(d.confidence.score, 30);
    assert.equal(d.confidence.belowSixty.length, 4);
    assert.deepEqual(d.confidence.needsOwnerAcceptance, ['BRK-1', 'BRK-2']);
    assert.ok(d.restsOn.some((x) => /^behaviour scored from its evidence: the port scores 30, from its weakest operation, `card_check`; 4 operation\(s\) below 60/.test(x)));
    assert.ok(d.doesNotRestOn.some((x) => /^an owner's acceptance of BRK-1, BRK-2/.test(x)));
    assert.ok(!d.blockers.some((b) => /confidence|score/i.test(b)), 'low confidence is information, not an error');
    assert.match(render.issues(v), /^confidence: the port scores 30, from card_check; below 60: .*; breaks needing owner acceptance: BRK-1, BRK-2\./m);
  });
});
