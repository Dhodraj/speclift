import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..', '..');
const MAIN = join(ROOT, 'src', 'cli', 'main.ts');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };

test('--version and -v print the package version, not the help', () => {
  for (const flag of ['--version', '-v']) {
    const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', MAIN, flag], { encoding: 'utf8' });
    assert.equal(r.status, 0, flag);
    assert.equal(r.stdout.trim(), version, flag);
  }
});
