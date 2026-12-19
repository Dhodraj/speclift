import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A move once put a case on the bar whose THEN needed a `TIMESTAMP` reading the architecture
 * marked undecided. The target stopped there, as the brief told it to, and the
 * move could only escalate. These hold the rule that replaced that: a case marked BLOCKED BY an
 * undecided mapping stays off the bar, the brief names it, and the gate refuses until someone
 * decides.
 */
const CASE = 'card_check:the-weight-of-each-position';

const block = (h: Harness, on: string): void => {
  const path = `${h.layout.contracts}/card_check.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  const anchor = '- **MAPPINGS** MAP-1, MAP-3';
  assert.ok(text.value.includes(anchor));
  h.files.write(path, text.value.replace(anchor, `${anchor}\n- **BLOCKED BY** ${on}`));
};

const decide = (h: Harness): void => {
  const text = h.files.read(h.layout.mappings);
  assert.ok(text.ok);
  h.files.write(h.layout.mappings, text.value.replace('- to: undecided', '- to: raise, as `Chr` does'));
};

const waiting = (h: Harness) =>
  validate(app.readView(h), 'gate').filter(
    (d) => d.severity === 'error' && d.where === `checks.md#${CASE}`,
  );

describe('a case that waits on an undecided mapping', () => {
  test('is off the bar, and the brief names it and carries the mapping', () => {
    const h = fromFixture();
    block(h, 'MAP-3');
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.ok(!brief.value.includes('#### Scenario: the weight of each position'));
    assert.match(brief.value, /`card_check:the-weight-of-each-position` waits on MAP-3/);
    assert.match(brief.value, /### MAP-3:[\s\S]*undecided\.\*\* Build the most likely behaviour here/);
  });

  test('blocks the gate until the mapping is decided, and then is on the bar again', () => {
    const h = fromFixture();
    block(h, 'MAP-3');
    assert.equal(waiting(h).length, 1);
    assert.match(waiting(h)[0]!.message, /waits on MAP-3, which nobody has decided/);

    decide(h);
    assert.equal(waiting(h).length, 0);
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.ok(brief.value.includes('#### Scenario: the weight of each position'));
    assert.ok(!brief.value.includes('**BLOCKED BY**'), 'a decided mapping blocks nothing');
  });

  test('must name a mapping that is declared', () => {
    const h = fromFixture();
    block(h, 'MAP-99');
    const found = validate(app.readView(h), 'declare').filter(
      (d) => d.severity === 'error' && /BLOCKED BY names 'MAP-99'/.test(d.message),
    );
    assert.equal(found.length, 1);
  });
});
