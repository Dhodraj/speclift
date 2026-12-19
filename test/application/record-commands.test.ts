import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { contractId, resultsRequired, scenariosFor, validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness, smokePassed } from '../support/harness.ts';

/**
 *The record has a command for what would otherwise need a helper script: a case found between moves, a gate result, an addition, and a way back to the
 * target as it stood when the last move closed. These hold those commands
 * (ADR-0003, R-92). Each writes through the codec, and each refuses what a hand edit would let in.
 */

const CASE = {
  contract: 'card_check',
  requirement: 'A segment above 32767 fails the call',
  statement: '',
  unnamed: false,
  title: 'failure at exactly 32768',
  provenance: 'read',
  source: '',
  evidence: 'Loans.vb:12-18',
  when: 'the first five digits reach exactly 32768',
  then: 'the call fails with an overflow error',
  who: '',
  where: '',
  why: '',
  affects: [],
  mappings: [],
} as const;

const scenario = (h: Harness, id: string) =>
  app
    .readView(h)
    .contracts.flatMap((c) => scenariosFor(c))
    .find((s) => s.id === id);

/** Close card_check's first move, as a verifier would after a pass. */
const closeMove = (h: Harness): void => {
  assert.ok(app.createMove(h, 'card_check', false).ok);
  const evidence = `${h.layout.moves}/001-card_check/evidence.md`;
  const e = h.files.read(evidence);
  assert.ok(e.ok);
  h.files.write(evidence, e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'));
  const tasks = `${h.layout.moves}/001-card_check/tasks.md`;
  const t = h.files.read(tasks);
  assert.ok(t.ok);
  h.files.write(tasks, t.value.replaceAll('- [ ]', '- [x]'));
};

describe('speclift contract case', () => {
  test('records a case under a requirement the contract has, with its evidence, and puts it in the ledger', () => {
    const h = fromFixture();
    const added = app.addCase(h, CASE);
    assert.ok(added.ok, added.ok ? '' : JSON.stringify(added.error));
    assert.equal(added.value, 'card_check:failure-at-exactly-32768');

    const s = scenario(h, 'card_check:failure-at-exactly-32768');
    assert.equal(s?.requirement, CASE.requirement);
    assert.equal(s?.evidence, 'Loans.vb:12-18');
    assert.equal(s?.why, 'unknown');
    const row = app.readView(h).ledger.rows.find((r) => r.id === 'card_check:failure-at-exactly-32768');
    assert.equal(row?.calibration, 'uncalibrated');
    // Found after the seal, so it cannot be part of what the seal attested.
    assert.equal(row?.partition, 'tuned');

    const text = h.files.read(`${h.layout.contracts}/card_check.md`);
    assert.ok(text.ok);
    assert.equal(text.value.split(`### Requirement: ${CASE.requirement}\n`).length - 1, 1, 'one heading, the case under it');
    assert.match(text.value, /- \*\*EVIDENCE\*\* Loans\.vb:12-18/);
  });

  test('a new requirement needs a statement, and may go under unnamed behaviour', () => {
    const h = fromFixture();
    const bare = app.addCase(h, { ...CASE, requirement: 'A lone surrogate is shifted too' });
    assert.ok(!bare.ok);
    assert.match(JSON.stringify(bare.error), /needs --statement/);

    const r = app.addCase(h, {
      ...CASE,
      requirement: 'A lone surrogate is shifted too',
      statement: 'The system SHALL shift a lone surrogate like any other character.',
      unnamed: true,
      title: 'lone surrogate',
    });
    assert.ok(r.ok);
    const contract = app.readView(h).contracts.find((c) => c.id === contractId('card_check'));
    assert.ok(contract?.sections['Unnamed behaviour'].some((q) => q.title === 'A lone surrogate is shifted too'));
    assert.ok(!validate(app.readView(h), 'declare').some((d) => d.severity === 'error' && /card_check/.test(d.where) && /statement|WHEN|THEN/.test(d.message)));
  });

  test('refuses a case with no evidence, a read case with no lines, and an observation with no source', () => {
    const h = fromFixture();
    assert.match(JSON.stringify((app.addCase(h, { ...CASE, evidence: '' }) as { error: unknown }).error), /--evidence/);
    assert.match(JSON.stringify((app.addCase(h, { ...CASE, evidence: 'the code' }) as { error: unknown }).error), /<file>:<lines>/);
    assert.match(
      JSON.stringify((app.addCase(h, { ...CASE, provenance: 'observed', evidence: 'captures/a.http' }) as { error: unknown }).error),
      /--source/,
    );
    assert.ok(app.addCase(h, { ...CASE, provenance: 'observed', source: 'traffic', evidence: 'captures/a.http' }).ok);
    assert.ok(!app.addCase(h, { ...CASE, title: 'another', provenance: 'counterexample' }).ok);
  });

  test('refuses a title the contract already holds, superseded ones included', () => {
    const h = fromFixture();
    assert.ok(!app.addCase(h, { ...CASE, title: 'failure at the boundary' }).ok);
    assert.ok(!app.addCase(h, { ...CASE, title: 'first digit weighs 10' }).ok, 'a superseded title is still an id');
  });

  test('refuses while a move is open on the contract, since the delta is where that case goes', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const r = app.addCase(h, CASE);
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /behaviour-delta\.md/);
  });
});

