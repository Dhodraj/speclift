import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { validate } from '../../src/domain/index.ts';
import { substratePorted, fromFixture, sourceFile } from '../support/harness.ts';

/**
 * A contract has one open move at a time (R-44). An isolated agent ran `speclift move new` twice
 * on one contract and was given two planned moves, 001 and 002, with the attempts, the budget
 * and the behaviour delta split between them.
 */
describe('one open move per contract', () => {
  test('a second move of a contract whose move is still open is refused, and names the open one', () => {
    const h = fromFixture();
    const first = app.createMove(h, 'card_check', false);
    assert.ok(first.ok, first.ok ? '' : JSON.stringify(first.error));
    const second = app.createMove(h, 'card_check', false);
    assert.ok(!second.ok);
    assert.match(
      JSON.stringify(second.error),
      /'card_check' already has an open move, 001-card_check, which is planned\./,
    );
    assert.match(JSON.stringify(second.error), /speclift move next 001-card_check/);
    assert.deepEqual(app.readView(h).moves.filter((m) => !m.archived).map((m) => m.move.id), ['001-card_check']);
    // --force does not get round it: it overwrites files, and is not a second move.
    assert.ok(!app.createMove(h, 'card_check', true).ok);
  });

  test('another contract may start its own move meanwhile', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const other = app.createMove(h, 'due_date', false);
    assert.ok(other.ok, other.ok ? '' : JSON.stringify(other.error));
  });

  test('an escalated move is replaced by the next move of its contract', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const evidence = `${h.layout.moves}/001-card_check/evidence.md`;
    const text = h.files.read(evidence);
    assert.ok(text.ok);
    h.files.write(evidence, text.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: escalated'));
    assert.equal(app.readView(h).moves.find((m) => m.move.id === '001-card_check')?.move.state, 'escalated');
    const next = app.createMove(h, 'card_check', false);
    assert.ok(next.ok, next.ok ? '' : JSON.stringify(next.error));
  });
});

describe('the brief of an open move is written again from the record as it stands', () => {
  const brief = (h: ReturnType<typeof fromFixture>): string => {
    const text = h.files.read(`${h.layout.moves}/001-card_check/brief.md`);
    assert.ok(text.ok);
    return text.value;
  };

  test('a case recorded after the move was made reaches its brief, at the same attempt', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const before = brief(h);
    assert.doesNotMatch(before, /#### Scenario: a case found later/);
    const file = `${h.layout.contracts}/card_check.md`;
    const text = h.files.read(file);
    assert.ok(text.ok);
    h.files.write(
      file,
      text.value.replace(
        '#### Scenario: an empty string',
        '#### Scenario: a case found later\n\n- **PROVENANCE** read\n- **WHEN** Card_Check is called with one space\n- **THEN** the result is one character\n- **PATHS** P-3\n\n#### Scenario: an empty string',
      ),
    );
    assert.ok(app.syncChecks(h).ok);
    sourceFile(h, 'Loans.vb', 171);
    const tried = app.calibrateCheck(h, {
      id: 'card_check:a-case-found-later',
      verdict: 'calibrated',
      note: '',
      method: 'read Loans.vb:124-126',
      compared: 'the loop emits one character for one character of input',
    });
    assert.ok(tried.ok, tried.ok ? '' : JSON.stringify(tried.error));
    assert.equal(brief(h), before, 'nothing rewrites the brief by itself');
    const done = app.rewriteBrief(h, 'card_check');
    assert.ok(done.ok, done.ok ? '' : JSON.stringify(done.error));
    assert.equal(done.value.move, '001-card_check');
    assert.equal(done.value.attempt, 1);
    assert.match(brief(h), /#### Scenario: a case found later/);
    // No new move and no new attempt came of it.
    const moves = app.readView(h).moves.filter((m) => !m.archived);
    assert.deepEqual(moves.map((m) => `${m.move.id} attempt ${m.move.attempt}`), ['001-card_check attempt 1']);
  });

  test('a contract with no open move has no brief to write', () => {
    const r = app.rewriteBrief(fromFixture(), 'card_check');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /'card_check' has no open move, so there is no brief to write/);
  });

  test('the refusal of a second move names the command', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const second = app.createMove(h, 'card_check', false);
    assert.ok(!second.ok);
    assert.match(JSON.stringify(second.error), /speclift move brief card_check --write/);
  });
});

describe('what an isolated trial ran into (R-13, R-38)', () => {
  const declareErrors = (h: ReturnType<typeof fromFixture>): readonly string[] =>
    validate(app.readView(h), 'declare')
      .filter((d) => d.severity === 'error')
      .map((d) => `${d.where}: ${d.message}`);

  test('a contract may go without a Bindings section, as its template says', () => {
    const h = fromFixture();
    const file = `${h.layout.contracts}/loan_history.md`;
    const text = h.files.read(file);
    assert.ok(text.ok);
    const without = text.value.replace(/\n## Bindings\n[\s\S]*?\n(?=## )/, '\n');
    assert.notEqual(without, text.value);
    h.files.write(file, without);
    assert.deepEqual(declareErrors(h), []);
  });

  test('a dependency written as a sentence is refused, and the refusal says what the field takes', () => {
    const h = fromFixture();
    const file = `${h.layout.contracts}/loan_history.md`;
    const text = h.files.read(file);
    assert.ok(text.ok);
    h.files.write(file, text.value.replace(/^- depends on: .*$/m, '- depends on: DEP-1 (the helper library, which nobody can read)'));
    const errors = declareErrors(h).filter((e) => /#Boundary/.test(e));
    assert.equal(errors.length, 2, errors.join('\n'));
    assert.match(errors[0]!, /which is not a declared dependency\. The field takes ids only, comma separated, such as `DEP-1, DEP-2`, or `none`/);
  });

  test('the next attempt unticks every box: what was ticked was true of the attempt that failed', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const dir = `${h.layout.moves}/001-card_check`;
    const tasks = h.files.read(`${dir}/tasks.md`);
    const evidence = h.files.read(`${dir}/evidence.md`);
    assert.ok(tasks.ok && evidence.ok);
    h.files.write(`${dir}/tasks.md`, tasks.value.replaceAll('- [ ]', '- [x]'));
    h.files.write(`${dir}/evidence.md`, evidence.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: failed'));
    const next = app.startNextAttempt(h, '001-card_check');
    assert.ok(next.ok, next.ok ? '' : JSON.stringify(next.error));
    assert.equal(next.value.attempt, 2);
    const after = h.files.read(`${dir}/tasks.md`);
    assert.ok(after.ok);
    assert.doesNotMatch(after.value, /\[[xX]\]/);
    assert.equal(after.value.replaceAll('- [ ]', '- [x]'), tasks.value.replaceAll('- [ ]', '- [x]'), 'and nothing else in the file changed');
  });
});
