import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { gateDecision, signedDecisions, strict, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { empty, fromFixture, type Harness } from '../support/harness.ts';

/**
 * A port may declare that it took no evolvability baseline, when a named person decides that
 * (R-41). Once every moving contract has closed without a baseline,
 * the one window for it has shut, and the decision needs somewhere to be recorded.
 */
const WHY = 'the source is frozen and nobody may change it, and every moving contract closed before anyone took it';
const INSTEAD = 'the side-by-side against the legacy service on the test server';

const declare = (h: Harness, lines: readonly string[]): void => {
  const text = h.files.read(h.layout.project);
  assert.ok(text.ok);
  const without = text.value.replace(/\n## Evolvability baseline\n[\s\S]*?(?=\n## |$)/, '\n');
  h.files.write(
    h.layout.project,
    `${without.trimEnd()}\n\n## Evolvability baseline\n\n${lines.join('\n')}\n`,
  );
};

const notTaken = (h: Harness, signed = 'the engineer'): void =>
  declare(h, ['- taken: no', `- signed: ${signed}`, `- why: ${WHY}`, `- instead: ${INSTEAD}`]);

/** The fixture with every measure dropped, as a port that never took one holds it. */
const noMeasures = (h: Harness): void => {
  const view = app.readView(h);
  h.files.write(h.layout.evolvability, h.codec.encodeEvolvability({ measures: [] }, {}));
  assert.equal(app.readEvolvability(h).measures.length, 0);
  assert.ok(view.project.evolvabilityTargets.length > 0, 'the fixture declares its targets');
};

const errorsAt = (h: Harness, stage: 'declare' | 'port'): readonly string[] =>
  validate(app.readView(h), stage)
    .filter((d) => d.severity === 'error' && d.stage === stage)
    .map((d) => `${d.where}: ${d.message}`);

/** The `port`-stage lines about the baseline itself, not the declaration's own refusals. */
const baselineLines = (h: Harness, severity: 'error' | 'warning'): readonly string[] =>
  validate(app.readView(h), 'gate')
    .filter((d) => d.severity === severity && d.stage === 'port' && /no baseline,? /.test(d.message))
    .map((d) => `${d.where}: ${d.message}`);

describe('a port may declare that no baseline was taken', () => {
  test('a port that says nothing is expected to have one, and so is the template', () => {
    assert.deepEqual(app.readView(fromFixture()).project.evolvabilityBaseline, { kind: 'taken' });
    const h = empty();
    assert.ok(app.initialisePort(h, { name: 'x', source: './legacy', target: './target', force: false }).ok);
    assert.deepEqual(app.readView(h).project.evolvabilityBaseline, { kind: 'taken' });
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    assert.match(project.value, /^## Evolvability baseline$/m);
    assert.match(project.value, /^- taken: yes$/m);
  });

  test('no baseline and no declaration is refused, even when the target was measured', () => {
    const h = fromFixture();
    const view = app.readView(h);
    const targets = view.evolvability.measures.filter((m) => m.on === 'target');
    assert.ok(targets.length > 0, 'the fixture measured its target');
    h.files.write(h.layout.evolvability, h.codec.encodeEvolvability({ measures: targets }, {}));
    const refused = baselineLines(h, 'error');
    assert.equal(refused.length, 1, JSON.stringify(refused));
    assert.match(refused[0] ?? '', /evolvability\.md: no baseline\./);
    assert.match(refused[0] ?? '', /## Evolvability baseline/);
  });

  test('the declaration clears the refusal, and --strict does not bring it back', () => {
    const h = fromFixture();
    noMeasures(h);
    assert.equal(baselineLines(h, 'error').length, 1, 'refused without the declaration');
    notTaken(h);
    assert.deepEqual(baselineLines(h, 'error'), []);
    assert.deepEqual(baselineLines(h, 'warning'), [], 'validation says nothing about the baseline');
    // `--strict` is the gate's own procedure, and it turns every warning into an error. A
    // warning here would be the permanent refusal the declaration exists to settle.
    const underStrict = strict(validate(app.readView(h), 'gate'))
      .filter((d) => /baseline/i.test(d.message) || /Evolvability baseline/.test(d.where))
      .map((d) => `${d.where}: ${d.message}`);
    assert.deepEqual(underStrict, [], JSON.stringify(underStrict));
  });

  test('only a named person declares it, with a reason and the test that stands instead', () => {
    const cases: readonly (readonly [readonly string[], RegExp])[] = [
      [['- taken: no', `- why: ${WHY}`, `- instead: ${INSTEAD}`], /names nobody/],
      [['- taken: no', '- signed: delegated: evidence', `- why: ${WHY}`, `- instead: ${INSTEAD}`], /signed under a delegation/],
      [['- taken: no', '- signed: the engineer', `- instead: ${INSTEAD}`], /gives no reason/],
      [['- taken: no', '- signed: the engineer', `- why: ${WHY}`], /does not say what the completion test is instead/],
      [['- taken: maybe'], /neither yes nor no/],
    ];
    for (const [lines, expected] of cases) {
      const h = fromFixture();
      noMeasures(h);
      declare(h, lines);
      // An unsigned decision is also reported as unsigned, so the count is not pinned here.
      const refused = errorsAt(h, 'declare').filter((e) => /#Evolvability baseline/.test(e));
      assert.ok(
        refused.some((r) => expected.test(r)),
        `${lines.join(' | ')} => ${JSON.stringify(refused)}`,
      );
      // A declaration with a problem of its own takes no effect: the refusal stands.
      assert.equal(baselineLines(h, 'error').length, 1, lines.join(' | '));
    }
  });

  test('a port that holds a baseline is refused the declaration, and is still measured against it', () => {
    const h = fromFixture();
    notTaken(h);
    const refused = errorsAt(h, 'declare').filter((e) => /#Evolvability baseline/.test(e));
    assert.equal(refused.length, 1, JSON.stringify(refused));
    assert.match(refused[0] ?? '', /baseline measure\(s\) are recorded in evolvability\.md/);
    assert.deepEqual(baselineLines(h, 'warning'), [], 'no declaration line while it is refused');
  });

  test('recording a baseline under the declaration is refused, and a target measure is not', () => {
    const h = fromFixture();
    noMeasures(h);
    notTaken(h);
    const source = app.recordMeasure(h, {
      kind: 'adding',
      on: 'source',
      what: 'a new operation',
      placesChanged: 3,
      slot: '',
      beside: '',
      note: '',
    });
    assert.equal(source.ok, false);
    assert.match(
      source.ok || source.error.kind !== 'refused' ? '' : source.error.reason,
      /declared this port took no baseline/,
    );
    const target = app.recordMeasure(h, {
      kind: 'adding',
      on: 'target',
      what: 'a new operation',
      placesChanged: 0,
      slot: '',
      beside: '',
      note: '',
    });
    assert.ok(target.ok, target.ok ? '' : JSON.stringify(target.error));
  });

  test('no baseline is written as a person writes it', () => {
    for (const answer of ['no', 'NO', 'none', 'not taken', 'never taken', 'no baseline was taken']) {
      const h = fromFixture();
      noMeasures(h);
      declare(h, [`- taken: ${answer}`, '- signed: the engineer', `- why: ${WHY}`, `- instead: ${INSTEAD}`]);
      assert.deepEqual(errorsAt(h, 'declare').filter((e) => /#Evolvability baseline/.test(e)), [], answer);
      assert.equal(app.reportStatus(h).noBaseline?.who, 'the engineer', answer);
    }
    const h = fromFixture();
    noMeasures(h);
    declare(h, ['- taken: later']);
    assert.match(
      errorsAt(h, 'declare').find((e) => /#Evolvability baseline/.test(e)) ?? '',
      /neither yes nor no/,
    );
  });

  test('the status, the gate and the pack each say who decided and what stands instead', () => {
    const h = fromFixture();
    noMeasures(h);
    notTaken(h);
    const status = app.reportStatus(h);
    assert.deepEqual(status.noBaseline, { who: 'the engineer', why: WHY, instead: INSTEAD });
    assert.match(render.status(status), /evolvability baseline: not taken\. the engineer decided that/);
    const decision = gateDecision(app.readView(h), status.blockers);
    const line = decision.doesNotRestOn.find((n) => /any comparison with the source/.test(n));
    assert.ok(line !== undefined, JSON.stringify(decision.doesNotRestOn));
    assert.ok(line.includes(INSTEAD));
    const signed = signedDecisions(app.readView(h)).find((s) => /taking no evolvability baseline/.test(s.what));
    assert.ok(signed !== undefined, 'the decision is counted among those a person signed');
    assert.equal(signed.personOnly, true);
  });

  test('the command no longer tells the operator to take a baseline the record says cannot be taken', () => {
    const h = fromFixture();
    noMeasures(h);
    const view = app.readView(h);
    const before = render.evolvability(app.readEvolvability(h), {}, undefined);
    assert.match(before, /Take it now/);
    notTaken(h);
    const after = render.evolvability(app.readEvolvability(h), {}, app.reportStatus(h).noBaseline);
    assert.doesNotMatch(after, /Take it now/);
    assert.match(after, /no baseline, and the engineer decided that/);
    assert.ok(after.includes(INSTEAD));
    assert.ok(view.project.name !== '', 'the fixture is a port');
  });
});
