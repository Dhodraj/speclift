/**
 * Archiving rewrites the citations into the path it moved (R-70).
 *
 * `archive` renames `<record>/moves/<id>` to `<record>/archive/<id>`. Nothing rewrote the records
 * that cited the old path, so every archive silently broke every citation into that move. In a
 * port, every distinct `speclift/moves/NNN-*` path its records cited was dangling, and every
 * one of them resolved under `speclift/archive/`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { err, ioError } from '../../src/domain/index.ts';
import { fromFixture, smokePassed, type Harness } from '../support/harness.ts';

const setOutcome = (h: Harness, dir: string, outcome: string): void => {
  const path = `${h.layout.moves}/${dir}/evidence.md`;
  const current = h.files.read(path);
  assert.ok(current.ok);
  h.files.write(
    path,
    current.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', `- outcome: ${outcome}`),
  );
};

const tickTasks = (h: Harness, dir: string): void => {
  const path = `${h.layout.moves}/${dir}/tasks.md`;
  const current = h.files.read(path);
  assert.ok(current.ok);
  h.files.write(path, current.value.replaceAll('- [ ]', '- [x]'));
};

/** A fixture with one move of card_check ready to close. Each test puts its own citations in. */
const readyToClose = (): Harness => {
  const h = fromFixture();
  assert.ok(app.createMove(h, 'card_check', false).ok);
  setOutcome(h, '001-card_check', 'passed');
  tickTasks(h, '001-card_check');
  assert.ok(smokePassed(h));
  return h;
};

const append = (h: Harness, path: string, block: string): void => {
  const current = h.files.read(path);
  assert.ok(current.ok, `no ${path}`);
  assert.ok(h.files.write(path, `${current.value}\n${block}`).ok);
};

const textOf = (h: Harness, path: string): string => {
  const read = h.files.read(path);
  assert.ok(read.ok, `no ${path}`);
  return read.value;
};

