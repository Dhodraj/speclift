import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import {
  contractId,
  coverageOf,
  gateDecision,
  pathCoverage,
  pathProblems,
  placeOf,
  validate,
  type SourcePath,
} from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, smokePassed, type Harness } from '../support/harness.ts';

/**
 * How much of the source a contract records is measured by the paths it lists (R-21). "At
 * least one scenario" let a port pass its gate with a few checks for many operations.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const declareErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error' && d.stage === 'declare')
    .map((d) => `${d.where}: ${d.message}`);

const contractFile = (h: Harness, id: string): string => `${h.layout.contracts}/${id}.md`;

const textOf = (h: Harness, path: string): string => {
  const text = h.files.read(path);
  assert.ok(text.ok, path);
  return text.value;
};

const edit = (h: Harness, id: string, change: (text: string) => string): void => {
  h.files.write(contractFile(h, id), change(textOf(h, contractFile(h, id))));
};

const pathsOf = (h: Harness, id: string): readonly SourcePath[] =>
  app.readView(h).contracts.find((c) => c.id === contractId(id))?.paths ?? [];

/** The contract with no `## Source paths` section and no `PATHS` label, as one was before the record. */
const withoutPaths = (text: string): string =>
  text.replace(/\n## Source paths\n[\s\S]*?\n(?=## )/, '\n').replace(/- \*\*PATHS\*\* .*\n/g, '');

describe('a contract lists the paths through the source for it', () => {
  test('the section is a table, read by column name, and a scenario names its paths with PATHS', () => {
    const h = fromFixture();
    const paths = pathsOf(h, 'loan_history');
    assert.deepEqual(paths.map((p) => p.id), ['P-1', 'P-2', 'P-3']);
    assert.deepEqual(paths[0], {
      id: 'P-1',
      where: 'Loans.vb:9',
      what: 'the call into the helper library: the fixed statement and the member id are passed on',
      evidence: '',
      notCovered: '',
    });
    assert.match(paths[2]!.notCovered, /^DEP-1 cannot be read/);
    const scenario = app
      .readView(h)
      .contracts.find((c) => c.id === contractId('due_date'))
      ?.sections['Recorded behaviour'].flatMap((r) => r.scenarios)
      .find((s) => s.slug === 'a-dvd-is-due-after-7-days');
    assert.deepEqual(scenario?.paths, ['P-1', 'P-3']);

    // Columns in another order, and one the framework does not know, are still read.
    const decoded = h.codec.decodeContract(
      contractId('x'),
      '# Contract: X\n\n## Source paths\n\n| what | extra | id | where |\n|---|---|---|---|\n| an exit \\| the last | - | P-1 | `Loans.vb:15` |\n',
    ).value;
    assert.deepEqual(decoded.paths, [{ id: 'P-1', where: 'Loans.vb:15', what: 'an exit | the last', evidence: '', notCovered: '' }]);
  });

  test('the template\'s placeholder on its example case is not read as path ids', () => {
    const h = fromFixture();
    h.files.write(contractFile(h, 'fresh'), readFileSync(join(ROOT, 'templates', 'contract.md'), 'utf8'));
    const fresh = app.readView(h).contracts.find((c) => c.id === contractId('fresh'));
    assert.ok(fresh);
    assert.ok(declareErrors(h).some((e) => e.startsWith('contracts/fresh.md')), 'it is still full of open decisions');
    assert.ok(!declareErrors(h).some((e) => /PATHS names/.test(e)), declareErrors(h).filter((e) => /PATHS names/.test(e)).join('\n'));
  });

  test('the template carries the section, empty, and a contract made from it lists nothing', () => {
    const template = readFileSync(join(ROOT, 'templates', 'contract.md'), 'utf8');
    assert.match(template, /^## Source paths$/m);
    assert.ok(template.indexOf('## Source paths') < template.indexOf('## Recorded behaviour'));
    const decoded = h0().codec.decodeContract(contractId('x'), template).value;
    assert.deepEqual(decoded.paths, []);
    assert.deepEqual(decoded.unnamedProse, []);
  });

  test('where is a file and lines in the source, and nothing else', () => {
    assert.deepEqual(placeOf('`Loans.vb:12-30,44`'), {
      kind: 'source',
      file: 'Loans.vb',
      ranges: [{ from: 12, to: 30 }, { from: 44, to: 44 }],
    });
    assert.deepEqual(placeOf('the top of Loans.vb'), { kind: 'unreadable' });
    assert.deepEqual(placeOf(''), { kind: 'unreadable' });
  });
});

const h0 = (): Harness => fromFixture();

describe('declare refuses a list that cannot be checked against the code', () => {
  test('the fixture lists 23 paths and is clean', () => {
    const h = fromFixture();
    assert.deepEqual(declareErrors(h), []);
    const c = pathCoverage(app.readView(h));
    assert.equal(c.listed, 23);
    assert.equal(c.covered, 20);
    assert.deepEqual(c.uncovered.map((u) => `${u.contract} ${u.id}`), ['due_date P-6', 'fine_amount P-7', 'loan_history P-3']);
  });

  test('a contract whose behaviour is verified and lists no path is refused, and no move starts on it', () => {
    const h = fromFixture();
    edit(h, 'card_check', withoutPaths);
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(
      errors[0]!,
      /^contracts\/card_check\.md#Source paths: no source path is listed, and this contract is 'moves', whose behaviour is verified against ported-code\./,
    );
    assert.match(errors[0]!, /speclift contract path card_check --where <file>:<lines> --what/);
    const move = app.createMove(h, 'card_check', false);
    assert.ok(!move.ok);
    assert.match(JSON.stringify(move.error), /no source path is listed/);
    // It bears on its own contract only.
    assert.ok(app.createMove(h, 'due_date', false).ok);
  });

  test('a contract that stays or is deleted needs none', () => {
    const h = fromFixture();
    h.files.write(contractFile(h, 'renew_loan'), withoutPaths(textOf(h, contractFile(h, 'loan_history'))).replace('# Contract: Loan_History', '# Contract: Renew_Loan'));
    assert.deepEqual(declareErrors(h).filter((e) => e.includes('Source paths')), []);
  });

  test('a path no live case names, with no reason, is refused, by id', () => {
    const h = fromFixture();
    edit(h, 'card_check', (t) => t.replace('- **PATHS** P-2\n', ''));
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(
      errors[0]!,
      /^contracts\/card_check\.md#Source paths\.P-2: at Loans\.vb:120-122, the branch taken: an input of fewer than 9 characters returns the empty string: no live case names it, and no reason is given\./,
    );
    assert.match(errors[0]!, /speclift contract path card_check P-2 --not-covered "<the reason>" --who <name>`\. A capture set is a sample/);
    // A reason clears it, and the path is then reported as left uncovered.
    const marked = app.markNotCovered(h, 'card_check', 'P-2', 'an empty input cannot be sent through any published operation', 'the engineer');
    assert.ok(marked.ok, marked.ok ? '' : JSON.stringify(marked.error));
    assert.deepEqual(declareErrors(h), []);
    assert.ok(pathCoverage(app.readView(h)).uncovered.some((u) => u.contract === 'card_check' && u.id === 'P-2' && /cannot be sent/.test(u.reason)));
  });

  test('a case rejected as a broken detector covers nothing', () => {
    const h = fromFixture();
    // card_check P-5 is named by `a check of ten is written as x`, which is calibrated, and by a rejected case.
    edit(h, 'card_check', (t) => t.replace('- **PATHS** P-3, P-5\n', '- **PATHS** P-3\n'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /^contracts\/card_check\.md#Source paths\.P-5: .*the 1 case\(s\) naming it were rejected as broken detectors, so none is a check/);
  });

  test('a superseded case covers nothing', () => {
    const h = fromFixture();
    // `first digit weighs 10` is superseded. Naming a path on it alone leaves the path bare.
    edit(h, 'card_check', (t) =>
      t
        .replace('- **PATHS** P-1\n', '')
        .replace('- **SUPERSEDED BY** card_check:the-weight-of-each-position\n', '- **PATHS** P-1\n- **SUPERSEDED BY** card_check:the-weight-of-each-position\n'),
    );
    assert.ok(declareErrors(h).some((e) => /#Source paths\.P-1: .*no live case names it/.test(e)));
  });

  test('a case naming a path that is not listed is refused', () => {
    const h = fromFixture();
    edit(h, 'card_check', (t) => t.replace('- **PATHS** P-2\n', '- **PATHS** P-2, P-9\n'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /^contracts\/card_check\.md#card_check:an-empty-string: PATHS names 'P-9', which is not a source path of this contract\./);
  });

  test('a path whose file is not in the declared source, or whose lines are not in the file, is refused', () => {
    const h = fromFixture();
    edit(h, 'card_check', (t) => t.replace('| P-1 | Loans.vb:117-119 |', '| P-1 | Hash.vb:1-3 |').replace('| P-2 | Loans.vb:120-122 |', '| P-2 | Loans.vb:120-400 |'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 2, errors.join('\n'));
    assert.match(errors[0]!, /^contracts\/card_check\.md#Source paths\.P-1: is at 'Hash\.vb', which is not a file in the declared source/);
    assert.match(errors[1]!, /^contracts\/card_check\.md#Source paths\.P-2: is at Loans\.vb, lines 120-400, and the file has 149 line\(s\), numbered from 1/);
  });

  test('a file outside the declared source is not in it, though it is in the port', () => {
    const h = fromFixture();
    edit(h, 'card_check', (t) => t.replace('| P-1 | Loans.vb:117-119 |', '| P-1 | speclift/project.md:1-3 |'));
    assert.ok(declareErrors(h).some((e) => /P-1: is at 'speclift\/project\.md', which is not a file in the declared source/.test(e)));
    // Written from the port's directory, a file inside the source is found.
    edit(h, 'card_check', (t) => t.replace('| P-1 | speclift/project.md:1-3 |', '| P-1 | legacy/lending/Loans.vb:117-119 |'));
    assert.deepEqual(declareErrors(h), []);
  });

  test('an id that is not P-n, a repeated id, no what and no place are each named', () => {
    const problems = pathProblems(
      [
        { id: 'A', where: 'Loans.vb:1', what: 'x', evidence: '', notCovered: '' },
        { id: 'P-1', where: 'Loans.vb:1', what: '', evidence: '', notCovered: '' },
        { id: 'P-1', where: 'somewhere in the middle', what: 'x', evidence: '', notCovered: '' },
        { id: 'P-2', where: 'Loans.vb:9-3', what: 'x', evidence: '', notCovered: '' },
      ],
      { 'Loans.vb': 20 },
    ).map((p) => `${p.id}: ${p.message}`);
    assert.match(problems[0]!, /^A: 'A' is not a path id/);
    assert.match(problems[1]!, /^P-1: does not say what the path is/);
    assert.match(problems[2]!, /^P-1: is listed twice/);
    assert.match(problems[3]!, /^P-1: is at 'somewhere in the middle', which names no place in the source\. Say where it is as `<file>:<lines>`/);
    assert.match(problems[4]!, /^P-2: is at Loans\.vb, lines 9-3, which run backwards/);
    assert.equal(problems.length, 5);
  });
});

describe('the paths are written by commands', () => {
  test('a path takes the next id and is written into the contract, above its recorded behaviour', () => {
    const h = fromFixture();
    const added = app.addPath(h, { contract: 'card_check', where: '`Loans.vb:127`', what: 'the exit: the key is returned', notCovered: '' });
    assert.ok(added.ok, added.ok ? '' : JSON.stringify(added.error));
    assert.deepEqual(added.value, { id: 'P-6', where: 'Loans.vb:127', what: 'the exit: the key is returned', evidence: '', notCovered: '' });
    assert.deepEqual(pathsOf(h, 'card_check').at(-1), added.value);
    const text = textOf(h, contractFile(h, 'card_check'));
    assert.match(text, /^\| P-6 \| Loans\.vb:127 \| the exit: the key is returned \| - \| - \|$/m);
    assert.ok(text.indexOf('## Source paths') < text.indexOf('## Recorded behaviour'));
    // Listed and not yet covered, it blocks the next declare until it has a case or a reason.
    assert.ok(declareErrors(h).some((e) => /card_check\.md#Source paths\.P-6: .*no live case names it/.test(e)));
    assert.ok(!app.createMove(h, 'card_check', false).ok);
  });

  test('a contract with no section gets one, and nothing else in it changes', () => {
    const h = fromFixture();
    edit(h, 'card_check', withoutPaths);
    const before = textOf(h, contractFile(h, 'card_check'));
    assert.ok(app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit', notCovered: '' }).ok);
    const after = textOf(h, contractFile(h, 'card_check'));
    assert.deepEqual(pathsOf(h, 'card_check').map((p) => p.id), ['P-1']);
    assert.equal(withoutPaths(after), before);
    assert.ok(after.indexOf('## Bindings') < after.indexOf('## Source paths'));
    assert.ok(after.indexOf('## Source paths') < after.indexOf('## Recorded behaviour'));
  });

  test('it refuses a place that is not in the source, a malformed place, a blank line and a repeat', () => {
    const h = fromFixture();
    const add = (where: string, what: string, notCovered = '') => app.addPath(h, { contract: 'card_check', where, what, notCovered });
    const message = (r: ReturnType<typeof add>): string => (r.ok ? '' : JSON.stringify(r.error));
    assert.match(message(add('Hash.vb:1-3', 'x')), /is at 'Hash\.vb', which is not a file in the declared source[^]*legacy\/lending/);
    assert.match(message(add('Loans.vb:162-172', 'x')), /the file has 149 line\(s\)/);
    assert.match(message(add('Loans.vb', 'x')), /names no place in the source/);
    assert.match(message(add('Loans.vb:1', ' ')), /needs --where and --what/);
    assert.match(message(add('Loans.vb:120-122', 'the branch taken: an input of fewer than 9 characters returns the empty string')), /already lists that path, as P-2/);
    assert.match(message(add('Loans.vb:1', 'x', 'tbd')), /'tbd' is not a reason/);
    assert.match(message(app.addPath(h, { contract: 'nowhere', where: 'Loans.vb:1', what: 'x', evidence: '', notCovered: '' })), /contract document for 'nowhere'/);
    assert.equal(pathsOf(h, 'card_check').length, 5, 'nothing was written');
  });

  test('marking a path not covered needs a reason, and a path a case names takes none', () => {
    const h = fromFixture();
    const mark = (id: string, reason: string) => app.markNotCovered(h, 'card_check', id, reason, 'the engineer');
    assert.match(JSON.stringify((mark('P-1', '') as { error: unknown }).error), /needs the reason/);
    assert.match(JSON.stringify((mark('P-1', 'n/a') as { error: unknown }).error), /needs the reason/);
    assert.match(JSON.stringify((mark('P-9', 'x y z') as { error: unknown }).error), /source path 'P-9' in 'card_check'/);
    const covered = mark('P-1', 'nobody can send nothing');
    assert.ok(!covered.ok);
    assert.match(JSON.stringify(covered.error), /P-1 is named by a case, so it is covered/);
  });

  test('a path listed in error is withdrawn with its reason: its row and id stay, and it is in no count (R-22)', () => {
    const h = fromFixture();
    const before = app.reportStatus(h).paths;
    const added = app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit: the key is returned', notCovered: '' });
    assert.ok(added.ok);
    assert.ok(declareErrors(h).some((e) => /card_check\.md#Source paths\.P-6/.test(e)));
    const withdraw = (id: string, reason: string) => app.withdrawPath(h, 'card_check', id, reason);
    assert.match(JSON.stringify((withdraw('P-6', '') as { error: unknown }).error), /withdrawing a path needs the reason/);
    assert.match(JSON.stringify((withdraw('P-6', 'tbd') as { error: unknown }).error), /withdrawing a path needs the reason/);
    assert.match(JSON.stringify((withdraw('P-9', 'listed twice') as { error: unknown }).error), /source path 'P-9' in 'card_check'/);
    const done = withdraw('P-6', 'the same exit as P-5, listed twice');
    assert.ok(done.ok, done.ok ? '' : JSON.stringify(done.error));
    assert.deepEqual(done.value.cases, []);
    assert.deepEqual(declareErrors(h), []);
    assert.match(textOf(h, contractFile(h, 'card_check')), /^\| P-6 \| Loans\.vb:127 \| the exit: the key is returned \| - \| - \| the same exit as P-5, listed twice \|$/m);
    // Counted nowhere, and its id is not given again.
    const after = app.reportStatus(h).paths;
    assert.equal(after.listed, before.listed);
    assert.equal(after.covered, before.covered);
    const next = app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit: the key is returned', notCovered: 'nothing can reach it', decidedBy: 'the engineer' });
    assert.ok(next.ok);
    assert.equal(next.value.id, 'P-7');
    assert.match(JSON.stringify((withdraw('P-6', 'again') as { error: unknown }).error), /P-6 is already withdrawn/);
    assert.match(JSON.stringify((app.markNotCovered(h, 'card_check', 'P-6', 'a reason') as { error: unknown }).error), /source path 'P-6' in 'card_check'/);
  });

  test('a withdrawn path is as visible as an uncovered one: status, the listing, the gate and the pack give its reason', () => {
    const h = fromFixture();
    assert.ok(app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit: the key is returned', notCovered: '' }).ok);
    assert.ok(app.withdrawPath(h, 'card_check', 'P-6', 'the same exit as P-5, listed twice').ok);
    const status = render.status(app.reportStatus(h));
    assert.match(status, /^source paths: 23 listed, 20 with a case, 3 left uncovered, 1 withdrawn$/m);
    assert.match(status, /^ {2}card_check P-6, at Loans\.vb:127: the exit: the key is returned\. Withdrawn from the list: the same exit as P-5, listed twice$/m);
    const listing = app.reportPaths(h, 'card_check');
    assert.ok(listing.ok);
    assert.match(render.paths(listing.value), /P-6 +Loans\.vb:127 +the exit: the key is returned\n +WITHDRAWN: the same exit as P-5, listed twice/);
    assert.ok(gateDecision(app.readView(h), []).doesNotRestOn.some((x) => /^a source path taken off the list: card_check P-6, .*Withdrawn from the list: the same exit as P-5/.test(x)));
    const built = app.buildEvidence(h, '2026-09-30');
    assert.ok(built.ok);
    assert.match(textOf(h, built.value.path), /- card_check P-6, at Loans\.vb:127: the exit: the key is returned\. Withdrawn from the list: the same exit as P-5, listed twice/);
  });

  test('withdrawing a path a case names takes the name off the case, and a case that names it afterwards is refused', () => {
    const h = fromFixture();
    const naming = app.readView(h).contracts.find((c) => c.id === contractId('card_check'))!;
    const path = naming.paths[0]!.id;
    const done = app.withdrawPath(h, 'card_check', path, 'not a path the source takes');
    assert.ok(done.ok, done.ok ? '' : JSON.stringify(done.error));
    assert.ok(done.value.cases.length > 0, 'the fixture covers it');
    assert.ok(!declareErrors(h).some((e) => /which was withdrawn/.test(e)));
    assert.ok(!new RegExp(`PATHS\\*\\* [^\\n]*\\b${path}\\b`).test(textOf(h, contractFile(h, 'card_check'))));
    edit(h, 'card_check', (t) => t.replace('#### Scenario: an empty string\n\n', `#### Scenario: an empty string\n\n- **PATHS** ${path}\n`));
    assert.ok(declareErrors(h).some((e) => new RegExp(`names '${path}', which was withdrawn from the list of this contract`).test(e)));
  });

  test('withdrawing a path a held-back case names does not name the case while the seal is shut', () => {
    const h = fromFixture();
    const view = app.readView(h);
    const held = view.ledger.rows.find((r) => r.partition === 'held-out' && r.contract === contractId('fine_amount'));
    assert.ok(held, 'the fixture holds a fine_amount case back');
    // Withdraw every path in turn: whichever the held-back case names, its id never comes back.
    let counted = 0;
    for (const p of pathsOf(h, 'fine_amount')) {
      const done = app.withdrawPath(h, 'fine_amount', p.id, 'listed on the wrong contract');
      assert.ok(done.ok, done.ok ? '' : JSON.stringify(done.error));
      assert.ok(!done.value.cases.includes(held.id as string), `${p.id} names the held-back case`);
      counted += done.value.heldBack;
    }
    assert.ok(counted > 0, 'and it is counted, not named');
  });

  test('a contract whose every path is withdrawn lists none', () => {
    const h = fromFixture();
    for (const p of pathsOf(h, 'card_check')) assert.ok(app.withdrawPath(h, 'card_check', p.id, 'listed on the wrong contract').ok);
    assert.ok(declareErrors(h).some((e) => /card_check\.md#Source paths: no source path is listed/.test(e)));
  });

  test('a path is named on a case already recorded, and on a new case as it is recorded', () => {
    const h = fromFixture();
    assert.ok(app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit: the key is returned', notCovered: '' }).ok);
    const named = app.namePathOnCase(h, 'card_check', 'P-6', 'card_check:a-check-of-ten-is-written-as-x');
    assert.ok(named.ok, named.ok ? '' : JSON.stringify(named.error));
    assert.deepEqual(named.value, { path: 'P-6', case: 'card_check:a-check-of-ten-is-written-as-x', paths: ['P-3', 'P-5', 'P-6'] });
    assert.match(textOf(h, contractFile(h, 'card_check')), /#### Scenario: a check of ten is written as x\n\n[^#]*- \*\*PATHS\*\* P-3, P-5, P-6\n/);
    assert.equal((textOf(h, contractFile(h, 'card_check')).match(/#### Scenario: a check of ten is written as x\n\n[^#]*/)?.[0].match(/\*\*PATHS\*\*/g) ?? []).length, 1);
    assert.deepEqual(declareErrors(h), []);
    // By title too, and naming it twice changes nothing.
    assert.deepEqual((app.namePathOnCase(h, 'card_check', 'P-6', 'a check of ten is written as x') as { value: { paths: readonly string[] } }).value.paths, ['P-3', 'P-5', 'P-6']);
    assert.ok(!app.namePathOnCase(h, 'card_check', 'P-7', 'a-check-of-ten-is-written-as-x').ok);
    assert.ok(!app.namePathOnCase(h, 'card_check', 'P-6', 'no such case').ok);

    const recorded = app.addCase(h, {
      contract: 'card_check',
      requirement: 'Short input returns empty output',
      statement: '',
      unnamed: false,
      title: 'a single space',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:124-126',
      when: 'Card_Check is called with one space',
      then: 'the result is the one character at 72',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
      paths: ['P-3', 'P-6'],
    });
    assert.ok(recorded.ok, recorded.ok ? '' : JSON.stringify(recorded.error));
    assert.match(textOf(h, contractFile(h, 'card_check')), /#### Scenario: a single space\n\n[^#]*- \*\*PATHS\*\* P-3, P-6\n/);
    const unlisted = app.addCase(h, {
      contract: 'card_check',
      requirement: 'Short input returns empty output',
      statement: '',
      unnamed: false,
      title: 'two spaces',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:124-126',
      when: 'Card_Check is called with two spaces',
      then: 'two characters',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
      paths: ['P-40'],
    });
    assert.ok(!unlisted.ok);
    assert.match(JSON.stringify(unlisted.error), /'P-40' is not a source path of 'card_check'/);
  });
});

describe('a path found while a move is open', () => {
  const openMove = (h: Harness): string => {
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const dir = `${h.layout.moves}/001-card_check`;
    h.files.write(`${dir}/evidence.md`, textOf(h, `${dir}/evidence.md`).replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'));
    h.files.write(`${dir}/tasks.md`, textOf(h, `${dir}/tasks.md`).replaceAll('- [ ]', '- [x]'));
    smokePassed(h);
    return dir;
  };

  test('blocks the close until it has a case, and a case in the move\'s delta is one', () => {
    const h = fromFixture();
    const dir = openMove(h);
    // The verifier read the source and found a path the list missed.
    assert.ok(app.addPath(h, { contract: 'card_check', where: 'Loans.vb:127', what: 'the exit: the key is returned', notCovered: '' }).ok);
    const refused = app.archiveMove(h, '001-card_check');
    assert.ok(!refused.ok);
    assert.match(JSON.stringify(refused.error), /Source paths\.P-6: .*no live case names it/);

    h.files.write(
      `${dir}/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: The key is returned whole\n\nThe system SHALL return every character.\n\n' +
        '#### Scenario: the key is as long as the code\n\n- **PROVENANCE** read\n- **EVIDENCE** Loans.vb:127\n- **PATHS** P-6\n- **WHEN** Card_Check is called with four characters\n- **THEN** the result has four characters\n',
    );
    assert.deepEqual(declareErrors(h), []);
    const closed = app.archiveMove(h, '001-card_check');
    assert.ok(closed.ok, closed.ok ? '' : JSON.stringify(closed.error));
    // Folded, the case carries its label into the contract, and the path stays covered.
    assert.match(textOf(h, contractFile(h, 'card_check')), /#### Scenario: the key is as long as the code\n\n[^#]*- \*\*PATHS\*\* P-6\n/);
    assert.deepEqual(declareErrors(h), []);
  });

  test('a case in the delta that names a stated platform path is refused, and covers nothing (R-24)', () => {
    const h = fromFixture();
    const dir = openMove(h);
    const listed = app.addPath(h, {
      contract: 'card_check',
      where: 'platform: the web service host',
      what: 'a GET on the service address answers the page the host generates',
      evidence: 'stated by the engineer: they saw it on staging',
      notCovered: 'nothing was captured and nothing documents it',
      decidedBy: 'the engineer',
    });
    assert.ok(listed.ok, listed.ok ? '' : JSON.stringify(listed.error));
    const id = listed.value.id;
    h.files.write(
      `${dir}/behaviour-delta.md`,
      `# D\n\n## ADDED Requirements\n\n### Requirement: R\n\nThe system SHALL.\n\n#### Scenario: help\n\n- **PROVENANCE** read\n- **EVIDENCE** Loans.vb:127\n- **PATHS** ${id}\n- **WHEN** a\n- **THEN** b\n`,
    );
    const errors = declareErrors(h);
    assert.ok(errors.some((e) => e.startsWith(`moves/001-card_check/behaviour-delta.md#help: names ${id}. Nothing in the port is evidence`)), errors.join('\n'));
    const view = app.readView(h);
    const row = coverageOf(view, view.contracts.find((c) => c.id === contractId('card_check'))!).rows.find((r) => r.path.id === id);
    assert.equal(row?.state.kind, 'not-covered', 'a case in the delta covers nothing');
  });

  test('a case in the delta that names a path nobody listed is refused', () => {
    const h = fromFixture();
    const dir = openMove(h);
    h.files.write(
      `${dir}/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: R\n\nThe system SHALL.\n\n#### Scenario: late\n\n- **PROVENANCE** read\n- **PATHS** P-31\n- **WHEN** a\n- **THEN** b\n',
    );
    assert.ok(declareErrors(h).some((e) => /card_check:late, in the behaviour delta of move 001-card_check: PATHS names 'P-31'/.test(e)));
  });
});

describe('what is reported, and what is never named', () => {
  test('status counts paths per contract and for the port, and lists each one left uncovered with its reason', () => {
    const h = fromFixture();
    const status = app.reportStatus(h);
    assert.equal(status.paths.listed, 23);
    assert.equal(status.paths.covered, 20);
    const row = status.rows.find((r) => r.id === 'fine_amount');
    assert.equal(row?.paths, 9);
    assert.equal(row?.pathsCovered, 8);
    const text = render.status(status);
    assert.match(text, /^source paths: 23 listed, 20 with a case, 3 left uncovered$/m);
    assert.match(text, /^ {2}loan_history P-3, at Loans\.vb:9: the helper library raises: nothing here catches it\. Not covered: DEP-1 cannot be read/m);
    assert.match(text, /^ {2}fine_amount P-7, at Loans\.vb:49-50,73-113: .*Not covered: the closing-day calendar is the declared gap closing-days/m);
    assert.match(text, /\bpth\b/);
  });

  test('a path covered only by a held-back case counts as covered, and the case is named nowhere', () => {
    const h = fromFixture();
    const view = app.readView(h);
    const heldBack = view.ledger.rows.filter((r) => r.partition === 'held-out').map((r) => r.id as string);
    assert.ok(heldBack.includes('due_date:an-item-type-with-no-lending-rule'), 'the fixture holds this case back');
    // due_date P-3, the branch not taken, is named by that case alone.
    const contract = view.contracts.find((c) => c.id === contractId('due_date'))!;
    const p3 = coverageOf(view, contract).rows.find((r) => r.path.id === 'P-3');
    assert.deepEqual(p3?.state, { kind: 'covered' });

    const built = app.buildEvidence(h, '2026-09-30');
    assert.ok(built.ok);
    const pack = textOf(h, built.value.path);
    const reported = app.reportPaths(h);
    assert.ok(reported.ok);
    const shown = [
      render.status(app.reportStatus(h)),
      render.paths(reported.value),
      pack,
      JSON.stringify(gateDecision(view, [])),
      JSON.stringify(reported.value),
    ].join('\n');
    for (const id of heldBack) assert.ok(!shown.includes(id), `${id} is shown while sealed`);
    for (const slug of ['an-item-type-with-no-lending-rule', 'loan-already-paid', 'the-fine-is-read-from-the-loans-table']) {
      assert.ok(!shown.includes(slug), `${slug} is shown while sealed`);
    }
  });

  test('a held-back case that names an unlisted path is refused without being named', () => {
    const h = fromFixture();
    edit(h, 'due_date', (t) => t.replace('- **PATHS** P-3\n', '- **PATHS** P-3, P-44\n'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /^contracts\/due_date\.md#Source paths: a held-back case names 'P-44', which is not a source path of this contract/);
    assert.ok(!errors[0]!.includes('an-item-type-with-no-lending-rule'));
  });

  test('the pack has a section with the counts and the uncovered paths', () => {
    const h = fromFixture();
    const built = app.buildEvidence(h, '2026-09-30');
    assert.ok(built.ok);
    const section = textOf(h, built.value.path).split('## Source paths, and how many have a case')[1]!.split('\n## ')[0]!;
    assert.match(section, /\| `fine_amount` \| 9 \| 8 \| 1 \|/);
    assert.match(section, /\| \*\*the port\*\* \| 23 \| 20 \| 3 \|/);
    assert.match(section, /- loan_history P-3, at Loans\.vb:9: .*Not covered: DEP-1 cannot be read/);
    assert.match(section, /A list can still miss a path/);
  });

  test('the gate says what the decision rests on, and names each uncovered path among what it does not', () => {
    const h = fromFixture();
    const d = gateDecision(app.readView(h), []);
    assert.ok(d.restsOn.some((x) => /^20 of 23 listed source path\(s\) with a case, across 4 contract\(s\)\. An agent listed the paths/.test(x)));
    const not = d.doesNotRestOn.filter((x) => x.startsWith('a case for a listed source path'));
    assert.equal(not.length, 3);
    assert.match(not[1]!, /fine_amount P-7, at Loans\.vb:49-50,73-113: .*Not covered: the closing-day calendar/);
    // A contract that lists nothing is said to have no measure.
    edit(h, 'card_check', withoutPaths);
    assert.ok(gateDecision(app.readView(h), []).doesNotRestOn.some((x) => /any measure of how much of the source `card_check` records: it lists no source path/.test(x)));
  });

  test('the brief carries no PATHS label, since the builder does not read the source', () => {
    const h = fromFixture();
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.ok(!/\*\*PATHS\*\*/.test(brief.value));
    assert.ok(!/## Source paths/.test(brief.value));
  });
});

describe('a source declared as one file, such as an interface description (R-25)', () => {
  const oneFile = (h: Harness, source: string): void => {
    h.files.write(h.layout.project, textOf(h, h.layout.project).replace(/^- path: legacy\/lending$/m, `- path: ${source}`));
    assert.ok(app.amend(h, { kind: 'change', who: 'the engineer', what: 'the source is one file', why: 'an interface-only port', invalidates: ['nothing'] }).ok);
  };

  test('a path names it by its file name or as written from the port, and the fixture\'s paths still resolve', () => {
    const h = fromFixture();
    oneFile(h, 'legacy/lending/Loans.vb');
    assert.deepEqual(declareErrors(h), []);
    for (const where of ['Loans.vb:13', 'legacy/lending/Loans.vb:14']) {
      const listed = app.addPath(h, { contract: 'loan_history', where, what: `the entry point at ${where}`, notCovered: '' });
      assert.ok(listed.ok, listed.ok ? '' : JSON.stringify(listed.error));
    }
    const other = app.addPath(h, { contract: 'loan_history', where: 'Other.vb:1', what: 'elsewhere', notCovered: '' });
    assert.ok(!other.ok);
    assert.match(JSON.stringify(other.error), /is not a file in the declared source[\s\S]*named by its file name/);
  });

  test('outside the port, it is read by its file name as a path and as a case\'s evidence', () => {
    const h = fromFixture();
    h.files.write('/elsewhere/service.xml', '<service>\n  <operation name="Due_Date"/>\n</service>\n');
    oneFile(h, '/elsewhere/service.xml');
    assert.equal(app.readSourceFile(h, '/elsewhere/service.xml', 'service.xml')?.split('\n').length, 4);
    assert.match(app.readPortFile(h, '/elsewhere/service.xml', 'service.xml') ?? '', /operation/);
    assert.equal(app.readSourceFile(h, '/elsewhere/service.xml', 'other.xml'), undefined);
    assert.equal(app.readPortFile(h, '/elsewhere/service.xml', 'other.xml'), undefined);
  });
});
