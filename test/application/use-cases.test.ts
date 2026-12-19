/**
 * The use cases, against an in-memory FileStore. No temporary directories and no cleanup: the port
 * exists so this is possible, and a test that works here works against a disk.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import {
  MOVE_RULE,
  barFor,
  bestCoverage,
  contractId,
  hasErrors,
  idsIn,
  isAnswered,
  isMandateRule,
  requirementsOf,
  scenariosFor,
  summarise,
} from '../../src/domain/index.ts';
import * as app from '../../src/application/index.ts';
import { substratePorted, FIXTURE, empty, fixedClock, fromFixture, unsign, type Harness, smokePassed } from '../support/harness.ts';

const setOutcome = (h: Harness, dir: string, outcome: string): void => {
  const path = `${h.layout.moves}/${dir}/evidence.md`;
  const current = h.files.read(path);
  assert.ok(current.ok);
  h.files.write(
    path,
    current.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', `- outcome: ${outcome}`),
  );
};

/** Sign MAP-4 in memory, after a test has taken its signature away. */
const signMap4 = (h: Harness): void => {
  const path = `${h.layout.root}/mappings.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  const at = text.value.indexOf('### MAP-4');
  assert.ok(at >= 0);
  const head = text.value.slice(0, at);
  const tail = text.value.slice(at).replace(/^- signature:\s*$/m, '- signature: a test, 2026-09-28');
  h.files.write(path, head + tail);
};

/** Calibrate a case read from the fixture's source, as somebody who read the lines again would. */
const tried = (h: Harness, id: string): boolean =>
  app.calibrateCheck(h, { id, verdict: 'calibrated', note: '', method: 'read Loans.vb:121-136', compared: 'the case against the loop' }).ok;

const tickTasks = (h: Harness, dir: string): void => {
  const path = `${h.layout.moves}/${dir}/tasks.md`;
  const current = h.files.read(path);
  assert.ok(current.ok);
  h.files.write(path, current.value.replaceAll('- [ ]', '- [x]'));
};

describe('initialise', () => {
  test('scaffolds with every decision open, and refuses until they are answered', () => {
    const h = empty();
    const written = app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    assert.ok(written.ok);
    assert.ok(written.value.length >= 4, 'project, architecture, config and the ledger');

    const result = app.validatePort(h, false);
    assert.ok(!result.ok);
    assert.ok(result.issues.filter((i) => /decision still open/.test(i.message)).length > 10);
    assert.equal(result.issues.filter((i) => /has no contract document/.test(i.message)).length, 0);
  });

  test('writes nothing a second time unless forced', () => {
    const h = empty();
    app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    const again = app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    assert.ok(again.ok);
    assert.deepEqual(again.value, []);
  });

  test('the amendment log exists from the start, empty and waiting for the initial version', () => {
    const h = empty();
    app.initialisePort(h, { name: 'demo', source: 's', target: 't', force: false });
    const log = h.files.read(h.layout.amendments);
    assert.ok(log.ok);
    assert.match(log.value, /^# Amendments/);

    const stale = app.reportStaleness({ ...h, clock: fixedClock() });
    assert.match(stale[0]?.message ?? '', /no version is recorded/);
  });

  test('the ledger gets a salt at the start, not when something seals', () => {
    const h = empty();
    app.initialisePort(h, { name: 'demo', source: 's', target: 't', force: false });
    const ledger = h.files.read(h.layout.ledger);
    assert.ok(ledger.ok);
    assert.match(ledger.value, /- salt: demo-2026-09-25/);
  });
});

describe('who sets the evolvability bar', () => {
  test('the fixture declares all four, so the bar is the port and not the tool', () => {
    const declared = app.readView(fromFixture()).project.evolvabilityTargets;
    assert.deepEqual(
      declared.map((t) => t.kind).sort(),
      ['adding', 'extending', 'inserting', 'rebuilding'],
    );
    // Looser than the framework's 0, and it carries the reason DEP-1 forces.
    const rebuilding = declared.find((t) => t.kind === 'rebuilding');
    assert.equal(rebuilding?.places, 3);
    assert.match(rebuilding?.why ?? '', /DEP-1/);

    assert.deepEqual(
      app
        .validatePort(fromFixture(), false, 'declare')
        .issues.filter((i) => /is not declared, so the default/.test(i.message)),
      [],
    );
  });

  test('a kind nobody declared warns that the framework chose the number', () => {
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(h.layout.project, project.value.replace(/^\| adding \| \d+ \|.*$/m, ''));

    const found = app
      .validatePort(h, false, 'declare')
      .issues.filter((i) => /'adding' is not declared/.test(i.message));
    assert.equal(found.length, 1);
    assert.match(found[0]!.message, /the framework choosing a number about your target/);
  });

  test('a target looser than the default needs its reason', () => {
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(
      h.layout.project,
      project.value.replace(/^\| rebuilding \| 3 \|.*$/m, '| rebuilding | 3 | |'),
    );

    const found = app
      .validatePort(h, false, 'declare')
      .issues.filter((i) => i.severity === 'error' && /looser than the default/.test(i.message));
    assert.equal(found.length, 1);
    assert.match(found[0]!.message, /a bar moved without one is a bar nobody can review/);
  });
});

describe('the declared evolvability numbers reach every path', () => {
  test('a target measure that misses its declared number is reported at the gate, not refused', () => {
    // Only the insertion slot was held to its number, so a rebuild needing more questions
    // than the declared number produced no signal at all. A measured failure is a
    // warning (R-78) for the person deciding, and only a missing measure blocks.
    const found = app
      .validatePort(fromFixture(), false, 'gate')
      .issues.filter((i) => /'rebuilding' measured \d+ on the target and the declared target is 3/.test(i.message));
    assert.equal(found.length, 1);
    assert.equal(found[0]!.severity, 'warning');
    assert.match(found[0]!.message, /Whoever decides the gate should see this first/);
  });

  test('the written file says who set each number', () => {
    // The declaration had a default of {} on five signatures, and three paths out of the
    // domain dropped it. The file then recorded every target as the framework default.
    const h = fromFixture();
    const text = h.files.read(h.layout.evolvability);
    assert.ok(text.ok);
    assert.match(text.value, /\| rebuilding \|[^\n]*\| 3 \| declared \|/);
    assert.ok(!/\| default \|/.test(text.value), 'every kind is declared in the fixture');
  });
});

describe('what the target gained', () => {
  test('an addition a caller can reach is refused', () => {
    // ADD-2, a test double, is not reachable. The refusal is made here by marking it
    // reachable.
    const h = fromFixture();
    const text = h.files.read(h.layout.additions);
    assert.ok(text.ok);
    const at = text.value.indexOf('### ADD-2');
    h.files.write(
      h.layout.additions,
      text.value.slice(0, at) + text.value.slice(at).replace('- reachable: no', '- reachable: yes'),
    );
    const found = app
      .validatePort(h, false, 'port')
      .issues.filter((i) => i.severity === 'error' && i.where.startsWith('additions.md'));
    assert.equal(found.length, 1);
    assert.equal(found[0]!.where, 'additions.md#ADD-2');
    assert.match(found[0]!.message, /a capability needs a contract/);
  });

  test('the additions artefact exists from init, empty', () => {
    const h = empty();
    app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    const text = h.files.read(h.layout.additions);
    assert.ok(text.ok);
    assert.match(text.value, /^# Target additions/);
    assert.deepEqual(app.readView(h).additions, []);
  });

  test('a slot proven beside its own stub does not pass the gate', () => {
    const h = fromFixture();
    // The fixture's latest insertion went in beside the real database adapter, so name the
    // stub, ADD-3, instead.
    const path = `${h.layout.root}/evolvability.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(path, text.value.replace(/\| SLOT-1 \| the database adapter \|/g, '| SLOT-1 | ADD-3 |'));
    const found = app
      .validatePort(h, false, 'gate')
      .issues.filter((i) => /says nothing about the slot holding something that works/.test(i.message));
    assert.equal(found.length, 1, 'SLOT-1 was proven beside ADD-3, which is a stub');
    assert.match(found[0]!.message, /SLOT-1/);
  });
});

