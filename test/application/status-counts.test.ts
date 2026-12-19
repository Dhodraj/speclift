import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { status as renderStatus } from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * `speclift status` and the pack read attempts and human touches from a contract's current move
 * only. A contract that escalated and moved again showed one attempt and none of the touches
 * the escalation took, as though it had gone through first time (R-83).
 */

const evidencePath = (h: Harness, dir: string): string => `${h.layout.moves}/${dir}/evidence.md`;

const rewrite = (h: Harness, dir: string, change: (text: string) => string): void => {
  const text = h.files.read(evidencePath(h, dir));
  assert.ok(text.ok);
  h.files.write(evidencePath(h, dir), change(text.value));
};

/** card_check: a first move that failed, failed again and escalated with two touches, then a second. */
const twoMoves = (): Harness => {
  const h = fromFixture();
  assert.ok(app.createMove(h, 'card_check', false).ok);
  rewrite(h, '001-card_check', (t) => t.replace(/^- outcome: .*$/m, '- outcome: failed'));
  assert.ok(app.startNextAttempt(h, '001-card_check').ok);
  rewrite(h, '001-card_check', (t) =>
    t
      .replace(/^- outcome: \[NEEDS.*$/m, '- outcome: escalated. The boundary was wrong.')
      .replace(/## Human touches([^]*?)\n-\s*$/m, '## Human touches$1\n- the engineer re-cut the boundary\n- the engineer approved a new case\n'),
  );
  assert.ok(app.createMove(h, 'card_check', false).ok);
  rewrite(h, '002-card_check', (t) => `${t.trimEnd()}\n- the engineer answered a question\n`);
  return h;
};

describe('status counts every move of a contract', () => {
  test('attempts, escalations and touches are summed over the escalated move and the current one', () => {
    const h = twoMoves();
    const row = app.reportStatus(h).rows.find((r) => r.id === 'card_check');
    assert.ok(row !== undefined);
    assert.equal(row.moves, 2);
    assert.equal(row.attempt, 1, 'the current move is on its first attempt');
    assert.equal(row.attempts, 3, 'two on the escalated move, one on the current');
    assert.equal(row.escalations, 1);
    assert.equal(row.touches, 3);
  });

  test('the status table heads its columns for what they count', () => {
    const text = renderStatus(app.reportStatus(twoMoves()));
    const header = text.split('\n').find((l) => l.startsWith('contract'));
    assert.match(header ?? '', /\bmv\b.*\batt\b.*\besc\b.*\bscn\b/);
    assert.match(text, /count every move of the\s+contract; scn counts its live scenarios/);
  });

  test('the pack names the column scenarios, not checks, and counts every move', () => {
    const h = twoMoves();
    assert.ok(app.buildEvidence(h, '2026-09-29').ok);
    const pack = h.files.read(`${h.layout.evidence}/pack.md`);
    assert.ok(pack.ok);
    assert.match(pack.value, /\| contract \| state \| oracle \| scenarios \| calibrated \| held back \| counterexamples \| moves \| attempts \| escalations \| touches \|/);
    assert.match(pack.value, /\| `card_check` \|[^\n]*\| 2 \| 3 \| 1 \| 3 \|/);
  });
});
