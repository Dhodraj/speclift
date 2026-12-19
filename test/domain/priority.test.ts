import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  contractId,
  MAX_PRIORITIES,
  nextUp,
  type Priority,
  type Project,
} from '../../src/domain/index.ts';

const priority = (position: number, contract: string): Priority => ({
  position,
  contract: contractId(contract),
  why: `position ${position} because everything else depends on it`,
});

/** Only the priority list is read, so the rest of the project can stay absent. */
const withPriorities = (priorities: readonly Priority[]): Project =>
  ({ priorities }) as unknown as Project;

describe('priority', () => {
  test('three is the most that can be ordered at once', () => {
    assert.equal(MAX_PRIORITIES, 3);
  });

  test('nothing is next when nothing was prioritised', () => {
    assert.equal(nextUp(withPriorities([]), new Set()), undefined);
  });

  test('the lowest position not started is next, whatever order it was written in', () => {
    const p = withPriorities([priority(3, 'due_date'), priority(1, 'card_check'), priority(2, 'login')]);
    assert.equal(nextUp(p, new Set())?.contract, 'card_check');
  });

  test('a started contract is skipped rather than repeated', () => {
    const p = withPriorities([priority(1, 'card_check'), priority(2, 'login')]);
    assert.equal(nextUp(p, new Set(['card_check']))?.contract, 'login');
  });

  test('the list is exhausted rather than cycled, so an agent is not sent back round', () => {
    const p = withPriorities([priority(1, 'card_check'), priority(2, 'login')]);
    assert.equal(nextUp(p, new Set(['card_check', 'login'])), undefined);
  });

  test('every entry carries the reason it is where it is', () => {
    const p = withPriorities([priority(1, 'card_check')]);
    assert.match(nextUp(p, new Set())?.why ?? '', /depends on it/);
  });
});
