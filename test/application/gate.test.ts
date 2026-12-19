import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { open, timestamp, validate } from '../../src/domain/index.ts';
import { fromFixture, sourceFile, unsign, type Harness, smokePassed } from '../support/harness.ts';

/**
 * The gate, held to what the first dry run of it found. The pack said nothing blocked the gate
 * while validation reported six errors, the seal opened anyway, and a move closed against a bar
 * an amendment had since changed stayed closed.
 */

const closeCardCheck = (h: Harness): void => {
  assert.ok(app.createMove(h, 'card_check', false).ok);
  const evidence = `${h.layout.moves}/001-card_check/evidence.md`;
  const e = h.files.read(evidence);
  assert.ok(e.ok);
  h.files.write(
    evidence,
    e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'),
  );
  const tasks = `${h.layout.moves}/001-card_check/tasks.md`;
  const t = h.files.read(tasks);
  assert.ok(t.ok);
  h.files.write(tasks, t.value.replaceAll('- [ ]', '- [x]'));
  smokePassed(h);
  assert.ok(app.archiveMove(h, '001-card_check').ok);
};

/** Change the declaration and record the change, naming what it invalidated. */
const amendNaming = (h: Harness, invalidates: readonly string[]): void => {
  const p = h.files.read(h.layout.project);
  assert.ok(p.ok);
  h.files.write(h.layout.project, `${p.value}\n<!-- changed -->\n`);
  const r = app.amend(h, { kind: 'change', who: 'test', what: 'w', why: 'y', invalidates });
  assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
};

const gateErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'gate')
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.where}: ${d.message}`);

describe('what blocks the gate', () => {
  test('the pack lists every error validation reports, not only the contract rows', () => {
    const h = fromFixture();
    const errors = gateErrors(h);
    assert.ok(errors.length > 0, 'the fixture is expected to have gate errors');
    const built = app.buildEvidence(h, '2026-09-28');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    const section = pack.value.split('## What blocks the gate')[1]!.split('\n## ')[0]!;
    assert.ok(!/Nothing blocks the gate/.test(section));
    for (const e of errors) assert.ok(section.includes(e.split(':')[0]!), e);
  });

  test('the seal does not open while anything blocks the gate, and nothing is recorded', () => {
    const h = fromFixture();
    const before = app.readView(h).ledger.seal.openings.length;
    const opened = app.openPartition(h, { who: 'test', why: 'gate' });
    assert.ok(!opened.ok);
    assert.match(JSON.stringify(opened.error), /block the gate/);
    assert.equal(app.readView(h).ledger.seal.openings.length, before);
  });
});

describe('a closed move and the amendments after it', () => {
  test('closing records the declaration version the move closed against, and when', () => {
    const h = fromFixture();
    const version = app.readView(h).project.version;
    closeCardCheck(h);
    const move = app.readView(h).moves.find((m) => m.archived && m.move.contract === 'card_check');
    assert.equal(move?.move.closedAgainst, version);
    // The closure rate read file times, which every copy or checkout resets.
    assert.equal(move?.move.closedAt, '2026-09-25T12:00:00Z');
  });

  test('an amendment that names the contract takes the closure back at the gate', () => {
    const h = fromFixture();
    closeCardCheck(h);
    amendNaming(h, ['card_check']);
    assert.ok(gateErrors(h).some((e) => /archive\/001-card_check: 'card_check' was closed against/.test(e)));
  });

  test('a case recorded after the move closed takes the closure back', () => {
    // A contract once gained five corrected cases after it closed and stayed closed, although its
    // target was never built to them.
    const h = fromFixture();
    closeCardCheck(h);
    assert.ok(!gateErrors(h).some((e) => /archive\/001-card_check: \d+ case/.test(e)));
    const path = `${h.layout.contracts}/card_check.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(
      path,
      text.value.replace(
        '### Requirement: Short input returns empty output\n',
        '### Requirement: Short input returns empty output\n\n#### Scenario: a late case\n\n' +
          '- **PROVENANCE** read\n- **WHEN** x\n- **THEN** y\n',
      ),
    );
    assert.ok(app.syncChecks(h).ok);
    sourceFile(h, 'card_check.vb', 9);
    const cal = app.calibrateCheck(h, { id: 'card_check:a-late-case', verdict: 'calibrated', note: '', method: 'read card_check.vb:1-9', compared: 'the case against the code' });
    assert.ok(cal.ok, cal.ok ? '' : JSON.stringify(cal.error));
    assert.ok(gateErrors(h).some((e) => /archive\/001-card_check: 1 case\(s\) on the bar of 'card_check'[^]*a-late-case/.test(e)));
  });

  test('a case its own delta folded in does not take the closure back', () => {
    // A move that recorded probed cases in its delta, built to them and was
    // verified must not then count them as cases recorded after it closed.
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const dir = `${h.layout.moves}/001-card_check`;
    h.files.write(
      `${dir}/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: Learned while moving\n\nSHALL.\n\n' +
        '#### Scenario: learned while moving\n\n- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b\n',
    );
    const e = h.files.read(`${dir}/evidence.md`);
    assert.ok(e.ok);
    h.files.write(`${dir}/evidence.md`, e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'));
    const t = h.files.read(`${dir}/tasks.md`);
    assert.ok(t.ok);
    h.files.write(`${dir}/tasks.md`, t.value.replaceAll('- [ ]', '- [x]'));
    smokePassed(h);
    assert.ok(app.archiveMove(h, '001-card_check').ok);
    assert.ok(app.syncChecks(h).ok);
    sourceFile(h, 'card_check.vb', 9);
    assert.ok(app.calibrateCheck(h, { id: 'card_check:learned-while-moving', verdict: 'calibrated', note: '', method: 'read card_check.vb:1-9', compared: 'the case against the code' }).ok);
    assert.ok(!gateErrors(h).some((e2) => /archive\/001-card_check: \d+ case/.test(e2)));
  });

  test('an amendment that names something else leaves it closed', () => {
    const h = fromFixture();
    closeCardCheck(h);
    amendNaming(h, ['nothing']);
    amendNaming(h, ['due_date']);
    assert.ok(!gateErrors(h).some((e) => /archive\/001-card_check/.test(e)));
  });
});

describe('the version covers what a move is built against', () => {
  const version = (h: Harness): string => app.readView(h).project.version;
  const edit = (h: Harness, path: string, change: (text: string) => string): void => {
    const text = h.files.read(path);
    assert.ok(text.ok, path);
    h.files.write(path, change(text.value));
  };
  const silent = (h: Harness): boolean =>
    gateErrors(h).some((e) => /was changed and no amendment says what or why/.test(e));

  test('the fixture is recorded at its current version', () => {
    assert.ok(!silent(fromFixture()));
  });

  for (const file of ['architecture.md', 'mappings.md', 'discovery.md', 'project.md']) {
    test(`an edit to ${file} changes the version and is reported until an amendment records it`, () => {
      const h = fromFixture();
      const before = version(h);
      edit(h, `${h.layout.root}/${file}`, (t) => `${t}\n<!-- changed -->\n`);
      assert.notEqual(version(h), before);
      assert.ok(silent(h));
      assert.ok(app.amend(h, { kind: 'change', who: 'test', what: 'w', why: 'y', invalidates: ['nothing'] }).ok);
      assert.ok(!silent(h));
    });
  }

  test('an amendment to the architecture that names a closed contract takes its closure back', () => {
    // A change to architecture.md was invisible to a closed move while the version hashed
    // project.md alone.
    const h = fromFixture();
    closeCardCheck(h);
    edit(h, h.layout.architecture, (t) => `${t}\n- the key transform now answers in upper case.\n`);
    assert.ok(app.amend(h, { kind: 'change', who: 'test', what: 'w', why: 'y', invalidates: ['card_check'] }).ok);
    assert.ok(gateErrors(h).some((e) => /archive\/001-card_check: 'card_check' was closed against/.test(e)));
  });

  test('sorting the priority list leaves the version alone', () => {
    // Rotating the priority needs no amendment.
    const h = fromFixture();
    const before = version(h);
    edit(h, h.layout.project, (t) =>
      t.replace(
        /## Priority\n\n(- [^\n]*)\n(- [^\n]*)\n(- [^\n]*)\n/,
        (_, a: string, b: string, c: string) => `## Priority\n\n${c}\n${a}\n${b}\n`,
      ),
    );
    assert.equal(version(h), before);
    assert.ok(!silent(h));
    assert.equal(app.readView(h).project.priorities[0]?.contract, 'fine_amount');
  });
});

