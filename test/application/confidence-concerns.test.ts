import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { confidenceReport, gateDecision, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A confidence item says what it concerns: the source's behaviour, or something the target adds
 * (R-55, R-81). On a port the health endpoint's path, the log line's shape and the text of the
 * startup refusal were scored as defaults about the source, which never had any of them, and held
 * an operation at 30.
 */
const CONTRACT = 'due_date';

const HEALTH: app.NewItem = {
  contract: CONTRACT,
  where: 'adapters/http/server.ts:12',
  what: 'GET /healthz returns 200 with body {"status":"ok"}',
  basis: 'default',
  action: 'confirm the path and the body shape staging monitoring needs',
  gap: '',
};

const addition = (h: Harness, over: Partial<app.NewItem> = {}) =>
  app.addItem(h, { ...HEALTH, concerns: 'target', confirmBy: "whoever wires staging's monitoring", ...over });

const operation = (h: Harness, contract = CONTRACT) => {
  const found = confidenceReport(app.readView(h)).operations.find((o) => o.contract === contract);
  assert.ok(found);
  return found;
};

describe('a confidence item says what it concerns', () => {
  test('an item recorded before the field existed concerns the source', () => {
    const h = fromFixture();
    const items = app.readView(h).confidence.items;
    assert.deepEqual(items.map((i) => i.concerns), ['source', 'source']);
    assert.deepEqual(confidenceReport(app.readView(h)).additions, []);
  });

  test('speclift confidence add takes it, and an addition names who must confirm it', () => {
    const h = fromFixture();
    const added = addition(h);
    assert.ok(added.ok, added.ok ? '' : JSON.stringify(added.error));
    assert.equal(added.value.concerns, 'target');
    assert.equal(added.value.confirmBy, "whoever wires staging's monitoring");
    const text = h.files.read(h.layout.confidence);
    assert.ok(text.ok);
    assert.match(text.value, /\| concerns \| to confirm \|/);
    const back = h.codec.decodeConfidence(text.value);
    assert.deepEqual(h.codec.decodeConfidence(h.codec.encodeConfidence(back)), back);
    assert.equal(back.items.at(-1)?.concerns, 'target');

    assert.ok(!addition(h, { confirmBy: '' }).ok, 'an addition with nobody to confirm it');
    // What the help shows in place of a name is not one, and neither is a word that names nobody (R-87).
    for (const nobody of ['<who must confirm it>', 'TBD', 'n/a', 'nobody']) {
      const r = addition(h, { confirmBy: nobody });
      assert.ok(!r.ok, nobody);
      assert.match(JSON.stringify(r.error), /say who must confirm it, with --confirm-by/);
    }
    assert.ok(!app.addItem(h, { ...HEALTH, concerns: 'staging' }).ok, 'neither source nor target');
    assert.ok(!addition(h, { contract: 'fine_amount', gap: 'closing-days' }).ok, 'a declared gap is a rule of the source');
    const plain = app.addItem(h, HEALTH);
    assert.ok(plain.ok);
    assert.equal(plain.value.concerns, 'source', 'said nothing, so it concerns the source');
  });
});

describe('the scores are over the source only', () => {
  test('something the target adds lowers no score, and the same point recorded as the source does', () => {
    const h = fromFixture();
    const before = operation(h);
    const port = confidenceReport(app.readView(h));
    assert.ok(before.score > 30, 'the fixture operation scores above a default');

    assert.ok(addition(h).ok);
    const after = operation(h);
    assert.equal(after.score, before.score);
    assert.equal(after.behaviours, before.behaviours);
    assert.deepEqual(after.shares, before.shares);
    assert.ok(!after.all.some((b) => b.id === 'C-3'));
    const report = confidenceReport(app.readView(h));
    assert.equal(report.score, port.score);
    assert.equal(report.behaviours, port.behaviours);

    const asSource = fromFixture();
    assert.ok(app.addItem(asSource, HEALTH).ok);
    assert.equal(operation(asSource).score, 30);
  });

  test('each addition is listed apart, with who must confirm it and whether anyone has', () => {
    const h = fromFixture();
    assert.ok(addition(h).ok);
    assert.ok(addition(h, { what: 'one JSON line per request, to stdout', confirmBy: 'whoever owns log ingestion' }).ok);
    h.files.write('/port/target/adapters/http/server.ts', '// confidence: C-3\n// confidence: C-4\n');
    const report = confidenceReport(app.readView(h));
    assert.deepEqual(
      report.additions.map((a) => [a.id, a.contract, a.confirmBy, a.confirmed, a.tagged.join(',')]),
      [
        ['C-3', CONTRACT, "whoever wires staging's monitoring", '', 'adapters/http/server.ts:1'],
        ['C-4', CONTRACT, 'whoever owns log ingestion', '', 'adapters/http/server.ts:2'],
      ],
    );
  });

  test('a person confirms an addition, a delegation does not, and no case stands for one', () => {
    const h = fromFixture();
    assert.ok(addition(h).ok);
    assert.ok(!app.confirmItem(h, 'C-3', 'delegated by agent: keep what was built').ok);
    assert.ok(!app.resolveItem(h, 'C-3', 'due_date:an-item-type-with-no-lending-rule').ok, 'a case records the source, which never had it');
    const confirmed = app.confirmItem(h, 'C-3', 'Asha, platform');
    assert.ok(confirmed.ok, confirmed.ok ? '' : JSON.stringify(confirmed.error));
    assert.equal(confidenceReport(app.readView(h)).additions[0]?.confirmed, 'Asha, platform');
  });

  test('an item already recorded is moved from one to the other by a command', () => {
    const h = fromFixture();
    assert.ok(app.addItem(h, HEALTH).ok);
    assert.equal(operation(h).score, 30);
    assert.ok(!app.setConcern(h, 'C-3', 'target', '').ok, 'it names who must confirm it');
    assert.ok(!app.setConcern(h, 'C-1', 'target', 'the policy owner').ok, 'C-1 implements a declared gap');
    assert.ok(!app.setConcern(h, 'C-9', 'target', 'anyone').ok);
    const moved = app.setConcern(h, 'C-3', 'target', "whoever wires staging's monitoring");
    assert.ok(moved.ok, moved.ok ? '' : JSON.stringify(moved.error));
    assert.ok(operation(h).score > 30);
    // Confirmed as an addition and then moved back: the confirmation was of the addition, so it goes.
    assert.ok(app.confirmItem(h, 'C-3', 'Asha, platform').ok);
    assert.ok(app.setConcern(h, 'C-3', 'source', '').ok);
    assert.equal(operation(h).score, 30);
    assert.equal(app.readView(h).confidence.items.at(-1)?.confirmBy, '');
    assert.equal(app.readView(h).confidence.items.at(-1)?.confirmed, '');
    assert.ok(!validate(app.readView(h), 'port').some((d) => d.where === 'confidence.md#C-3' && /is confirmed, but/.test(d.message)));
  });
});

describe('the additions are reported apart, and counted', () => {
  const withTwo = (): Harness => {
    const h = fromFixture();
    assert.ok(addition(h).ok);
    assert.ok(addition(h, { what: 'one JSON line per request, to stdout', confirmBy: 'whoever owns log ingestion' }).ok);
    h.files.write('/port/target/adapters/http/server.ts', '// confidence: C-3\n// confidence: C-4\n');
    assert.ok(app.confirmItem(h, 'C-4', 'Asha, platform').ok);
    return h;
  };

  test('speclift confidence prints them in their own section, outside every score', () => {
    const h = withTwo();
    const written = app.reportConfidence(h);
    assert.ok(written.ok);
    const text = render.confidence(written.value.report);
    assert.match(text, /^target additions: 2, 1 confirmed by a person\. None is in a score: the source never had them\.$/m);
    assert.match(text, /^ {2}C-3 {2}due_date {2}GET \/healthz returns 200/m);
    assert.match(text, /^ {7}tagged at adapters\/http\/server\.ts:1$/m);
    assert.match(text, /^ {7}to confirm it: whoever wires staging's monitoring: confirm the path and the body shape/m);
    assert.match(text, /^ {7}not yet confirmed: speclift confidence confirm C-3 --who NAME$/m);
    assert.match(text, /^ {7}confirmed by Asha, platform$/m);
    const scored = text.split('\ntarget additions:')[0]!;
    assert.doesNotMatch(scored, /C-3|C-4/);
  });

  test('CONFIDENCE.md and the pack carry the same section', () => {
    const h = withTwo();
    assert.ok(app.reportConfidence(h).ok);
    const md = h.files.read('/port/target/CONFIDENCE.md');
    assert.ok(md.ok);
    assert.match(md.value, /^- Target additions: 2, 1 confirmed by a person\. None is in a score\.$/m);
    assert.match(md.value, /^## What the target adds$/m);
    assert.match(md.value, /^\| \*\*C-3\*\* \| `due_date` \| GET \/healthz returns 200 .* \| whoever wires staging's monitoring \| .* \| not yet \|$/m);
    assert.match(md.value, /^\| \*\*C-4\*\* .* \| Asha, platform \|$/m);
    const built = app.buildEvidence(h, '2026-09-30');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    assert.match(pack.value, /^### What the target adds$/m);
    assert.match(pack.value, /^\| \*\*C-3\*\* \| `due_date` \|/m);
  });

  test('the gate lists them among what the decision rests on, and what it does not', () => {
    const h = withTwo();
    const view = app.readView(h);
    const d = gateDecision(view, []);
    assert.deepEqual(d.confidence.targetAdditions, { total: 2, confirmed: 1 });
    assert.ok(d.restsOn.some((x) => x === '1 thing(s) the target adds that the source never had, confirmed by a person: C-4'));
    assert.ok(
      d.doesNotRestOn.some(
        (x) =>
          x ===
          "a person's confirmation of 1 thing(s) the target adds that the source never had: C-3 (whoever wires staging's monitoring). " +
            'None is in a score, and none says anything about fidelity to the source',
      ),
    );
    const v = app.validatePort(h, false, 'gate');
    assert.match(render.issues(v), /^confidence: .*; target additions: 2, 1 confirmed\. /m);
    assert.ok(!v.decision!.blockers.some((b) => /target adds/.test(b)), 'an addition nobody confirmed is information');
  });

  test('validation refuses an addition nobody is named to confirm, and one that claims a gap or a case', () => {
    const h = fromFixture();
    const text = h.files.read(h.layout.confidence);
    assert.ok(text.ok);
    h.files.write(
      h.layout.confidence,
      text.value
        .replace('| id | contract | where | what | basis | action | gap | confirmed | resolved by |', '| id | contract | where | what | basis | action | gap | confirmed | resolved by | concerns | to confirm |')
        .replace('|---|---|---|---|---|---|---|---|---|', '|---|---|---|---|---|---|---|---|---|---|---|')
        .replace(/(\| C-1 \|.*\| closing-days \| - \| - \|)/, '$1 target | - |')
        .replace(/(\| C-2 \|.*\| - \| - \| - \|)/, '$1 source | - |'),
    );
    const found = validate(app.readView(h), 'port').filter((d) => d.where === 'confidence.md#C-1').map((d) => d.message);
    assert.ok(found.some((m) => /names nobody to confirm it/.test(m)));
    assert.ok(found.some((m) => /implements the declared gap 'closing-days'/.test(m)));
  });
});
