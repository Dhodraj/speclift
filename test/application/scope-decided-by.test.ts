import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { signedDecisions, validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A behaviour that stays or is deleted is checked against nothing and needs no contract
 * document, so it leaves the port on its scope entry alone (R-10, R-89). A port's agent
 * deleted the source's generated help page that way, in one step, under an id the record never
 * held. Leaving a behaviour out is a person's decision, and the entry says whose.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const entry = (h: Harness, from: string, to: string): void => {
  const text = h.files.read(h.layout.project);
  assert.ok(text.ok);
  assert.ok(text.value.includes(from), from);
  h.files.write(h.layout.project, text.value.replace(from, to));
  assert.ok(app.amend(h, { kind: 'change', who: 'the engineer', what: 'the scope', why: 'a test', invalidates: ['nothing'] }).ok);
};

const scopeErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error' && d.where.startsWith('project.md#Scope'))
    .map((d) => `${d.where}: ${d.message}`);

const DELETED = 'No caller is known, and the `closing_days` rows already name every branch. DM-1. Decided by the engineer.';
const STAYS = '- `renew_loan` the renewal of a loan: it refuses a member who holds 10 loans and otherwise extends the due date by the period of its item type. DM-1. Decided by the engineer.';

describe('what stays or is deleted names the person who decided it', () => {
  test('the fixture names the engineer for both, and they are counted as signed by a person', () => {
    const h = fromFixture();
    assert.deepEqual(scopeErrors(h), []);
    const view = app.readView(h);
    assert.equal(view.project.scope.entries.deleted[0]?.decidedBy, 'the engineer');
    assert.equal(view.project.scope.entries.stays[0]?.decidedBy, 'the engineer');
    const signed = signedDecisions(view).filter((d) => d.where.startsWith('project.md#Scope'));
    assert.deepEqual(signed.map((d) => `${d.what}: ${d.signature?.kind}`), ["'renew_loan' stays: person", "'branch_codes' is deleted: person"]);
  });

  test('a deleted entry that names nobody is refused, and so is one that stays', () => {
    const h = fromFixture();
    entry(h, DELETED, 'No caller is known, and the `closing_days` rows already name every branch. DM-1.');
    const deleted = scopeErrors(h);
    assert.equal(deleted.length, 1, deleted.join('\n'));
    assert.match(
      deleted[0]!,
      /^project\.md#Scope\.deleted: 'branch_codes' names nobody who decided it\. A behaviour that is deleted is checked against nothing, so leaving it out of the port is a person's decision, never an agent's: end the entry with a sentence of its own, `Decided by <name>\.`, or move it/,
    );
    const s = fromFixture();
    entry(s, STAYS, '- `renew_loan` the renewal of a loan: it refuses a member who holds 10 loans and otherwise extends the due date by the period of its item type. DM-1.');
    assert.match(scopeErrors(s)[0]!, /^project\.md#Scope\.stays: 'renew_loan' names nobody who decided it\. A behaviour that stays is checked against nothing/);
  });

  test('a word that names nobody, or a delegation, is not a person', () => {
    for (const nobody of ['TBD', 'n/a', 'nobody', '<name>']) {
      const h = fromFixture();
      entry(h, DELETED, `No caller is known, and the \`closing_days\` rows already name every branch. DM-1. Decided by ${nobody}.`);
      assert.match(scopeErrors(h)[0] ?? '', /names nobody who decided it/, nobody);
    }
    const h = fromFixture();
    entry(h, DELETED, 'No caller is known, and the `closing_days` rows already name every branch. DM-1. Decided by the agent, delegated under the keep-it-small policy.');
    assert.match(scopeErrors(h)[0]!, /'branch_codes' is decided under a delegation/);
  });

  test('a proposal is not a decision, however it is worded (R-10)', () => {
    for (const proposal of [
      'to be decided by the engineer.',
      'Not yet decided by anyone.',
      'Proposed, not decided by the engineer.',
      'Decided by nobody yet.',
      'Decided by "TBD".',
      'Decided by (TBD).',
      'Decided by pending.',
      'Decided by TBD - the engineer to sign.',
      'Decided by the agent.',
      'Decided by Claude.',
      'Proposed. Decided by the engineer when he returns.',
      'Decided by the engineer (proposed).',
      'Decided by the orchestrator.',
    ]) {
      const h = fromFixture();
      entry(h, DELETED, `No caller is known, and the \`closing_days\` rows already name every branch. DM-1; ${proposal}`);
      assert.match(scopeErrors(h)[0] ?? '', /names nobody who decided it|is decided under a delegation/, proposal);
    }
  });

  test('the name is read with a colon, a title, or before the criterion', () => {
    for (const [written, name] of [
      ['DM-1. Decided by: Morgan.', 'Morgan'],
      ['DM-1. Decided by Dr. Example.', 'Dr. Example'],
      ['Decided by Morgan. DM-1.', 'Morgan'],
      ['DM-1; decided by the engineer', 'the engineer'],
      ['DM-1, decided by Morgan.', 'Morgan'],
      ['DM-1 - Decided by Morgan.', 'Morgan'],
      ['DM-1. **Decided by Morgan.**', 'Morgan'],
      ['Does anybody call it? Decided by Morgan. DM-1.', 'Morgan'],
    ] as const) {
      const h = fromFixture();
      entry(h, DELETED, `No caller is known, and the \`closing_days\` rows already name every branch. ${written}`);
      assert.deepEqual(scopeErrors(h), [], written);
      assert.equal(app.readView(h).project.scope.entries.deleted[0]?.decidedBy, name, written);
    }
  });

  test('an id the record never held cannot be deleted on an agent\'s word', () => {
    const h = fromFixture();
    entry(h, '### Superseded', '- `help_page` the generated help page is not an operation. No criterion.\n\n### Superseded');
    const errors = scopeErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /'help_page' names nobody who decided it/);
    // It is an open decision of the declaration, so no move starts until a person decides it.
    assert.ok(!app.createMove(h, 'card_check', false).ok);
  });

  test('an id written with a colon after it is that id', () => {
    const h = fromFixture();
    entry(h, '- `renew_loan` the renewal of a loan', '- renew_loan: the renewal of a loan');
    assert.deepEqual(scopeErrors(h), []);
    assert.equal(app.readView(h).project.scope.entries.stays[0]?.id, 'renew_loan');
  });

  test('what moves or is superseded needs no name: it is checked', () => {
    const h = fromFixture();
    const view = app.readView(h);
    assert.ok(view.project.scope.entries.moves.every((e) => e.decidedBy === ''));
    assert.deepEqual(scopeErrors(h), []);
  });
});

