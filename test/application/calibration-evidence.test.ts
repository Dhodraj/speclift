import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, sourceFile, type Harness } from '../support/harness.ts';

/**
 * An accept carries its evidence (R-26). An accept with no record of how the
 * check was tried is a vote, not a calibration.
 */

const READ = 'fine_amount:a-fine-never-exceeds-the-replacement-cost';
const PROBED = 'due_date:an-unknown-item-type-answers-with-a-success';

const row = (h: Harness, id: string) => app.readView(h).ledger.rows.find((r) => r.id === id);

const packOf = (h: Harness): string => {
  const built = app.buildEvidence(h, '2026-09-29');
  assert.ok(built.ok);
  const pack = h.files.read(built.value.path);
  assert.ok(pack.ok);
  return pack.value;
};

const section = (pack: string, heading: string): string =>
  pack.split(`## ${heading}`)[1]!.split('\n## ')[0]!;

describe('an accept needs a method and a note', () => {
  test('refuses an accept with no method', () => {
    const h = fromFixture();
    const r = app.calibrateCheck(h, { id: PROBED, verdict: 'calibrated', note: '', compared: 'the body' });
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /needs a method/);
  });

  test('refuses an accept that does not say what was compared', () => {
    const h = fromFixture();
    const r = app.calibrateCheck(h, { id: PROBED, verdict: 'calibrated', note: '', method: 'run' });
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /--note/);
  });

  test('a case read from code is calibrated by reading it again, at a file and lines', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 140);
    for (const method of ['run', 'capture answers/known.xml', 'read Loans.vb']) {
      const r = app.calibrateCheck(h, { id: READ, verdict: 'calibrated', note: '', method, compared: 'x' });
      assert.ok(!r.ok, method);
    }
    const ok = app.calibrateCheck(h, {
      id: READ,
      verdict: 'calibrated',
      note: '',
      method: 'read Loans.vb:40-52',
      compared: 'the level returned when discontinued is N',
    });
    assert.ok(ok.ok, ok.ok ? '' : JSON.stringify(ok.error));
  });

  test('the method and the note are kept on the ledger row, in the log, and in the list', () => {
    const h = fromFixture();
    assert.ok(
      app.calibrateCheck(h, {
        id: PROBED,
        verdict: 'calibrated',
        note: '',
        method: 'run',
        compared: 'the body and the status | both exact',
      }).ok,
    );
    const r = row(h, PROBED);
    assert.equal(r?.method, 'run');
    assert.equal(r?.compared, 'the body and the status | both exact');
    assert.equal(r?.batch, '');
    const log = h.files.read(h.layout.calibrationLog);
    assert.ok(log.ok);
    assert.match(log.value, /`due_date:an-unknown-item-type-answers-with-a-success` calibrated by run, compared the body/);
    const listed = app.listChecks(h, { contract: 'due_date' });
    assert.ok(listed.ok);
    const text = render.checks(listed.value, app.checkSummary(h));
    assert.match(text, /by run: the body and the status \| both exact/);
    assert.match(text, /by no method recorded/);
  });
});

describe('a bulk calibration', () => {
  const entries = [
    { id: PROBED, method: 'run', compared: 'the body' },
    { id: READ, method: 'read Loans.vb:40-52', compared: 'the level' },
  ];

  test('records each row with its own method and note, and the batch', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 140);
    const done = app.calibrateBulk(h, entries);
    assert.ok(done.ok, done.ok ? '' : JSON.stringify(done.error));
    assert.equal(row(h, PROBED)?.method, 'run');
    assert.equal(row(h, READ)?.method, 'read Loans.vb:40-52');
    assert.equal(row(h, READ)?.batch, '2026-09-25T12:00:00Z');
  });

  test('refuses the whole batch when one row cannot be accepted, and writes nothing', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 140);
    const before = h.files.read(h.layout.ledger);
    const done = app.calibrateBulk(h, [...entries, { id: 'card_check:a-check-of-ten-is-written-as-x', method: 'run', compared: 'x' }]);
    assert.ok(!done.ok);
    assert.match(JSON.stringify(done.error), /'card_check:a-check-of-ten-is-written-as-x': the case was read from the source/, 'refused for the row that cannot be accepted');
    assert.deepEqual(h.files.read(h.layout.ledger), before);
  });

  test('reads its rows from a table, each with its own method and note', () => {
    const h = fromFixture();
    const rows = h.codec.decodeCalibrationBatch(
      '| check | method | note |\n|---|---|---|\n| `a:one` | read A.vb:1-4 | the branch |\n| a:two | run | the body |\n',
    );
    assert.deepEqual(rows, [
      { id: 'a:one', method: 'read A.vb:1-4', compared: 'the branch' },
      { id: 'a:two', method: 'run', compared: 'the body' },
    ]);
  });
});

