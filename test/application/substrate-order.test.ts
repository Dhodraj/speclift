import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { contractId, nextMove, substrateWaits, validate, type Priority } from '../../src/domain/index.ts';
import { fromFixture, smokePassed, substratePorted, type Harness } from '../support/harness.ts';

/**
 * Substrate is ported before the contracts that depend on it (R-35, R-45). The rule was in
 * the commands alone: `speclift move new` opened a dependent's move with its substrate unbuilt, and only
 * an agent that read `move.md` stopped. In the fixture `fine_amount` depends on the substrate
 * `card_check`, which is a moving contract of its own with no move yet.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const message = (r: { readonly ok: boolean; readonly error?: unknown }): string => (r.ok ? '' : JSON.stringify(r.error));

const edit = (h: Harness, path: string, change: (text: string) => string): void => {
  const text = h.files.read(path);
  assert.ok(text.ok, path);
  const after = change(text.value);
  assert.notEqual(after, text.value, `the edit changed ${path}`);
  h.files.write(path, after);
};

const contract = (h: Harness, id: string): string => `${h.layout.contracts}/${id}.md`;

/** A `## Substrate` entry with its reason, as a declaration gives one. */
const declareSubstrate = (h: Harness, id: string): void =>
  edit(h, h.layout.project, (t) => t.replace('## Working rules', `### \`${id}\`\n\n- why: Every operation writes through it.\n- version: 1\n\n## Working rules`));

const dependsOn = (h: Harness, on: string, substrate: string): void =>
  edit(h, contract(h, on), (t) => t.replace(/^- depends on substrate: .*$/m, `- depends on substrate: ${substrate}`));

/** Put a move's outcome as given, and tick every box, so only what is computed stands in the way. */
const outcome = (h: Harness, move: string, result: 'passed' | 'escalated'): void => {
  const dir = `${h.layout.moves}/${move}`;
  edit(h, `${dir}/evidence.md`, (t) => t.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', `- outcome: ${result}`));
  if (result === 'passed') edit(h, `${dir}/tasks.md`, (t) => t.replaceAll('- [ ]', '- [x]'));
};

const declareErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.where}: ${d.message}`);

const FINE: Priority = { position: 1, contract: contractId('fine_amount'), why: 'the shop depends on it' };

describe('a dependent does not move before its substrate', () => {
  test('with no move of the substrate yet, the dependent is refused and told to move the substrate first', () => {
    const h = fromFixture();
    const r = app.createMove(h, 'fine_amount', false);
    assert.ok(!r.ok);
    assert.match(message(r), /'fine_amount' depends on substrate 'card_check', which moves and is not ported: it has no move yet\./);
    assert.match(message(r), /speclift move new card_check` first/);
    assert.deepEqual(app.readView(h).moves, [], 'nothing was written');
  });

  test('while the substrate\'s move is open, the dependent is still refused', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const r = app.createMove(h, 'fine_amount', false);
    assert.ok(!r.ok);
    assert.match(message(r), /its move is planned\..*finish and archive the move of 'card_check' first/);
  });

  test('once the substrate\'s move is archived through the real archive, the dependent moves', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    outcome(h, '001-card_check', 'passed');
    assert.ok(smokePassed(h));
    const archived = app.archiveMove(h, '001-card_check');
    assert.ok(archived.ok, message(archived));
    assert.deepEqual(substrateWaits(app.readView(h), 'fine_amount'), []);
    const r = app.createMove(h, 'fine_amount', false);
    assert.ok(r.ok, message(r));
  });

  test('an escalated substrate waits for a person, and the refusal says what can be done', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    outcome(h, '001-card_check', 'escalated');
    const r = app.createMove(h, 'fine_amount', false);
    assert.match(message(r), /whose move 001-card_check escalated\..*A person decides what happens to 'card_check'; then `speclift move new card_check` starts its next move/);
    const next = nextMove(app.readView(h), FINE);
    assert.equal(next?.action, 'decide');
    assert.ok(app.createMove(h, 'card_check', false).ok, 'the way out the message names is open');
  });

  test('a closure an amendment took back is not ported any more', () => {
    const h = fromFixture();
    substratePorted(h);
    assert.ok(app.amend(h, { kind: 'change', who: 'the engineer', what: 'the key changes', why: 'a new hash', invalidates: ['card_check'] }).ok);
    const waits = substrateWaits(app.readView(h), 'fine_amount');
    assert.deepEqual(waits.map((w) => w.kind), ['taken-back']);
    const r = app.createMove(h, 'fine_amount', false);
    assert.match(message(r), /whose move 000-card_check closed, and an amendment since names it, so the closure no longer holds\..*`speclift move new card_check` moves it again/);
  });

  test('a substrate that stays, is superseded or is deleted has nothing to port', () => {
    for (const list of ['Stays', 'Superseded', 'Deleted']) {
      const h = fromFixture();
      edit(h, h.layout.project, (t) =>
        t
          .replace(/^- `?card_check`?[^\n]*\n/m, '')
          .replace(`### ${list}\n`, `### ${list}\n\n- \`card_check\` the source keeps it. DM-1. Decided by the engineer.\n`),
      );
      assert.deepEqual(substrateWaits(app.readView(h), 'fine_amount'), [], list);
    }
  });

  test('of several substrates, the first that is not ported is named, and all must be ported', () => {
    const h = fromFixture();
    dependsOn(h, 'fine_amount', 'card_check, due_date');
    substratePorted(h);
    const waits = substrateWaits(app.readView(h), 'fine_amount');
    assert.deepEqual(waits.map((w) => `${w.kind} ${w.substrate}`), ['not-ported due_date']);
    assert.match(message(app.createMove(h, 'fine_amount', false)), /depends on substrate 'due_date'/);
  });

  test('a contract that names itself as substrate does not wait for itself', () => {
    const h = fromFixture();
    dependsOn(h, 'card_check', 'card_check');
    assert.deepEqual(substrateWaits(app.readView(h), 'card_check'), []);
  });
});