describe('the template and the command say so', () => {
  test('the project template asks for the name under both lists', () => {
    const text = readFileSync(join(ROOT, 'templates', 'project.md'), 'utf8');
    assert.match(text, /Each entry ends `Decided by <name>\.`/);
    assert.match(text, /only a person leaves a behaviour out of the port/);
  });

  test('the declare command tells an agent to propose and not to write the entry', () => {
    const text = readFileSync(join(ROOT, 'commands', 'declare.md'), 'utf8');
    assert.match(text, /Propose what stays and what is deleted to the engineer\. Do not write either entry yourself/);
    assert.match(text, /`Decided by <name>\.`/);
  });
});

describe('a contract that stays is not asked for a scenario on each surface (R-13)', () => {
  const bindingErrors = (h: Harness): readonly string[] =>
    validate(app.readView(h), 'declare')
      .filter((d) => d.severity === 'error' && /#Bindings\./.test(d.where))
      .map((d) => `${d.where}: ${d.message}`);

  /** A contract document with one declared surface and no recorded behaviour at all. */
  const bare = (h: Harness, id: string): void => {
    const text = h.files.read(`${h.layout.contracts}/loan_history.md`);
    assert.ok(text.ok);
    h.files.write(
      `${h.layout.contracts}/${id}.md`,
      text.value
        .replace(/\n## Source paths\n[\s\S]*?\n(?=## )/, '\n')
        .replace(/\n## Recorded behaviour\n[\s\S]*$/, '\n## Recorded behaviour\n'),
    );
  };

  test('a staying contract with a document, a surface and no scenario is clean', () => {
    const h = fromFixture();
    bare(h, 'renew_loan');
    assert.equal(app.readView(h).project.scope.entries.stays[0]?.id, 'renew_loan');
    assert.equal(app.readView(h).contracts.find((c) => c.id === 'renew_loan')?.bindings.length, 1);
    assert.deepEqual(bindingErrors(h), []);
  });

  test('a moving contract is still asked', () => {
    const h = fromFixture();
    bare(h, 'loan_history');
    assert.ok(bindingErrors(h).some((e) => /^contracts\/loan_history\.md#Bindings\.in-process-call: no scenario covers this surface/.test(e)), bindingErrors(h).join('\n'));
  });
});