describe('the pack says what each list means for the decision', () => {
  const packOf = (h: Harness): string => {
    const built = app.buildEvidence(h, '2026-09-28');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    return pack.value;
  };
  const sectionOf = (pack: string, heading: string): string =>
    pack.split(`## ${heading}`)[1]?.split('\n## ')[0] ?? '';

  test('an accepted mapping nobody signed says so, rather than "signed" and a blank', () => {
    const h = fromFixture();
    unsign(h, 'MAP-4');
    const mappings = sectionOf(packOf(h), 'Mappings, and what stands behind each');
    assert.ok(!/signed \./.test(mappings));
    assert.match(mappings, /\*\*MAP-4\*\*[^\n]*accepted, \*\*unsigned\*\*/);
  });

  test('the evolvability table gives a verdict, and the gate refusals under it', () => {
    // A kind with no target measure is not measured, whatever the fixture has measured.
    const h = fromFixture();
    const path = `${h.layout.root}/evolvability.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(path, text.value.replace(/^\| adding \| target \|.*\n/gm, ''));
    const section = sectionOf(packOf(h), 'Did it become easier to change');
    assert.match(section, /\| kind \| source \| target \| allowed \| verdict \|/);
    assert.match(section, /\| rebuilding \|[^\n]*\| \d+ \| 3 \| \*\*over\*\* \|/);
    assert.match(section, /\| adding \|[^\n]*\| not taken \| 1 \| \*\*not measured\*\* \|/);
    // The latest insertion went in beside the real database adapter, so no stub refusal is listed.
    assert.ok(!/SLOT-1' was proven by inserting beside/.test(section));
    // A measured failure is not a refusal; it is listed for the person deciding (R-78).
    assert.match(section, /\*\*Failed, for the person deciding:\*\*[\s\S]*'rebuilding' measured \d+/);
  });

  test('each declared break asks whether it held, case by case', () => {
    const section = sectionOf(packOf(fromFixture()), 'Declared breaks, and whether each held');
    assert.match(section, /\*\*BRK-2\*\*[\s\S]*- `due_date:an-unknown-item-type-answers-with-a-success`: \[NEEDS DECISION: held or did not hold\]/);
    // A rejected case is not a check, so it cannot have held.
    assert.match(section, /not counted, since not a check: `due_date:a-fault-in-the-helper-library-reaches-the-caller`/);
  });

  test('the held-back set is one row per case once open, and says sealed until then', () => {
    const sealed = sectionOf(packOf(fromFixture()), 'Held-back cases');
    assert.match(sealed, /still sealed/);
    assert.ok(!/due_date:/.test(sealed), 'a sealed pack names no held-back case');
  });

  test('once open, every calibrated held-back case on a moving contract is a row of its own', () => {
    // Opened directly, since the fixture cannot pass the gate and the real command refuses.
    const h = fromFixture();
    const view = app.readView(h);
    const opened = open(view.ledger, 'test', 'gate', timestamp('2026-09-28T00:00:00Z'));
    assert.ok(opened.ok);
    h.files.write(h.layout.ledger, h.codec.encodeLedger(opened.value));
    const section = sectionOf(packOf(h), 'Held-back cases');
    assert.match(section, /Opened 1 time\(s\)\. Once, here\./);
    assert.match(section, /\| `due_date:a-book-falls-due-after-21-days` \| must agree \| \[NEEDS DECISION/);
    assert.match(section, /\| `due_date:an-item-type-with-no-lending-rule` \| BRK-2 \|/);
    assert.ok(!/a-big-category-is-slow/.test(section), 'a rejected case is not a result');
  });

  test('an orphaned check is never asked to be confirmed again', () => {
    // It is no longer a check. Asking to reconfirm it was noise, found when version-less
    // calibrations started to be checked.
    const h = fromFixture();
    const orphaned = app.readView(h).ledger.rows.filter((r) => r.note === 'orphaned');
    assert.ok(orphaned.length > 0, 'the fixture is expected to hold an orphaned row');
    amendNaming(h, [...new Set(orphaned.map((r) => r.contract as string))]);
    const stale = validate(app.readView(h), 'declare').map((d) => d.where);
    for (const r of orphaned) assert.ok(!stale.includes(`checks.md#${r.id}`), r.id as string);
  });
});