describe('speclift results record', () => {
  test('records a result for a case a break covers, through the codec, and the gate reads it', () => {
    const h = fromFixture();
    const wanted = resultsRequired(app.readView(h))[0];
    assert.ok(wanted !== undefined && wanted.kind !== 'held-back');
    const r = app.recordResult(h, { case: wanted.case, outcome: 'held', note: 'ran it against the target: it differed as expected', break: '' });
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
    const stored = app.readView(h).results.find((x) => x.case === wanted.case);
    assert.equal(stored?.outcome, 'held');
    assert.ok(!validate(app.readView(h), 'gate').some((d) => d.where === `evidence/results.md#${wanted.case}`));
  });

  test('refuses an outcome that does not fit the kind, a missing note, and a case the gate does not ask for', () => {
    const h = fromFixture();
    const wanted = resultsRequired(app.readView(h))[0]!;
    assert.ok(!app.recordResult(h, { case: wanted.case, outcome: 'holds', note: 'n', break: '' }).ok);
    assert.ok(!app.recordResult(h, { case: wanted.case, outcome: 'held', note: ' ', break: '' }).ok);
    assert.ok(!app.recordResult(h, { case: 'card_check:a-check-of-ten-is-written-as-x', outcome: 'held', note: 'n', break: '' }).ok);
  });

  test('refuses a held-back case while the seal is shut, and writes nothing', () => {
    const h = fromFixture();
    const held = app.readView(h).ledger.rows.find((r) => r.partition === 'held-out');
    assert.ok(held !== undefined);
    const r = app.recordResult(h, { case: held.id, outcome: 'holds', note: 'n', break: '' });
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /held back and the seal is shut/);
    assert.ok(!JSON.stringify(r.error).includes(held.id), 'the refusal does not name the case back');
    assert.ok(!h.files.exists(`${h.layout.evidence}/results.md`));
  });
});

