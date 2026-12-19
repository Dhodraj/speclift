import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

/**
 * The agent commands are copied into a port at `speclift init`, and nothing refreshed them. After
 * the package changed, an agent went on following the old instructions against new rules, and
 * nothing said so (R-95).
 */
const ROOT = join(import.meta.dirname, '..', '..');
const MAIN = join(ROOT, 'src', 'cli', 'main.ts');

const dirs: string[] = [];
const port = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'port-cli-'));
  dirs.push(dir);
  cpSync(join(ROOT, 'test', 'fixtures', 'lending'), dir, { recursive: true });
  return dir;
};
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const run = (cwd: string, ...args: readonly string[]): { readonly code: number; readonly out: string; readonly err: string } => {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', MAIN, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status ?? -1, out: r.stdout, err: r.stderr };
};

describe('installed agent commands that are not the ones this version ships', () => {
  test('a port with no commands installed is not warned about', () => {
    assert.equal(run(port(), 'status').err, '');
  });

  test('freshly installed, nothing is said', () => {
    const dir = port();
    assert.equal(run(dir, 'agents', 'install').code, 0);
    assert.equal(run(dir, 'status').err, '');
  });

  test('a command that differs and one that is not installed are each named, on every command, until they are installed again', () => {
    const dir = port();
    assert.equal(run(dir, 'agents', 'install').code, 0);
    appendFileSync(join(dir, '.claude', 'commands', 'speclift', 'declare.md'), '\nan older instruction\n');
    rmSync(join(dir, '.claude', 'commands', 'speclift', 'rebuild.md'));
    for (const args of [['status'], ['validate', '--stage', 'declare'], ['checks', 'list']]) {
      const r = run(dir, ...args);
      assert.match(
        r.err,
        /^speclift: the commands installed for Claude Code in \.claude\/commands\/speclift are not the ones this version of speclift ships\. Differs: declare\. Not installed: rebuild\. An agent would follow the old instructions\. Run 'speclift agents install --agent claude'$/m,
        args.join(' '),
      );
    }
    // It is a warning: the command still runs.
    assert.match(run(dir, 'status').out, /^port: lending/m);
    assert.equal(run(dir, 'agents', 'install').code, 0);
    assert.equal(run(dir, 'status').err, '');
  });
});