describe('gate results', () => {
  const resultsPath = (h: Harness): string => `${h.layout.evidence}/results.md`;
  const record = (h: Harness, id: string, outcome: string): void => {
    const text = h.files.read(resultsPath(h));
    assert.ok(text.ok);
    const row = new RegExp(`^(\\| \`${id}\` \\| [^|]+ \\| )- (\\|)`, 'm');
    assert.match(text.value, row, id);
    h.files.write(resultsPath(h), text.value.replace(row, `$1${outcome} $2`));
  };
  const openSeal = (h: Harness): void => {
    const opened = open(app.readView(h).ledger, 'test', 'gate', timestamp('2026-09-28T00:00:00Z'));
    assert.ok(opened.ok);
    h.files.write(h.layout.ledger, h.codec.encodeLedger(opened.value));
  };
  const pack = (h: Harness): string => {
    const built = app.buildEvidence(h, '2026-09-28');
    assert.ok(built.ok);
    const text = h.files.read(built.value.path);
    assert.ok(text.ok);
    return text.value;
  };

  test('a recorded result survives regenerating the pack, and the pack shows it', () => {
    // The pack is regenerated from the artefacts, and a result typed into it was lost.
    const h = fromFixture();
    pack(h);
    record(h, 'due_date:an-unknown-item-type-answers-with-a-success', 'held');
    const regenerated = pack(h);
    assert.match(regenerated, /`due_date:an-unknown-item-type-answers-with-a-success`: \*\*held\*\*/);
    const kept = h.files.read(resultsPath(h));
    assert.ok(kept.ok);
    assert.match(kept.value, /\| `due_date:an-unknown-item-type-answers-with-a-success` \| break BRK-2 \| held \|/);
  });

  test('once open, a case with no result blocks the gate, and a failure only warns', () => {
    const h = fromFixture();
    openSeal(h);
    pack(h);
    const missing = (): readonly string[] =>
      validate(app.readView(h), 'gate')
        .filter((d) => d.severity === 'error' && /no result recorded/.test(d.message))
        .map((d) => d.where);
    assert.ok(missing().includes('evidence/results.md#due_date:an-item-type-with-no-lending-rule'));

    record(h, 'due_date:an-item-type-with-no-lending-rule', 'fails');
    assert.ok(!missing().includes('evidence/results.md#due_date:an-item-type-with-no-lending-rule'));
    assert.ok(
      validate(app.readView(h), 'gate').some(
        (d) => d.severity === 'warning' && d.where === 'evidence/results.md#due_date:an-item-type-with-no-lending-rule',
      ),
    );
  });

  test('an outcome of the wrong kind is refused, and a typo is not read as a result', () => {
    const h = fromFixture();
    openSeal(h);
    pack(h);
    record(h, 'due_date:an-unknown-item-type-answers-with-a-success', 'holds');
    record(h, 'fine_amount:returned-the-day-after-the-due-date', 'hled');
    const errors = validate(app.readView(h), 'gate').filter((d) => d.severity === 'error');
    assert.ok(errors.some((d) => d.where.endsWith('an-unknown-item-type-answers-with-a-success') && /not an outcome for a break/.test(d.message)));
    assert.ok(errors.some((d) => d.where.endsWith('returned-the-day-after-the-due-date') && /no result recorded/.test(d.message)));
  });
});

