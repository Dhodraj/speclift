import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  BUDGET,
  checkId,
  contractId,
  deriveState,
  deltaProblems,
  isEmpty,
  mayArchive,
  moveId,
  nextAttemptNumber,
  parseOutcome,
  planFold,
  usedWholeBudget,
  type Attempt,
  type Move,
} from '../../src/domain/index.ts';

const move = (over: Partial<Move> = {}): Move => ({
  id: moveId('001-a'),
  contract: contractId('a'),
  state: 'planned',
  attempt: 0,
  attempts: [],
  tasksTotal: 0,
  tasksDone: 0,
  touches: 0,
  closedAgainst: '',
  closedAt: '',
  ...over,
});

const attempt = (number: number, outcome: Attempt['outcome']): Attempt => ({
  number,
  outcome,
  detail: '',
});

describe('outcomes', () => {
  test('an unanswered placeholder is not an answer', () => {
    assert.equal(parseOutcome('[NEEDS DECISION: passed, failed, or escalated]'), 'unanswered');
    assert.equal(parseOutcome(''), 'unanswered');
    assert.equal(parseOutcome('passed'), 'passed');
    assert.equal(parseOutcome('escalated'), 'escalated');
    assert.equal(parseOutcome('failed'), 'failed');
  });

  test('is the first word, whatever explanation follows', () => {
    // A verifier wrote this for a failed attempt, and the whole-line search read it as passed,
    // which closed the move.
    assert.equal(parseOutcome('**failed**. Verified 2026-09-28 by an agent that did not build it.'), 'failed');
    assert.equal(parseOutcome('passed. It failed nothing.'), 'passed');
    assert.equal(parseOutcome('escalated. It did not pass.'), 'escalated');
    assert.equal(parseOutcome('The build looked fine'), 'unanswered');
  });
});

describe('state', () => {
  test('is derived, and escalation beats everything', () => {
    assert.equal(deriveState({ archived: true, attempts: [], hasPlan: true, tasksTotal: 4, tasksDone: 1 }), 'closed');
    assert.equal(
      deriveState({
        archived: false,
        attempts: [attempt(1, 'escalated')],
        hasPlan: true,
        tasksTotal: 4,
        tasksDone: 4,
      }),
      'escalated',
    );
    assert.equal(
      deriveState({ archived: false, attempts: [attempt(1, 'passed')], hasPlan: true, tasksTotal: 2, tasksDone: 1 }),
      'verified',
    );
    assert.equal(
      deriveState({ archived: false, attempts: [], hasPlan: true, tasksTotal: 4, tasksDone: 2 }),
      'building',
    );
    assert.equal(
      deriveState({ archived: false, attempts: [], hasPlan: true, tasksTotal: 0, tasksDone: 0 }),
      'planned',
    );
    assert.equal(
      deriveState({ archived: false, attempts: [], hasPlan: false, tasksTotal: 0, tasksDone: 0 }),
      'proposed',
    );
  });
});

describe('the budget', () => {
  test('refuses while the previous attempt has no outcome', () => {
    const result = nextAttemptNumber(move({ attempt: 1, attempts: [attempt(1, 'unanswered')] }));
    assert.ok(!result.ok);
    assert.match(JSON.stringify(result.error), /no outcome recorded/);
  });

  test('refuses after a pass and after an escalation', () => {
    assert.ok(!nextAttemptNumber(move({ attempt: 1, attempts: [attempt(1, 'passed')] })).ok);
    assert.ok(!nextAttemptNumber(move({ attempt: 1, attempts: [attempt(1, 'escalated')] })).ok);
  });

  test('allows three and refuses a fourth', () => {
    const after = (n: number): Move =>
      move({
        attempt: n,
        attempts: Array.from({ length: n }, (_, i) => attempt(i + 1, 'failed')),
      });
    assert.deepEqual(nextAttemptNumber(after(1)), { ok: true, value: 2 });
    assert.deepEqual(nextAttemptNumber(after(2)), { ok: true, value: 3 });
    const fourth = nextAttemptNumber(after(BUDGET));
    assert.ok(!fourth.ok);
    assert.match(JSON.stringify(fourth.error), /budget spent/);
  });

  test('flags a pass that used the whole budget', () => {
    assert.ok(usedWholeBudget(move({ state: 'verified', attempt: BUDGET })));
    assert.ok(!usedWholeBudget(move({ state: 'verified', attempt: 1 })));
  });
});

describe('archiving', () => {
  test('refuses while unfinished, escalated, or with tasks unticked', () => {
    assert.ok(!mayArchive(move({ state: 'building' })).ok);
    assert.ok(!mayArchive(move({ state: 'escalated' })).ok);
    assert.ok(!mayArchive(move({ state: 'verified', tasksTotal: 4, tasksDone: 2 })).ok);
    assert.ok(mayArchive(move({ state: 'verified', tasksTotal: 4, tasksDone: 4 })).ok);
  });
});

