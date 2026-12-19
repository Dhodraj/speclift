import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { targetFor, validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A measurement taken again after the target changed replaces the one before it, everywhere it
 * is read. A port built an engine selector so inserting into SLOT-1 went from 2 places to 1;
 * the completion test read the new measurement and the gate kept refusing on the old one, and
 * a `|` in a note had split a row so it was read as no measure at all.
 */
const insert = (h: Harness, places: number, note: string) =>
  app.recordMeasure(h, {
    kind: 'inserting',
    on: 'target',
    what: 'a second engine',
    placesChanged: places,
    slot: 'SLOT-1',
    beside: 'the first engine',
    note,
  });

const slotErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'gate')
    .filter((d) => d.severity === 'error' && d.where === 'evolvability.md#SLOT-1')
    .map((d) => d.message);

describe('the latest measurement of a slot is the one the gate reads', () => {
  test('a slot measured over its target, then measured again within it, is no longer refused', () => {
    const h = fromFixture();
    assert.deepEqual(slotErrors(h), [], 'the fixture measures SLOT-1 at 1 place');
    assert.ok(insert(h, 2, 'before the selector').ok);
    assert.match(slotErrors(h)[0] ?? '', /inserting into it changed 2 places, and the target is 1/);
    assert.ok(insert(h, 1, 'after the selector').ok);
    assert.deepEqual(slotErrors(h), []);
    assert.equal(targetFor(app.readView(h).evolvability, 'inserting')?.placesChanged, 1, 'the completion test agrees');
    // Nothing is lost: every measurement is still in the record, in the order it was taken.
    const measures = app.readView(h).evolvability.measures.filter((m) => m.slot === 'SLOT-1' && m.on === 'target');
    assert.deepEqual(measures.map((m) => m.placesChanged), [1, 2, 1]);
  });
});

describe('a note is written whole, whatever it holds', () => {
  test('a pipe, a backtick and a line break in a note are read back as written, and the row is not split', () => {
    const h = fromFixture();
    const note = 'uses the `Engine` type | and a pipe\nover two lines';
    assert.ok(insert(h, 1, note).ok);
    const latest = app.readView(h).evolvability.measures.at(-1);
    assert.equal(latest?.note, 'uses the `Engine` type | and a pipe over two lines');
    assert.equal(latest?.placesChanged, 1);
    assert.equal(latest?.slot, 'SLOT-1');
    const text = h.files.read(h.layout.evolvability);
    assert.ok(text.ok);
    assert.match(text.value, /\| uses the `Engine` type \\\| and a pipe over two lines \|$/m);
  });
});