describe('speclift additions add', () => {
  test('declares the next addition through the codec', () => {
    const h = fromFixture();
    const before = app.readView(h).additions.length;
    const r = app.addAddition(h, { what: '`target/package.json`', kind: 'scaffolding', why: 'the target stack needs a manifest', reachable: 'no', slot: '', move: 'card_check' });
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
    assert.equal(r.value.id, 'ADD-4');
    const all = app.readView(h).additions;
    assert.equal(all.length, before + 1);
    assert.deepEqual(all.at(-1), r.value);
  });

  test('refuses a malformed entry and records a reachable one, which validation then refuses', () => {
    const h = fromFixture();
    assert.ok(!app.addAddition(h, { what: 'x', kind: 'widget', why: 'y', reachable: 'no', slot: '', move: '' }).ok);
    assert.ok(!app.addAddition(h, { what: 'x', kind: 'double', why: 'y', reachable: '', slot: '', move: '' }).ok, 'reachable is said outright');
    assert.ok(!app.addAddition(h, { what: 'x', kind: 'double', why: '', reachable: 'no', slot: '', move: '' }).ok);
    assert.ok(!app.addAddition(h, { what: 'x', kind: 'insertion-stub', why: 'y', reachable: 'no', slot: '', move: '' }).ok);
    assert.ok(!app.addAddition(h, { what: 'x', kind: 'double', why: 'y', reachable: 'no', slot: '', move: 'nope' }).ok);

    const reachable = app.addAddition(h, { what: '/debug', kind: 'scaffolding', why: 'y', reachable: 'yes', slot: '', move: '' });
    assert.ok(reachable.ok);
    assert.ok(validate(app.readView(h), 'port').some((d) => d.where === `additions.md#${reachable.value.id}` && d.severity === 'error'));
  });
});