describe('the brief and the sealed partition', () => {
  const briefFor = (h: Harness, contract: string): string => {
    const built = app.buildBrief(h, contract, 1);
    assert.ok(built.ok, built.ok ? '' : JSON.stringify(built.error));
    return built.value;
  };

  test('no held-back case appears in the brief the builder works from', () => {
    const h = fromFixture();
    const ledger = app.readView(h).ledger;
    const held = ledger.rows.filter((r) => r.partition === 'held-out');
    assert.ok(held.length > 0, 'the fixture seals a partition');

    for (const contract of ['card_check', 'due_date', 'fine_amount', 'loan_history']) {
      const brief = briefFor(h, contract);
      for (const row of held.filter((r) => (r.contract as string) === contract)) {
        const slug = (row.id as string).split(':')[1]!;
        const title = slug.replace(/-/g, ' ');
        assert.ok(
          !brief.includes(`#### Scenario: ${title}\n`),
          `${contract} brief leaks held-back case '${row.id}'`,
        );
      }
    }
  });

  test('a case borrowed through AFFECTS is carried into the brief', () => {
    // The mirror image of leaking the held-back set: the bar included a case whose wording
    // lives in another contract's document, so the builder could not read it.
    const brief = briefFor(fromFixture(), 'due_date');
    assert.match(brief, /### Recorded elsewhere, and still on this bar/);
    assert.match(brief, /\*\*From `loan_history`\*\*, which recorded it:/);
    assert.match(brief, /#### Scenario: a loan never returned is written with an empty return date/);
    assert.ok(!brief.includes('could not be read'), 'every borrowed case resolved');
  });

  test('a case recorded in its own contract is not reported as borrowed', () => {
    // The ledger writes `-` for a case with no other source, and reading that back
    // literally made every own-contract row look borrowed from a contract named `-`.
    const rows = app.readView(fromFixture()).ledger.rows;
    assert.ok(rows.length > 0);
    assert.ok(!rows.some((r) => r.source === '-'), 'the encoder empty is decoded as empty');
    assert.ok(
      rows.some((r) => r.source === 'loan_history'),
      'a genuinely borrowed row still names where it came from',
    );
  });

  test('the brief says how many are held back without saying what they are', () => {
    const h = fromFixture();
    const brief = briefFor(h, 'due_date');
    const bar = barFor(app.readView(h).ledger, contractId('due_date'), app.readView(h).project.declaredBreaks);
    const held = bar.excluded.filter((e) => e.why === 'held-out').length;
    assert.match(brief, new RegExp(`${held} case\\(s\\) for this contract are in the held-back partition`));
    assert.match(brief, /the held-back set is what says so at the gate/);
  });

  test('a requirement whose every case is held back is dropped whole', () => {
    // Printing the statement with no scenario under it leaks the case it was hiding. Held
    // for every requirement the fixture's seal holds back whole, not for a named one, since
    // recording a case for a requirement is how it stops being whole (R-28).
    const h = fromFixture();
    const view = app.readView(h);
    const rows = new Map(view.ledger.rows.map((r) => [r.id as string, r]));
    let checked = 0;
    for (const c of view.contracts) {
      const brief = briefFor(h, c.id as string);
      for (const req of requirementsOf(c)) {
        const live = req.scenarios.filter((sc) => rows.has(sc.id as string));
        if (live.length === 0) continue;
        if (!live.every((sc) => rows.get(sc.id as string)?.partition === 'held-out')) continue;
        assert.ok(!brief.includes(req.title), `${c.id}: ${req.title}`);
        checked += 1;
      }
    }
    assert.ok(checked > 0, 'the fixture has no requirement held back whole, so this checked nothing');
  });

  test('the tuned cases are still there, or the brief says nothing at all', () => {
    const brief = briefFor(fromFixture(), 'due_date');
    assert.match(brief, /#### Scenario: an unknown item type answers with a success/);
    assert.match(brief, /#### Scenario: the item type is bound as a parameter/);
  });
});

describe('the target architecture', () => {
  const errorsAt = (h: Harness, stage: 'declare' | 'port'): readonly string[] =>
    app
      .validatePort(h, false, stage)
      .issues.filter((i) => i.severity === 'error')
      .map((i) => `${i.where}: ${i.message}`);

  test('an unfinished architecture refuses at port, not before', () => {
    const h = fromFixture();
    const current = h.files.read(h.layout.architecture);
    assert.ok(current.ok);
    h.files.write(
      h.layout.architecture,
      `${current.value}\n[NEEDS DECISION: the error taxonomy]\n`,
    );

    // Assessment and declaration do not need a target architecture, which is the
    // whole reason validation is staged.
    assert.deepEqual(errorsAt(h, 'declare').filter((m) => /architecture/.test(m)), []);

    const atPort = errorsAt(h, 'port').filter((m) => /decision still open/.test(m));
    assert.equal(atPort.length, 1);
    assert.match(atPort[0]!, /the error taxonomy/);
    assert.match(atPort[0]!, /an agent will fill the blank itself/);
  });

  test('the fixture has no open decision left in its architecture', () => {
    assert.deepEqual(
      errorsAt(fromFixture(), 'port').filter((m) => /^architecture\.md/.test(m)),
      [],
    );
  });
});

describe('a scenario says where its evidence came from', () => {
  const contractPath = (h: Harness): string => `${h.layout.contracts}/card_check.md`;

  // Patched inside a case that is still live. The first case in the file may be superseded,
  // and a superseded case is not a check, so nothing would be refused.
  const patch = (h: Harness, from: string, to: string): void => {
    const current = h.files.read(contractPath(h));
    assert.ok(current.ok);
    const at = current.value.indexOf('#### Scenario: an empty string\n');
    assert.ok(at >= 0, 'fixture should hold the empty string case');
    const rest = current.value.slice(at);
    assert.ok(rest.includes(from), `fixture should contain: ${from}`);
    h.files.write(contractPath(h), current.value.slice(0, at) + rest.replace(from, to));
  };

  const errorsAt = (h: Harness): readonly string[] =>
    app
      .validatePort(h, false, 'declare')
      .issues.filter((i) => i.severity === 'error')
      .map((i) => `${i.where}: ${i.message}`);

  test('read needs no source, which is why the fixture is clean', () => {
    const found = errorsAt(fromFixture()).filter((m) => /SOURCE|provenance/.test(m));
    assert.deepEqual(found, []);
  });

  test('an observation with no source cannot be placed', () => {
    const h = fromFixture();
    patch(h, '- **PROVENANCE** read', '- **PROVENANCE** observed');
    const found = errorsAt(h).filter((m) => /with no SOURCE/.test(m));
    assert.equal(found.length, 1);
    assert.match(found[0]!, /they are not worth the same/);
  });

  test('a document cannot produce an observation', () => {
    const h = fromFixture();
    patch(h, '- **PROVENANCE** read', '- **PROVENANCE** observed\n- **SOURCE** documentation');
    const found = errorsAt(h).filter((m) => /worth at most/.test(m));
    assert.equal(found.length, 1);
    assert.match(found[0]!, /claims provenance 'observed' from documentation/);
    assert.match(found[0]!, /worth at most 'read'/);
  });

  test('the oracle class caps the claim too, and the stricter of the two wins', () => {
    const h = fromFixture();
    patch(h, '- **PROVENANCE** read', '- **PROVENANCE** observed\n- **SOURCE** screen-recording');
    const found = errorsAt(h);

    // The source permits the claim: a recording is a witness to the real system.
    assert.deepEqual(found.filter((m) => /worth at most/.test(m)), []);

    // The oracle class does not. Holding a recording would make this contract class 2,
    // and the declaration says 3, so the two disagree and the stricter one decides.
    const byClass = found.filter((m) => /while the oracle class is 3/.test(m));
    assert.equal(byClass.length, 1);
    assert.match(byClass[0]!, /must not pass as an observation/);
  });

  test('a misspelt source is reported rather than silently dropped to read', () => {
    const h = fromFixture();
    patch(h, '- **PROVENANCE** read', '- **PROVENANCE** observed\n- **SOURCE** video');
    const found = errorsAt(h).filter((m) => /is not a discovery source/.test(m));
    assert.equal(found.length, 1);
    assert.match(found[0]!, /speclift discovery ladder/);
  });

  test('the source survives a round trip through the codec', () => {
    const h = fromFixture();
    patch(h, '- **PROVENANCE** read', '- **PROVENANCE** observed\n- **SOURCE** support-history');

    const text = h.files.read(contractPath(h));
    assert.ok(text.ok);
    const decoded = h.codec.decodeContract(contractId('card_check'), text.value);
    const requirement = decoded.value.sections['Recorded behaviour'].find((r) =>
      r.scenarios.some((sc) => sc.title === 'an empty string'),
    );
    const scenario = requirement?.scenarios.find((sc) => sc.title === 'an empty string');
    assert.equal(scenario?.provenance, 'observed');
    assert.equal(scenario?.source, 'support-history');

    assert.ok(requirement);
    assert.match(h.codec.encodeRequirement(requirement), /- \*\*SOURCE\*\* support-history/);
  });
});

describe('the fixture', () => {
  test('is clean at assess, so the source half of the declaration holds', () => {
    const result = app.validatePort(fromFixture(), false, 'assess');
    assert.deepEqual(
      result.issues.filter((i) => i.severity === 'error').map((i) => `${i.where}: ${i.message}`),
      [],
    );
  });

  test('refuses at declare exactly the accepted mappings nobody has signed', () => {
    // The refusal is the mechanism, so it is tested against the set of unsigned accepted
    // mappings rather than a fixed list: every accepted mapping in the fixture is signed, and
    // MAP-4 and then MAP-2 are unsigned below by taking their signatures away.
    const unsigned = (h: Harness): readonly string[] =>
      app
        .validatePort(h, false, 'declare')
        .issues.filter((i) => i.severity === 'error' && /needs a name against it/.test(i.message))
        .map((i) => i.where)
        .sort();

    const h = fromFixture();
    unsign(h, 'MAP-4');
    assert.deepEqual(unsigned(h), ['mappings.md#MAP-4']);
    unsign(h, 'MAP-2');
    assert.deepEqual(unsigned(h), ['mappings.md#MAP-2', 'mappings.md#MAP-4']);
  });

  test('reads back its declarations', () => {
    const view = app.readView(fromFixture());
    // Class 1, from the approved probes of the staging copy.
    assert.equal(view.project.source.oracleClass, 1);
    assert.equal(view.project.source.runnable, true);
    assert.deepEqual(
      idsIn(view.project.scope, 'moves').map(String).sort(),
      ['card_check', 'due_date', 'fine_amount', 'loan_history'],
    );
    assert.ok(idsIn(view.project.scope, 'deleted').length > 0, 'the deleted list is not empty');
    assert.ok(
      isAnswered(view.project.scope, 'superseded'),
      'superseded is answered, by naming nothing on purpose',
    );
    // Two, one for each conflict between a recorded behaviour and a structural rule.
    assert.equal(view.project.declaredBreaks.length, 2);
    // Every break names the checks it excuses, or declare refuses. Four between them: BRK-1 the
    // one off-by-one case, BRK-2 the three cases of an unknown item type and a failed lookup.
    assert.equal(
      view.project.declaredBreaks.reduce((n, b) => n + b.covers.length, 0),
      4,
    );
    assert.equal(view.project.substrate[0]?.id, 'card_check');
  });

  test('only a contract that was probed claims more than a reading', () => {
    // due_date was probed through the staging copy. The other contracts cannot be, and
    // stay read.
    const view = app.readView(fromFixture());
    for (const c of view.contracts) {
      // A counterexample records what an attempt got wrong; it is neither a reading nor a probe.
      const beyond = scenariosFor(c).filter((s) => s.provenance !== 'read' && s.provenance !== 'counterexample');
      if (beyond.length === 0) continue;
      assert.equal(c.oracleClass, 1, c.id as string);
      assert.ok(beyond.every((s) => s.provenance === 'probed' && s.source === 'probe'), c.id as string);
    }
  });

  test('is sealed, fully calibrated, and threw some detectors away', () => {
    const s = summarise(app.readView(fromFixture()).ledger);
    assert.equal(s.uncalibrated, 0);
    // A rejected detector names an open question until somebody records a case a run can
    // contradict.
    assert.ok(s.rejected >= 4, 'calibration rejected scenarios that asserted nothing');
    assert.ok(s.heldOut > 0);
    assert.ok(s.sealed && !s.opened);
  });

  test('nothing added after sealing sits in the held-back partition unattested', () => {
    // The digest attested a fixed set. A case discovered later cannot be part of it.
    const ledger = app.readView(fromFixture()).ledger;
    const held = ledger.rows.filter((r) => r.partition === 'held-out');
    assert.equal(held.length, ledger.seal.heldOutCount);
  });

  test('the open endpoint moves behind a fence, with the fence recorded', () => {
    // Two: both operations take any value from their callers.
    const found = app.reportDiscovery(fromFixture());
    assert.deepEqual(found.map((d) => d.endpoint).sort(), ['due_date', 'loan_history']);
    const only = found.find((d) => d.endpoint === 'loan_history');
    assert.equal(only?.fence?.kind, 'record-and-pass');
    assert.notEqual(only?.fence?.reviewAfter, '');
    // Nothing gave a bound, which is exactly when this fence is the right answer.
    assert.ok(only !== undefined && bestCoverage(only.attempts) === 'speculative');
  });

  test('a cross-contract case appears against every contract it affects', () => {
    const rows = app.listChecks(fromFixture(), { partition: 'tuned' });
    assert.ok(rows.ok);
    const fanned = rows.value.filter((r) => r.source !== '-');
    assert.ok(fanned.length > 0);
    assert.ok(fanned.every((r) => r.contract !== r.source));
  });

  test('the register is computed from AFFECTS, not maintained', () => {
    const entries = app.reportRegister(fromFixture());
    assert.ok(entries.length > 0);
    assert.ok(entries.every((e) => e.affects.length > 0));
  });

  test('status reports the weakest oracle class and withholds the rate', () => {
    const s = app.reportStatus(fromFixture());
    assert.equal(s.weakestOracleClass, 3);
    assert.equal(s.closureRate, null);
    assert.match(s.closureNote, /Undefined is not zero/);
    assert.equal(s.moving, 4);
  });
});

describe('refusals', () => {
  test('evidence may not be declared stronger than the source allows', () => {
    const h = fromFixture();
    const current = h.files.read(h.layout.project);
    assert.ok(current.ok);
    h.files.write(
      h.layout.project,
      current.value.replace(/^- runnable: .*$/m, '- runnable: no'),
    );
    assert.ok(
      app.validatePort(h, false).issues.some((i) => /may not be declared stronger/.test(i.message)),
    );
  });

  test('a scenario cannot claim to be observed on a class 3 source', () => {
    const h = fromFixture();
    const path = `${h.layout.contracts}/card_check.md`;
    const current = h.files.read(path);
    assert.ok(current.ok);
    const at = current.value.indexOf('#### Scenario: an empty string\n');
    assert.ok(at >= 0);
    h.files.write(
      path,
      current.value.slice(0, at) +
        current.value.slice(at).replace('- **PROVENANCE** read', '- **PROVENANCE** observed'),
    );
    assert.ok(
      app.validatePort(h, false).issues.some((i) => /must not pass as an observation/.test(i.message)),
    );
  });

  test('a scenario missing from the ledger is refused', () => {
    const h = fromFixture();
    const path = `${h.layout.contracts}/fine_amount.md`;
    const current = h.files.read(path);
    assert.ok(current.ok);
    h.files.write(
      path,
      h.codec.appendToSection(
        current.value,
        'Recorded behaviour',
        '### Requirement: New\n\nSHALL.\n\n#### Scenario: brand new case\n\n- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b',
      ),
    );
    assert.ok(app.validatePort(h, false).issues.some((i) => /not in the ledger/.test(i.message)));
  });

  test('a deferred case synced into the ledger under the contract it waits for is not missing', () => {
    const h = fromFixture();
    const path = `${h.layout.contracts}/fine_amount.md`;
    const current = h.files.read(path);
    assert.ok(current.ok);
    h.files.write(
      path,
      h.codec.appendToSection(
        current.value,
        'Recorded behaviour',
        '### Requirement: Waits\n\nSHALL.\n\n#### Scenario: waits for rows as json\n\n' +
          '- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b\n- **DEFERRED TO** due_date',
      ),
    );
    assert.ok(app.syncChecks(h).ok);
    assert.ok(!app.validatePort(h, false).issues.some((i) => /not in the ledger/.test(i.message)));
  });

  test('strict turns every warning into an error', () => {
    const h = fromFixture();
    const loose = app.validatePort(h, false, 'assess');
    assert.ok(loose.ok);
    const tight = app.validatePort(h, true, 'assess');
    assert.ok(!tight.ok || !hasErrors(loose.issues));
  });

  test('a move refuses for a contract that is not in the moves list', () => {
    const h = fromFixture();
    app.addContract(h, { id: 'not_in_scope', name: '', operation: '', force: false });
    const result = app.createMove(h, 'not_in_scope', false);
    assert.ok(!result.ok);
    assert.match(JSON.stringify(result.error), /not in the moves list/);
  });

  test('a brief refuses for a missing contract', () => {
    assert.ok(!app.buildBrief(fromFixture(), 'nope', 1).ok);
  });
});

describe('the brief', () => {
  test('carries the move rule verbatim and no other contract', () => {
    const brief = app.buildBrief(fromFixture(), 'card_check', 1);
    assert.ok(brief.ok);
    assert.ok(brief.value.includes(MOVE_RULE), 'the rule is written out, not referred to');
    // The embedded architecture carries the whole published interface, which names every operation
    // on purpose, since the target serves it. No other contract may reach the rest.
    const start = brief.value.indexOf('## The target this is built into');
    const end = brief.value.indexOf('\n## ', start + 1);
    const outside = brief.value.slice(0, start) + brief.value.slice(end);
    assert.ok(!outside.includes('Fine_Amount'));
  });

  test('states that the held-back cases are not in it', () => {
    const brief = app.buildBrief(fromFixture(), 'card_check', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /held-back partition are \*\*not\*\*/);
  });

  test('carries the project context, and not the config template guidance', () => {
    const h = fromFixture();
    h.files.write(h.layout.config, '# Config\n\n## Context\n\nA distinctive sentence about the stack.\n');
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /A distinctive sentence about the stack/);
    assert.ok(!brief.value.includes('would otherwise guess at'));
  });
});

describe('the loop', () => {
  test('a new move is not read as escalated by its own prompt', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const view = app.readView(h);
    assert.equal(view.moves[0]?.move.state, 'planned');
  });

  test('a counterexample joins the contract as a scenario and reaches the next brief', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    setOutcome(h, '001-card_check', 'failed');

    const id = app.addCounterexample(h, {
      contract: 'card_check',
      title: 'an empty string differed',
      when: 'Card_Check is called with an empty string',
      then: 'the source returns an empty string, the target returned null',
      attempt: 1,
    });
    assert.ok(id.ok);
    assert.equal(id.value, 'card_check:an-empty-string-differed');

    const contract = app.readView(h).contracts.find((c) => c.id === contractId('card_check'));
    assert.equal(contract?.sections['Counterexamples'].length, 1);
    const scenario = scenariosFor(contract!).find((s) => s.id === id.value);
    assert.equal(scenario?.provenance, 'counterexample');
    assert.equal(scenario?.attempt, 1);

    const next = app.startNextAttempt(h, '001-card_check');
    assert.ok(next.ok);
    assert.equal(next.value.attempt, 2);
    assert.match(next.value.brief, /the target returned null/);
  });

  test('a repeated counterexample title gets its own id', () => {
    const h = fromFixture();
    const first = app.addCounterexample(h, { contract: 'card_check', title: 'same name', when: 'a', then: 'b', attempt: 1 });
    const second = app.addCounterexample(h, { contract: 'card_check', title: 'same name', when: 'c', then: 'd', attempt: 2 });
    assert.ok(first.ok && second.ok);
    assert.equal(second.value, 'card_check:same-name-2');
  });

  test('the budget is three, then it refuses', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    for (let i = 1; i <= 2; i++) {
      setOutcome(h, '001-card_check', 'failed');
      assert.ok(app.startNextAttempt(h, '001-card_check').ok);
    }
    setOutcome(h, '001-card_check', 'failed');
    const fourth = app.startNextAttempt(h, '001-card_check');
    assert.ok(!fourth.ok);
    assert.match(JSON.stringify(fourth.error), /budget spent/);
  });

  test('an attempt with no outcome cannot be followed by another', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const next = app.startNextAttempt(h, '001-card_check');
    assert.ok(!next.ok);
    assert.match(JSON.stringify(next.error), /no outcome recorded/);
  });

  test('refuses to start while a decision that bears on the contract is open', () => {
    // With MAP-4 unsigned, which affects due_date. The move command said to validate
    // first; nothing enforced it, and a move started anyway.
    const h = fromFixture();
    unsign(h, 'MAP-4');
    const refusedMove = app.createMove(h, 'due_date', false);
    assert.ok(!refusedMove.ok);
    assert.match(JSON.stringify(refusedMove.error), /open decision\(s\) bear on 'due_date'[^"]*MAP-4/);
    assert.ok(!h.files.exists(`${h.layout.moves}/001-due_date`));

    // card_check is not affected by MAP-4, so it may still move.
    assert.ok(app.createMove(fromFixture(), 'card_check', false).ok);

    signMap4(h);
    assert.ok(app.createMove(h, 'due_date', false).ok);
  });

  test('archiving refuses while the move is unfinished', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    smokePassed(h);
    assert.ok(!app.archiveMove(h, '001-card_check').ok);
  });

  test('archiving warns on a whole-budget pass and folds the delta into truth', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    for (let i = 1; i <= 2; i++) {
      setOutcome(h, '001-card_check', 'failed');
      assert.ok(app.startNextAttempt(h, '001-card_check').ok);
    }
    setOutcome(h, '001-card_check', 'passed');
    tickTasks(h, '001-card_check');
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: Found while building\n\nSHALL.\n\n' +
        '#### Scenario: a new case\n\n- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b\n',
    );

    smokePassed(h);
    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok);
    assert.ok(result.value.warnings.some((w) => /fitted to its own test/.test(w)));
    assert.deepEqual(result.value.folded?.added, ['card_check:a-new-case']);

    const contract = app.readView(h).contracts.find((c) => c.id === contractId('card_check'));
    assert.ok(scenariosFor(contract!).some((s) => s.id === 'card_check:a-new-case'));
  });

  test('folding a correction supersedes the old reading and keeps it', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    setOutcome(h, '001-card_check', 'passed');
    tickTasks(h, '001-card_check');
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## MODIFIED Requirements\n\n### Requirement: Short input returns empty output\n\n' +
        'The system SHALL return an empty string.\n\n#### Scenario: an empty string corrected\n\n' +
        '- **PROVENANCE** read\n- **WHEN** Card_Check is called with an empty string\n' +
        '- **THEN** the result is an empty string and no exception is raised\n' +
        '- **SUPERSEDES** card_check:an-empty-string\n',
    );

    smokePassed(h);
    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok);
    assert.deepEqual(result.value.folded?.modified, ['card_check:an-empty-string-corrected']);

    const text = h.files.read(`${h.layout.contracts}/card_check.md`);
    assert.ok(text.ok);
    assert.match(text.value, /SUPERSEDED BY\*\* card_check:an-empty-string-corrected/);
    assert.match(text.value, /Scenario: an empty string corrected/);
    // Folded under the requirement it corrects, not as a second heading of the same title,
    // which left an empty statement that validation refused.
    assert.equal(text.value.split('### Requirement: Short input returns empty output\n').length - 1, 1);
    assert.match(text.value, /_Corrected by move 001-card_check:_ The system SHALL return an empty string\./);
    assert.ok(
      !app.validatePort(h, false, 'declare').issues.some((i) => /no statement under its heading/.test(i.message)),
    );

    const live = scenariosFor(
      app.readView(h).contracts.find((c) => c.id === contractId('card_check'))!,
    ).map((s) => s.id as string);
    assert.ok(!live.includes('card_check:an-empty-string'), 'a superseded reading is no longer a check');
    assert.ok(live.includes('card_check:an-empty-string-corrected'));
  });

  test("a move that corrects a requirement's only case in its delta, and rejects the old check, closes (R-19)", () => {
    // A move that corrects cases mid-move must still archive: the error the fold
    // would clear refused the archive that writes the fold.
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    setOutcome(h, '001-card_check', 'passed');
    tickTasks(h, '001-card_check');
    const rejectedOnly = (): boolean =>
      app.validatePort(h, false, 'declare').issues.some((i) => /every case of 'A segment above 32767 fails/.test(i.message));
    assert.ok(app.calibrateCheck(h, { id: 'card_check:failure-at-the-boundary', verdict: 'rejected', note: 'the boundary is wrong' }).ok);
    assert.ok(rejectedOnly(), 'a rejection with no correction still refuses');

    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## MODIFIED Requirements\n\n### Requirement: A segment above 32767 fails the call\n\n' +
        'The system SHALL fail the call, with the runtime\'s overflow error, when the first five digits of the card number read above 32767.\n\n' +
        '#### Scenario: failure at the boundary corrected\n\n' +
        '- **PROVENANCE** read\n- **WHEN** the first five digits are exactly 32768\n' +
        '- **THEN** the call fails with an overflow error\n' +
        '- **SUPERSEDES** card_check:failure-at-the-boundary\n',
    );
    assert.ok(!rejectedOnly(), 'the correction in the delta is a case of the requirement');

    smokePassed(h);
    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.error));
    assert.deepEqual(result.value.folded?.modified, ['card_check:failure-at-the-boundary-corrected']);
    const text = h.files.read(`${h.layout.contracts}/card_check.md`);
    assert.ok(text.ok);
    assert.equal(text.value.split('SUPERSEDED BY** card_check:failure-at-the-boundary-corrected').length - 1, 1);
  });

  test('a correction in an escalated move does not stand in for the rejected case', () => {
    // An escalated move is never archived, so its delta is never folded.
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## MODIFIED Requirements\n\n### Requirement: A segment above 32767 fails the call\n\n' +
        'The system SHALL fail the call, with the runtime\'s overflow error, when the first five digits of the card number read above 32767.\n\n' +
        '#### Scenario: failure at the boundary corrected\n\n' +
        '- **PROVENANCE** read\n- **WHEN** the first five digits are exactly 32768\n' +
        '- **THEN** the call fails with an overflow error\n' +
        '- **SUPERSEDES** card_check:failure-at-the-boundary\n',
    );
    setOutcome(h, '001-card_check', 'escalated');
    assert.ok(app.calibrateCheck(h, { id: 'card_check:failure-at-the-boundary', verdict: 'rejected', note: 'the boundary is wrong' }).ok);
    assert.ok(
      app.validatePort(h, false, 'declare').issues.some((i) => /every case of 'A segment above 32767 fails/.test(i.message)),
    );
  });

  test('folding a correction already applied by hand does not record it twice', () => {
    // A run applied a correction to the contract by hand, carried the delta into the next
    // move, and folded it again at archive: two scenarios with one title (R-69).
    const h = fromFixture();
    const path = `${h.layout.contracts}/card_check.md`;
    const scenario =
      '#### Scenario: an empty string corrected\n\n- **PROVENANCE** read\n' +
      '- **WHEN** Card_Check is called with an empty string\n' +
      '- **THEN** the result is an empty string and no exception is raised\n' +
      '- **SUPERSEDES** card_check:an-empty-string\n';
    const before = h.files.read(path);
    assert.ok(before.ok);
    h.files.write(path, h.codec.appendToSection(before.value, 'Requirement: Short input returns empty output', scenario));
    assert.ok(app.syncChecks(h).ok);
    // A move does not close on a check nobody tried against the source (R-67, R-68).
    assert.ok(tried(h, 'card_check:an-empty-string-corrected'));

    assert.ok(app.createMove(h, 'card_check', false).ok);
    setOutcome(h, '001-card_check', 'passed');
    tickTasks(h, '001-card_check');
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## MODIFIED Requirements\n\n### Requirement: Short input returns empty output\n\n' +
        'The system SHALL return an empty string.\n\n' + scenario,
    );

    smokePassed(h);
    const result = app.archiveMove(h, '001-card_check');
    assert.ok(result.ok, result.ok ? '' : JSON.stringify(result.error));
    assert.deepEqual(result.value.folded?.present, ['card_check:an-empty-string-corrected']);
    const text = h.files.read(path);
    assert.ok(text.ok);
    assert.equal(text.value.split('#### Scenario: an empty string corrected\n').length - 1, 1);
    assert.match(text.value, /SUPERSEDED BY\*\* card_check:an-empty-string-corrected/);
  });

  test('folding refuses a case whose title the contract holds with different content, and writes nothing', () => {
    const h = fromFixture();
    const path = `${h.layout.contracts}/card_check.md`;
    const before = h.files.read(path);
    assert.ok(before.ok);
    h.files.write(
      path,
      h.codec.appendToSection(
        before.value,
        'Requirement: Short input returns empty output',
        '#### Scenario: an empty string corrected\n\n- **PROVENANCE** read\n- **WHEN** an empty string\n- **THEN** one reading\n',
      ),
    );
    assert.ok(app.syncChecks(h).ok);
    assert.ok(tried(h, 'card_check:an-empty-string-corrected'));
    const handEdited = h.files.read(path);
    assert.ok(handEdited.ok);

    assert.ok(app.createMove(h, 'card_check', false).ok);
    setOutcome(h, '001-card_check', 'passed');
    tickTasks(h, '001-card_check');
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: Short input returns empty output\n\nSHALL.\n\n' +
        '#### Scenario: an empty string corrected\n\n- **PROVENANCE** read\n- **WHEN** an empty string\n- **THEN** another reading\n',
    );

    smokePassed(h);
    const result = app.archiveMove(h, '001-card_check');
    assert.ok(!result.ok);
    assert.match(JSON.stringify(result.error), /different content/);
    const after = h.files.read(path);
    assert.ok(after.ok);
    assert.equal(after.value, handEdited.value);
    assert.ok(h.files.exists(`${h.layout.moves}/001-card_check`), 'the move is still open');
  });

  test('a contract cannot close with an uncalibrated check', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    setOutcome(h, '001-card_check', 'passed');
    const path = `${h.layout.contracts}/card_check.md`;
    const current = h.files.read(path);
    assert.ok(current.ok);
    h.files.write(
      path,
      h.codec.appendToSection(
        current.value,
        'Recorded behaviour',
        '### Requirement: Later\n\nSHALL.\n\n#### Scenario: never calibrated\n\n- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b',
      ),
    );
    assert.ok(app.syncChecks(h).ok);
    assert.ok(
      app.validatePort(h, false).issues.some((i) => /uncalibrated check/.test(i.message)),
      'a check nobody tried against the source cannot close a contract',
    );
  });
});

