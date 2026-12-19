/**
 * The hexagon, checked rather than believed. `domain/` importing nothing from `node:` is the
 * single rule that keeps the core pure, so it is a test rather than a convention nobody runs.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';

const SRC = join(import.meta.dirname, '..', '..', 'src');

const filesUnder = (dir: string): readonly string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : path.endsWith('.ts') ? [path] : [];
  });

/** Every runtime module, with or without its `node:` prefix, in either quote style. */
const RUNTIME = new RegExp(
  `(?:^\\s*(?:import|export)[^;]*from\\s+|import\\(\\s*)['"](?:node:[\\w/]+|${builtinModules.map((m) => m.replace(/[/]/g, '\\/')).join('|')})['"]`,
  'm',
);

test('domain imports nothing from node:', () => {
  const offenders = filesUnder(join(SRC, 'domain')).filter((path) => RUNTIME.test(readFileSync(path, 'utf8')));
  assert.deepEqual(offenders, [], 'the domain must stay runnable without a host');
});

test('domain imports nothing from application, adapters or cli', () => {
  const offenders = filesUnder(join(SRC, 'domain')).filter((path) =>
    /(?:from\s+|import\(\s*)['"](?:\.\.\/)+(application|adapters|cli)\//.test(readFileSync(path, 'utf8')),
  );
  assert.deepEqual(offenders, [], 'dependencies point inward only');
});

test('application imports no adapter', () => {
  const offenders = filesUnder(join(SRC, 'application')).filter((path) =>
    /from\s+'(\.\.\/)*adapters\//.test(readFileSync(path, 'utf8')),
  );
  assert.deepEqual(offenders, [], 'the application depends on its ports, not on an implementation');
});

/** Strings and comments are prose. `any` inside them is a word, not a type. */
const code = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""');

/** Type aliases for products and sums, and no interfaces (conventions §4). */
const declaresInterface = (text: string): boolean =>
  /^\s*(export\s+)?(default\s+)?(declare\s+)?interface\s+\w/m.test(code(text));

test('nothing declares an interface', () => {
  const offenders = filesUnder(SRC).filter((path) => declaresInterface(readFileSync(path, 'utf8')));
  assert.deepEqual(offenders, []);
});

test('the interface check sees every way of declaring one, and not the word in prose', () => {
  for (const text of [
    'interface A { x: 1 }',
    'export interface A {}',
    'export default interface A {}',
    'declare interface A {}',
    '  export declare interface A {}',
  ]) {
    assert.ok(declaresInterface(text), text);
  }
  for (const text of ['// an interface here', "const s = 'interface A';", '/** interface A */', 'type A = { x: 1 };']) {
    assert.ok(!declaresInterface(text), text);
  }
});

test('nothing in src uses the any type', () => {
  const offenders = filesUnder(SRC).filter((path) =>
    /:\s*any\b|<any>|\bas any\b/.test(code(readFileSync(path, 'utf8'))),
  );
  assert.deepEqual(offenders, []);
});
