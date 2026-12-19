import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { bindingProblems, coveredBy, type Binding } from '../../src/domain/index.ts';

const binding = (over: Partial<Binding> = {}): Binding => ({
  id: 'in-process-call',
  protocol: 'a call of the public method',
  published: true,
  compare: ['status', 'body'],
  note: '',
  ...over,
});

describe('bindings', () => {
  test('a scenario naming no binding covers every one of them', () => {
    const bindings = [binding(), binding({ id: 'http-get', published: false, note: 'n' })];
    assert.deepEqual([...coveredBy(bindings, [[]])].sort(), ['http-get', 'in-process-call']);
  });

  test('a scenario naming some covers only those', () => {
    const bindings = [binding(), binding({ id: 'http-get', published: false, note: 'n' })];
    assert.deepEqual([...coveredBy(bindings, [['in-process-call']])], ['in-process-call']);
  });

  test('a surface nothing covers is refused, because nothing checks it', () => {
    const bindings = [binding(), binding({ id: 'http-get', published: false, note: 'n' })];
    const found = bindingProblems(bindings, coveredBy(bindings, [['in-process-call']]));
    assert.ok(found.some((p) => p.id === 'http-get' && /nothing checks it/.test(p.message)));
  });

  test('an undocumented surface needs a note, because callers are the first question', () => {
    const bindings = [binding({ id: 'http-get', published: false, note: '' })];
    const found = bindingProblems(bindings, coveredBy(bindings, [[]]));
    assert.ok(found.some((p) => /needs a note/.test(p.message)));
  });

  test('each surface declares what decides agreement on it', () => {
    const bindings = [binding({ compare: [] })];
    const found = bindingProblems(bindings, coveredBy(bindings, [[]]));
    assert.ok(found.some((p) => /no fields decide agreement/.test(p.message)));
  });

  test('a duplicate id is refused', () => {
    const bindings = [binding(), binding()];
    assert.ok(
      bindingProblems(bindings, coveredBy(bindings, [[]])).some((p) => /duplicate/.test(p.message)),
    );
  });
});
