import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { describeUncovered, pathCoverage, signedDecisions, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * Two ways a port left behaviour out on an agent's word (R-14, R-23). An agent justified a declared
 * break by inputs missing from the captures, and marked a path not covered because it was never
 * captured. A capture set is a sample, so neither follows. A break and a path with no case are
 * now a person's decisions.
 */
const message = (r: { readonly ok: boolean; readonly error?: unknown }): string => (r.ok ? '' : JSON.stringify(r.error));

const edit = (h: Harness, path: string, from: string, to: string): void => {
  const text = h.files.read(path);
  assert.ok(text.ok);
  assert.ok(text.value.includes(from), from);
  h.files.write(path, text.value.replace(from, to));
};

const errorsAt = (h: Harness, prefix: string): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error' && d.where.startsWith(prefix))
    .map((d) => `${d.where}: ${d.message}`);

const SIGNED = '- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: the engineer';

describe('a declared break is signed by a person', () => {
  test('the fixture\'s breaks are the engineer\'s, and stand', () => {
    const h = fromFixture();
    assert.deepEqual(errorsAt(h, 'project.md#BRK'), []);
    const breaks = signedDecisions(app.readView(h)).filter((d) => /^project\.md#BRK/.test(d.where));
    assert.deepEqual(breaks.map((d) => `${d.where} ${d.signature?.kind}`), ['project.md#BRK-1 person', 'project.md#BRK-2 person']);
  });

  test('unsigned, under a delegation, by an agent or by a placeholder, a break is refused', () => {
    for (const [signed, why] of [
      ['', /names nobody who decided it/],
      ['delegated: keep observed behaviour', /is signed by an agent or under a delegation/],
      ['the agent', /is signed by an agent or under a delegation/],
      ['TBD', /names nobody who decided it/],
    ] as const) {
      const h = fromFixture();
      edit(h, h.layout.project, SIGNED, `- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: ${signed}`);
      const errors = errorsAt(h, 'project.md#BRK-1');
      assert.equal(errors.length, 1, `'${signed}': ${errors.join('\n')}`);
      assert.match(errors[0]!, why);
      assert.match(errors[0]!, /A break departs from what the source was seen to do, so only a person decides it: an agent may propose one, and a named person signs it with `- signed: <name>`\. That an input is not in the captures is no reason for a break: a capture is a sample$/);
    }
  });

  test('a refused break stops every move, as an open decision of the declaration does', () => {
    const h = fromFixture();
    edit(h, h.layout.project, SIGNED, '- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: delegated: keep observed behaviour');
    assert.match(message(app.createMove(h, 'card_check', false)), /open decision\(s\) bear on 'card_check', starting with project\.md#BRK-1/);
  });
});

describe('a path with no case is a person\'s decision', () => {
  test('marking one not covered needs who decided it, and a person, through the command', () => {
    for (const who of ['', 'TBD', 'the agent', 'delegated: keep observed behaviour']) {
      const r = app.markNotCovered(fromFixture(), 'card_check', 'P-1', 'nothing reaches it', who);
      assert.match(message(r), /marking a path not covered needs the name of the person who decided it, with --who/, `'${who}'`);
      assert.match(message(r), /record a case read from its lines instead, with --provenance read: a capture is a sample, and what it lacks still happens/);
    }
    const listed = app.addPath(fromFixture(), { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit', notCovered: 'nothing reaches it' });
    assert.match(message(listed), /needs the name of the person who decided it/);
  });

  test('named, it is written with the path and reported with it at the gate', () => {
    const h = fromFixture();
    assert.ok(app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit', notCovered: 'nothing reaches it', decidedBy: 'Alex' }).ok);
    const file = h.files.read(`${h.layout.contracts}/card_check.md`);
    assert.ok(file.ok);
    assert.match(file.value, /^\| id \| where \| what \| evidence \| not covered \| decided by \|$/m);
    assert.match(file.value, /^\| P-6 \| Loans\.vb:127 \| the exit \| - \| nothing reaches it \| Alex \|$/m);
    const u = pathCoverage(app.readView(h)).uncovered.find((x) => x.contract === 'card_check' && x.id === 'P-6');
    assert.ok(u);
    assert.equal(describeUncovered(u), 'card_check P-6, at Loans.vb:127: the exit. Not covered: nothing reaches it. Decided by Alex');
    assert.match(render.status(app.reportStatus(h)), /card_check P-6, at Loans\.vb:127: the exit\. Not covered: nothing reaches it\. Decided by Alex/);
  });

  test('a row with a reason and no name, written by hand or before this record, is refused at declare', () => {
    const h = fromFixture();
    const path = `${h.layout.contracts}/loan_history.md`;
    edit(h, path, '| the engineer |', '| - |');
    const errors = errorsAt(h, 'contracts/loan_history.md#Source paths.P-3');
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /is marked not covered and names nobody who decided it\. A path with no case is left out of what is built, since the brief carries cases and never paths/);
    assert.match(errors[0]!, /record a case read from its lines instead, with `--provenance read`/, 'a source path is told it can be read');
  });

  test('a platform path is told to use what the platform documents', () => {
    const h = fromFixture();
    edit(h, `${h.layout.contracts}/due_date.md`, '| the engineer |', '| - |');
    const errors = errorsAt(h, 'contracts/due_date.md#Source paths.P-6');
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /record a case from what the platform documents instead/);
  });

  test('every kind of non-person is refused through the command, and the hint fits the kind of path', () => {
    for (const who of ['none', 'n/a', 'Claude']) {
      const r = app.markNotCovered(fromFixture(), 'card_check', 'P-1', 'nothing reaches it', who);
      assert.match(message(r), /needs the name of the person who decided it/, who);
    }
    const platform = app.addPath(fromFixture(), {
      contract: 'loan_history',
      where: 'platform: the web service host',
      what: 'an unknown operation answers the host\'s fault',
      evidence: 'documented the host\'s manual',
      notCovered: 'nothing can send it',
    });
    assert.match(message(platform), /record a case from what the platform documents instead/);
    assert.doesNotMatch(message(platform), /read from its lines/);
  });

  test('--who goes with --not-covered, and is not dropped without one', () => {
    const r = app.addPath(fromFixture(), { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit', notCovered: '', decidedBy: 'Alex' });
    assert.match(message(r), /--who names who decided a path goes without a case, so it goes with --not-covered/);
  });

  test('who decided is counted with the decisions only a person takes, and shown in the listing and the pack', () => {
    const h = fromFixture();
    const paths = signedDecisions(app.readView(h)).filter((d) => /#Source paths\./.test(d.where));
    assert.deepEqual(
      paths.map((d) => `${d.where} ${d.signature?.kind}`),
      [
        'contracts/due_date.md#Source paths.P-6 person',
        'contracts/fine_amount.md#Source paths.P-7 person',
        'contracts/loan_history.md#Source paths.P-3 person',
      ],
    );
    const listing = app.reportPaths(h, 'loan_history');
    assert.ok(listing.ok);
    assert.match(render.paths(listing.value), /NOT COVERED: DEP-1 cannot be read.*\. Decided by the engineer/);
    const built = app.buildEvidence(h, '2026-10-02');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    assert.match(pack.value, /\*\*BRK-1\*\* on `fine_amount`: .* Signed by the engineer\./);
  });

  test('a contract that stays is checked against nothing, so its paths need no name', () => {
    const h = fromFixture();
    edit(h, `${h.layout.contracts}/loan_history.md`, '| the engineer |', '| - |');
    // Out of Moves first, then into Stays, so the line taken out is the one in Moves.
    edit(h, h.layout.project, /^- `?loan_history`?[^\n]*\n/m.exec((h.files.read(h.layout.project) as { value: string }).value)![0], '');
    edit(h, h.layout.project, '### Stays\n', '### Stays\n\n- `loan_history` the source keeps it. DM-1. Decided by the engineer.\n');
    assert.ok(app.readView(h).project.scope.entries.stays.some((e) => e.id === 'loan_history'));
    assert.deepEqual(errorsAt(h, 'contracts/loan_history.md#Source paths'), []);
  });
});