describe('the brief of a move', () => {
  test('is headed with the number of the move, not the attempt', () => {
    // A second move of a contract was created as 003 and its brief said "Move 1".
    const h = fromFixture();
    closeCardCheck(h);
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const brief = h.files.read(`${h.layout.moves}/002-card_check/brief.md`);
    assert.ok(brief.ok);
    assert.match(brief.value, /^# Move 002: /m);
    assert.match(brief.value, /Attempt 1 of 3/);
  });
});

describe('the held-back rows while sealed', () => {
  test('are kept out of checks.md, in a file of their own, and the view still reads them', () => {
    // A verifier grepped checks.md to count rejected checks and saw every held-back id, which
    // is the case's title. The builder avoided the file for the same reason.
    const h = fromFixture();
    const held = app.readView(h).ledger.rows.filter((r) => r.partition === 'held-out');
    assert.ok(held.length > 0);
    assert.ok(app.syncChecks(h).ok);

    const main = h.files.read(h.layout.ledger);
    assert.ok(main.ok);
    // Matched as a whole row, since one id can be the start of another.
    const row = (id: string): RegExp => new RegExp(`^\\| ${id} \\|`, 'm');
    for (const r of held) assert.ok(!row(r.id as string).test(main.value), r.id as string);
    const sealed = h.files.read(h.layout.sealedLedger);
    assert.ok(sealed.ok);
    for (const r of held) assert.ok(row(r.id as string).test(sealed.value), r.id as string);

    const again = app.readView(h).ledger.rows.filter((r) => r.partition === 'held-out');
    assert.deepEqual(again.map((r) => r.id).sort(), held.map((r) => r.id).sort());
  });

  test('go back into checks.md once the partition is opened', () => {
    const h = fromFixture();
    assert.ok(app.syncChecks(h).ok);
    const opened = open(app.readView(h).ledger, 'test', 'gate', timestamp('2026-09-28T00:00:00Z'));
    assert.ok(opened.ok);
    assert.ok(app.syncChecks({ ...h }).ok);
    // Save through the store the same way the open command does.
    const view = app.readView(h);
    const held = view.ledger.rows.filter((r) => r.partition === 'held-out');
    h.files.write(h.layout.ledger, h.codec.encodeLedger(opened.value));
    assert.ok(app.syncChecks(h).ok);
    const main = h.files.read(h.layout.ledger);
    assert.ok(main.ok);
    for (const r of held) assert.ok(main.value.includes(r.id as string), r.id as string);
  });
});

describe('an escalated move', () => {
  test('passes what it learned about the source to the next move of the contract', () => {
    // A move once escalated with corrections from a capture in its delta.
    // It is never archived, so nothing folded them in, and they had to be copied by hand.
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const dir = `${h.layout.moves}/001-card_check`;
    const delta =
      '# D\n\n## ADDED Requirements\n\n### Requirement: Learned\n\nSHALL.\n\n' +
      '#### Scenario: learned\n\n- **PROVENANCE** read\n- **WHEN** a\n- **THEN** b\n';
    h.files.write(`${dir}/behaviour-delta.md`, delta);
    const evidence = h.files.read(`${dir}/evidence.md`);
    assert.ok(evidence.ok);
    h.files.write(
      `${dir}/evidence.md`,
      evidence.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: escalated'),
    );
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const carried = h.files.read(`${h.layout.moves}/002-card_check/behaviour-delta.md`);
    assert.ok(carried.ok);
    assert.equal(carried.value, delta);
    // And it is gone from the escalated move, so its cases are not checked twice.
    const left = app.readView(h).moves.find((m) => m.move.id === '001-card_check');
    assert.ok(left?.delta === undefined || (left.delta.added.length === 0 && left.delta.modified.length === 0));
    const note = h.files.read(`${dir}/behaviour-delta.md`);
    assert.ok(note.ok);
    assert.match(note.value, /Carried into move 002-card_check/);
  });
});

describe('closing a move', () => {
  test('refuses while an open decision bears on the contract', () => {
    // A move once closed with validation errors outstanding.
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const dir = `${h.layout.moves}/001-card_check`;
    const e = h.files.read(`${dir}/evidence.md`);
    assert.ok(e.ok);
    h.files.write(`${dir}/evidence.md`, e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: passed'));
    const t = h.files.read(`${dir}/tasks.md`);
    assert.ok(t.ok);
    h.files.write(`${dir}/tasks.md`, t.value.replaceAll('- [ ]', '- [x]'));
    const c = h.files.read(`${h.layout.contracts}/card_check.md`);
    assert.ok(c.ok);
    h.files.write(
      `${h.layout.contracts}/card_check.md`,
      c.value.replace('## Unnamed behaviour\n', '## Unnamed behaviour\n\n### Requirement: A heading with nothing under it\n\n'),
    );
    smokePassed(h);
    const archived = app.archiveMove(h, '001-card_check');
    assert.ok(!archived.ok);
    assert.match(JSON.stringify(archived.error), /open decision\(s\) bear on 'card_check'/);
  });

  test('makes a rule calibrated as vacuous worth a warning at the gate', () => {
    const h = fromFixture();
    assert.ok(app.readView(h).ledger.rules.some((r) => r.verdict === 'vacuous'));
    closeCardCheck(h);
    assert.ok(
      validate(app.readView(h), 'gate').some(
        (d) => d.severity === 'warning' && /calibrated as vacuous/.test(d.message),
      ),
    );
  });
});

describe('what a brief names', () => {
  test('carries a mapping a structural rule names', () => {
    // A structural rule was once amended to refer to a mapping, and a brief of a contract the
    // mapping does not affect did not carry it. Here INV-1 names MAP-5, which affects only
    // fine_amount, and the brief is due_date's.
    const h = fromFixture();
    const p = h.files.read(h.layout.project);
    assert.ok(p.ok);
    h.files.write(
      h.layout.project,
      p.value.replace(
        '- statement: A late day is a day after the due date.',
        '- statement: A late day is a day after the due date, except one MAP-5 requires.',
      ),
    );
    const brief = app.buildBrief(h, 'due_date', 1);
    assert.ok(brief.ok);
    const mappings = brief.value.split('## Mappings these cases depend on')[1]!.split('\n## ')[0]!;
    assert.match(mappings, /^### MAP-5:/m);
  });

  test('is not headed with an escalated move', () => {
    // A regeneration brief was once headed "Move 004, attempt 3 of 3" because move 004
    // escalated and still counted as the open move.
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const e = h.files.read(`${h.layout.moves}/001-card_check/evidence.md`);
    assert.ok(e.ok);
    h.files.write(
      `${h.layout.moves}/001-card_check/evidence.md`,
      e.value.replace('- outcome: [NEEDS DECISION: passed, failed, or escalated]', '- outcome: escalated'),
    );
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.ok(!/^# Move 001:/m.test(brief.value));
  });
});

