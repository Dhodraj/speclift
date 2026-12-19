import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { barFor, blockedCases, contractId, validate, type Bar } from '../../src/domain/index.ts';
import { fromFixture, sourceFile, type Harness } from '../support/harness.ts';

/**
 * A case the move order cannot meet is deferred to the contract it waits for (R-30).
 *
 * A substrate contract moved first had cases on its bar that needed operations not yet moved,
 * and its verifier had to judge them against test doubles. A case marked DEFERRED TO another
 * contract is off its own contract's bar and on the other's.
 */

const bar = (h: Harness, contract: string): Bar => {
  const view = app.readView(h);
  return barFor(
    view.ledger,
    contractId(contract),
    view.project.declaredBreaks,
    new Set(blockedCases(view.contracts, view.mappings).keys()),
  );
};

const onBar = (b: Bar): readonly string[] => b.must.map((r) => r.id as string);

/** Mark one of card_check's cases as waiting for `to`, and bring the ledger level. */
const deferCheckOfTen = (h: Harness, to: string): void => {
  const path = `${h.layout.contracts}/card_check.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  h.files.write(
    path,
    text.value.replace(
      '- **THEN** the weighted sum is 210, the check is 10, and the result is `X`\n',
      '$&- **DEFERRED TO** ' + to + '\n',
    ),
  );
  assert.ok(app.syncChecks(h).ok);
};

const brief = (h: Harness, contract: string): string => {
  const built = app.buildBrief(h, contract, 1);
  assert.ok(built.ok, built.ok ? '' : JSON.stringify(built.error));
  return built.value;
};

const declareErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.where}: ${d.message}`);

describe('a case deferred to the contract it waits for', () => {
  test('is off its own contract\'s bar and on the other\'s', () => {
    const h = fromFixture();
    assert.ok(onBar(bar(h, 'card_check')).includes('card_check:a-check-of-ten-is-written-as-x'));
    deferCheckOfTen(h, 'fine_amount');
    assert.ok(!onBar(bar(h, 'card_check')).includes('card_check:a-check-of-ten-is-written-as-x'));

    const row = app.readView(h).ledger.rows.find((r) => r.id === 'fine_amount:a-check-of-ten-is-written-as-x');
    assert.equal(row?.source, 'card_check');
    // Added after the seal, so it is tuned, and it is a check once it is calibrated.
    assert.equal(row?.partition, 'tuned');
    sourceFile(h, 'Card.vb', 9);
    const cal = app.calibrateCheck(h, {
      id: 'fine_amount:a-check-of-ten-is-written-as-x',
      verdict: 'calibrated',
      note: '',
      method: 'read Card.vb:4-9',
      compared: 'the three values the loop computes',
    });
    assert.ok(cal.ok, cal.ok ? '' : JSON.stringify(cal.error));
    assert.ok(onBar(bar(h, 'fine_amount')).includes('fine_amount:a-check-of-ten-is-written-as-x'));
  });

  test('the brief it was deferred from counts it, and the brief it was deferred to shows it', () => {
    const h = fromFixture();
    deferCheckOfTen(h, 'fine_amount');
    sourceFile(h, 'Card.vb', 9);
    assert.ok(
      app.calibrateCheck(h, {
        id: 'fine_amount:a-check-of-ten-is-written-as-x',
        verdict: 'calibrated',
        note: '',
        method: 'read Card.vb:4-9',
        compared: 'the three values the loop computes',
      }).ok,
    );
    const own = brief(h, 'card_check');
    assert.match(own, /1 wait for `fine_amount`/);
    assert.doesNotMatch(own, /#### Scenario: a check of ten is written as x/);

    const other = brief(h, 'fine_amount');
    assert.match(other, /\*\*From `card_check`\*\*[^]*#### Scenario: a check of ten is written as x/);
    // The label is how the record routes the case; the builder has no use for it.
    assert.doesNotMatch(other, /DEFERRED TO/);
  });

  test('is recorded by the case command, and lands only on the contract it waits for', () => {
    const h = fromFixture();
    const added = app.addCase(h, {
      contract: 'card_check',
      requirement: 'The check is a weighted sum modulo 11',
      statement: '',
      unnamed: false,
      title: 'a card number with no check character is refused',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:47-51',
      when: 'Fine_Amount checks a card number and looks the loan up',
      then: 'the loan is answered as no such loan',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
      deferredTo: ['fine_amount'],
    });
    assert.ok(added.ok, added.ok ? '' : JSON.stringify(added.error));
    const ids = app.readView(h).ledger.rows.map((r) => r.id as string);
    assert.ok(ids.includes('fine_amount:a-card-number-with-no-check-character-is-refused'));
    assert.ok(!ids.includes('card_check:a-card-number-with-no-check-character-is-refused'));
  });

  test('refuses a deferral to its own contract, or to one that does not move', () => {
    for (const to of ['card_check', 'renew_loan']) {
      const h = fromFixture();
      deferCheckOfTen(h, to);
      assert.ok(
        declareErrors(h).some((e) => /contracts\/card_check\.md#card_check:a-check-of-ten-is-written-as-x: DEFERRED TO/.test(e)),
        to,
      );
    }
  });

  test('a fixture with no deferral has no such error', () => {
    assert.ok(!declareErrors(fromFixture()).some((e) => /DEFERRED TO/.test(e)));
  });
});