describe('archiving rewrites the citations into the path it moved', () => {
  test('a citation of the move in the records resolves in the archive afterwards', () => {
    const h = readyToClose();
    append(
      h,
      h.layout.confidence,
      '- read `speclift/moves/001-card_check/evidence.md:12`, and again at speclift/moves/001-card_check/plan.md\n',
    );
    append(h, h.layout.ledger, '- captured speclift/moves/001-card_check/brief.md\n');
    append(h, h.layout.staging, '- the smoke log is at speclift/moves/001-card_check/smoke.log\n');
    // The append-only records are in scope too: a path rewrite adds no entry, removes none and
    // rewords none, so it leaves them append-only (R-70).
    append(h, `${h.layout.contracts}/card_check.md`, '<!-- seen in speclift/moves/001-card_check/brief.md -->\n');
    append(h, h.layout.amendments, '<!-- seen in speclift/moves/001-card_check/plan.md -->\n');
    append(h, h.layout.calibrationLog, '<!-- read speclift/moves/001-card_check/evidence.md -->\n');

    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.error));

    // What the change is for: the record now names the path the move is actually at.
    for (const path of [
      h.layout.confidence,
      h.layout.ledger,
      h.layout.staging,
      h.layout.amendments,
      h.layout.calibrationLog,
      `${h.layout.contracts}/card_check.md`,
    ]) {
      const after = textOf(h, path);
      assert.ok(!after.includes('moves/001-card_check'), `${path} still cites the old path`);
      assert.ok(after.includes('archive/001-card_check'), `${path} does not cite the archived path`);
    }
    assert.equal(
      textOf(h, h.layout.confidence).split('speclift/archive/001-card_check').length - 1,
      2,
      'both citations in one file',
    );
    // The path it rewrote to is where the move is.
    assert.ok(h.files.exists(`${h.layout.archive}/001-card_check/plan.md`));

    assert.equal(result.value.citations.instances, 7);
    assert.deepEqual(result.value.citations.problems, []);
    assert.equal(result.value.citations.files.length, 6);
  });

  test("the move's own records cite the archive, and its logs are left as they were printed", () => {
    const h = readyToClose();
    append(h, `${h.layout.moves}/001-card_check/plan.md`, '- the report is at speclift/moves/001-card_check/reports/REPORT.md\n');
    // A port keeps a move's report in a subdirectory of the move.
    assert.ok(
      h.files.write(
        `${h.layout.moves}/001-card_check/reports/REPORT.md`,
        '# Report\n\nsee speclift/moves/001-card_check/evidence.md\n',
      ).ok,
    );
    // A log is a transcript of what a command printed. Rewriting one would make the record say
    // the command printed something it did not.
    assert.ok(
      h.files.write(`${h.layout.moves}/001-card_check/run.log`, '$ ls speclift/moves/001-card_check\nbrief.md\n').ok,
    );

    assert.ok(app.archiveMove(h, '001-card_check').ok);

    assert.ok(textOf(h, `${h.layout.archive}/001-card_check/plan.md`).includes('speclift/archive/001-card_check/reports/REPORT.md'));
    assert.ok(textOf(h, `${h.layout.archive}/001-card_check/reports/REPORT.md`).includes('speclift/archive/001-card_check/evidence.md'));
    assert.equal(
      textOf(h, `${h.layout.archive}/001-card_check/run.log`),
      '$ ls speclift/moves/001-card_check\nbrief.md\n',
      'the log says what the command printed',
    );
  });

  test('another move whose name starts with this one keeps its path', () => {
    const h = readyToClose();
    append(
      h,
      h.layout.confidence,
      '- speclift/moves/001-card_check/plan.md\n- speclift/moves/001-card_check-again/plan.md\n' +
        '- speclift/moves/001-card_checkes/plan.md\n- speclift/moves/002-fine_amount/plan.md\n',
    );

    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.error));

    const after = textOf(h, h.layout.confidence);
    assert.ok(after.includes('- speclift/archive/001-card_check/plan.md'));
    assert.ok(after.includes('- speclift/moves/001-card_check-again/plan.md'), 'a longer name is a different move');
    assert.ok(after.includes('- speclift/moves/001-card_checkes/plan.md'), 'a longer name is a different move');
    assert.ok(after.includes('- speclift/moves/002-fine_amount/plan.md'), 'another move is untouched');
    assert.equal(result.value.citations.instances, 1);
  });

  test('the rewrite runs twice without double-rewriting a path', () => {
    const h = readyToClose();
    append(h, h.layout.confidence, '- speclift/moves/001-card_check/plan.md\n');
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    const once = textOf(h, h.layout.confidence);

    // The use case is what `archive` runs. Running it again on the same move is a no-op.
    const again = app.rewriteCitationsOfArchived(h, '001-card_check');
    assert.equal(again.instances, 0);
    assert.deepEqual(again.files, []);
    assert.deepEqual(again.problems, []);
    assert.equal(textOf(h, h.layout.confidence), once);

    // And archiving the same move again is refused as it always was, so nothing is written twice.
    const second = app.archiveMove(h, '001-card_check');
    assert.ok(!second.ok);
    assert.equal(textOf(h, h.layout.confidence), once);
  });

  test('the four documents the declaration version is computed from are left alone', () => {
    // Rewriting one of these changes `declarationVersion`, which is a `declare` warning and a
    // `gate` error until an amendment records the new version. Closing a move amends nothing.
    const h = readyToClose();
    const declaration = [h.layout.project, h.layout.architecture, h.layout.mappings, h.layout.discovery];
    for (const path of declaration) append(h, path, '<!-- speclift/moves/001-card_check/brief.md -->\n');
    const before = app.readView(h).project.version;

    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.error));

    for (const path of declaration) {
      assert.ok(textOf(h, path).includes('speclift/moves/001-card_check/brief.md'), `${path} was rewritten`);
    }
    assert.equal(result.value.citations.instances, 0);
    assert.equal(app.readView(h).project.version, before, 'the declaration version did not move');
  });

  test('a record the rewrite cannot write is a warning, and the move is still closed', () => {
    // The two steps after the rename are warnings, because the move is closed whether or not the
    // copy could be taken or the ledger brought level (R-70). This follows them.
    const h = readyToClose();
    append(h, h.layout.confidence, '- speclift/moves/001-card_check/plan.md\n');
    const refuse = h.layout.confidence;
    const deps = {
      ...h,
      files: {
        ...h.files,
        write: (path: string, content: string) =>
          path === refuse ? err(ioError(path, 'EROFS')) : h.files.write(path, content),
      },
    };

    const result = app.archiveMove(deps, '001-card_check');
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.error));
    assert.ok(h.files.exists(`${h.layout.archive}/001-card_check/plan.md`), 'the move is closed either way');
    assert.equal(result.value.citations.instances, 0);
    assert.equal(result.value.citations.problems.length, 1);
    assert.ok(result.value.warnings.some((w) => /a citation of 001-card_check was not rewritten/.test(w)));
    assert.ok(textOf(h, h.layout.confidence).includes('speclift/moves/001-card_check/plan.md'), 'nothing was written');
  });
});
