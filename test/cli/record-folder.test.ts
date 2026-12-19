import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

/**
 * The record's folder is `speclift/` (ADR-0008).
 */
const ROOT = join(import.meta.dirname, '..', '..');
const MAIN = join(ROOT, 'src', 'cli', 'main.ts');

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const run = (cwd: string, ...args: readonly string[]): { readonly code: number; readonly out: string; readonly err: string } => {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', MAIN, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status ?? -1, out: r.stdout, err: r.stderr };
};

describe('the record folder (ADR-0008)', () => {
  test('a new port keeps its record in speclift/', () => {
    const dir = mkdtempSync(join(tmpdir(), 'port-record-'));
    dirs.push(dir);
    const made = run(dir, 'init', '--name', 'shop', '--source', './legacy');
    assert.equal(made.code, 0, made.err);
    assert.ok(existsSync(join(dir, 'speclift', 'project.md')));
    assert.match(made.out, /answer the open decisions in speclift\/project\.md/);
  });
  test('speclift init refuses to write the record into a copy of the framework (ADR-0008)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'port-record-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'speclift'));
    writeFileSync(join(dir, 'speclift', 'package.json'), '{ "name": "speclift" }\n');
    const made = run(dir, 'init', '--name', 'shop', '--source', './legacy');
    assert.equal(made.code, 1);
    assert.match(made.err, /speclift\/ here is a copy of the framework, not a record/);
    assert.ok(!existsSync(join(dir, 'speclift', 'project.md')));
  });
});
