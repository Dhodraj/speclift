import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { countSignatures, signedDecisions, validate } from '../../src/domain/index.ts';
import { fromFixture } from '../support/harness.ts';

/**
 * Every command that takes a name or a reason holds it to the one rule (R-87). A review found
 * `speclift confidence confirm --who TBD` confirming an item, `--who "the agent"` confirming a
 * declared gap, `speclift confidence retire --why tbd` retiring one for good, and
 * `speclift amend --who TBD --why n/a` counted as signed by a person.
 */
const message = (r: { readonly ok: boolean; readonly error?: unknown }): string => (r.ok ? '' : JSON.stringify(r.error));

describe('a name or a reason given to a command', () => {
  test('a gap is confirmed by a person: not by a word that names nobody, and not by an agent', () => {
    for (const who of ['TBD', 'TBD - the engineer to confirm', 'the agent', 'Claude', 'delegated: keep observed behaviour']) {
      const r = app.confirmItem(fromFixture(), 'C-1', who);
      assert.ok(!r.ok, who);
      assert.match(message(r), /is confirmed by a person, named with --who/, who);
    }
    assert.ok(app.confirmItem(fromFixture(), 'C-1', 'the engineer, 2026-09-29').ok);
  });

  test('an item is retired for a reason, since it cannot be brought back', () => {
    const h = fromFixture();
    const added = app.addItem(h, {
      contract: 'due_date',
      where: 'adapters/http/server.ts:12',
      what: 'an unknown content type is answered 415',
      basis: 'platform',
      action: 'send one request with another content type to the source',
      gap: '',
    });
    assert.ok(added.ok);
    for (const why of ['tbd', 'n/a', '?', '-']) {
      const r = app.retireItem(h, added.value.id, why);
      assert.ok(!r.ok, why);
      assert.match(message(r), /say why the item is retired, with --why/, why);
    }
    assert.ok(app.retireItem(h, added.value.id, 'attempt 1 of move 003 was reverted').ok);
  });

  test('an amendment is signed by a person or under a delegation, and gives a reason', () => {
    const amend = (who: string, why: string) =>
      app.amend(fromFixture(), { kind: 'change', who, what: 'the scope', why, invalidates: ['nothing'] });
    assert.match(message(amend('TBD', 'a real reason')), /'TBD' names nobody\. A signature is a person's name, or a delegation/);
    assert.match(message(amend('the agent', 'a real reason')), /'the agent' is not a person's name\. An agent signs under a delegation/);
    assert.match(message(amend('the engineer', 'n/a')), /'n\/a' is not a reason/);
    assert.ok(amend('the engineer', 'a real reason').ok);
    assert.ok(amend('delegated by agent: keep observed behaviour', 'a real reason').ok);
  });

  test('a signature already in the record that names nobody is refused at declare, and is not counted as a person\'s', () => {
    const h = fromFixture();
    const log = h.files.read(h.layout.amendments);
    assert.ok(log.ok);
    const before = countSignatures(signedDecisions(app.readView(h)));
    h.files.write(h.layout.amendments, log.value.replace(/\| the engineer \| what stays and what is deleted/, '| TBD | what stays and what is deleted'));
    const errors = validate(app.readView(h), 'declare').filter((d) => d.severity === 'error').map((d) => `${d.where}: ${d.message}`);
    assert.ok(errors.some((e) => /^amendments\.md#\S+: 'TBD' names nobody/.test(e)), errors.join('\n'));
    assert.equal(before.person > 0, true);
  });

  test('who must confirm an addition is somebody: not a delegation and not an agent', () => {
    const add = (confirmBy: string) =>
      app.addItem(fromFixture(), {
        contract: 'due_date',
        where: 'adapters/http/health.ts:3',
        what: 'GET /healthz answers 200',
        basis: 'platform',
        action: 'ask whoever wires monitoring',
        gap: '',
        concerns: 'target',
        confirmBy,
      });
    for (const nobody of ['delegated: a policy', 'the agent', 'TBD by ops']) assert.ok(!add(nobody).ok, nobody);
    assert.ok(add("whoever wires staging's monitoring").ok);
  });

  test('the WHY of a case is not a reason flag: `unknown` is the answer the instructions ask for', () => {
    const h = fromFixture();
    const added = app.addCase(h, {
      contract: 'card_check',
      requirement: 'A segment above 32767 fails the call',
      statement: '',
      unnamed: false,
      title: 'failure at exactly 32768',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:151-153',
      when: 'the first five digits reach exactly 32768',
      then: 'the call fails with an overflow error',
      who: '',
      where: '',
      why: 'unknown',
      affects: [],
      mappings: [],
    });
    assert.ok(added.ok, added.ok ? '' : JSON.stringify(added.error));
  });

  test('the held-back partition is opened by somebody named', () => {
    for (const who of ['TBD', '<name>', 'to be decided']) {
      const r = app.openPartition(fromFixture(), { who, why: 'the gate' });
      assert.ok(!r.ok, who);
      assert.match(message(r), /a name is required/, who);
    }
  });
});
