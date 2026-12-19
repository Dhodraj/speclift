import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { validate } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A failed attempt is reverted and rebuilt, so the confidence items it recorded describe code
 * that is gone. `speclift archive` refuses while an item is tagged nowhere, and nothing could retire
 * one: a run got past it by deleting rows from `confidence.md` by hand. These hold the
 * command that replaced that (R-55, R-56).
 */
const ITEM: app.NewItem = {
  contract: 'due_date',
  where: 'adapters/http/server.ts:12',
  what: 'an unknown content type is answered 415',
  basis: 'platform',
  action: 'send one request with another content type to the source',
  gap: '',
};

const untagged = (h: Harness) =>
  validate(app.readView(h), 'port').filter(
    (d) => d.severity === 'error' && /is tagged nowhere in the target/.test(d.message),
  );

describe('a confidence item whose point is gone', () => {
  test('blocks until it is retired, and the refusal names the command', () => {
    const h = fromFixture();
    const added = app.addItem(h, ITEM);
    assert.ok(added.ok);
    const blocking = untagged(h);
    assert.equal(blocking.length, 1);
    assert.match(blocking[0]!.message, new RegExp(`speclift confidence retire ${added.value.id}`));

    const gone = app.retireItem(h, added.value.id, 'attempt 1 of move 003 was reverted');
    assert.ok(gone.ok, gone.ok ? '' : JSON.stringify(gone.error));
    assert.equal(untagged(h).length, 0);
  });

  test('is kept with its reason and day, and its id is never given again', () => {
    const h = fromFixture();
    const added = app.addItem(h, ITEM);
    assert.ok(added.ok);
    assert.ok(app.retireItem(h, added.value.id, 'attempt 1 of move 003 was reverted').ok);

    const record = app.readView(h).confidence;
    assert.ok(!record.items.some((i) => i.id === added.value.id), 'no longer a live item');
    const kept = record.retired.find((r) => r.id === added.value.id);
    assert.equal(kept?.why, 'attempt 1 of move 003 was reverted');
    assert.match(kept?.on ?? '', /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(kept?.what, ITEM.what);

    const next = app.addItem(h, ITEM);
    assert.ok(next.ok);
    assert.notEqual(next.value.id, added.value.id);
  });

  test('cannot be retired without a reason, twice, or while the target still tags it', () => {
    const h = fromFixture();
    const added = app.addItem(h, ITEM);
    assert.ok(added.ok);
    const id = added.value.id;
    assert.ok(!app.retireItem(h, id, '  ').ok, 'a reason is required');
    assert.ok(!app.retireItem(h, 'C-999', 'gone').ok, 'an unknown item');

    h.files.write('/port/target/adapters/http/server.ts', `// confidence: ${id}\n`);
    const stillBuilt = app.retireItem(h, id, 'gone');
    assert.ok(!stillBuilt.ok, 'a point that is still built is not retired');

    h.files.write('/port/target/adapters/http/server.ts', '// nothing here\n');
    assert.ok(app.retireItem(h, id, 'gone').ok);
    assert.ok(!app.retireItem(h, id, 'gone again').ok, 'already retired');
  });

  test('a tag that names a retired item is refused, and says what to do', () => {
    const h = fromFixture();
    const added = app.addItem(h, ITEM);
    assert.ok(added.ok);
    assert.ok(app.retireItem(h, added.value.id, 'reverted').ok);
    h.files.write('/port/target/adapters/http/server.ts', `// confidence: ${added.value.id}\n`);
    const found = validate(app.readView(h), 'port').filter((d) => /which was retired/.test(d.message));
    assert.equal(found.length, 1);
  });

  test('survives the file', () => {
    const h = fromFixture();
    const added = app.addItem(h, ITEM);
    assert.ok(added.ok);
    assert.ok(app.retireItem(h, added.value.id, 'a | pipe in the reason').ok);
    const text = h.files.read(h.layout.confidence);
    assert.ok(text.ok);
    assert.deepEqual(h.codec.decodeConfidence(text.value).retired, app.readView(h).confidence.retired);
    assert.equal(app.readView(h).confidence.retired[0]?.why, 'a | pipe in the reason');
  });
});
