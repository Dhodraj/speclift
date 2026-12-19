import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  contractId,
  emptyConfidence,
  isPlace,
  itemProblems,
  nextItemId,
  scanText,
  tagsById,
  type ConfidenceItem,
} from '../../src/domain/index.ts';

const item = (over: Partial<ConfidenceItem> = {}): ConfidenceItem => ({
  id: 'C-1',
  contract: contractId('fine_amount'),
  where: 'domain/closing-days.ts:1',
  what: 'a closing day taken off the late days',
  basis: 'read',
  action: 'the owner confirms it',
  gap: '',
  confirmed: '',
  resolvedBy: '',
  concerns: 'source',
  confirmBy: '',
  ...over,
});

const gapsOf = (contract: string): readonly string[] | undefined =>
  contract === 'fine_amount' ? ['closing-days'] : contract === 'card_check' ? [] : undefined;

describe('reading the target for tags and gap markers', () => {
  test('a tag is found where it is, in any comment idiom, and a list names each id', () => {
    const found = scanText('a.ts', 'x\n// confidence: C-3\n# confidence: C-4, C-5\n');
    assert.deepEqual(found.tags, [
      { id: 'C-3', where: 'a.ts:2' },
      { id: 'C-4', where: 'a.ts:3' },
      { id: 'C-5', where: 'a.ts:3' },
    ]);
    assert.deepEqual(found.markers, []);
  });

  test('both markers the framework once asked for are found, on the line they are on', () => {
    const found = scanText('b.vb', "ok\nThrow New Exception(\"TODO(GAP closing-days): the policy\")\n' UNDECIDED: MAP-3\n");
    assert.deepEqual(
      found.markers.map((m) => m.where),
      ['b.vb:2', 'b.vb:3'],
    );
  });

  test('ordinary words are not markers', () => {
    assert.deepEqual(scanText('c.ts', 'const gap = undecided ? 1 : 2; // a TODO list').markers, []);
  });

  test('tags are grouped by id, with every place each is found', () => {
    const byId = tagsById({
      exists: true,
      tags: [
        { id: 'C-1', where: 'a:1' },
        { id: 'C-1', where: 'b:2' },
      ],
      markers: [],
      files: [],
      version: '',
      unreadable: [],
      dotNamed: [],
    });
    assert.deepEqual(byId.get('C-1'), ['a:1', 'b:2']);
  });
});

describe('a recorded confidence item', () => {
  test('ids run from C-1, after the highest used', () => {
    assert.equal(nextItemId([]), 'C-1');
    assert.equal(nextItemId([item({ id: 'C-1' }), item({ id: 'C-7' })]), 'C-8');
  });

  test('a place is a file and a line', () => {
    assert.ok(isPlace('domain/card-check.ts:4'));
    assert.ok(isPlace('a.ts:4-9'));
    assert.ok(!isPlace('domain/card-check.ts'));
    assert.ok(!isPlace(''));
  });

  test('a well formed item has no problem', () => {
    assert.deepEqual(itemProblems({ ...emptyConfidence(), items: [item({ gap: 'closing-days' })] }, gapsOf), []);
  });

  test('names a contract that exists and a gap that contract declares', () => {
    const found = itemProblems(
      {
        ...emptyConfidence(),
        items: [item({ contract: contractId('nowhere') }), item({ id: 'C-2', gap: 'no-such-gap' })],
      },
      gapsOf,
    );
    assert.ok(found.some((p) => p.id === 'C-1' && /no contract document/.test(p.message)));
    assert.ok(found.some((p) => p.id === 'C-2' && /does not declare/.test(p.message)));
  });

  test('says where, what and how to raise it, and uses its id once', () => {
    const found = itemProblems(
      { ...emptyConfidence(), items: [item({ where: 'somewhere', what: '', action: '' }), item()] },
      gapsOf,
    );
    assert.ok(found.some((p) => /not a place/.test(p.message)));
    assert.ok(found.some((p) => /nothing about what/.test(p.message)));
    assert.ok(found.some((p) => /no action/.test(p.message)));
    assert.ok(found.some((p) => /used twice/.test(p.message)));
  });

  test('only an item that implements a declared gap is confirmed', () => {
    const found = itemProblems({ ...emptyConfidence(), items: [item({ confirmed: 'the engineer' })] }, gapsOf);
    assert.ok(found.some((p) => /only an item implementing a declared gap/.test(p.message)));
  });
});
