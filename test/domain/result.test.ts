import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  all,
  describe as describeError,
  err,
  flatMap,
  isErr,
  isOk,
  map,
  mapErr,
  partition,
  ok,
  refused,
  unwrapOr,
} from '../../src/domain/index.ts';

describe('Result', () => {
  test('carries a value or an error, never both', () => {
    assert.ok(isOk(ok(1)));
    assert.ok(isErr(err('e')));
    assert.equal(unwrapOr(err<string>('e'), 7), 7);
    assert.equal(unwrapOr(ok(1), 7), 1);
  });

  test('map and flatMap skip an error', () => {
    assert.deepEqual(map(ok(2), (n) => n * 2), ok(4));
    assert.deepEqual(map(err('e'), (n: number) => n * 2), err('e'));
    assert.deepEqual(flatMap(ok(2), (n) => ok(n + 1)), ok(3));
    assert.deepEqual(flatMap(err('e'), (n: number) => ok(n)), err('e'));
    assert.deepEqual(mapErr(err('e'), (e) => `${e}!`), err('e!'));
  });

  test('all stops at the first failure; partition keeps every one', () => {
    assert.deepEqual(all([ok(1), ok(2)]), ok([1, 2]));
    assert.deepEqual(all([ok(1), err('a'), err('b')]), err('a'));
    const both = partition([ok(1), err('a'), ok(2), err('b')]);
    assert.deepEqual(both.values, [1, 2]);
    assert.deepEqual(both.errors, ['a', 'b']);
  });

  test('every error kind has a one-line description', () => {
    assert.match(describeError(refused('nope.', 'try this.')), /nope\. try this\./);
    assert.match(
      describeError({ kind: 'invalid', where: 'a', field: 'b', message: 'c' }),
      /a\.b: c/,
    );
    assert.match(describeError({ kind: 'io', path: '/p', cause: 'ENOENT' }), /\/p: ENOENT/);
  });
});
