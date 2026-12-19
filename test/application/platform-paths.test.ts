import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { contractId, coverageOf, describeUncovered, evidenceOf, pathCoverage, placeOf, scenariosFor, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * What the hosting platform answers is a path of the contract that owns the surface (R-24).
 * A port deleted its source's generated help page, a bare GET on the service address, by
 * calling it "not an operation": the platform produces it, no source file holds it, and so no
 * contract owned it.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const declareErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error' && d.stage === 'declare')
    .map((d) => `${d.where}: ${d.message}`);

const HOST = 'platform: the host\'s date formatting';
const WHAT = 'a return date is written with the calendar of the host\'s culture';

const add = (h: Harness, evidence: string, notCovered = '') =>
  app.addPath(h, { contract: 'loan_history', where: HOST, what: WHAT, evidence, notCovered, decidedBy: notCovered === '' ? '' : 'the engineer' });

const message = (r: { readonly ok: boolean; readonly error?: unknown }): string => (r.ok ? '' : JSON.stringify(r.error));

describe('a path may be something the platform answers', () => {
  test('its place is the platform and what provides it, and its evidence is a capture or the platform\'s documentation', () => {
    assert.deepEqual(placeOf("platform: the host's date formatting"), { kind: 'platform', provider: "the host's date formatting" });
    assert.deepEqual(placeOf('Platform:'), { kind: 'platform', provider: '' });
    assert.deepEqual(evidenceOf('capture captures/calendar.http'), { kind: 'capture', file: 'captures/calendar.http' });
    assert.deepEqual(evidenceOf('documented: the host\'s manual, section 4'), { kind: 'documented', where: 'the host\'s manual, section 4' });
    assert.deepEqual(evidenceOf(''), { kind: 'none' });
    assert.deepEqual(evidenceOf('everybody knows it'), { kind: 'unreadable' });
    assert.deepEqual(evidenceOf('documented'), { kind: 'unreadable' });
    assert.deepEqual(evidenceOf('stated by the engineer: they saw the host answer it on staging'), {
      kind: 'stated',
      who: 'the engineer',
      how: 'they saw the host answer it on staging',
    });
    assert.deepEqual(evidenceOf('Stated by the engineer'), { kind: 'stated', who: 'the engineer', how: '' });
  });

  test('the fixture lists one, with its evidence, and it is written with the others', () => {
    const h = fromFixture();
    const path = app.readView(h).contracts.find((c) => c.id === contractId('due_date'))?.paths.at(-1);
    assert.equal(path?.id, 'P-6');
    assert.equal(path?.where, "platform: the host's date formatting");
    assert.match(path?.evidence ?? '', /^documented the runtime's custom date format strings/);
    assert.deepEqual(declareErrors(h), []);
    const text = h.files.read(`${h.layout.contracts}/due_date.md`);
    assert.ok(text.ok);
    assert.match(text.value, /^\| id \| where \| what \| evidence \| not covered \| decided by \|$/m);
    const reported = app.reportPaths(h, 'due_date');
    assert.ok(reported.ok);
    assert.match(render.paths(reported.value), /P-6 {3}platform: the host's date formatting .*\n {8}evidence: documented the runtime's custom date format strings/);
  });

  test('a section written before the evidence column is still read, every path in the source', () => {
    const h = fromFixture();
    const decoded = h.codec.decodeContract(
      contractId('x'),
      '# Contract: X\n\n## Source paths\n\n| id | where | what | not covered |\n|---|---|---|---|\n| P-1 | Loans.vb:15 | an exit | - |\n',
    ).value;
    assert.deepEqual(decoded.paths, [{ id: 'P-1', where: 'Loans.vb:15', what: 'an exit', evidence: '', notCovered: '' }]);
  });
});

describe('a platform path is held to its evidence', () => {
  test('one with no evidence, or with something that is neither form, is refused when it is listed', () => {
    const h = fromFixture();
    assert.match(message(add(h, '')), /is a platform behaviour with no evidence that it exists\. It is in no source file/);
    assert.match(message(add(h, 'everybody knows it')), /gives 'everybody knows it' as its evidence, which is none of the forms/);
    assert.match(message(app.addPath(h, { contract: 'loan_history', where: 'platform:', what: WHAT, evidence: 'documented x', notCovered: '' })), /does not say what provides it/);
    assert.match(message(add(h, 'capture captures/calendar.http')), /cites the capture 'captures\/calendar\.http', which is not a file in the port/);
    // Evidence is for a platform path. A path in the source names its lines.
    assert.match(
      message(app.addPath(h, { contract: 'loan_history', where: 'Loans.vb:13', what: 'the entry point', evidence: 'documented x', notCovered: '' })),
      /--evidence is for a path the platform provides/,
    );
  });

  test('a capture in the port is evidence, and so is where the platform documents it', () => {
    const h = fromFixture();
    h.files.write(`${h.layout.root}/captures/calendar.http`, 'HTTP/1.1 200 OK\n\n2569-03-09\n');
    const captured = add(h, 'capture captures/calendar.http', 'never compared');
    assert.ok(captured.ok, message(captured));
    assert.equal(captured.value.evidence, 'capture captures/calendar.http');
    const documented = app.addPath(h, {
      contract: 'loan_history',
      where: HOST,
      what: 'a request for an operation the service does not have answers the host\'s own fault',
      evidence: 'documented the host\'s manual, under unknown operations',
      notCovered: 'the probe allowance does not cover an unknown operation, and the manual names the fault without its text',
      decidedBy: 'the engineer',
    });
    assert.ok(documented.ok, message(documented));
    assert.deepEqual(declareErrors(h), []);
  });

  test('where nobody captured it and nothing documents it, a person may state it, and it goes not covered with their name (R-24)', () => {
    const h = fromFixture();
    const stated = add(h, 'stated by the engineer: they saw the host answer it on staging', 'nothing was captured and nothing documents it');
    assert.ok(stated.ok, message(stated));
    assert.deepEqual(declareErrors(h), []);
    const shown = app.readView(h);
    assert.ok(
      pathCoverage(shown).uncovered.some((u) => u.where === HOST && u.decidedBy === 'the engineer'),
      'the gate shows it, with who decided it goes without a case',
    );
  });

  test('no case covers a stated path: recording one, naming one, or writing one by hand is refused, and the gate counts none (R-24)', () => {
    const h = fromFixture();
    assert.ok(add(h, 'stated by the engineer: they saw the host answer it on staging').ok);
    const CASE = {
      contract: 'loan_history',
      requirement: 'The host writes a date in its own calendar',
      statement: 'The system SHALL write the year of a return date in the calendar of the host\'s culture.',
      unnamed: false,
      title: 'the date calendar',
      provenance: 'read' as const,
      source: '',
      evidence: 'Loans.vb:8-10',
      when: 'a return date is written on a host set to another calendar',
      then: 'the year digits follow that calendar',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
    };
    assert.match(message(app.addCase(h, { ...CASE, paths: ['P-4'] })), /a case cannot name P-4\. Nothing in the port is evidence for a case of P-4/);
    const recorded = app.addCase(h, { ...CASE, paths: [] });
    assert.ok(recorded.ok, message(recorded));
    assert.match(message(app.namePathOnCase(h, 'loan_history', 'P-4', 'the date calendar')), /a case cannot name P-4/);
    const file = `${h.layout.contracts}/loan_history.md`;
    const text = h.files.read(file);
    assert.ok(text.ok);
    h.files.write(file, h.codec.setScenarioPaths(text.value, 'the-date-calendar', ['P-4']));
    const errors = declareErrors(h);
    assert.ok(errors.some((e) => /^contracts\/loan_history\.md#the-date-calendar: names P-4\. Nothing in the port is evidence/.test(e)), errors.join('\n'));
    const view = app.readView(h);
    const row = coverageOf(view, view.contracts.find((c) => c.id === contractId('loan_history'))!).rows.find((r) => r.path.id === 'P-4');
    assert.equal(row?.state.kind, 'uncovered', 'a case naming it covers nothing');
    assert.ok(errors.some((e) => /P-4: at platform: the host's date formatting, .*: no reason is given\. Nothing in the port is evidence for a case of P-4/.test(e)));
  });

  test('the gate shows that a stated path rests on a person\'s word, and who said it (R-24)', () => {
    const h = fromFixture();
    assert.ok(add(h, 'stated by the engineer: they saw the host answer it on staging', 'nothing was captured and nothing documents it').ok);
    const shown = pathCoverage(app.readView(h)).uncovered.find((u) => u.where === HOST && u.contract === 'loan_history');
    assert.ok(shown !== undefined);
    assert.match(describeUncovered(shown), /Decided by the engineer\. Only a statement shows it exists, by the engineer: they saw the host answer it on staging$/);
  });

  test('a held-back case naming a stated path is not named while the seal is shut, and withdrawing the path clears it (R-75)', () => {
    const h = fromFixture();
    assert.ok(add(h, 'stated by the engineer: they saw the host answer it on staging', 'nothing was captured and nothing documents it').ok);
    const slug = 'a-history-is-written-as-csv-lines';
    const contract = app.readView(h).contracts.find((c) => c.id === contractId('loan_history'));
    assert.ok(contract !== undefined);
    const held = scenariosFor(contract).find((s) => s.slug === slug);
    assert.ok(held !== undefined, 'the fixture holds this case back');
    const file = `${h.layout.contracts}/loan_history.md`;
    const text = h.files.read(file);
    assert.ok(text.ok);
    h.files.write(file, h.codec.setScenarioPaths(text.value, slug, [...held.paths, 'P-4']));
    const errors = declareErrors(h);
    assert.ok(
      errors.some((e) => /^contracts\/loan_history\.md#Source paths: a held-back case names P-4\. .*marking it not covered does not take it off the case/.test(e)),
      errors.join('\n'),
    );
    assert.ok(!errors.some((e) => e.includes(slug)), 'the held-back case is not named');
    assert.ok(app.withdrawPath(h, 'loan_history', 'P-4', 'named by a case it cannot cover').ok);
    assert.ok(!declareErrors(h).some((e) => /names P-4/.test(e)));
  });

  test('a stated path decided by an agent is told it has nothing to record a case from (R-75)', () => {
    const h = fromFixture();
    assert.ok(add(h, 'stated by the engineer: they saw the host answer it on staging', 'nothing was captured and nothing documents it').ok);
    assert.match(
      message(app.markNotCovered(h, 'loan_history', 'P-4', 'nothing was captured', 'the agent')),
      /Only a person's statement shows this behaviour, so it has nothing to record a case from/,
    );
    const file = `${h.layout.contracts}/loan_history.md`;
    const text = h.files.read(file);
    assert.ok(text.ok);
    h.files.write(file, text.value.replace(/^(\| P-4 \|.*\| )the engineer( \|)$/m, '$1the agent$2'));
    const errors = declareErrors(h);
    assert.ok(errors.some((e) => /P-4: is marked not covered and is decided by an agent.*Only a person's statement shows this behaviour exists/.test(e)), errors.join('\n'));
  });

  test('a case naming a withdrawn stated path is handled as one naming any withdrawn path (R-75)', () => {
    const h = fromFixture();
    assert.ok(add(h, 'stated by the engineer: they saw the host answer it on staging', 'nothing was captured and nothing documents it').ok);
    assert.ok(app.withdrawPath(h, 'loan_history', 'P-4', 'listed in error').ok);
    const recorded = app.addCase(h, {
      contract: 'loan_history',
      requirement: 'The host writes a date in its own calendar',
      statement: 'The system SHALL write the year of a return date in the calendar of the host\'s culture.',
      unnamed: false,
      title: 'the date calendar',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:8-10',
      when: 'a return date is written on a host set to another calendar',
      then: 'the year digits follow that calendar',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
      paths: ['P-4'],
    });
    assert.doesNotMatch(message(recorded), /a case cannot name P-4/);
    assert.ok(declareErrors(h).some((e) => /PATHS names 'P-4', which was withdrawn from the list/.test(e)));
  });

  test('a statement is refused unless a person makes it and says how they know', () => {
    const h = fromFixture();
    assert.match(message(add(h, 'stated by the agent: it saw it')), /who is not a named person: an agent or a delegation does not state it/);
    assert.match(message(add(h, 'stated by TBD: seen on staging')), /'TBD', who is not a named person\. Nothing in the port shows this behaviour/);
    assert.match(message(add(h, 'stated by the engineer')), /does not say how the person knows it/);
    assert.match(message(add(h, 'stated by the engineer: TBD')), /does not say how the person knows it/);
  });

  test('declare refuses one whose evidence is gone or was never there', () => {
    const h = fromFixture();
    h.files.write(`${h.layout.root}/captures/calendar.http`, 'HTTP/1.1 200 OK\n');
    assert.ok(add(h, 'capture captures/calendar.http', 'never compared').ok);
    const path = `${h.layout.contracts}/loan_history.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(path, text.value.replace('capture captures/calendar.http', 'capture captures/gone.http'));
    const gone = declareErrors(h);
    assert.equal(gone.length, 1, gone.join('\n'));
    assert.match(gone[0]!, /^contracts\/loan_history\.md#Source paths\.P-4: cites the capture 'captures\/gone\.http', which is not a file in the port/);
    h.files.write(path, text.value.replace('| capture captures/calendar.http |', '| - |'));
    assert.ok(declareErrors(h).some((e) => /P-4: is a platform behaviour with no evidence that it exists/.test(e)));
  });
});

describe('a platform behaviour is not dropped by omission', () => {
  test('listed with neither a case nor a reason, it is refused like any other path', () => {
    const h = fromFixture();
    h.files.write(`${h.layout.root}/captures/calendar.http`, 'HTTP/1.1 200 OK\n');
    assert.ok(add(h, 'capture captures/calendar.http').ok);
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(
      errors[0]!,
      /^contracts\/loan_history\.md#Source paths\.P-4: at platform: the host's date formatting, a return date is written with the calendar of the host's culture: no live case names it, and no reason is given/,
    );
    assert.ok(!app.createMove(h, 'loan_history', false).ok, 'no move of the contract starts over it');
  });

  test('a case that names it makes it a check on the contract, so only a declared break excuses it', () => {
    const h = fromFixture();
    h.files.write(`${h.layout.root}/captures/calendar.http`, 'HTTP/1.1 200 OK\n');
    assert.ok(add(h, 'capture captures/calendar.http').ok);
    const recorded = app.addCase(h, {
      contract: 'loan_history',
      requirement: 'The host writes a date in its own calendar',
      statement: 'The system SHALL write the year of a return date in the calendar of the host\'s culture.',
      unnamed: false,
      title: 'the date calendar',
      provenance: 'read',
      source: '',
      evidence: 'Loans.vb:8-10',
      when: 'a return date is written on a host set to another calendar',
      then: 'the year digits follow that calendar',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
      paths: ['P-4'],
    });
    assert.ok(recorded.ok, message(recorded));
    assert.deepEqual(declareErrors(h), []);
    const view = app.readView(h);
    const row = view.ledger.rows.find((r) => r.id === 'loan_history:the-date-calendar');
    assert.equal(row?.contract, 'loan_history');
    const covered = coverageOf(view, view.contracts.find((c) => c.id === contractId('loan_history'))!).rows.find((r) => r.path.id === 'P-4');
    assert.deepEqual(covered?.state, { kind: 'covered' });
  });

  test('left uncovered with a reason, it is named to whoever decides the gate', () => {
    const c = pathCoverage(app.readView(fromFixture()));
    const left = c.uncovered.find((u) => u.contract === 'due_date' && u.id === 'P-6');
    assert.equal(left?.where, "platform: the host's date formatting");
    assert.match(left?.reason ?? '', /outside the probe allowance/);
    assert.equal(left?.decidedBy, 'the engineer');
  });

  test('the characterize command says to list what the platform answers, and what dropping one takes', () => {
    const command = readFileSync(join(ROOT, 'commands', 'characterize.md'), 'utf8');
    assert.match(command, /--where "platform: <what provides it>"/);
    assert.match(command, /--evidence "capture <file>"/);
    assert.match(command, /generated/);
    assert.match(command, /whichever contract\s+owns the surface/);
    assert.match(command, /declared break/);
  });
});