describe('substrate nothing ports is refused', () => {
  test('a `## Substrate` entry with no contract document in no scope list is refused at declare, and its dependents cannot move', () => {
    const h = fromFixture();
    declareSubstrate(h, 'the_wire');
    dependsOn(h, 'due_date', 'the_wire');
    assert.ok(
      declareErrors(h).some((e) =>
        /^project\.md#Substrate\.the_wire: has no contract document and is in no scope list, so nothing ports it, and no contract that depends on it can move\. Add it with `speclift contract add the_wire` and list it under Moves/.test(e),
      ),
      declareErrors(h).join('\n'),
    );
    const r = app.createMove(h, 'due_date', false);
    assert.match(message(r), /'due_date' depends on substrate 'the_wire', which no contract document holds and no scope list names, so nothing ports it\./);
    assert.equal(nextMove(app.readView(h), { position: 1, contract: contractId('due_date'), why: 'w' })?.action, 'declare');
  });

  test('listed under Stays, it is the source\'s, and nothing is said', () => {
    const h = fromFixture();
    declareSubstrate(h, 'the_wire');
    edit(h, h.layout.project, (t) => t.replace('### Deleted\n', '- `the_wire` the source keeps it. DM-1. Decided by the engineer.\n\n### Deleted\n'));
    assert.ok(!declareErrors(h).some((e) => e.startsWith('project.md#Substrate.the_wire')));
  });

  test('added as a contract and not listed yet, the refusal says to list it under Moves', () => {
    const h = fromFixture();
    declareSubstrate(h, 'the_wire');
    dependsOn(h, 'due_date', 'the_wire');
    assert.ok(app.addContract(h, { id: 'the_wire', name: 'The wire', operation: 'none', force: false }).ok);
    const r = app.createMove(h, 'due_date', false);
    assert.match(message(r), /which has a contract document and is in no scope list.*list 'the_wire' under Moves in project\.md, then `speclift move new the_wire`/);
  });

  test('a fresh port gains no substrate refusal from its template', () => {
    const h = fromFixture();
    assert.ok(!declareErrors(h).some((e) => /^project\.md#Substrate/.test(e)));
  });
});

describe('substrate that goes round', () => {
  test('a cycle is refused at declare, and next reports it instead of proposing a move the tool would refuse', () => {
    const h = fromFixture();
    dependsOn(h, 'card_check', 'fine_amount');
    edit(h, h.layout.project, (t) => t.replace('## Working rules', '### `fine_amount`\n\n- why: The fine is read by the key.\n- version: 1\n\n## Working rules'));
    assert.ok(
      declareErrors(h).some((e) => /#Boundary: depends on substrate in a cycle: (card_check waits for fine_amount waits for card_check|fine_amount waits for card_check waits for fine_amount)/.test(e)),
      declareErrors(h).join('\n'),
    );
    const next = nextMove(app.readView(h), FINE);
    assert.equal(next?.action, 'declare');
    assert.match(next?.why ?? '', /substrate dependencies go round/);
  });

  test('a chain is followed down to the substrate that waits for nothing', () => {
    const h = fromFixture();
    dependsOn(h, 'card_check', 'due_date');
    edit(h, h.layout.project, (t) => t.replace('## Working rules', '### `due_date`\n\n- why: The rows are written as JSON by it.\n- version: 1\n\n## Working rules'));
    const next = nextMove(app.readView(h), FINE);
    assert.equal(next?.contract, 'due_date');
    assert.equal(next?.action, 'new');
    assert.equal(next?.waitsFor, 'fine_amount');
    assert.match(next?.why ?? '', /substrate of 'card_check', on the way to 'fine_amount'/);
    assert.ok(app.createMove(h, 'due_date', false).ok, 'the proposal is a move the tool accepts');
  });
});

describe('the archive checks it again, and the operator no longer ticks it', () => {
  test('a dependent whose substrate is no longer closed is refused at archive', () => {
    const h = fromFixture();
    substratePorted(h);
    assert.ok(app.createMove(h, 'fine_amount', false).ok);
    outcome(h, '001-fine_amount', 'passed');
    // The substrate's move is brought back out of the archive: it is open again.
    assert.ok(h.files.rename(`${h.layout.archive}/000-card_check`, `${h.layout.moves}/000-card_check`).ok);
    const r = app.archiveMove(h, '001-fine_amount');
    assert.match(message(r), /depends on substrate 'card_check', which moves and is not ported/);
  });

  test('a move made before keeps the old attestation line, and it counts as no task, ticked or not', () => {
    const h = fromFixture();
    substratePorted(h);
    assert.ok(app.createMove(h, 'fine_amount', false).ok);
    outcome(h, '001-fine_amount', 'passed');
    edit(h, `${h.layout.moves}/001-fine_amount/tasks.md`, (t) =>
      t.replace('### The operator attests\n', '### The operator attests\n\n- [ ] Substrate this contract depends on is already ported, and its version is pinned\n'),
    );
    const r = app.archiveMove(h, '001-fine_amount');
    assert.doesNotMatch(message(r), /task\(s\) unticked/);
  });

  test('the tasks template works it out at archive, and the operator attests only the unnamed behaviour', () => {
    const text = readFileSync(join(ROOT, 'templates', 'move-tasks.md'), 'utf8');
    assert.match(text, /Every substrate the contract depends on that moves has its own move archived/);
    assert.doesNotMatch(text, /\[ \] Substrate this contract depends on is already ported/);
  });
});

describe('speclift next proposes the substrate first', () => {
  test('the substrate is proposed while it has no move, then reported open, then the dependent once it is archived', () => {
    const h = fromFixture();
    const first = nextMove(app.readView(h), FINE);
    assert.deepEqual(first, {
      contract: 'card_check',
      why: "substrate of 'fine_amount', which waits for it. Substrate is ported before its dependents",
      position: 1,
      action: 'new',
      waitsFor: 'fine_amount',
    });
    assert.ok(app.createMove(h, 'card_check', false).ok);
    assert.equal(nextMove(app.readView(h), FINE)?.action, 'continue');
    const ported = fromFixture();
    substratePorted(ported);
    assert.deepEqual(nextMove(app.readView(ported), FINE), { contract: 'fine_amount', why: 'the shop depends on it', position: 1, action: 'new' });
    assert.equal(nextMove(app.readView(ported), undefined), undefined);
  });
});