describe('speclift target snapshot and restore', () => {
  const seedTarget = (h: Harness): void => {
    h.files.seed('/port/target/main.ts', 'first');
    h.files.seed('/port/target/lib/a.ts', 'a');
  };

  test('archive takes a snapshot of the target named for the move', () => {
    const h = fromFixture();
    seedTarget(h);
    closeMove(h);
    smokePassed(h);
    const r = app.archiveMove(h, '001-card_check');
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
    assert.equal(r.value.snapshot, `${h.layout.snapshots}/001-card_check`);
    assert.equal(h.files.files.get(`${h.layout.snapshots}/001-card_check/lib/a.ts`), 'a');
  });

  test('a mandate path that holds nothing is said once a move has closed, and not before (R-64, ADR-0006)', () => {
    const h = fromFixture();
    const empty = (): readonly string[] =>
      validate(app.readView(h), 'port')
        .filter((d) => /holds no code the scan read/.test(d.message))
        .map((d) => d.where)
        .sort();
    assert.deepEqual(empty(), [], 'before a move closes, an empty layer is not built yet');
    closeMove(h);
    smokePassed(h);
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    // The ports sit inside the application layer, which is said already (R-64).
    assert.deepEqual(empty(), ['target/adapters', 'target/application']);
  });

  test('after a move, a layer holding only a README is said, and a throw helper the code never needed is not (R-64)', () => {
    const h = fromFixture();
    closeMove(h);
    smokePassed(h);
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    h.files.write(`${h.layout.cwd}/target/adapters/README.md`, 'The adapters go here.\n');
    h.files.files.delete(`${h.layout.cwd}/target/domain/unreachable.ts`);
    const said = validate(app.readView(h), 'port').filter((d) => /holds no code the scan read/.test(d.message)).map((d) => d.where);
    assert.ok(said.includes('target/adapters'), said.join(', '));
    assert.ok(!said.includes('target/domain/unreachable.ts'), said.join(', '));
  });

  test('where the mandate\'s language is not checked, a misspelt layer is still said after a move (R-64)', () => {
    const h = fromFixture();
    closeMove(h);
    smokePassed(h);
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    const text = h.files.read(h.layout.architecture);
    assert.ok(text.ok);
    h.files.write(h.layout.architecture, text.value.replace('- language: typescript', '- language: go').replace('domain at `domain/`', 'domain at `domian/`'));
    const said = validate(app.readView(h), 'port').filter((d) => /holds no code the scan read/.test(d.message)).map((d) => d.where);
    assert.ok(said.includes('target/domian'), said.join(', '));
    assert.ok(!said.includes('target/domain'));
  });

  test('a layer holding only .gitkeep after a move is said once, and nothing in it is called hidden code (R-64)', () => {
    const h = fromFixture();
    closeMove(h);
    smokePassed(h);
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    h.files.write(`${h.layout.cwd}/target/adapters/.gitkeep`, '');
    const port = validate(app.readView(h), 'port');
    assert.equal(port.filter((d) => d.where === 'target/adapters' && /holds no code the scan read/.test(d.message)).length, 1);
    assert.ok(!port.some((d) => /holds code the scan does not read/.test(d.message)));
  });

  test('a target that is not there after a move has closed is said (R-64)', () => {
    const h = fromFixture();
    closeMove(h);
    smokePassed(h);
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    const text = h.files.read(h.layout.project);
    assert.ok(text.ok);
    h.files.write(h.layout.project, text.value.replace('- path: ./target', '- path: ./app'));
    assert.ok(
      validate(app.readView(h), 'port').some((d) => d.where === 'project.md#Target' && /the target, '\.\/app', is not there, though 1 move\(s\) have closed/.test(d.message)),
    );
  });

  test('a port in a git repository takes no snapshot at archive, and snapshot and restore refuse and name git', () => {
    for (const git of ['/port/.git/HEAD', '/.git/HEAD']) {
      const h = fromFixture();
      // At the port's own root, or a directory above it, as in a repository that holds the port in a subfolder.
      h.files.write(git, 'ref: refs/heads/main\n');
      const target = app.targetDirectory(h);
      assert.ok(target.ok);
      assert.ok(app.inGitRepository(h, target.value), git);
      closeMove(h);
      smokePassed(h);
      const r = app.archiveMove(h, '001-card_check');
      assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
      assert.equal(r.value.snapshot, undefined, git);
      assert.equal(r.value.inGit, true);
      assert.ok(!h.files.exists(`${h.layout.snapshots}/001-card_check`), 'nothing was copied');
      const snap = app.snapshotTarget(h, 'start');
      assert.ok(!snap.ok);
      assert.match(JSON.stringify(snap.error), /the target is in a git repository, so it takes no snapshot: git keeps the target's history/);
      const back = app.restoreTarget(h, 'start');
      assert.ok(!back.ok);
      assert.match(JSON.stringify(back.error), /Revert a failed attempt with git: `git restore` or `git checkout` the target/);
    }
  });

  test('archive still closes the move when there is no target to copy, and says so', () => {
    const h = fromFixture();
    for (const path of [...h.files.files.keys()].filter((p) => p.startsWith('/port/target/'))) h.files.files.delete(path);
    // With no target nothing is tagged, so no confidence item is recorded against it either: an
    // item tagged nowhere refuses the archive (R-67, R-68).
    h.files.files.delete(h.layout.confidence);
    closeMove(h);
    smokePassed(h);
    const r = app.archiveMove(h, '001-card_check');
    assert.ok(r.ok);
    assert.equal(r.value.snapshot, undefined);
    assert.ok(r.value.warnings.some((w) => /no snapshot of the target/.test(w)));
  });

  test('restore puts the snapshot back and moves what the target held aside, deleting nothing', () => {
    const h = fromFixture();
    seedTarget(h);
    const taken = app.snapshotTarget(h, '001-card_check');
    assert.ok(taken.ok);
    assert.ok(!app.snapshotTarget(h, '001-card_check').ok, 'a snapshot is never written over');

    h.files.write('/port/target/main.ts', 'a failed attempt');
    h.files.write('/port/target/new.ts', 'added by the attempt');
    const r = app.restoreTarget(h, 'speclift/snapshots/001-card_check');
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
    assert.equal(h.files.files.get('/port/target/main.ts'), 'first');
    assert.equal(h.files.files.get('/port/target/lib/a.ts'), 'a');
    assert.ok(!h.files.files.has('/port/target/new.ts'));
    assert.equal(h.files.files.get(`${r.value.keptAt}/new.ts`), 'added by the attempt');
    assert.equal(h.files.files.get(`${r.value.keptAt}/main.ts`), 'a failed attempt');
  });

  test('restore refuses a snapshot that was never taken, and names those that were', () => {
    const h = fromFixture();
    seedTarget(h);
    assert.ok(app.snapshotTarget(h, 'start').ok);
    const r = app.restoreTarget(h, '009-nothing');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /Taken: start/);
  });
});
