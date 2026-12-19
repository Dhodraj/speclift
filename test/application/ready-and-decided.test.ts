import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { gateDecision, reviewHasCome, strict, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * The gate tells "ready" from "decided" (R-73). A run passed `validate --stage gate` with no
 * error while every break result was blank, no rebuild was measured and the held-back set was
 * never opened, and `--strict` failed forever on fence warnings that cannot clear before
 * cutover.
 */

const gateErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'gate')
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.where}: ${d.message}`);

const edit = (h: Harness, path: string, from: string | RegExp, to: string): void => {
  const text = h.files.read(path);
  assert.ok(text.ok);
  const next = text.value.replace(from, to);
  assert.notEqual(next, text.value, `nothing to replace in ${path}`);
  h.files.write(path, next);
};

/** Record a result for every case the gate asks for, as a person would in results.md. */
const recordEveryResult = (h: Harness): void => {
  assert.ok(app.buildEvidence(h, '2026-09-29').ok);
  const path = `${h.layout.evidence}/results.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  h.files.write(
    path,
    text.value
      .split('\n')
      .map((l) => l.replace(/^(\| [^|]+ \| break [^|]+ \|) - \|/, '$1 held |'))
      .join('\n'),
  );
};

describe('break results before the gate', () => {
  test('a blank break result is an error at the gate while the seal is still shut', () => {
    const h = fromFixture();
    const errors = gateErrors(h);
    assert.ok(
      errors.some((e) => /evidence\/results\.md#fine_amount:returned-the-day-after-the-due-date: no result recorded for break BRK-1's case/.test(e)),
      errors.join('\n'),
    );
  });

  test('recording every break result clears it', () => {
    const h = fromFixture();
    recordEveryResult(h);
    assert.deepEqual(gateErrors(h).filter((e) => /no result recorded/.test(e)), []);
  });
});

describe('fence warnings under --strict', () => {
  test('stay warnings while the fence review has not come', () => {
    const h = fromFixture();
    const found = validate(app.readView(h), 'gate');
    const fences = strict(found, '2026-09-29').filter((d) => /fence records and passes/.test(d.message));
    assert.ok(fences.length > 0);
    assert.ok(fences.every((d) => d.severity === 'warning'));
    const result = app.validatePort(h, true, 'gate', '2026-09-29');
    assert.ok(!result.issues.some((d) => d.severity === 'error' && /discovery\.md/.test(d.where)));
  });

  test('become errors once a dated review has come', () => {
    const h = fromFixture();
    edit(
      h,
      h.layout.discovery,
      /- review after: three months[^\n]*\n/,
      '- review after: 2026-06-01\n',
    );
    const strictIssues = app.validatePort(h, true, 'gate', '2026-09-29').issues;
    assert.ok(strictIssues.some((d) => d.severity === 'error' && d.where === 'discovery.md#loan_history'));
    assert.ok(reviewHasCome('2026-06-01', '2026-09-29'));
    assert.ok(!reviewHasCome('2026-12-01', '2026-09-29'));
    assert.ok(!reviewHasCome('three months of production traffic', '2026-09-29'));
  });
});

describe('ready, and what the decision rests on', () => {
  test('lists the unopened seal, blank break results and unread fences as not rested on', () => {
    const h = fromFixture();
    const d = gateDecision(app.readView(h), app.reportStatus(h).blockers);
    assert.equal(d.ready, false);
    const not = d.doesNotRestOn.join('\n');
    assert.match(not, /sealed and never opened/);
    assert.match(not, /case\(s\) a declared break covers, whose results are blank/);
    assert.match(not, /`loan_history`: its record-and-pass fence was never read/);
    assert.match(d.restsOn.join('\n'), /'rebuilding' measured on the target: 4 against 3, which is over/);
  });

  test('lists an unmeasured rebuild', () => {
    const h = fromFixture();
    edit(h, h.layout.evolvability, /^\| rebuilding \| target \|.*\n/m, '');
    const d = gateDecision(app.readView(h), []);
    assert.equal(d.ready, true, 'ready is only whether anything blocks the gate');
    assert.match(d.doesNotRestOn.join('\n'), /a rebuild: none was measured/);
  });

  test('the pack says both at the top, before anything else', () => {
    const h = fromFixture();
    const built = app.buildEvidence(h, '2026-09-29');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    const top = pack.value.split('## How much this evidence is worth')[0]!;
    assert.match(top, /## Ready to decide\n\n\*\*No\.\*\*/);
    assert.match(top, /### What it does not rest on[^]*never opened[^]*whose results are blank[^]*never read/);
  });

  test('validate at the gate prints both', () => {
    const h = fromFixture();
    const text = render.issues(app.validatePort(h, false, 'gate'));
    assert.match(text, /ready to decide: no\./);
    assert.match(text, /a decision now would NOT rest on:/);
    assert.equal(app.validatePort(h, false, 'declare').decision, undefined);
  });
});
