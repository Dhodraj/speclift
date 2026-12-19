import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  contractId,
  deriveCheckId,
  live,
  partitionFor,
  partitionForScenario,
  scenarioProblems,
  weakest,
  type Requirement,
  type Scenario,
} from '../../src/domain/index.ts';
import { countingHash } from '../support/harness.ts';

const scenario = (over: Partial<Scenario> = {}): Scenario => ({
  id: deriveCheckId(contractId('c'), over.title ?? 'a case'),
  contract: contractId('c'),
  requirement: 'R',
  title: over.title ?? 'a case',
  slug: 'a-case',
  provenance: 'read',
  source: '',
  evidence: '',
  when: ['x'],
  then: ['y'],
  who: [],
  where: [],
  why: '',
  affects: [],
  bindings: [],
  mappings: [],
  blockedBy: [],
  deferredTo: [],
  paths: [],
  supersedes: '',
  supersededBy: '',
  attempt: 0,
  ...over,
});

const requirement = (scenarios: readonly Scenario[], statement = 'SHALL.'): Requirement => ({
  title: 'R',
  slug: 'r',
  statement,
  scenarios,
});

describe('the scenario grain', () => {
  test('a check id is derived from the contract and the scenario title', () => {
    assert.equal(deriveCheckId(contractId('login'), 'Deleted User!'), 'login:deleted-user');
  });

  test('a requirement with no scenario is a problem', () => {
    const found = scenarioProblems([requirement([])]);
    assert.ok(found.some((p) => /no scenario/.test(p.message)));
  });

  test('a scenario with no WHEN or THEN is a problem', () => {
    const found = scenarioProblems([requirement([scenario({ when: [], then: [] })])]);
    assert.ok(found.some((p) => /no WHEN/.test(p.message)));
    assert.ok(found.some((p) => /no THEN/.test(p.message)));
  });

  test('a requirement with no statement is a problem', () => {
    assert.ok(
      scenarioProblems([requirement([scenario()], '')]).some((p) => /no statement/.test(p.message)),
    );
  });

  test('two scenarios sharing a title in one contract is a problem', () => {
    const found = scenarioProblems([requirement([scenario(), scenario()])]);
    assert.ok(found.some((p) => /share this title/.test(p.message)));
  });

  test('a superseded scenario is no longer live', () => {
    const all = [scenario(), scenario({ title: 'old', supersededBy: 'c:new' })];
    assert.deepEqual(live(all).map((s) => s.title), ['a case']);
  });
});

describe('the 5W1H labels', () => {
  test('WHO and WHERE are optional, because not every answer depends on one', () => {
    assert.deepEqual(scenarioProblems([requirement([scenario({ who: [], where: [] })])]), []);
  });

  test('WHY is optional, and `unknown` is a real answer', () => {
    assert.deepEqual(scenarioProblems([requirement([scenario({ why: '' })])]), []);
    assert.deepEqual(scenarioProblems([requirement([scenario({ why: 'unknown' })])]), []);
  });

  test('a placeholder WHY is refused, because it reads as answered and is not', () => {
    for (const filler of ['n/a', 'N/A', 'na', 'none', 'TBD', '?', '???', '  tbd  ']) {
      const found = scenarioProblems([requirement([scenario({ why: filler })])]);
      assert.equal(found.length, 1, `'${filler}' should be refused`);
      assert.match(found[0]?.message ?? '', /placeholder/);
    }
  });

  test('a real reason passes, and so does a real admission of not knowing', () => {
    const reasons = [
      'the caller trims the value and the source never did, so the space is significant',
      'unknown. Nobody who wrote it is still here',
    ];
    for (const why of reasons) {
      assert.deepEqual(scenarioProblems([requirement([scenario({ why })])]), []);
    }
  });
});

describe('the partition', () => {
  const hash = (input: string): string => countingHash.digest(input);

  test('is deterministic, and reproducible from the salt alone', () => {
    const first = partitionFor(hash, 'salt', 'c:case', 0.5);
    assert.equal(first, partitionFor(hash, 'salt', 'c:case', 0.5));
  });

  test('holds nothing back at a zero fraction', () => {
    assert.equal(partitionFor(hash, 'salt', 'c:case', 0), 'tuned');
  });

  test('moves a check when the salt changes, and not otherwise', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `c:case-${i}`);
    const withA = ids.map((id) => partitionFor(hash, 'salt-a', id, 0.5));
    const withAgain = ids.map((id) => partitionFor(hash, 'salt-a', id, 0.5));
    const withB = ids.map((id) => partitionFor(hash, 'salt-b', id, 0.5));
    assert.deepEqual(withA, withAgain, 'the same salt always gives the same split');
    assert.notDeepEqual(withA, withB, 'a different salt gives a different split');
  });

  test('holds everything back at a fraction of one', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `c:case-${i}`);
    for (const id of ids) assert.equal(partitionFor(hash, 's', id, 1), 'held-out');
  });

  test('a counterexample is always tuned', () => {
    const ids = Array.from({ length: 50 }, (_, i) => `c:cex-${i}`);
    for (const id of ids) {
      assert.equal(partitionForScenario(hash, 's', id, 0.9, 'counterexample'), 'tuned');
    }
  });
});

describe('oracle classes', () => {
  test('the weakest class wins, because evidence is only as strong as its weakest input', () => {
    assert.equal(weakest([1, 3, 2]), 3);
    assert.equal(weakest([1, 1]), 1);
    assert.equal(weakest([]), 0);
  });
});
