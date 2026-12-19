import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  gapProblems,
  gapTasks,
  parseAuthorship,
  reservesGaps,
  verifiedAgainst,
  needsDocument,
  type Gap,
} from '../../src/domain/index.ts';

const gap = (over: Partial<Gap> = {}): Gap => ({
  id: 'fine-rules',
  what: 'the fine refusal policy',
  why: 'it is a business rule, not a translation',
  sourceRefs: ['Loans.vb:170-260'],
  mappings: [],
  ...over,
});

describe('declared authorship', () => {
  test('is read from what the engineer wrote', () => {
    assert.equal(parseAuthorship('agent'), 'agent');
    assert.equal(parseAuthorship('human'), 'human');
    assert.equal(parseAuthorship('agent-with-gaps'), 'agent-with-gaps');
    assert.equal(parseAuthorship('anything else'), 'agent');
  });

  test('only agent writes everything', () => {
    assert.ok(!reservesGaps('agent'));
    assert.ok(reservesGaps('human'));
    assert.ok(reservesGaps('agent-with-gaps'));
  });

  test('a reserved authorship with no gap is refused', () => {
    const found = gapProblems('agent-with-gaps', [], 'moves');
    assert.ok(found.some((p) => /no gap is declared/.test(p.message)));
  });

  test('gaps on a contract an agent writes entirely are refused', () => {
    const found = gapProblems('agent', [gap()], 'moves');
    assert.ok(found.some((p) => /will fill them/.test(p.message)));
  });

  test('a gap needs a source reference, because otherwise it sends a person hunting', () => {
    const found = gapProblems('human', [gap({ sourceRefs: [] })], 'moves');
    assert.ok(found.some((p) => /at least one source reference/.test(p.message)));
  });

  test('a gap needs what and why', () => {
    assert.ok(gapProblems('human', [gap({ what: '' })], 'moves').some((p) => /what is required/.test(p.message)));
    assert.ok(gapProblems('human', [gap({ why: '' })], 'moves').some((p) => /why is required/.test(p.message)));
  });

  test('a duplicate gap id is refused', () => {
    assert.ok(gapProblems('human', [gap(), gap()], 'moves').some((p) => /duplicate/.test(p.message)));
  });

  test('gaps on a contract nothing is built for are refused', () => {
    assert.ok(
      gapProblems('human', [gap()], 'stays').some((p) => /nothing is being built/.test(p.message)),
    );
  });

  test('a clean declaration has no problems', () => {
    assert.deepEqual(gapProblems('agent-with-gaps', [gap()], 'moves'), []);
    assert.deepEqual(gapProblems('agent', [], 'moves'), []);
  });

  test('a gap becomes one line to build, record and tag it, carrying its source, and is not a box', () => {
    assert.deepEqual(gapTasks([gap()]), [
      '- GAP fine-rules: the fine refusal policy. Built on the most likely behaviour, ' +
        'recorded with `speclift confidence add --gap fine-rules` and tagged (source: Loans.vb:170-260)',
    ]);
  });
});

describe('what a check is verified against', () => {
  test('moves point at ported code, superseded at the target, the rest at nothing', () => {
    assert.equal(verifiedAgainst('moves'), 'ported-code');
    assert.equal(verifiedAgainst('superseded'), 'target-mechanism');
    assert.equal(verifiedAgainst('stays'), 'nothing');
    assert.equal(verifiedAgainst('deleted'), 'nothing');
  });

  test('a document is needed wherever behaviour still has to hold', () => {
    assert.ok(needsDocument('moves'));
    assert.ok(needsDocument('superseded'));
    assert.ok(!needsDocument('stays'));
    assert.ok(!needsDocument('deleted'));
  });
});
