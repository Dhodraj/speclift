import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { isReason, notAPerson, signatureProblem } from '../../src/domain/index.ts';

/**
 * What a named person is, in one place (R-87). Two reviews each found words that
 * name nobody passing as a name: first whole answers such as `TBD`, then the same words with
 * one more beside them, such as `TBD - the engineer to sign`.
 */
describe('a named person', () => {
  test('a name is a name', () => {
    for (const name of [
      'Alex', 'the engineer', 'Sam X', 'Dr. Example', 'person: Alex', 'Riley, 2026-09-30', 'Jordan Sample', 'the operator', 'Casey',
      // A note after the name is not the name, and a person may share a name with a product.
      'the engineer, 2026-09-21. No one objected.', 'Alex (platform), none of the callers objected', 'Jean-Claude Sample',
      'Claude Example', 'Alex <p@x.com>', 'the port owner', 'Sam X, 2026-09-30',
    ]) {
      assert.equal(notAPerson(name), undefined, name);
    }
  });

  test('a blank, a placeholder or a word that says nobody decided, wherever it stands, names nobody', () => {
    for (const nobody of [
      '', '-', '<name>', 'TBD', 'tbc', 'n/a', 'N/A', '?', 'none', 'nobody', 'unknown',
      'TBD - the engineer to sign', 'TBD by the engineer', 'TBD (engineer)', '"TBD"', '(TBD)',
      'to be signed by the engineer', 'to be decided', 'unsigned', 'pending', 'nobody yet',
      'not yet', 'the engineer?', 'the engineer to sign', 'not decided', 'anyone',
      'the engineer (proposed)', 'awaiting the engineer', 'awaiting Alex', 'unassigned', 'TBA', 'not assigned', 'your name',
      'the service owner, not yet confirmed', 'the engineer when he returns',
    ]) {
      assert.equal(notAPerson(nobody), 'nobody', `'${nobody}'`);
    }
  });

  test('a delegation in any wording, and an agent named as itself, is not a person', () => {
    for (const delegated of [
      'delegated: keep observed behaviour', 'delegated by agent: a policy', "delegated to the agent under the engineer's policy",
      'the agent', 'an agent', 'agent', 'Claude', 'the builder', 'the assistant', 'AI',
      'the orchestrator', 'subagent', 'Codex', 'Gemini', 'Claude, 2026-09-30', 'Claude Code',
    ]) {
      assert.equal(notAPerson(delegated), 'delegated', `'${delegated}'`);
    }
  });
});

describe('a signature that may be delegated', () => {
  test('a person or a delegation with its policy stands', () => {
    for (const text of ['Alex', 'the engineer, 2026-09-21', 'delegated: keep observed behaviour', 'delegated by agent: keep observed behaviour', '']) {
      assert.equal(signatureProblem(text), undefined, text);
    }
  });

  test('a word that names nobody, an agent signing as itself, and a delegation with no policy do not', () => {
    assert.match(signatureProblem('TBD') ?? '', /'TBD' names nobody\. A signature is a person's name, or a delegation/);
    assert.match(signatureProblem('TBD - the engineer to sign') ?? '', /names nobody/);
    assert.match(signatureProblem('the agent') ?? '', /'the agent' is not a person's name\. An agent signs under a delegation that names its policy/);
    assert.match(signatureProblem('delegated') ?? '', /names the policy it was taken under/);
    // The policy is what stands behind a delegation, and so is who took it.
    assert.match(signatureProblem('delegated: tbd') ?? '', /names the policy it was taken under/);
    assert.match(signatureProblem('delegated by agent: n/a') ?? '', /names the policy it was taken under/);
    assert.match(signatureProblem('delegated by TBD: keep observed behaviour') ?? '', /'TBD' names nobody\. A delegation says who took it/);
  });
});

describe('a reason', () => {
  test('a word that stands where the reason should be is not one, and a sentence that starts with one is', () => {
    for (const nothing of ['', '-', 'tbd', 'n/a', 'none', '?', '<why>', 'TBD later', 'TBD: ask Alex', 'pending', '.', '...']) assert.ok(!isReason(nothing), nothing);
    for (const reason of ['none of the callers send it', 'unknown to the source, which never sets it', 'the helper library is closed source']) {
      assert.ok(isReason(reason), reason);
    }
  });
});
