import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { questionsInReport, validate, type Question } from '../../src/domain/index.ts';
import { markdownCodec as codec } from '../../src/adapters/markdown/index.ts';
import { fromFixture } from '../support/harness.ts';

/**
 * Questions a rebuild asks that the record does not answer are not left in a report file that
 * nothing reads again. These hold the rule: each one is kept, stays open until
 * answered or accepted with a reason, and while open it blocks the gate.
 */
const REPORT = [
  '# Report',
  '',
  '## Questions the brief did not answer',
  '',
  '1. **Which database driver?** Why it matters: nothing runs without one.',
  '   *Assumed:* none.',
  '2. **Is `a || b` concatenation allowed?**',
  '',
  '## Choices I made',
  '',
  '1. File names.',
].join('\n');

/** The fixture as it stands, less the questions it has recorded, so ids start at Q-1. */
const withoutQuestions = () => {
  const h = fromFixture();
  h.files.write(h.layout.questions, '');
  return h;
};

describe('questions a builder asked', () => {
  test('are read from the numbered list under the questions heading, whole, and nowhere else', () => {
    // Only the first line of each item was kept, which lost what the builder assumed (R-57).
    assert.deepEqual(questionsInReport(REPORT), [
      'Which database driver? Why it matters: nothing runs without one. *Assumed:* none.',
      'Is `a || b` concatenation allowed?',
    ]);
  });

  test('an item runs on over its indented and unbroken lines, and a paragraph after the list is not part of it', () => {
    const report = [
      '## Questions the brief did not answer',
      '',
      '1. **Which zone?**',
      'Assumed UTC, since the capture shows no offset.',
      '   - Why it matters: every date a caller reads.',
      '',
      '   It also changes the log.',
      '2. **Which port?**',
      '',
      'That is all.',
    ].join('\n');
    assert.deepEqual(questionsInReport(report), [
      'Which zone? Assumed UTC, since the capture shows no offset. - Why it matters: every date a caller reads. It also changes the log.',
      'Which port?',
    ]);
  });

  test('a report with no questions heading is refused, so a lost list is not read as no questions', () => {
    const h = withoutQuestions();
    const r = app.importQuestions(h, '# Report\n\n## What I built\n\n1. A thing.\n', 'move 004');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /no '## Questions the brief did not answer' heading/);
    assert.equal(app.readView(h).questions.length, 0);
  });

  test('a heading that says none records nothing, and one with neither a list nor none is refused', () => {
    const h = withoutQuestions();
    const none = app.importQuestions(h, '## Questions the brief did not answer\n\nNone.\n\n## Choices\n\n1. x\n', 'move 004');
    assert.ok(none.ok);
    assert.equal(none.value.length, 0);
    assert.ok(!app.importQuestions(h, '## Questions the brief did not answer\n\nI wondered about dates.\n', 'move 004').ok);
  });

  test("the builder's instructions require the questions heading in every reply", () => {
    const implement = readFileSync(join(import.meta.dirname, '..', '..', 'commands', 'implement.md'), 'utf8');
    assert.match(implement, /`## Questions the brief did not answer`/);
    assert.match(implement, /even when[^.]*none/i);
  });

  test('answering names a place in the record, and free text is refused', () => {
    const h = withoutQuestions();
    for (let i = 0; i < 7; i++) assert.ok(app.addQuestion(h, `question ${i}`, 'move 004').ok);
    const answer = (id: string, where: string) => app.resolveQuestion(h, id, 'answered', where);

    const free = answer('Q-1', 'accepted: kept the observed behaviour');
    assert.ok(!free.ok);
    assert.match(JSON.stringify(free.error), /names no place in the record/);
    assert.ok(!answer('Q-1', 'the team agreed').ok);

    assert.ok(answer('Q-1', 'architecture.md section 7').ok, 'a file in the port');
    assert.ok(answer('Q-2', '`card_check:a-check-of-ten-is-written-as-x` shows it').ok, 'a case id');
    assert.ok(answer('Q-3', 'MAP-1, which says so').ok, 'a mapping');
    assert.ok(answer('Q-4', 'BRK-1: the break decides it').ok, 'a break');
    h.files.seed(`${h.layout.root}/captures/login.http`, 'HTTP/1.1 200 OK');
    assert.ok(answer('Q-5', 'capture captures/login.http').ok, 'a capture');
    assert.ok(answer('Q-6', 'speclift/contracts/card_check.md:12-20').ok, 'a file and lines');

    const held = app.readView(h).ledger.rows.find((r) => r.partition === 'held-out');
    assert.ok(held !== undefined);
    const sealed = answer('Q-7', held.id);
    assert.ok(!sealed.ok, 'a held-back case is not named while sealed');
    assert.ok(!JSON.stringify(sealed.error).includes(held.id));
  });

  test('are also read under the heading move reports used before it was fixed', () => {
    const report = '# Report\n\n## Open questions a caller could observe\n\n1. **Which zone?** Assumed UTC.\n';
    assert.deepEqual(questionsInReport(report), ['Which zone? Assumed UTC.']);
  });

  test('survive the file, including a pipe inside a question', () => {
    const questions: readonly Question[] = [
      { id: 'Q-1', from: 'rebuild 8', text: 'Is `a || b` allowed?', status: 'open', resolution: '', signed: '' },
      { id: 'Q-2', from: 'move 004', text: 'Which driver?', status: 'answered', resolution: 'architecture.md §6', signed: '' },
      { id: 'Q-3', from: 'move 004', text: 'Trailing slash?', status: 'accepted', resolution: 'no caller sends one', signed: 'delegated by agent: keep observed behaviour' },
    ];
    assert.deepEqual(codec.decodeQuestions(codec.encodeQuestions(questions)), questions);
  });

  test('are kept open, block the gate and appear among the unknowns, until each is closed', () => {
    const h = withoutQuestions();
    const added = app.importQuestions(h, REPORT, 'rebuild 8');
    assert.ok(added.ok);
    assert.deepEqual(added.value.map((q) => q.id), ['Q-1', 'Q-2']);

    const blocking = () =>
      validate(app.readView(h), 'gate').filter(
        (d) => d.severity === 'error' && /builders asked are still open/.test(d.message),
      );
    assert.equal(blocking().length, 1);
    assert.match(blocking()[0]!.message, /2 question\(s\) builders asked are still open/);
    assert.ok(app.reportUnknowns(h).some((u) => u.where === 'questions.md#Q-1'));

    assert.ok(app.resolveQuestion(h, 'Q-1', 'answered', 'architecture.md section 6 names the driver').ok);
    assert.ok(app.resolveQuestion(h, 'Q-2', 'accepted', 'no caller sends it; the fence will say if one does', 'the engineer').ok);
    assert.equal(blocking().length, 0);
    assert.ok(!app.reportUnknowns(h).some((u) => u.where.startsWith('questions.md')));
  });

  test('cannot be closed without saying where it is answered or why it is left', () => {
    const h = withoutQuestions();
    assert.ok(app.importQuestions(h, REPORT, 'rebuild 8').ok);
    assert.ok(!app.resolveQuestion(h, 'Q-1', 'answered', '').ok);
    assert.ok(!app.resolveQuestion(h, 'Q-1', 'accepted', '  ', 'the engineer').ok);
    // Leaving a question unanswered is a person's decision, so an unsigned acceptance is refused.
    assert.ok(!app.resolveQuestion(h, 'Q-1', 'accepted', 'no caller sends it').ok);
    assert.ok(!app.resolveQuestion(h, 'Q-99', 'answered', 'somewhere').ok);
  });

  test('a failed completion test needs a closed question of its own before the gate', () => {
    // A measured failure became a warning (R-78) and was then passed over. It is reported,
    // and it is also worked: fixed and measured again, or accepted with a reason.
    const h = fromFixture();
    const unresolved = () =>
      validate(app.readView(h), 'gate').filter(
        (d) => d.severity === 'error' && /failed its completion test and nothing resolves it/.test(d.message),
      );
    assert.ok(unresolved().some((d) => /'rebuilding'/.test(d.message)));

    const q = app.addQuestion(h, 'the rebuild asked more than the declared two', 'evolvability rebuilding');
    assert.ok(q.ok);
    assert.ok(unresolved().some((d) => /'rebuilding'/.test(d.message)), 'open is not resolved');
    assert.ok(app.resolveQuestion(h, q.value.id, 'accepted', 'the record is short by these; see the questions', 'the engineer').ok);
    assert.ok(!unresolved().some((d) => /'rebuilding'/.test(d.message)));
  });

  test('beyond the bounded domain is allowed only where an open endpoint has a fence', () => {
    // Rebuilds of an open-ended operation can ask questions round after round, each one level
    // finer. On an open endpoint the fence finds what
    // callers send, so a question outside what the record bounds is left to it (R-58).
    const h = withoutQuestions();
    assert.ok(app.importQuestions(h, REPORT, 'rebuild 10').ok);
    assert.ok(!app.resolveQuestion(h, 'Q-1', 'beyond', 'card_check: not an open endpoint').ok);
    assert.ok(!app.resolveQuestion(h, 'Q-1', 'beyond', 'no endpoint named here').ok);
    assert.ok(app.resolveQuestion(h, 'Q-1', 'beyond', 'loan_history: no recorded caller sends it').ok);
    assert.ok(app.resolveQuestion(h, 'Q-2', 'answered', 'architecture.md section 8').ok);

    const errors = validate(app.readView(h), 'gate').filter(
      (d) =>
        d.severity === 'error' &&
        d.where.startsWith('questions.md') &&
        !/failed its completion test/.test(d.message),
    );
    assert.equal(errors.length, 0, errors.map((d) => d.message).join('; '));
    const listed = app.reportUnknowns(h).find((u) => u.where === 'questions.md#Q-1');
    assert.match(listed?.blocks ?? '', /the fence on loan_history answers it/);
  });

  test('a beyond question whose endpoint loses its fence blocks the gate again', () => {
    const h = withoutQuestions();
    assert.ok(app.importQuestions(h, REPORT, 'rebuild 10').ok);
    assert.ok(app.resolveQuestion(h, 'Q-1', 'beyond', 'loan_history: no recorded caller sends it').ok);
    assert.ok(app.resolveQuestion(h, 'Q-2', 'answered', 'architecture.md section 8').ok);
    const text = h.files.read(h.layout.discovery);
    assert.ok(text.ok);
    h.files.write(h.layout.discovery, text.value.replace(/^- fence: .*\n/m, ''));
    const found = validate(app.readView(h), 'gate').filter((d) => /nothing will answer it/.test(d.message));
    assert.equal(found.length, 1);
  });

  test('a question already recorded is not recorded again', () => {
    const h = withoutQuestions();
    assert.ok(app.importQuestions(h, REPORT, 'move 013, attempt 1').ok);
    const again = app.importQuestions(h, REPORT, 'move 013, attempt 2');
    assert.ok(again.ok);
    assert.equal(again.value.length, 0);
    assert.equal(app.readView(h).questions.length, 2);
  });

  test('a reworded question that cites a recorded id is not recorded again', () => {
    const h = withoutQuestions();
    assert.ok(app.importQuestions(h, REPORT, 'move 013, attempt 1').ok);
    const report = '## Questions\n\n1. **Which driver, again?** Assumed none. (Q-1.)\n2. **A new one.**\n';
    const again = app.importQuestions(h, report, 'move 013, attempt 2');
    assert.ok(again.ok);
    assert.deepEqual(again.value.map((q) => q.text), ['A new one.']);
  });
});