describe('the behaviour delta', () => {
  const requirement = (title: string, supersedes = '') => ({
    title,
    slug: title,
    statement: 'SHALL.',
    scenarios: [
      {
        id: checkId(`c:${title}`),
        contract: contractId('c'),
        requirement: title,
        title,
        slug: title,
        provenance: 'read' as const,
        source: '' as const,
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
        supersedes,
        supersededBy: '',
        attempt: 0,
      },
    ],
  });

  test('is empty when nothing changed', () => {
    assert.ok(isEmpty({ contract: contractId('c'), added: [], modified: [], removed: [] }));
  });

  test('MODIFIED without SUPERSEDES is refused', () => {
    const found = deltaProblems(
      { contract: contractId('c'), added: [], modified: [requirement('fixed')], removed: [] },
      new Set(['c:old']),
    );
    assert.ok(found.some((p) => /no SUPERSEDES/.test(p.message)));
  });

  test('MODIFIED naming a check that does not exist is refused', () => {
    const found = deltaProblems(
      {
        contract: contractId('c'),
        added: [],
        modified: [requirement('fixed', 'c:missing')],
        removed: [],
      },
      new Set(['c:old']),
    );
    assert.ok(found.some((p) => /does not exist/.test(p.message)));
  });

  test('ADDED that already exists is refused, because a correction is MODIFIED', () => {
    const found = deltaProblems(
      { contract: contractId('c'), added: [requirement('old')], modified: [], removed: [] },
      new Set(['c:old']),
    );
    assert.ok(found.some((p) => /already exists/.test(p.message)));
  });

  test('REMOVED without a reason is refused', () => {
    const found = deltaProblems(
      {
        contract: contractId('c'),
        added: [],
        modified: [],
        removed: [{ id: checkId('c:old'), why: '' }],
      },
      new Set(['c:old']),
    );
    assert.ok(found.some((p) => /no reason/.test(p.message)));
  });

  test('a correction that reuses the title supersedes itself, and is refused', () => {
    // A check id derives from its title, so reusing the title gives the correction the id
    // of the thing it replaces. The fold then puts one scenario on top of another and the
    // old calibration verdict survives against a statement it never saw.
    const found = deltaProblems(
      {
        contract: contractId('c'),
        added: [],
        modified: [requirement('long password', 'c:long password')],
        removed: [],
      },
      new Set(['c:long password']),
    );
    assert.equal(found.length, 1);
    assert.match(found[0]!.message, /supersedes itself/);
    assert.match(found[0]!.message, /keeps the old calibration/);
  });

  test('a correction under its own title is accepted', () => {
    const found = deltaProblems(
      {
        contract: contractId('c'),
        added: [],
        modified: [requirement('long password thresholds are exact', 'c:long password')],
        removed: [],
      },
      new Set(['c:long password']),
    );
    assert.deepEqual(found, []);
  });

  test('a fold plan supersedes rather than replaces', () => {
    const plan = planFold({
      contract: contractId('c'),
      added: [requirement('brand-new')],
      modified: [requirement('corrected', 'c:old')],
      removed: [{ id: checkId('c:withdrawn'), why: 'misread' }],
    });
    assert.deepEqual(plan.addedIds, ['c:brand-new']);
    assert.deepEqual(plan.modifiedIds, ['c:corrected']);
    assert.deepEqual(plan.removedIds, ['c:withdrawn']);
    assert.deepEqual(plan.supersede, [
      { slug: 'old', by: 'c:corrected' },
      { slug: 'withdrawn', by: 'removed: misread' },
    ]);
    assert.equal(plan.append.length, 2, 'both the addition and the correction are appended');
  });

  test('folding a case the contract already holds, with the same content, skips it', () => {
    // A correction applied by hand, carried into the next move and folded again at archive
    // produced two scenarios with one title (R-69).
    const corrected = requirement('corrected', 'c:old');
    const plan = planFold(
      { contract: contractId('c'), added: [requirement('brand-new')], modified: [corrected], removed: [] },
      corrected.scenarios,
    );
    assert.deepEqual(plan.presentIds, ['c:corrected']);
    assert.deepEqual(plan.modifiedIds, []);
    assert.deepEqual(plan.addedIds, ['c:brand-new']);
    assert.deepEqual(plan.clashes, []);
    assert.deepEqual(plan.append.map((r) => r.title), ['brand-new'], 'nothing left of the correction to append');
    assert.deepEqual(plan.supersede, [{ slug: 'old', by: 'c:corrected' }], 'the old reading is still marked');
  });

  test('a case whose title the contract holds with different content is a clash', () => {
    const held = { ...requirement('corrected', 'c:old').scenarios[0]!, then: ['something else'] };
    const delta = { contract: contractId('c'), added: [], modified: [requirement('corrected', 'c:old')], removed: [] };
    const plan = planFold(delta, [held]);
    assert.equal(plan.clashes.length, 1);
    assert.match(plan.clashes[0]!.message, /two scenarios with one title/);
    assert.ok(deltaProblems(delta, new Set(['c:old', 'c:corrected']), [held]).some((p) => /different content/.test(p.message)));
  });

  test('an ADDED case already recorded with the same content is not a problem', () => {
    const added = requirement('old');
    const found = deltaProblems(
      { contract: contractId('c'), added: [added], modified: [], removed: [] },
      new Set(['c:old']),
      added.scenarios,
    );
    assert.deepEqual(found, []);
  });
});
