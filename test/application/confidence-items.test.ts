import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness, smokePassed } from '../support/harness.ts';

const portErrors = (h: Harness): readonly { where: string; message: string }[] =>
  validate(app.readView(h), 'port').filter((d) => d.severity === 'error' && d.stage === 'port');

const add = (h: Harness, over: Partial<app.NewItem> = {}) =>
  app.addItem(h, {
    contract: 'due_date',
    where: 'transport/rows.ts:12',
    what: 'an empty result set answers `[]`',
    basis: 'platform',
    action: 'probe the staging copy with a query that returns no rows',
    gap: '',
    ...over,
  });

describe('the fixture is complete code with its confidence items', () => {
  test('its target holds no gap marker, and every item is recorded and tagged', () => {
    const h = fromFixture();
    const view = app.readView(h);
    assert.ok(view.target.exists);
    assert.deepEqual(view.target.markers, []);
    assert.deepEqual(
      view.confidence.items.map((i) => i.id),
      ['C-1', 'C-2'],
    );
    assert.deepEqual(portErrors(h), []);
  });
});

describe('a verifier fails a move whose target holds a gap marker', () => {
  test('validation at port refuses a marker, and says where it is and what to do instead', () => {
    const h = fromFixture();
    h.files.write('/port/target/domain/loan.ts', 'export const f = () => {\n  throw new Error("TODO(GAP closing-days)");\n};\n');
    const found = portErrors(h).filter((d) => /a gap marker/.test(d.message));
    assert.equal(found.length, 1);
    assert.equal(found[0]!.where, 'target/domain/loan.ts:2');
    assert.match(found[0]!.message, /Implement the most likely behaviour here, record it with 'speclift confidence add'/);
  });

  test('a move does not close while the target holds one', () => {
    const h = fromFixture();
    h.files.write('/port/target/domain/loan.ts', '// UNDECIDED: MAP-3\n');
    assert.ok(app.createMove(h, 'card_check', false).ok);
    const dir = `${h.layout.moves}/001-card_check`;
    const tasks = h.files.read(`${dir}/tasks.md`);
    assert.ok(tasks.ok);
    h.files.write(`${dir}/tasks.md`, tasks.value.replace(/- \[ \]/g, '- [x]'));
    const evidence = h.files.read(`${dir}/evidence.md`);
    assert.ok(evidence.ok);
    h.files.write(`${dir}/evidence.md`, evidence.value.replace(/- outcome: .*/, '- outcome: passed'));
    smokePassed(h);
    const r = app.archiveMove(h, '001-card_check');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /gap marker\(s\), starting at domain\/loan\.ts:1/);
  });

  test('an UNDECIDED marker is refused the same way', () => {
    const h = fromFixture();
    h.files.write('/port/target/domain/loan.ts', '// UNDECIDED: MAP-3\n');
    assert.ok(portErrors(h).some((d) => d.where === 'target/domain/loan.ts:1'));
  });

  test('the record and the scan never read a marker out of the record itself', () => {
    const h = fromFixture();
    h.files.write('/port/speclift/notes.md', 'TODO(GAP x)');
    h.files.write('/port/target/CONFIDENCE.md', 'TODO(GAP x) and C-9');
    assert.deepEqual(portErrors(h), []);
  });
});

describe('tags and items name each other', () => {
  test('a tag naming no recorded item is refused', () => {
    const h = fromFixture();
    h.files.write('/port/target/domain/extra.ts', '// confidence: C-9\n');
    assert.ok(portErrors(h).some((d) => d.where === 'target/domain/extra.ts:1' && /C-9, which is not recorded/.test(d.message)));
  });

  test('a recorded item tagged nowhere is refused, with where to put the tag', () => {
    const h = fromFixture();
    const added = add(h);
    assert.ok(added.ok);
    assert.equal(added.value.id, 'C-3');
    const found = portErrors(h).find((d) => d.where === 'confidence.md#C-3');
    assert.ok(found);
    assert.match(found.message, /tagged nowhere in the target\. Put 'confidence: C-3' in a comment at transport\/rows\.ts:12/);

    h.files.write('/port/target/transport/rows.ts', 'export const rows = () => "[]"; // confidence: C-3\n');
    assert.deepEqual(portErrors(h), []);
  });
});

describe('recording an item', () => {
  test('refuses what an engineer could not follow', () => {
    const h = fromFixture();
    assert.ok(!add(h, { contract: 'renew_loan' }).ok, 'nothing is built for a contract that stays');
    assert.ok(!add(h, { contract: 'nowhere' }).ok);
    assert.ok(!add(h, { where: 'transport/rows.ts' }).ok);
    assert.ok(!add(h, { basis: 'hunch' }).ok);
    assert.ok(!add(h, { action: '' }).ok);
    assert.ok(!add(h, { what: ' ' }).ok);
    assert.ok(!add(h, { gap: 'closing-days' }).ok, 'due_date declares no such gap');
  });

  test('writes confidence.md through the codec, and reads it back the same', () => {
    const h = fromFixture();
    assert.ok(add(h, { what: 'a | pipe, kept' }).ok);
    const text = h.files.read(h.layout.confidence);
    assert.ok(text.ok);
    const back = h.codec.decodeConfidence(text.value);
    assert.equal(back.items.at(-1)?.what, 'a | pipe, kept');
    assert.deepEqual(h.codec.decodeConfidence(h.codec.encodeConfidence(back)), back);
  });

  test('a gap is confirmed by a person, never by a delegation, and only a gap is', () => {
    const h = fromFixture();
    assert.ok(!app.confirmItem(h, 'C-1', 'delegated: keep observed behaviour').ok);
    assert.ok(!app.confirmItem(h, 'C-1', '').ok);
    assert.ok(!app.confirmItem(h, 'C-2', 'the engineer').ok, 'C-2 implements no gap');
    const confirmed = app.confirmItem(h, 'C-1', 'the engineer, 2026-09-29');
    assert.ok(confirmed.ok);
    assert.equal(app.readView(h).confidence.items[0]?.confirmed, 'the engineer, 2026-09-29');
  });

  test('an item is resolved by a case of its own contract', () => {
    const h = fromFixture();
    assert.ok(!app.resolveItem(h, 'C-2', 'fine_amount:a-fine-never-exceeds-the-replacement-cost').ok);
    assert.ok(!app.resolveItem(h, 'C-9', 'card_check:a-check-of-ten-is-written-as-x').ok);
    const r = app.resolveItem(h, 'C-2', 'card_check:a-check-of-ten-is-written-as-x');
    assert.ok(r.ok);
    assert.equal(r.value.resolvedBy, 'card_check:a-check-of-ten-is-written-as-x');
  });
});
