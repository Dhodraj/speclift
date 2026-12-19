import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..', '..');

/**
 * The templates and the agent commands travel to somebody else's port.
 *
 * The framework is written in TypeScript. What it ports is any language to any
 * language, so an assumption about either belongs in the engineer's declaration and
 * never in an artefact this repository ships.
 */
const PORTABLE = ['templates', 'commands'];

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
  ['a doc-comment dialect', /\b(tsdoc|jsdoc|docstring|javadoc|godoc|rustdoc)\b/i],
  ['a language', /\b(typescript|javascript|python|golang|kotlin|dotnet)\b/i],
  ['a file extension', /\.(ts|js|tsx|py|cs|java|rb|go|rs|kt|vb)\b/i],
  ['a package manager', /\b(npm|pnpm|yarn|pip|maven|gradle|cargo|nuget)\b/i],
  ['a tool', /\b(eslint|prettier|pytest|junit|rubocop|mypy|black)\b/i],
];

const filesUnder = (dir: string): readonly string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

test('nothing shipped to a port assumes a target language or toolchain', () => {
  const offenders: string[] = [];
  for (const dir of PORTABLE) {
    for (const path of filesUnder(join(ROOT, dir))) {
      const text = readFileSync(path, 'utf8');
      for (const [what, pattern] of FORBIDDEN) {
        const found = pattern.exec(text);
        if (found !== null) {
          offenders.push(`${dir}/${path.slice(join(ROOT, dir).length + 1)}: ${what} (${found[0]})`);
        }
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    'the engineer declares the target. An artefact this repository ships must not presume it',
  );
});
