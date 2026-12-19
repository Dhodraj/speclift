import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

/**
 * `speclift contract path` as it is typed, against a copy of the fixture on disk. The use cases
 * were tested and the argument parsing was not: `--not-covered` with no value recorded the
 * reason "true" over the one that was there (R-96).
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

const contract = (dir: string): string => readFileSync(join(dir, 'speclift', 'contracts', 'loan_history.md'), 'utf8');

describe('speclift contract path, as typed', () => {
  test('a flag that takes text and is given none is refused, and nothing is written', () => {
    const dir = port();
    const before = contract(dir);
    assert.match(before, /^\| P-3 \|.*\| DEP-1 cannot be read/m, 'the fixture gives P-3 a reason');
    const r = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--not-covered');
    assert.equal(r.code, 1);
    assert.match(r.err, /speclift: --not-covered needs a value/);
    assert.equal(contract(dir), before);
    const w = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--withdraw');
    assert.equal(w.code, 1);
    assert.match(w.err, /speclift: --withdraw needs a value/);
    assert.equal(contract(dir), before);
    // Followed by another flag, the flag would take that flag as its text.
    for (const flag of ['--not-covered', '--withdraw']) {
      const f = run(dir, 'contract', 'path', 'loan_history', 'P-3', flag, '--json');
      assert.equal(f.code, 1, flag);
      assert.match(f.err, new RegExp(`speclift: ${flag} needs a value, and was given '--json'`));
      assert.equal(contract(dir), before);
    }
  });

  test('a flag that takes a reason is given one: a placeholder is refused, on any command', () => {
    const dir = port();
    const before = contract(dir);
    for (const args of [
      ['contract', 'path', 'loan_history', 'P-3', '--withdraw', 'tbd'],
      ['contract', 'path', 'loan_history', 'P-3', '--not-covered', 'n/a'],
      ['checks', 'calibrate', 'fine_amount:a-fine-never-exceeds-the-replacement-cost', '--reject', 'TBD'],
      ['amend', 'change', '--who', 'the engineer', '--what', 'the scope', '--why', '?', '--invalidates', 'nothing'],
      ['questions', 'accept', 'Q-1', '--why', 'tbd', '--who', 'Alex'],
    ]) {
      const r = run(dir, ...args);
      assert.equal(r.code, 1, args.join(' '));
      assert.match(r.err, /speclift: --[\w-]+ takes a reason, and '.+' is not one/, args.join(' '));
    }
    assert.equal(contract(dir), before);
  });

  test('the WHY of a case takes `unknown`, as the observe command says to write', () => {
    const dir = port();
    const r = run(
      dir, 'contract', 'case', 'card_check', '--requirement', 'The check is a weighted sum modulo 11', '--title', 'a case with no known reason',
      '--provenance', 'read', '--evidence', 'Loans.vb:124-126', '--when', 'Card_Check is called with two characters', '--then', 'the result has two characters',
      '--why', 'unknown', '--paths', 'P-3',
    );
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /recorded card_check:a-case-with-no-known-reason/);
  });

  test('a value that begins with two dashes and says more than a flag is text', () => {
    const dir = port();
    const r = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--not-covered', '--x is what reaches it, and nothing sends it', '--who', 'the engineer');
    assert.equal(r.code, 0, r.err);
  });

  test('replacing who decided says whose decision it replaced', () => {
    const dir = port();
    const first = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--not-covered', 'the helper library is closed source', '--who', 'Alex Example');
    assert.equal(first.code, 0, first.err);
    assert.match(first.out, /It replaces the decision of the engineer\./);
    const second = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--not-covered', 'the helper library is closed source', '--who', 'Sam Sample');
    assert.match(second.out, /P-3 is marked not covered: the helper library is closed source\. Decided by Sam Sample\./);
    assert.match(second.out, /It replaces the decision of Alex Example\./);
    assert.doesNotMatch(second.out, /The reason it replaces/);
  });

  test('replacing a reason says which reason it replaced', () => {
    const dir = port();
    const r = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--not-covered', 'the helper library is closed source', '--who', 'the engineer');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /P-3 is marked not covered: the helper library is closed source/);
    assert.match(r.out, /The reason it replaces: DEP-1 cannot be read/);
  });

  test('a path is withdrawn with its reason, and the listing shows it', () => {
    const dir = port();
    const r = run(dir, 'contract', 'path', 'loan_history', 'P-3', '--withdraw', 'the same path as P-2, listed twice');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /P-3 is withdrawn from the list: the same path as P-2, listed twice/);
    assert.match(run(dir, 'contract', 'paths', 'loan_history').out, /WITHDRAWN: the same path as P-2, listed twice/);
  });

  test('a platform behaviour a person states is listed, and goes not covered with their name (R-24)', () => {
    const dir = port();
    const where = 'platform: the web service host';
    const what = 'a GET on the service address answers the page the host generates';
    const refused = run(dir, 'contract', 'path', 'loan_history', '--where', where, '--what', what, '--evidence', 'stated by the agent: it saw it');
    assert.equal(refused.code, 1);
    assert.match(refused.err, /an agent or a delegation does not state it/);
    const listed = run(dir, 'contract', 'path', 'loan_history', '--where', where, '--what', what, '--evidence', 'stated by the engineer: they saw it on staging');
    assert.equal(listed.code, 0, listed.err);
    assert.match(listed.out, /Nothing in the port is evidence for a case of P-\d+, a platform behaviour only a person's statement shows/);
    assert.doesNotMatch(listed.out, /a case read from its lines/);
    assert.match(contract(dir), /\| platform: the web service host \| a GET on the service address answers the page the host generates \| stated by the engineer: they saw it on staging \|/);
    const id = /P-\d+/.exec(listed.out)?.[0] ?? '';
    const marked = run(dir, 'contract', 'path', 'loan_history', id, '--not-covered', 'nothing was captured and nothing documents it', '--who', 'the engineer');
    assert.equal(marked.code, 0, marked.err);
    assert.equal(run(dir, 'validate', '--stage', 'declare').code, 0);
  });

  test('a source declared as one file is cited by its file name (R-25)', () => {
    const dir = port();
    const project = join(dir, 'speclift', 'project.md');
    writeFileSync(project, readFileSync(project, 'utf8').replace(/^- path: legacy\/lending$/m, '- path: legacy/lending/Loans.vb'));
    const listed = run(dir, 'contract', 'path', 'loan_history', '--where', 'Loans.vb:13', '--what', 'the entry point, cited in the one file');
    assert.equal(listed.code, 0, listed.err);
    assert.match(listed.out, /listed P-\d+ in contracts\/loan_history\.md: Loans\.vb:13/);
  });

  test('a source file whose name holds a space can be listed and cited', () => {
    const dir = port();
    writeFileSync(join(dir, 'legacy', 'lending', 'Old Loans.vb'), 'a\nb\nc\n');
    const r = run(dir, 'contract', 'path', 'loan_history', '--where', 'Old Loans.vb:1-3', '--what', 'the exit', '--not-covered', 'nothing calls it', '--who', 'the engineer');
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /listed P-\d+ in contracts\/loan_history\.md: Old Loans\.vb:1-3, the exit/);
    assert.equal(run(dir, 'validate', '--stage', 'declare').code, 0);
  });
});
