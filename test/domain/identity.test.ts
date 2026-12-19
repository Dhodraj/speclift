import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  capsOracleClass,
  emptyReconciliation,
  identityProblems,
  impliedByArithmetic,
  isSourceIdentity,
  unimplementedShare,
  type Reconciliation,
} from '../../src/domain/index.ts';

const confirmed = (over: Partial<Reconciliation> = {}): Reconciliation => ({
  ...emptyReconciliation(),
  publishedCount: 10,
  sourceCount: 10,
  inBoth: 10,
  publishedOnly: 0,
  sourceOnly: 0,
  identity: 'confirmed',
  evidence: 'the ten published operations are the ten the source implements, name for name',
  ...over,
});

/** An invented service, as reconciled: 40 published, 300 in source, 12 in both. */
const contradicted = (): Reconciliation => ({
  publishedCount: 40,
  sourceCount: 300,
  inBoth: 12,
  publishedOnly: 28,
  sourceOnly: 288,
  identity: 'contradicted',
  evidence: 'the 28 appear in no source file and in no shipped binary',
  publishedOnlyDisposition: 'the repository is not the deployed system. Find the deployment',
  sourceOnlyDisposition: 'a second endpoint publishes them, and it was not supplied',
});

describe('source identity', () => {
  test('only the three verdicts are verdicts', () => {
    assert.ok(isSourceIdentity('confirmed'));
    assert.ok(isSourceIdentity('assumed'));
    assert.ok(isSourceIdentity('contradicted'));
    assert.ok(!isSourceIdentity('probably'));
    assert.ok(!isSourceIdentity(''));
  });

  test('a reconciliation that was never done is the one problem worth reporting', () => {
    const problems = identityProblems(emptyReconciliation());
    assert.equal(problems.length, 1);
    assert.equal(problems[0]?.field, 'reconciliation');
  });

  test('a clean reconciliation has no problems', () => {
    assert.deepEqual(identityProblems(confirmed()), []);
  });

  test('the arithmetic has to close on both sides', () => {
    const fields = identityProblems(confirmed({ inBoth: 9 })).map((p) => p.field);
    assert.deepEqual(fields, ['published', 'source']);
  });

  test('confirmed without evidence is assumed with more confidence', () => {
    const problems = identityProblems(confirmed({ evidence: '' }));
    assert.equal(problems.length, 1);
    assert.equal(problems[0]?.field, 'evidence');
  });

  test('assumed still needs a note saying what was looked for', () => {
    const problems = identityProblems(
      confirmed({ identity: 'assumed', evidence: '' }),
    );
    assert.equal(problems[0]?.field, 'evidence');
  });

  test('no verdict is refused, because the framework will not infer it', () => {
    const fields = identityProblems(confirmed({ identity: '', evidence: '' })).map((p) => p.field);
    assert.ok(fields.includes('identity'));
  });

  test('one published operation the source cannot answer implies contradicted', () => {
    assert.equal(impliedByArithmetic(confirmed()), 'assumed');
    assert.equal(impliedByArithmetic(contradicted()), 'contradicted');
  });

  test('a verdict the arithmetic contradicts is refused unless the evidence explains it', () => {
    const silent = confirmed({ publishedCount: 11, publishedOnly: 1, evidence: '' });
    const message = identityProblems(silent).find((p) => p.field === 'identity')?.message ?? '';
    assert.match(message, /implemented nowhere in the source/);
    assert.match(message, /9 per cent/);

    const explained = confirmed({
      publishedCount: 11,
      publishedOnly: 1,
      evidence: 'the eleventh is commented out on both sides and unreachable',
    });
    assert.ok(!identityProblems(explained).some((p) => p.field === 'identity'));
  });

  test('each non-empty bucket needs its own disposition', () => {
    const fields = identityProblems({
      ...contradicted(),
      publishedOnlyDisposition: '',
      sourceOnlyDisposition: '',
    }).map((p) => p.field);
    assert.deepEqual(fields, ['published only', 'source only']);
  });

  test('a contradicted reconciliation can be clean and still contradicted', () => {
    assert.deepEqual(identityProblems(contradicted()), []);
    assert.equal(Number(unimplementedShare(contradicted()).toFixed(3)), 0.7);
  });

  test('a contradicted source caps the oracle class at read-only', () => {
    assert.equal(capsOracleClass('contradicted'), 3);
    assert.equal(capsOracleClass('confirmed'), undefined);
    assert.equal(capsOracleClass('assumed'), undefined);
    assert.equal(capsOracleClass(''), undefined);
  });
});
