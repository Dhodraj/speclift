import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { currentMove } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * `speclift status` and `speclift move brief` each took the first or the last move in the list for a
 * contract, so a fresh move read "attempt 3 of 3" from escalated move 004, and status showed an
 * archived attempt while another move was under way.
 */
const escalate = (h: Harness, moveDir: string): void => {
  const path = `${h.layout.moves}/${moveDir}/evidence.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  h.files.write(
    path,
    text.value.replace(/^- outcome: .*$/m, '- outcome: escalated. A person has to decide.'),
  );
};

describe("a contract's current move", () => {
  test('is the latest move when the only open one is escalated', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'due_date', false).ok);
    const first = currentMove(app.readView(h).moves, 'due_date');
    assert.ok(first !== undefined);
    escalate(h, first.move.id as string);
    const current = currentMove(app.readView(h).moves, 'due_date');
    assert.equal(current?.move.id, first.move.id);
    assert.equal(current?.move.state, 'escalated');
  });

  test('is the open move that replaced an escalated one', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'due_date', false).ok);
    const first = currentMove(app.readView(h).moves, 'due_date')!;
    escalate(h, first.move.id as string);
    assert.ok(app.createMove(h, 'due_date', false).ok);
    const current = currentMove(app.readView(h).moves, 'due_date');
    assert.notEqual(current?.move.id, first.move.id);
    assert.notEqual(current?.move.state, 'escalated');
    assert.equal(current?.move.attempt, 1);
  });
});
