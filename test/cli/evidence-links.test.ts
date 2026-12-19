import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

/**
 * Cited evidence is inside the port by where it lands, not only by its name (R-87). A link
 * inside the port that points out of it passed the check on the name alone.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const MAIN = join(ROOT, 'src', 'cli', 'main.ts');

const dirs: string[] = [];
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'port-cli-'));
  dirs.push(dir);
  return dir;
};
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const run = (cwd: string, ...args: readonly string[]): { readonly code: number; readonly out: string; readonly err: string } => {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', MAIN, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status ?? -1, out: r.stdout, err: r.stderr };
};

describe('evidence cited through a link', () => {
  test('a link inside the port that points outside it is refused, and a file that is really there is accepted', () => {
    const outside = scratch();
    writeFileSync(join(outside, 'elsewhere.vb'), 'a\nb\nc\n');
    const dir = scratch();
    cpSync(join(ROOT, 'test', 'fixtures', 'lending'), dir, { recursive: true });
    symlinkSync(join(outside, 'elsewhere.vb'), join(dir, 'speclift', 'link.vb'));
    symlinkSync(outside, join(dir, 'legacy', 'lending', 'out'));
    for (const method of ['read speclift/link.vb:1', 'read out/elsewhere.vb:1']) {
      const r = run(dir, 'checks', 'calibrate', 'fine_amount:a-fine-never-exceeds-the-replacement-cost', '--accept', '--method', method, '--note', 'x');
      assert.equal(r.code, 1, method);
      assert.match(r.err, /which is not a file in the port/, method);
    }
    const ok = run(dir, 'checks', 'calibrate', 'fine_amount:a-fine-never-exceeds-the-replacement-cost', '--accept', '--method', 'read Loans.vb:40-52', '--note', 'the level returned');
    assert.equal(ok.code, 0, ok.err);
  });
});
