import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  DISCOVERY_SOURCES,
  claimIsAdmissible,
  needsNamedSource,
  provenanceCeiling,
  type DiscoverySource,
} from '../../src/domain/index.ts';

describe('what a source makes a claim worth', () => {
  test('a witnessed recording may claim an observation, and a document may not', () => {
    for (const source of ['traffic', 'tests', 'screen-recording', 'support-history'] as const) {
      assert.equal(provenanceCeiling(source), 'observed', source);
    }
    for (const source of ['documentation', 'people', 'read', 'data-forensics'] as const) {
      assert.equal(provenanceCeiling(source), 'read', source);
    }
    assert.equal(provenanceCeiling('probe'), 'probed');
  });

  test('a derived source cannot produce an observation', () => {
    assert.ok(!claimIsAdmissible('observed', 'documentation'));
    assert.ok(!claimIsAdmissible('observed', 'schema-synthesis'));
    assert.ok(!claimIsAdmissible('probed', 'read'));
  });

  test('a witnessed source may claim anything at or below observed', () => {
    assert.ok(claimIsAdmissible('observed', 'screen-recording'));
    assert.ok(claimIsAdmissible('probed', 'traffic'));
    assert.ok(claimIsAdmissible('read', 'traffic'));
  });

  test('a probe may claim probed and not observed, because you chose the inputs', () => {
    assert.ok(claimIsAdmissible('probed', 'probe'));
    assert.ok(claimIsAdmissible('read', 'probe'));
    assert.ok(!claimIsAdmissible('observed', 'probe'));
  });

  test('a counterexample is admissible from anywhere, being a fact about the attempt', () => {
    for (const source of DISCOVERY_SOURCES) {
      assert.ok(claimIsAdmissible('counterexample', source as DiscoverySource), source);
    }
  });

  test('read needs no named source, and an observation does', () => {
    assert.ok(!needsNamedSource('read'));
    assert.ok(!needsNamedSource('counterexample'));
    assert.ok(needsNamedSource('observed'));
    assert.ok(needsNamedSource('probed'));
  });

  test('every source grades to one of the three claims', () => {
    for (const source of DISCOVERY_SOURCES) {
      const ceiling = provenanceCeiling(source as DiscoverySource);
      assert.ok(['observed', 'probed', 'read'].includes(ceiling), `${source} -> ${ceiling}`);
    }
  });
});
