import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { attestationProblems, describeAttestationProblem, type WrittenAttestation } from '../../src/domain/index.ts';
import { checklist } from '../../src/adapters/markdown/primitives.ts';
import { substratePorted, fromFixture, smokePassed, type Harness } from '../support/harness.ts';

/**
 * A move closes on what the framework computes and on what somebody attests (R-67, R-68). In a
 * real run a script ticked every box, and when `speclift archive` refused on one box left open the
 * agent reworded the box and ticked it.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const TEMPLATE = readFileSync(join(ROOT, 'templates', 'move-tasks.md'), 'utf8');

const tasksPath = (h: Harness, move: string): string => `${h.layout.moves}/${move}/tasks.md`;

const read = (h: Harness, path: string): string => {
  const text = h.files.read(path);
  assert.ok(text.ok, path);
  return text.value;
};

/** A move of `contract`, verified, with every box ticked, as a script would leave it. */
const verified = (h: Harness, contract = 'card_check'): string => {
  const created = app.createMove(h, contract, false);
  assert.ok(created.ok, created.ok ? '' : JSON.stringify(created.error));
  const move = `001-${contract}`;
  const evidence = `${h.layout.moves}/${move}/evidence.md`;
  h.files.write(evidence, read(h, evidence).replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'));
  h.files.write(tasksPath(h, move), read(h, tasksPath(h, move)).replaceAll('- [ ]', '- [x]'));
  return move;
};

const editTasks = (h: Harness, move: string, change: (text: string) => string): void => {
  const before = read(h, tasksPath(h, move));
  const after = change(before);
  assert.notEqual(after, before, 'the edit changed the tasks');
  h.files.write(tasksPath(h, move), after);
};

const refusal = (h: Harness, move: string): string => {
  const r = app.archiveMove(h, move);
  assert.ok(!r.ok, 'the archive was expected to refuse');
  return JSON.stringify(r.error);
};

describe('what a move\'s tasks are made of', () => {
  test('the template holds attestations for the operator, the builder and the verifier', () => {
    const found = fromFixture().codec.decodeAttestations(TEMPLATE);
    assert.deepEqual([...new Set(found.map((a) => a.by))], ['operator', 'builder', 'verifier']);
    assert.equal(found.length, 10);
    assert.ok(found.every((a) => !a.done));
    // A point built on the most likely behaviour is attested as recorded (R-68).
    assert.ok(found.some((a) => a.by === 'builder' && /^Every point built on the most likely behaviour, because the brief did not settle it, is a confidence item recorded with `speclift confidence add` and tagged where it is built$/.test(a.text)));
    assert.match(TEMPLATE, /The operator is whoever runs the move's commands: a person, or the agent driving `\/speclift:run`/);
    // A wrapped line is one statement.
    assert.ok(found.some((a) => a.by === 'verifier' && a.text === 'The source for this contract was read against `speclift contract paths`, and every path the list missed is recorded'));
  });

  test('a box is read whole however it is wrapped', () => {
    assert.deepEqual(checklist('- [ ] one\n      two\n  three\n\n- [x] four\nnot part of it\n- five\n'), [
      { done: false, text: 'one two three' },
      { done: true, text: 'four not part of it' },
    ]);
  });

  test('nothing the framework computes is a box, and neither is a declared gap', () => {
    const h = fromFixture();
    substratePorted(h);
    assert.ok(app.createMove(h, 'fine_amount', false).ok);
    const tasks = read(h, tasksPath(h, '001-fine_amount'));
    const computed = tasks.split('## Worked out at archive')[1]!.split('\n## ')[0]!;
    assert.ok(!/\[[ xX]\]/.test(computed));
    for (const what of ['in the ledger', 'uncalibrated', 'gap marker', '`confidence: C-n` tag', 'target mandate', 'smoke run']) {
      assert.ok(computed.includes(what), what);
    }
    const gaps = tasks.split('## Declared gaps, built and recorded')[1]!.split('\n## ')[0]!;
    assert.match(gaps, /^- GAP closing-days:/m);
    assert.ok(!/\[[ xX]\]/.test(gaps));
    // Every box left is the builder's own step or an attestation.
    const boxes = checklist(tasks).length;
    assert.equal(boxes, 1 + h.codec.decodeAttestations(TEMPLATE).length);
  });

  test('the template no longer says checks.md holds the held-back partition', () => {
    assert.ok(!/since it also holds the held-back partition/.test(TEMPLATE));
    assert.match(TEMPLATE, /held-back rows are not in `checks\.md` while the partition is sealed: they are kept apart in\s+`speclift\/checks\.sealed\.md`/);
  });

  test('the tasks and the implement command say the same about where what the target gained is declared', () => {
    const implement = readFileSync(join(ROOT, 'commands', 'implement.md'), 'utf8');
    const flat = (text: string): string => text.replace(/\s+/g, ' ');
    const places =
      'a file or a value, such as an entry point, a manifest, a test double or a stub proving an insertion point, ' +
      'with `speclift additions add`; a behaviour the target adds that the source never had, such as the path of a ' +
      'health endpoint, with `speclift confidence add --concerns target`';
    assert.ok(flat(TEMPLATE).includes(places), 'the tasks template');
    assert.ok(flat(implement).includes(places), 'commands/implement.md');
  });
});

describe('speclift archive holds each attestation to the template\'s words', () => {
  test('a move with every box ticked and nothing else wrong closes', () => {
    const h = fromFixture();
    const move = verified(h);
    smokePassed(h);
    const r = app.archiveMove(h, move);
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
  });

  test('an attestation left unticked refuses it, naming the line and whose it is', () => {
    const h = fromFixture();
    const move = verified(h);
    smokePassed(h);
    editTasks(h, move, (t) => t.replace('- [x] Every counterexample in the contract document is covered', '- [ ] Every counterexample in the contract document is covered'));
    const message = refusal(h, move);
    assert.match(message, /001-card_check does not close: the verifier's attestation \\"Every counterexample in the contract document is covered\\" is not ticked\./);
    assert.ok(h.files.exists(`${h.layout.moves}/${move}`), 'the move is still open');
  });

  test('an attestation reworded and ticked refuses it, naming the line as the template has it', () => {
    const h = fromFixture();
    const move = verified(h);
    smokePassed(h);
    editTasks(h, move, (t) =>
      t.replace('- [x] Every declared break shows the difference it declared', '- [x] Every declared break was considered, and none applies to this move'),
    );
    const message = refusal(h, move);
    assert.match(message, /the verifier's attestation \\"Every declared break shows the difference it declared\\" is missing or reworded/);
    assert.match(message, /The wording of an attestation is the framework's/);
  });

  test('an attestation taken out refuses it, and so does one moved under another heading', () => {
    const gone = fromFixture();
    const move = verified(gone);
    smokePassed(gone);
    editTasks(gone, move, (t) => t.replace('- [x] Anything learned about the source is in `behaviour-delta.md`, not appended raw\n', ''));
    assert.match(refusal(gone, move), /the builder's attestation \\"Anything learned about the source is in `behaviour-delta\.md`, not appended raw\\" is missing or reworded/);

    const moved = fromFixture();
    verified(moved);
    smokePassed(moved);
    editTasks(moved, move, (t) =>
      t
        .replace('- [x] Every declared break shows the difference it declared\n', '')
        .replace('### The builder attests\n\n', '### The builder attests\n\n- [x] Every declared break shows the difference it declared\n'),
    );
    assert.match(refusal(moved, move), /the verifier's attestation \\"Every declared break shows the difference it declared\\" is missing or reworded/);
  });

  test('every one that is wrong is named, not only the first', () => {
    const h = fromFixture();
    const move = verified(h);
    smokePassed(h);
    editTasks(h, move, (t) => t.replace(/## Attestations[\s\S]*$/, '## Attestations\n\n_None apply._\n'));
    const message = refusal(h, move);
    assert.equal(message.split('is missing or reworded').length - 1, 10);
  });

  test('the same words wrapped another way are the same attestation', () => {
    const h = fromFixture();
    const move = verified(h);
    smokePassed(h);
    editTasks(h, move, (t) =>
      t.replace(
        '- [x] The source for this contract was read against `speclift contract paths`, and every path the\n      list missed is recorded',
        '- [x] The source for this contract was read against\n  `speclift contract paths`, and every path the list missed is recorded',
      ),
    );
    assert.ok(app.archiveMove(h, move).ok);
  });

  test('a move that is not verified says that first', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    assert.match(refusal(h, '001-card_check'), /is proposed|is planned|is building/);
  });

  test('an open step of the builder\'s own still refuses, as a task left unticked', () => {
    const h = fromFixture();
    const move = verified(h);
    smokePassed(h);
    editTasks(h, move, (t) => t.replace('- [x] [NEEDS DECISION: the steps, one per finishable thing]', '- [ ] write the adapter'));
    assert.match(refusal(h, move), /has 1 task\(s\) unticked/);
  });
});

describe('what the framework computes is computed at archive, whatever is ticked', () => {
  test('a check of the contract nobody tried against the source refuses the archive', () => {
    const h = fromFixture();
    const recorded = app.addCase(h, {
      contract: 'card_check',
      requirement: 'Short input returns empty output',
      statement: '',
      unnamed: false,
      title: 'a single space',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:124-126',
      when: 'Card_Check is called with one space',
      then: 'the result is the one character at 72',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
      paths: ['P-3'],
    });
    assert.ok(recorded.ok, recorded.ok ? '' : JSON.stringify(recorded.error));
    const move = verified(h);
    smokePassed(h);
    assert.match(refusal(h, move), /1 check\(s\) of 'card_check' have never been tried against the source, starting with 'card_check:a-single-space'/);
    assert.ok(app.calibrateCheck(h, { id: 'card_check:a-single-space', verdict: 'calibrated', note: '', method: 'read Loans.vb:124-126', compared: 'the loop' }).ok);
    // Calibrated inside the move, the case joined the bar after the brief was written: the move was
    // not built to it, so it does not close until the brief shows it (R-67).
    assert.match(
      refusal(h, move),
      /1 case\(s\) on the bar of 'card_check' are not in this move's brief, starting with 'card_check:a-single-space'/,
    );
    assert.ok(app.rewriteBrief(h, 'card_check').ok);
    const closed = app.archiveMove(h, move);
    assert.ok(closed.ok, closed.ok ? '' : JSON.stringify(closed.error));
  });

  test('a confidence tag that names no recorded item refuses it', () => {
    const h = fromFixture();
    const move = verified(h);
    h.files.write('/port/target/domain/extra.ts', '// confidence: C-9\nexport const extra = 1;\n');
    smokePassed(h);
    assert.match(refusal(h, move), /thing\(s\) the framework checks on the target do not hold, starting with target\/domain\/extra\.ts:1: tagged confidence C-9, which is not recorded/);
  });

  test('a place where the target breaks a rule of the target mandate refuses it', () => {
    const h = fromFixture();
    const move = verified(h);
    h.files.write('/port/target/domain/shape.ts', 'export interface Shape {\n  readonly sides: number;\n}\n');
    smokePassed(h);
    const message = refusal(h, move);
    assert.match(message, /the framework checks on the target do not hold, starting with target\/domain\/shape\.ts:1: breaks TM-TYPES/);
    assert.match(message, /speclift validate --stage port/);
  });

  test('a declared gap with no confidence item that names it refuses it', () => {
    const h = fromFixture();
    const contract = `${h.layout.contracts}/fine_amount.md`;
    h.files.write(
      contract,
      read(h, contract).replace(
        '## Bindings',
        '### Gap: branch-names\n\n- what: Which branch names are valid.\n- why: It is a list the branches own.\n- source: Loans.vb:109-137\n- mappings: none\n\n## Bindings',
      ),
    );
    substratePorted(h);
    const move = verified(h, 'fine_amount');
    smokePassed(h);
    assert.match(refusal(h, move), /the declared gap 'branch-names' of 'fine_amount' has no confidence item that names it\./);
  });
});

describe('the attestation rules on their own', () => {
  const required = [
    { by: 'builder' as const, text: 'No other contract was changed' },
    { by: 'verifier' as const, text: 'Every declared break shows the difference it declared' },
  ];
  const written = (over: Partial<WrittenAttestation>[]): readonly WrittenAttestation[] =>
    required.map((r, i) => ({ ...r, done: true, ...over[i] }));

  test('every required line present and ticked is no problem', () => {
    assert.deepEqual(attestationProblems(required, written([])), []);
  });

  test('a missing line and an unticked one are told apart, and each says whose it is', () => {
    const problems = attestationProblems(required, written([{ text: 'Nothing else was changed' }, { done: false }]));
    assert.deepEqual(problems.map((p) => p.kind), ['missing', 'unticked']);
    assert.equal(describeAttestationProblem(problems[0]!), 'the builder\'s attestation "No other contract was changed" is missing or reworded');
    assert.equal(describeAttestationProblem(problems[1]!), 'the verifier\'s attestation "Every declared break shows the difference it declared" is not ticked');
  });
});