describe('the evidence pack', () => {
  test('says who set each evolvability number, and what the target gained', () => {
    // R-40 claimed the pack showed each number next to who set it, and it did not.
    const h = fromFixture();
    const result = app.buildEvidence(h, '2026-09-28');
    assert.ok(result.ok);
    const pack = h.files.read(result.value.path);
    assert.ok(pack.ok);
    assert.match(pack.value, /\| kind \| source \| target \| allowed \| verdict \| set by \| why \|/);
    assert.match(pack.value, /\| rebuilding \|[^\n]*\| 3 \| \*\*over\*\* \| engineer \|[^\n]*DEP-1/);

    assert.match(pack.value, /## What the target gained that no contract asked for/);
    assert.match(pack.value, /\| ADD-2 \| double \| no \|/);
    assert.match(pack.value, /Declared by whoever built them, not detected/);
  });

  test('leads with what the evidence is worth, and lists the blockers', () => {
    const h = fromFixture();
    const result = app.buildEvidence(h, '2026-09-25');
    assert.ok(result.ok);
    const pack = h.files.read(result.value.path);
    assert.ok(pack.ok);
    assert.match(pack.value, /read source \(class 3\)/);
    assert.match(pack.value, /## What blocks the gate/);
    assert.match(pack.value, /checks rejected as broken detectors: \d+/);
    assert.match(pack.value, /## What the target already provided/);
  });
});

describe('config', () => {
  test('an untouched config contributes nothing', () => {
    const h = empty();
    app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    assert.equal(app.readConfig(h).context, '');
  });

  test('per-artefact rules reach the brief', () => {
    const h = fromFixture();
    h.files.write(h.layout.config, '# Config\n\n## Rules\n\n### brief\n\n- Keep it under 400 words\n');
    const cfg = app.readConfig(h);
    assert.deepEqual(app.rulesFor(cfg, 'brief'), ['Keep it under 400 words']);
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /Keep it under 400 words/);
  });
});

describe('the fixture on disk matches the one in memory', () => {
  test('the shipped project.md is what the harness seeds', () => {
    const onDisk = readFileSync(join(FIXTURE, 'speclift', 'project.md'), 'utf8');
    const h = fromFixture();
    const seeded = h.files.read(h.layout.project);
    assert.ok(seeded.ok);
    assert.equal(seeded.value, onDisk);
  });
});

describe('declared gaps', () => {
  test('reach the brief as regions to build complete and mark, with their source, and no marker', () => {
    const brief = app.buildBrief(fromFixture(), 'fine_amount', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /\*\*Written by: agent-with-gaps\.\*\*/);
    assert.match(brief.value, /### Gap: closing-days/);
    assert.match(brief.value, /Loans\.vb:73-113/);
    assert.match(brief.value, /Build each one complete, on the most likely\s+behaviour/);
    assert.ok(!brief.value.includes('TODO(GAP'), 'a brief never asks for a gap marker (R-54, R-55, R-56)');
  });

  test('a contract an agent writes entirely says so', () => {
    const brief = app.buildBrief(fromFixture(), 'card_check', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /_An agent builds all of this\._/);
    assert.ok(!brief.value.includes('TODO(GAP'));
  });

  test('become lines in the tasks to build, record and tag, which the archive checks and nobody ticks', () => {
    const h = fromFixture();
    substratePorted(h);
    assert.ok(app.createMove(h, 'fine_amount', false).ok);
    const tasks = h.files.read(`${h.layout.moves}/001-fine_amount/tasks.md`);
    assert.ok(tasks.ok);
    assert.match(tasks.value, /^- GAP closing-days:.*recorded with `speclift confidence add --gap closing-days`/m);
    assert.ok(!/\[ \] GAP/.test(tasks.value), 'a gap is not a box (R-67, R-68)');
    assert.match(tasks.value, /source: Loans\.vb:73-113/);
  });

  test('reach the evidence pack with the reason a person owns them and whether they confirmed', () => {
    const h = fromFixture();
    const result = app.buildEvidence(h, '2026-09-25');
    assert.ok(result.ok);
    const pack = h.files.read(result.value.path);
    assert.ok(pack.ok);
    assert.match(pack.value, /## Declared gaps, and who confirmed each/);
    assert.match(pack.value, /gap \*\*closing-days\*\*.*built as C-1, not yet confirmed by a person/);
  });
});

describe('staged validation', () => {
  test('a fresh scaffold is refused at assess, before any target question', () => {
    const h = empty();
    app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    const assess = app.validatePort(h, false, 'assess');
    assert.ok(!assess.ok, 'the mandate and the source are assess-level');
    assert.ok(
      !assess.issues.some((i) => /architecture/.test(i.message)),
      'a missing target architecture is not an assess problem',
    );
    assert.equal(assess.firstFailing, 'assess');
  });

  test('the earliest failing stage is declare, on routing nobody has signed', () => {
    // An unsigned accepted mapping refuses at declare, before anything a later stage checks.
    const h = fromFixture();
    unsign(h, 'MAP-4');
    const result = app.validatePort(h, false, 'gate');
    assert.equal(result.firstFailing, 'declare');
    assert.ok(
      result.issues.some((i) => i.stage === 'declare' && i.where === 'mappings.md#MAP-4'),
    );
  });

  test('every diagnostic carries the stage it comes into force at', () => {
    const h = empty();
    app.initialisePort(h, { name: 't', source: 's', target: 't', force: false });
    const all = app.validatePort(h, false, 'gate').issues;
    assert.ok(all.length > 0);
    assert.ok(all.every((i) => ['assess', 'declare', 'port', 'gate'].includes(i.stage)));
  });
});

describe('rules and conflicts', () => {
  test('the fixture calibrated every rule, and vacuous is honest about no target code', () => {
    const h = fromFixture();
    const rows = app.listRules(h);
    assert.equal(rows.length, app.readView(h).project.invariants.length);
    assert.ok(rows.length > 0);
    // The rules project.md declares were tried before the target had code. The target mandate's
    // were tried against the code it has now, and hold (ADR-0005, R-36, R-62).
    const declared = rows.filter((r) => !isMandateRule(r.id));
    assert.ok(declared.length > 0 && declared.every((r) => r.verdict === 'vacuous' && /no target code yet/.test(r.note)));
    assert.deepEqual(
      rows.filter((r) => isMandateRule(r.id)).map((r) => `${r.id} ${r.verdict}`),
      ['TM-LAYERS holds', 'TM-IO holds', 'TM-PORTS holds', 'TM-THROW holds', 'TM-RESULT holds', 'TM-TYPES holds', 'TM-DEPS holds'],
    );
  });

  test('an uncalibrated rule blocks the gate', () => {
    const h = fromFixture();
    const ledger = h.files.read(h.layout.ledger);
    assert.ok(ledger.ok);
    h.files.write(h.layout.ledger, ledger.value.replaceAll('| vacuous |', '| uncalibrated |'));
    const gate = app.validatePort(h, false, 'gate');
    assert.ok(!gate.ok);
    assert.ok(gate.issues.some((i) => /never tried against the existing target code/.test(i.message)));
  });

  test('every conflict in the fixture resolves, each by the break that addresses it', () => {
    const found = app.reportConflicts(fromFixture());
    assert.deepEqual(
      found.map((c) => `${c.invariant} ${c.contract} ${JSON.stringify(c.resolution)}`).sort(),
      [
        'INV-1 fine_amount {"kind":"declared-break","id":"BRK-1"}',
        'INV-4 due_date {"kind":"declared-break","id":"BRK-2"}',
      ],
    );
    assert.deepEqual(app.unresolvedConflicts(fromFixture()), []);
  });

  test('removing the break that resolves a conflict refuses at declare', () => {
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(h.layout.project, project.value.replace('- addresses: INV-4', '- addresses: none'));
    const result = app.validatePort(h, false, 'declare');
    assert.ok(result.issues.some((i) => /neither a defect nor a deviation/.test(i.message)));
  });
});

describe('an empty scope list', () => {
  test('is answered by a bullet beginning none, and not by a blank', () => {
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    assert.ok(
      !app.validatePort(h, false, 'declare').issues.some((i) => /unanswered/.test(i.message)),
    );

    h.files.write(
      h.layout.project,
      project.value.replace(/- none\. The target exists[\s\S]*?recorded here\./, ''),
    );
    const result = app.validatePort(h, false, 'declare');
    assert.ok(result.issues.some((i) => /unanswered/.test(i.message)));
  });
});
