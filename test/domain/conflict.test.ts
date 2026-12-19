import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { fromFixture } from '../support/harness.ts';
import {
  badPatterns,
  contractId,
  deriveCheckId,
  findConflicts,
  isUnresolved,
  type DeclaredBreak,
  type Invariant,
  type Scenario,
} from '../../src/domain/index.ts';

const rule = (id: string, forbids: string): Invariant => ({
  id,
  statement: 'No SQL built by concatenation.',
  howChecked: 'grep',
  forbids,
});

const scenario = (contract: string, title: string, then: string): Scenario => ({
  id: deriveCheckId(contractId(contract), title),
  contract: contractId(contract),
  requirement: 'User input is concatenated into SQL',
  title,
  slug: title,
  provenance: 'read',
  source: '',
  evidence: '',
  when: ['a quote is supplied'],
  then: [then],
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
});

const brk = (contract: string, addresses: readonly string[]): DeclaredBreak => ({
  id: 'BRK-1',
  contract: contractId(contract),
  what: 'injection',
  why: 'must not survive',
  expect: 'the query is parameterised',
  addresses,
  breaches: [], covers: [],
  signed: '',
});

const input = (over: Partial<Parameters<typeof findConflicts>[0]> = {}) => ({
  invariants: [rule('INV-1', 'concatenat\\w* into SQL')],
  breaks: [],
  scenarios: [scenario('login', 'quote', 'a database error')],
  dispositionOf: () => 'moves' as const,
  ...over,
});

describe('a break that excuses a check by pattern and not by name', () => {
  test('covering nothing is refused when a conflict resolves to it', () => {
    // The pattern found the case. The declaration did not name it. The brief would then
    // tell an agent to preserve the behaviour and to break it, in the same document.
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(
      h.layout.project,
      project.value.replace(/^- covers: .*$/gm, '- covers:'),
    );

    const errors = app
      .validatePort(h, false, 'declare')
      .issues.filter((i) => i.severity === 'error');
    // One for each break that resolves a conflict: BRK-1 on INV-1, and BRK-2 on INV-4.
    const aboutCovers = errors.filter((i) => /under covers/.test(i.message));
    assert.deepEqual(aboutCovers.map((i) => i.where).sort(), ['project.md#BRK-1', 'project.md#BRK-2']);
  });

  test('covering a check that is not a check is refused', () => {
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(
      h.layout.project,
      project.value.replace(
        '- covers: fine_amount:returned-the-day-after-the-due-date',
        '- covers: fine_amount:returned-the-day-after-the-due-date, fine_amount:invented',
      ),
    );

    const errors = app
      .validatePort(h, false, 'declare')
      .issues.filter((i) => i.severity === 'error');
    const aboutCovers = errors.filter((i) => /which is not a check/.test(i.message));
    assert.equal(aboutCovers.length, 1);
    assert.match(aboutCovers[0]!.message, /covers 'fine_amount:invented', which is not a check/);
  });

  test('the fixture names every check its breaks excuse', () => {
    // Only the errors this rule raises. Other declare errors are other rules' business.
    assert.deepEqual(
      app
        .validatePort(fromFixture(), false, 'declare')
        .issues.filter((i) => i.severity === 'error' && /covers/.test(i.message)),
      [],
    );
  });
});

describe('conflicts between the source and the target rules', () => {
  test('a rule that declares nothing forbidden finds nothing', () => {
    assert.deepEqual(findConflicts(input({ invariants: [rule('INV-1', '')] })), []);
  });

  test('a match on a moving contract with no break is unresolved', () => {
    const found = findConflicts(input());
    assert.equal(found.length, 1);
    assert.ok(isUnresolved(found[0]!));
    assert.equal(found[0]?.invariant, 'INV-1');
    assert.match(found[0]?.excerpt ?? '', /concatenated into SQL/);
  });

  test('a declared break naming the rule resolves it', () => {
    const found = findConflicts(input({ breaks: [brk('login', ['INV-1'])] }));
    assert.deepEqual(found[0]?.resolution, { kind: 'declared-break', id: 'BRK-1' });
  });

  test('a break that does not name the rule does not resolve it', () => {
    const found = findConflicts(input({ breaks: [brk('login', ['INV-9'])] }));
    assert.ok(isUnresolved(found[0]!));
  });

  test('a contract that is not moving resolves it, because the rule never applies', () => {
    const found = findConflicts(input({ dispositionOf: () => 'stays' as const }));
    assert.deepEqual(found[0]?.resolution, { kind: 'out-of-scope', disposition: 'stays' });
  });

  test('a superseded contract resolves it, because no ported code will do this', () => {
    const found = findConflicts(input({ dispositionOf: () => 'superseded' as const }));
    assert.deepEqual(found[0]?.resolution, { kind: 'superseded' });
  });

  test('an unusable pattern is reported rather than silently skipped', () => {
    assert.deepEqual(badPatterns([rule('INV-1', '([')]), ['INV-1']);
    assert.deepEqual(findConflicts(input({ invariants: [rule('INV-1', '([')] })), []);
  });
});