describe('a calibration cites evidence that is there', () => {
  // R-26 asks for a method and a note. Nothing checked that the file a method names was in
  // the port, or that the lines it reads were in the file (R-27).
  const accept = (h: Harness, id: string, method: string) =>
    app.calibrateCheck(h, { id, verdict: 'calibrated', note: '', method, compared: 'the branch the case describes' });

  test('a read of a file that is not in the port is refused, and nothing is written', () => {
    const h = fromFixture();
    const before = h.files.read(h.layout.ledger);
    // The fixture holds `Loans.vb` and no source of the helper library.
    const r = accept(h, READ, 'read Helper.vb:40-52');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /'fine_amount:a-fine-never-exceeds-the-replacement-cost': the method reads 'Helper\.vb', which is not a file in the port/);
    assert.match(JSON.stringify(r.error), /under the port's directory, under speclift\/ and under the source, legacy\/lending/);
    assert.deepEqual(h.files.read(h.layout.ledger), before);
    assert.ok(!h.files.exists(h.layout.calibrationLog) || !/a-fine-never-exceeds-the-replacement-cost` calibrated by read/.test((h.files.read(h.layout.calibrationLog) as { value: string }).value));
  });

  test('a read of lines the file does not have is refused, saying how long the file is', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 45);
    const past = accept(h, READ, 'read Loans.vb:40-52');
    assert.ok(!past.ok);
    assert.match(JSON.stringify(past.error), /the method reads Loans\.vb at lines 40-52, and the file has 45 line\(s\)/);
    const one = accept(h, READ, 'read Loans.vb:12-20,46');
    assert.ok(!one.ok);
    assert.match(JSON.stringify(one.error), /at line 46, and the file has 45 line\(s\)/);
    assert.ok(!accept(h, READ, 'read Loans.vb:30-12').ok, 'a range that runs backwards names no lines');
    assert.ok(!accept(h, READ, 'read Loans.vb:0-3').ok, 'there is no line 0');
    assert.ok(accept(h, READ, 'read Loans.vb:40-45').ok);
    assert.ok(accept(h, READ, 'read Loans.vb:1,12-20,45').ok);
  });

  test('the file is found as written under the port, under speclift/, or under the source', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 60);
    h.files.write('/port/notes/Reading.vb', 'a\nb\nc\n');
    h.files.write('/port/speclift/captures/probe/known.http', 'HTTP/1.1 200 OK\n\n12\n');
    assert.ok(accept(h, READ, 'read legacy/lending/Loans.vb:1-60').ok, 'as written, under the port');
    assert.ok(accept(h, READ, 'read Loans.vb:1-60').ok, 'under the source');
    assert.ok(accept(h, READ, 'read notes/Reading.vb:2-3').ok);
    assert.ok(accept(h, PROBED, 'capture captures/probe/known.http').ok, 'under speclift/');
    assert.ok(accept(h, PROBED, 'capture speclift/captures/probe/known.http').ok);
  });

  test('a file outside the port is not its evidence, by an absolute name or by climbing out (R-91)', () => {
    const h = fromFixture();
    h.files.write('/etc/hosts', '127.0.0.1 localhost\n');
    h.files.write('/elsewhere/Loans.vb', 'a\nb\nc\n');
    for (const method of ['read /etc/hosts:1', 'read ../etc/hosts:1', 'read ../elsewhere/Loans.vb:1-3', 'capture /etc/hosts', 'capture ../../etc/hosts']) {
      const r = accept(h, method.startsWith('read') ? READ : PROBED, method);
      assert.ok(!r.ok, method);
      assert.match(JSON.stringify(r.error), /which is not a file in the port/, method);
      assert.match(JSON.stringify(r.error), /and nowhere outside them/, method);
    }
    // An absolute name inside the port is still one of its files.
    sourceFile(h, 'Loans.vb', 60);
    assert.ok(accept(h, READ, 'read /port/legacy/lending/Loans.vb:1-60').ok);
  });

  test('a capture that is not in the port is refused', () => {
    const h = fromFixture();
    const r = accept(h, PROBED, 'capture captures/probe/never-taken.http');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /the method names the capture 'captures\/probe\/never-taken\.http', which is not a file in the port/);
  });

  test('a bulk calibration is still allowed, and one row citing what is not there refuses the whole of it', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 60);
    const before = h.files.read(h.layout.ledger);
    const entries = [
      { id: PROBED, method: 'run', compared: 'the body' },
      { id: READ, method: 'read Loans.vb:40-52', compared: 'the level' },
      { id: 'card_check:a-check-of-ten-is-written-as-x', method: 'read Card.vb:4-9', compared: 'the three values' },
    ];
    const refused = app.calibrateBulk(h, entries);
    assert.ok(!refused.ok);
    assert.match(JSON.stringify(refused.error), /'card_check:a-check-of-ten-is-written-as-x': the method reads 'Card\.vb', which is not a file in the port/);
    assert.deepEqual(h.files.read(h.layout.ledger), before, 'all or nothing');
    sourceFile(h, 'Card.vb', 9);
    const done = app.calibrateBulk(h, entries);
    assert.ok(done.ok, done.ok ? '' : JSON.stringify(done.error));
    assert.equal(done.value.length, 3);
    assert.ok(done.value.every((r) => r.batch !== ''));
  });

  test('a rejection that names a method is held to the same', () => {
    const h = fromFixture();
    const r = app.calibrateCheck(h, { id: READ, verdict: 'rejected', note: 'asserts nothing', method: 'read Helper.vb:40-52' });
    assert.ok(!r.ok);
    assert.ok(app.calibrateCheck(h, { id: READ, verdict: 'rejected', note: 'asserts nothing' }).ok, 'a rejection needs no method');
  });
});

describe('the pack shows calibration per method', () => {
  test('counts every method, a bulk calibration apart, and what had no method', () => {
    const h = fromFixture();
    sourceFile(h, 'Loans.vb', 140);
    assert.ok(app.calibrateBulk(h, [{ id: PROBED, method: 'run', compared: 'the body' }]).ok);
    assert.ok(
      app.calibrateCheck(h, { id: READ, verdict: 'calibrated', note: '', method: 'read Loans.vb:40-52', compared: 'the level' }).ok,
    );
    const s = section(packOf(h), 'How each check was calibrated');
    assert.match(s, /\| run against the source \| 0 \| 1 \| 1 \|/);
    assert.match(s, /\| read the source again, at named lines \| 1 \| 0 \| 1 \|/);
    assert.match(s, /\*\*Accepted in bulk:\*\*[^]*1 check\(s\) in one bulk calibration: `due_date:an-unknown-item-type-answers-with-a-success`/);
    assert.match(s, /\*\*\d+ check\(s\) were accepted with no recorded method\.\*\*/);
  });
});

describe('validation reads the method', () => {
  test('warns at declare on an accepted check with no method', () => {
    const h = fromFixture();
    assert.ok(
      validate(app.readView(h), 'declare').some(
        (d) => d.severity === 'warning' && /calibrated check\(s\) have no recorded method/.test(d.message),
      ),
    );
  });

  test('refuses a case read from code whose recorded method is not a reading', () => {
    const h = fromFixture();
    const text = h.files.read(h.layout.ledger);
    assert.ok(text.ok);
    h.files.write(
      h.layout.ledger,
      text.value.replace(
        '| fine_amount:a-fine-never-exceeds-the-replacement-cost | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 |',
        '| fine_amount:a-fine-never-exceeds-the-replacement-cost | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 | run | the body | - |',
      ),
    );
    assert.ok(
      validate(app.readView(h), 'declare').some(
        (d) => d.severity === 'error' && d.where === 'checks.md#fine_amount:a-fine-never-exceeds-the-replacement-cost' && /read <file>:<lines>/.test(d.message),
      ),
    );
  });
});
