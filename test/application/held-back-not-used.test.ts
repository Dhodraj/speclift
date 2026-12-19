import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { saveLedger } from '../../src/application/ledger-store.ts';
import { gateDecision, signedDecisions, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { empty, fromFixture, type Harness } from '../support/harness.ts';

/**
 * A port may go without the held-back partition when a named person decides that (R-29). On
 * a port the engineer had decided so, the framework had nowhere to record it, and its own
 * evidence procedure told the agent to seal and open the partition, which it did.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const WHY = 'every case is a probe of production from a fixed menu, and there are too few to hold any back';

const declare = (h: Harness, lines: readonly string[]): void => {
  const text = h.files.read(h.layout.project);
  assert.ok(text.ok);
  const without = text.value.replace(/\n## Held-back partition\n[\s\S]*?(?=\n## |$)/, '\n');
  h.files.write(h.layout.project, `${without.trimEnd()}\n\n## Held-back partition\n\n${lines.join('\n')}\n`);
  // project.md is in the declaration's version, so the change is recorded as any other is.
  const amended = app.amend(h, {
    kind: 'change',
    who: 'the engineer',
    what: 'whether the held-back partition is used',
    why: 'decided for this port',
    invalidates: ['nothing'],
  });
  assert.ok(amended.ok, amended.ok ? '' : JSON.stringify(amended.error));
};

/** The fixture before anything was sealed: every row in `checks.md`, the draw as it was made. */
const unsealed = (): Harness => {
  const h = fromFixture();
  const ledger = app.readView(h).ledger;
  assert.ok(saveLedger(h, { ...ledger, seal: { ...ledger.seal, sealedAt: '', heldOutCount: 0, digest: '', openings: [] } }).ok);
  return h;
};

const notUsed = (h: Harness, signed = 'the engineer'): void =>
  declare(h, ['- used: no', `- signed: ${signed}`, `- why: ${WHY}`]);

const declareErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error' && d.stage === 'declare')
    .map((d) => `${d.where}: ${d.message}`);

const heldOut = (h: Harness): number =>
  app.readView(h).ledger.rows.filter((r) => r.partition === 'held-out').length;

describe('whether the held-back partition is used is declared', () => {
  test('a port that says nothing uses it, and so does the template', () => {
    assert.deepEqual(app.readView(fromFixture()).project.heldBack, { kind: 'used' });
    const h = empty();
    assert.ok(app.initialisePort(h, { name: 'x', source: './legacy', target: './target', force: false }).ok);
    assert.deepEqual(app.readView(h).project.heldBack, { kind: 'used' });
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    assert.match(project.value, /^## Held-back partition$/m);
    assert.match(project.value, /^- used: yes$/m);
  });

  test('a named person may decide the port goes without it, with the reason', () => {
    const h = unsealed();
    notUsed(h);
    assert.deepEqual(app.readView(h).project.heldBack, { kind: 'not-used', signed: 'the engineer', why: WHY });
    const d = signedDecisions(app.readView(h)).find((x) => x.where === 'project.md#Held-back partition');
    assert.equal(d?.signature?.kind, 'person');
  });

  test('declare refuses the decision from a delegation, from nobody, or with no reason', () => {
    const at = (lines: readonly string[]): readonly string[] => {
      const h = unsealed();
      declare(h, lines);
      return declareErrors(h).filter((e) => e.startsWith('project.md#Held-back partition'));
    };
    const delegated = at(['- used: no', '- signed: delegated by agent: the port has few cases', `- why: ${WHY}`]);
    assert.equal(delegated.length, 1);
    assert.match(delegated[0]!, /is signed under a delegation\. Going without the held-back partition removes the only measure of whether the build was fitted to its checks, so only a named person decides it/);
    assert.match(at(['- used: no', `- why: ${WHY}`])[0]!, /names nobody/);
    // What the template shows in place of an answer is not an answer.
    const placeholders = at(['- used: no', '- signed: <the name of the person who decided>', '- why: <why this port goes without the measure>']);
    assert.equal(placeholders.length, 2);
    assert.match(placeholders[0]!, /names nobody/);
    assert.match(placeholders[1]!, /gives no reason/);
    assert.match(at(['- used: no', '- signed: the engineer', '- why: -'])[0]!, /gives no reason/);
    assert.match(at(['- used: no', '- signed: the engineer'])[0]!, /gives no reason/);
    assert.match(at(['- used: perhaps'])[0]!, /'perhaps' is neither yes nor no/);
    assert.deepEqual(at(['- used: yes']), []);
  });
});

describe('what is written where a name or a reason should be has to be one (R-87)', () => {
  const at = (lines: readonly string[]): readonly string[] => {
    const h = unsealed();
    declare(h, lines);
    return declareErrors(h).filter((e) => e.startsWith('project.md#Held-back partition'));
  };

  test('a word that names nobody is refused as the signature', () => {
    for (const nobody of ['TBD', 'n/a', '?', 'none', 'nobody', 'unknown', 'to be confirmed']) {
      const errors = at(['- used: no', `- signed: ${nobody}`, `- why: ${WHY}`]);
      assert.equal(errors.length, 1, `'${nobody}': ${errors.join('\n')}`);
      assert.match(errors[0]!, /names nobody/);
    }
  });

  test('any form of delegation is refused, however it is worded', () => {
    const errors = at(['- used: no', "- signed: delegated to the agent under the engineer's policy", `- why: ${WHY}`]);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /is signed under a delegation/);
  });

  test('a word that gives no reason is refused as the reason', () => {
    for (const nothing of ['tbd', 'n/a', 'none', '?']) {
      const errors = at(['- used: no', '- signed: the engineer', `- why: ${nothing}`]);
      assert.equal(errors.length, 1, `'${nothing}': ${errors.join('\n')}`);
      assert.match(errors[0]!, /gives no reason/);
    }
  });

  test('and such a declaration holds cases back as before', () => {
    const h = unsealed();
    declare(h, ['- used: no', '- signed: TBD', `- why: ${WHY}`]);
    assert.ok(app.syncChecks(h).ok);
    assert.ok(heldOut(h) > 0);
    assert.equal(app.reportStatus(h).heldBackNotUsed, undefined);
  });
});

describe('a decision that declare refuses takes no effect', () => {
  test('under a delegation nothing is redrawn, sealing is not refused for it, and nothing says the partition is unused', () => {
    // What a sync draws for a port that holds cases back, to compare with.
    const partitions = (x: Harness): readonly string[] =>
      app.readView(x).ledger.rows.map((r) => `${r.id} ${r.partition}`);
    const used = unsealed();
    assert.ok(app.syncChecks(used).ok);

    const h = unsealed();
    notUsed(h, 'delegated by agent: the port has few cases');
    assert.ok(declareErrors(h).some((e) => /is signed under a delegation/.test(e)));
    assert.ok(app.syncChecks(h).ok);
    assert.deepEqual(partitions(h), partitions(used), 'the same draw as a port that holds cases back');
    assert.ok(heldOut(h) > 0, 'cases are still held back');
    assert.ok(!declareErrors(h).some((e) => /are still held back/.test(e)));
    const status = app.reportStatus(h);
    assert.equal(status.heldBackNotUsed, undefined);
    assert.match(render.status(status), /^held back: \d+ of \d+, NOT SEALED/m);
    assert.ok(!gateDecision(app.readView(h), []).doesNotRestOn.some((x) => /none exists/.test(x)));
    const held = app.readView(h).ledger.rows.find((r) => r.partition === 'held-out' && r.calibration === 'calibrated');
    assert.ok(held);
    const brief = app.buildBrief(h, held.contract, 1);
    assert.ok(brief.ok);
    assert.ok(!h.codec.briefCases(brief.value).includes(held.id.split(':')[1]!), 'a held-back case is not shown on an agent\'s word');
    assert.match(brief.value, /held-back partition are \*\*not\*\*/);
    assert.match(brief.value, /\d+ case\(s\) for this contract are in the held-back partition/);
    const sealed = app.sealPartition(h);
    assert.ok(sealed.ok || !/does not use the held-back partition/.test(JSON.stringify(sealed.error)));
  });
});

describe('a port that does not use the held-back partition', () => {
  const ready = (): Harness => {
    const h = unsealed();
    notUsed(h);
    assert.ok(app.syncChecks(h).ok);
    return h;
  };

  test('holds nothing back: a sync puts every case in the tuned partition, on a bar and in a brief', () => {
    const h = unsealed();
    assert.equal(heldOut(h), 8);
    notUsed(h);
    assert.ok(
      declareErrors(h).some((e) =>
        /^checks\.md#Ledger: 8 check\(s\) are still held back, and this port does not use the held-back partition\..*Run 'speclift checks sync'/.test(e),
      ),
    );
    const synced = app.syncChecks(h);
    assert.ok(synced.ok);
    assert.equal(synced.value.repartitioned.length, 8);
    assert.equal(heldOut(h), 0);
    assert.deepEqual(declareErrors(h), []);
    const brief = app.buildBrief(h, 'fine_amount', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /Every scenario below is a check\. This port holds no case back, so every case this contract is measured against is here\./);
    assert.doesNotMatch(brief.value, /held-back partition are \*\*not\*\*/);
    assert.match(brief.value, /#### Scenario: loan already paid/);
  });

  test('sealing and opening refuse, and say who decided and why', () => {
    const h = ready();
    for (const r of [app.sealPartition(h), app.openPartition(h, { who: 'an agent', why: 'gate' })]) {
      assert.ok(!r.ok);
      assert.match(
        JSON.stringify(r.error),
        /this port does not use the held-back partition: the engineer decided that, because every case is a probe of production/,
      );
      assert.match(JSON.stringify(r.error), /There is nothing to (seal|open)/);
    }
    assert.equal(app.readView(h).ledger.seal.sealedAt, '');
    assert.deepEqual(app.readView(h).ledger.seal.openings, []);
  });

  test('status does not count an unsealed partition as blocking, and says it is not used', () => {
    const h = ready();
    const status = app.reportStatus(h);
    assert.ok(!status.blockers.some((b) => /never sealed/.test(b)));
    assert.match(render.status(status), /^held back: not used\. the engineer decided that: every case is a probe/m);
    const used = app.reportStatus(unsealed());
    assert.ok(used.blockers.some((b) => /never sealed/.test(b)), 'a port that uses it is still blocked until it is sealed');
    assert.match(render.status(used), /^held back: 8 of \d+, NOT SEALED/m);
  });

  test('the gate says plainly that no held-back measure exists and who decided that', () => {
    const h = ready();
    const view = app.readView(h);
    const decided = gateDecision(view, []);
    const line = decided.doesNotRestOn.find((x) => /held-back/.test(x));
    assert.equal(
      line,
      `a held-back measure: none exists. the engineer decided this port does not use the held-back partition: ${WHY}. ` +
        'So nothing measures whether the build was fitted to the cases it was shown',
    );
    assert.ok(!decided.doesNotRestOn.some((x) => /never sealed|never opened/.test(x)));
    assert.ok(!validate(view, 'gate').some((d) => /partition is not sealed/.test(d.message)));
    const used = gateDecision(app.readView(unsealed()), []);
    assert.ok(used.doesNotRestOn.some((x) => /it was never sealed/.test(x)));
  });

  test('the pack says the same, in what the decision does not rest on and under held-back cases', () => {
    const h = ready();
    const built = app.buildEvidence(h, '2026-09-30');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    const notOn = pack.value.split('### What it does not rest on')[1]!.split('\n## ')[0]!;
    assert.match(notOn, /- a held-back measure: none exists\. the engineer decided this port does not use the held-back partition/);
    const section = pack.value.split('## Held-back cases')[1]!.split('\n## ')[0]!;
    assert.match(section, /This port does not use the held-back partition\. the engineer decided that: every case is a probe/);
    assert.match(section, /No case was held back, sealed or opened/);
    assert.doesNotMatch(section, /Never sealed|still sealed|Opened \d+ time/);
  });
});

describe('what is already sealed cannot be declared unused afterwards', () => {
  test('declare refuses the two together, and the sealed rows stay where they are', () => {
    const h = fromFixture();
    notUsed(h);
    assert.ok(
      declareErrors(h).some((e) =>
        /^project\.md#Held-back partition: says the partition is not used, and the ledger was sealed at 2026-/.test(e),
      ),
    );
    assert.ok(app.syncChecks(h).ok);
    assert.equal(heldOut(h), 8, 'a sealed set is not redrawn');
  });

  test('the refused declaration takes no effect: status, the gate, the pack, the brief and opening all treat the port as holding cases back', () => {
    const h = fromFixture();
    const before = app.reportStatus(h);
    notUsed(h);
    const status = app.reportStatus(h);
    assert.equal(status.heldBackNotUsed, undefined);
    assert.doesNotMatch(render.status(status), /^held back: not used/m);
    assert.ok(!gateDecision(app.readView(h), []).doesNotRestOn.some((x) => /none exists/.test(x)));
    const held = app.readView(h).ledger.rows.find((r) => r.partition === 'held-out');
    assert.ok(held);
    const brief = app.buildBrief(h, held.contract, 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /held-back partition are \*\*not\*\* here/);
    assert.doesNotMatch(brief.value, /This port holds no case back/);
    const opened = app.openPartition(h, { who: 'the engineer', why: 'gate' });
    assert.ok(opened.ok || !/does not use the held-back partition/.test(JSON.stringify(opened.error)));
    assert.equal(before.heldBackNotUsed, undefined);
  });
});

describe('cases a brief has shown cannot be held back afterwards (R-28)', () => {
  test('changing `used: no` back to yes keeps every case of a contract that has had a move in the tuned partition', () => {
    // What a sync draws for a port that holds cases back: the contracts the flip would take cases from.
    const used = unsealed();
    assert.ok(app.syncChecks(used).ok);
    const drawn = app.readView(used).ledger.rows.filter((r) => r.partition === 'held-out').map((r) => r.contract as string);
    const contract = drawn[0]!;
    const h = unsealed();
    assert.ok(drawn.some((c) => c !== contract), 'and another contract with held-back cases, to compare with');
    notUsed(h);
    assert.ok(app.syncChecks(h).ok);
    assert.equal(heldOut(h), 0);
    const created = app.createMove(h, contract, false);
    assert.ok(created.ok, created.ok ? '' : JSON.stringify(created.error));
    const moved = new Set(app.readView(h).moves.map((m) => m.move.contract as string));
    assert.ok(moved.has(contract));
    declare(h, ['- used: yes']);
    const synced = app.syncChecks(h);
    assert.ok(synced.ok);
    const rows = app.readView(h).ledger.rows;
    assert.deepEqual(rows.filter((r) => r.partition === 'held-out' && moved.has(r.contract as string)), []);
    assert.ok(synced.value.keptTuned.length > 0, 'and the sync says how many it kept');
    assert.ok(synced.value.repartitioned.length > 0, 'a contract no brief has shown is drawn as before');
    for (const id of synced.value.repartitioned) {
      assert.ok(!moved.has(rows.find((r) => r.id === id)!.contract as string));
    }
  });

  test('the refusal to seal says so, so nobody flips the setting to get a measure back', () => {
    const h = unsealed();
    notUsed(h);
    assert.ok(app.syncChecks(h).ok);
    const r = app.sealPartition(h);
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /Only cases no brief has shown can then be held back: those of a contract that has had a move stay tuned/);
  });
});

describe('the procedures skip sealing and opening for such a port', () => {
  const command = (name: string): string => readFileSync(join(ROOT, 'commands', name), 'utf8');

  test('the evidence command says to check first, and to skip both steps when it is not used', () => {
    const text = command('evidence.md');
    assert.match(text, /## Open the held-back partition, if this port uses one/);
    assert.match(text, /does not use the held-back partition[^]*Skip this section/);
    assert.match(text, /Do not seal or open it/);
  });

  test('the run command says the same at its calibration and gate steps', () => {
    const text = command('run.md');
    assert.match(text, /### 2\. Is it calibrated, and sealed if this port holds cases back/);
    assert.match(text, /When `project\.md` says the held-back partition is not used, there is nothing to seal/);
    assert.match(text, /Seal or open a partition the port's declaration says is not used/);
  });
});
