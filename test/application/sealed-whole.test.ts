import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { requirementsOf, validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A seal drawn before requirements were stratified can hold a requirement back whole. The seal
 * is not redrawn; the remedy is to record one more case, which lands tuned. These hold the
 * warning to that remedy rather than to the fixture's count.
 */
const wholeCount = (h: Harness): number => {
  const d = validate(app.readView(h), 'declare').find((x) => /held back whole/.test(x.message));
  return d === undefined ? 0 : Number(/^(\d+) requirement/.exec(d.message)?.[1]);
};

describe('a requirement held back whole', () => {
  test('is warned about at declare, and is not an error', () => {
    const h = fromFixture();
    const d = validate(app.readView(h), 'declare').filter((x) => /held back whole/.test(x.message));
    for (const x of d) assert.equal(x.severity, 'warning');
  });

  test('stops being one when a case is recorded for it, and the seal is untouched', () => {
    const h = fromFixture();
    const before = wholeCount(h);
    if (before === 0) return;

    // Any requirement of a contract's own that the seal holds back whole, found from the
    // ledger rather than named, since recording a case is how one stops being whole.
    const view = app.readView(h);
    const rows = new Map(view.ledger.rows.map((r) => [r.id as string, r]));
    const whole = view.contracts
      .flatMap((c) => requirementsOf(c).map((req) => ({ c, req })))
      .find(({ req }) => {
        const live = req.scenarios.filter((sc) => rows.has(sc.id as string));
        return live.length > 0 && live.every((sc) => rows.get(sc.id as string)?.partition === 'held-out');
      });
    assert.ok(whole, 'the warning counted a requirement this test cannot find');

    const path = `${h.layout.root}/contracts/${whole.c.id}.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    const heading = `### Requirement: ${whole.req.title}`;
    assert.ok(text.value.includes(heading));
    const [head, tail] = text.value.split(heading) as [string, string];
    const at = tail.search(/\n#{2,3} /);
    const next = at < 0 ? tail.length : at;
    const added =
      '\n#### Scenario: a recorded second case\n\n- **PROVENANCE** read\n' +
      '- **WHEN** x\n- **THEN** y\n';
    h.files.write(path, head + heading + tail.slice(0, next) + added + tail.slice(next));

    const digestBefore = app.readView(h).ledger.seal.digest;
    const synced = app.syncChecks(h);
    assert.ok(synced.ok);
    const row = synced.value.added.find((r) => /a-recorded-second-case$/.test(r.id as string));
    assert.equal(row?.partition, 'tuned');
    assert.equal(app.readView(h).ledger.seal.digest, digestBefore);
    assert.equal(wholeCount(h), before - 1);
  });
});
