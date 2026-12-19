import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';

/**
 * A port made by `speclift init` puts the app at the repository's root (ADR-0006, R-93). These run
 * on a real disk, where links and the spelling of a path decide where a file lands. A review found
 * a restore that moved the tool and the source aside, one that put nothing back and said it had,
 * a snapshot that copied the record into itself through a linked spelling of the root, and a
 * relative link that failed a restore halfway.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A scratch repository, by the spelling `tmpdir()` gives, which on macOS is a link to another. */
const scratch = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'port-root-'));
  dirs.push(dir);
  return dir;
};

/** Whether the scratch disk treats `a` and `A` as one name, as macOS and Windows do by default. */
const caseInsensitiveDisk = ((): boolean => {
  const dir = mkdtempSync(join(tmpdir(), 'port-case-'));
  writeFileSync(join(dir, 'a'), '');
  const same = existsSync(join(dir, 'A'));
  rmSync(dir, { recursive: true, force: true });
  return same;
})();

/** Pin the framework inside the repository, as a port does, and run that copy. */
const pin = (dir: string): string => {
  for (const part of ['src', 'templates', 'commands', 'package.json']) cpSync(join(ROOT, part), join(dir, '.framework', part), { recursive: true });
  return join(dir, '.framework', 'src', 'cli', 'main.ts');
};

const run = (cwd: string, main: string, ...args: readonly string[]): { readonly code: number; readonly out: string; readonly err: string } => {
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', main, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status ?? -1, out: r.stdout, err: r.stderr };
};

const put = (dir: string, path: string, text: string): void => {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), text);
};

const read = (dir: string, path: string): string => readFileSync(join(dir, path), 'utf8');

const ok = (r: { readonly code: number; readonly err: string }): void => assert.equal(r.code, 0, r.err);

describe('the app at the root, on a real disk', () => {
  test('a restore puts back the app alone: the pinned tool, the agent commands, the docs and the source stay', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    assert.match(read(dir, 'speclift/project.md'), /^- path: \.$/m);
    writeFileSync(join(dir, 'speclift/project.md'), read(dir, 'speclift/project.md').replace('- ignore: none', '- ignore: docs'));
    put(dir, 'src/loan.ts', 'export const level = (): number => 1;\n');
    put(dir, '.gitignore', 'node_modules\n');
    put(dir, 'docs/notes.md', 'notes\n');
    ok(run(dir, main, 'target', 'snapshot', 'start'));

    put(dir, 'src/loan.ts', 'export const level = (): number => 2;\n');
    put(dir, '.gitignore', 'changed\n');
    put(dir, 'docs/notes.md', 'changed after the snapshot\n');
    put(dir, '.framework/marker', 'the tool, after the snapshot\n');
    put(dir, 'legacy/Added.vb', 'a source file added later\n');
    const restore = run(dir, main, 'target', 'restore', 'start');
    ok(restore);
    assert.match(restore.out, /^restored the target from speclift\/snapshots\/start: .*src/m);

    assert.equal(read(dir, 'src/loan.ts'), 'export const level = (): number => 1;\n', 'the app is put back');
    assert.equal(read(dir, '.gitignore'), 'node_modules\n', "the app's own dot file is put back");
    assert.equal(read(dir, 'docs/notes.md'), 'changed after the snapshot\n', 'an ignored name stays');
    assert.equal(read(dir, '.framework/marker'), 'the tool, after the snapshot\n', 'the running tool stays');
    assert.equal(read(dir, 'legacy/Added.vb'), 'a source file added later\n', 'the source stays');
    assert.ok(existsSync(join(dir, '.claude', 'commands', 'speclift', 'move.md')), 'the agent commands stay');
  });

  test('a source inside an app folder is left where it is, and the rest of the folder is put back', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'src/legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './src/legacy'));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    put(dir, 'src/a.ts', 'export const a = 2; // a broken attempt\n');
    put(dir, 'src/legacy/Loans.vb', 'the source, edited since\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.equal(read(dir, 'src/a.ts'), 'export const a = 1;\n');
    assert.equal(read(dir, 'src/legacy/Loans.vb'), 'the source, edited since\n');
  });

  test('a root and a source written through a linked spelling are where they land', () => {
    const dir = scratch();
    const spelled = dir;
    const real = realpathSync(dir);
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    // The working directory is the real path; the declaration uses the other spelling, where they differ.
    ok(run(real, main, 'init', '--name', 'shop', '--source', join(spelled, 'legacy'), '--target', spelled));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    const snap = run(real, main, 'target', 'snapshot', 's1');
    ok(snap);
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1/speclift')), 'the record is not copied into itself');
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1/legacy')), 'the source is not copied');
    put(dir, 'legacy/Loans.vb', 'the source, changed since\n');
    put(dir, 'src/a.ts', 'export const a = 2;\n');
    ok(run(real, main, 'target', 'restore', 's1'));
    assert.equal(read(dir, 'src/a.ts'), 'export const a = 1;\n');
    assert.equal(read(dir, 'legacy/Loans.vb'), 'the source, changed since\n', 'the source is not reverted');
  });

  test('a relative link is kept as one, and a link to nothing does not fail the snapshot', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'CLAUDE.md', 'instructions\n');
    symlinkSync('CLAUDE.md', join(dir, 'AGENTS.md'));
    symlinkSync('nowhere', join(dir, 'dangling'));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    assert.equal(readlinkSync(join(dir, 'speclift/snapshots/s1/AGENTS.md')), 'CLAUDE.md');
    put(dir, 'src/a.ts', 'export const a = 2;\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.equal(read(dir, 'src/a.ts'), 'export const a = 1;\n');
    assert.equal(readlinkSync(join(dir, 'AGENTS.md')), 'CLAUDE.md');
    assert.equal(read(dir, 'AGENTS.md'), 'instructions\n');
  });

  test('a snapshot taken before the manifest gives back nothing that is not the target, absent or not', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/a.ts', 'export const a = 2;\n');
    put(dir, 'speclift/snapshots/old/src/a.ts', 'export const a = 1;\n');
    put(dir, 'speclift/snapshots/old/node_modules/left-pad-ish/index.js', 'an old package\n');
    put(dir, 'speclift/snapshots/old/.claude/settings.json', 'old settings\n');
    const restore = run(dir, main, 'target', 'restore', 'old');
    ok(restore);
    assert.match(restore.out, /left alone, because it is not the target: .*node_modules/);
    assert.equal(read(dir, 'src/a.ts'), 'export const a = 1;\n');
    assert.ok(!existsSync(join(dir, 'node_modules')));
    assert.ok(!existsSync(join(dir, '.claude/settings.json')));
  });

  test('a target that is itself a link is snapshotted as the directory it lands in, and restored', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    put(dir, 'elsewhere/app/a.ts', 'export const a = 1;\n');
    symlinkSync(join(dir, 'elsewhere', 'app'), join(dir, 'target'));
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy', '--target', './target'));
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    assert.ok(lstatSync(join(dir, 'speclift/snapshots/s1')).isDirectory(), 'a directory, not a link');
    assert.equal(read(dir, 'speclift/snapshots/s1/a.ts'), 'export const a = 1;\n');
    put(dir, 'elsewhere/app/a.ts', 'export const a = 2;\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.equal(read(dir, 'elsewhere/app/a.ts'), 'export const a = 1;\n');
  });

  test('a link at the root that lands in the source or the record is not read as the app', () => {
    const dir = scratch();
    const outside = scratch();
    const main = pin(dir);
    put(outside, 'Loans.vb', "' TODO(GAP in-outside-source)\n");
    symlinkSync(outside, join(dir, 'legacy'));
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    symlinkSync(join(dir, 'speclift'), join(dir, 'rec'));
    put(dir, 'speclift/planted.md', 'UNDECIDED: a planted marker in the record\n');
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.doesNotMatch(checked.out + checked.err, /in-outside-source|planted marker/);
  });

  test('a copy of this package pinned at the root is left alone, whichever copy runs', () => {
    const dir = scratch();
    pin(dir);
    const repo = join(ROOT, 'src', 'cli', 'main.ts');
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, repo, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, '.framework/VERSION', 'pinned v1\n');
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    ok(run(dir, repo, 'target', 'snapshot', 's1'));
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1/.framework')));
    put(dir, '.framework/VERSION', 'pinned v2\n');
    ok(run(dir, repo, 'target', 'restore', 's1'));
    assert.equal(read(dir, '.framework/VERSION'), 'pinned v2\n');
  });

  test('an ignore name is matched to the folder it names when only the case differs', { skip: !caseInsensitiveDisk && 'the disk is case-sensitive, so the names are two folders' }, () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    writeFileSync(join(dir, 'speclift/project.md'), read(dir, 'speclift/project.md').replace('- ignore: none', '- ignore: docs'));
    put(dir, 'Docs/guide.md', 'TODO(GAP in-docs)\n');
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.doesNotMatch(checked.out + checked.err, /in-docs/);
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1/Docs')));
  });

  test('a restore that stops while copying back says where the old target is', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    put(dir, 'src/z.ts', 'export const z = 1;\n');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    chmodSync(join(dir, 'speclift/snapshots/s1/src/z.ts'), 0o000);
    try {
      const r = run(dir, main, 'target', 'restore', 's1');
      assert.equal(r.code, 1);
      assert.match(r.err, /the restore stopped while copying 'src' back: .*The target now holds part of snapshot 's1', and what it held before is kept in .*replaced-/);
    } finally {
      chmodSync(join(dir, 'speclift/snapshots/s1/src/z.ts'), 0o644);
    }
  });

  test('a named pipe at the root does not stop the scan or the snapshot', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    const made = spawnSync('mkfifo', [join(dir, 'pipe')]);
    assert.equal(made.status, 0);
    const checked = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', main, 'validate', '--stage', 'port'], { cwd: dir, encoding: 'utf8', timeout: 20_000 });
    assert.notEqual(checked.error?.message ?? '', 'spawnSync ' + process.execPath + ' ETIMEDOUT');
    assert.ok(checked.status !== null, 'validate finished');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
  });

  test('a restore keeps every link a link: to a folder in the app, to one outside, and to the root itself', () => {
    const dir = scratch();
    const outside = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/lib/l.ts', 'export const l = 1;\n');
    put(outside, 'o.ts', "// TODO(GAP outside-the-repository)\n");
    symlinkSync('src/lib', join(dir, 'current'));
    symlinkSync(outside, join(dir, 'external'));
    symlinkSync('.', join(dir, 'self'));
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.doesNotMatch(checked.out + checked.err, /outside-the-repository|RangeError/, 'a link out of the target, or round to it, is not read');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    ok(run(dir, main, 'target', 'restore', 's1'));
    for (const [link, to] of [['current', 'src/lib'], ['external', outside], ['self', '.']] as const) {
      assert.ok(lstatSync(join(dir, link)).isSymbolicLink(), `${link} is still a link`);
      assert.equal(readlinkSync(join(dir, link)), to);
    }
  });

  test('a source that holds the target leaves the app in the target', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'target/src/a.ts', "// TODO(GAP in-the-app)\nexport const a = 1;\n");
    ok(run(dir, main, 'init', '--name', 'shop', '--source', '.', '--target', './target'));
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.match(checked.out + checked.err, /in-the-app/, 'the app is read');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    put(dir, 'target/src/a.ts', 'export const a = 2;\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.match(read(dir, 'target/src/a.ts'), /export const a = 1;/);
  });

  test('a port inside the copy of the package that runs it is not left out of itself', () => {
    const pkg = scratch();
    for (const part of ['src', 'templates', 'commands', 'package.json']) cpSync(join(ROOT, part), join(pkg, part), { recursive: true });
    const main = join(pkg, 'src', 'cli', 'main.ts');
    const dir = join(pkg, 'work');
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/a.ts', "// TODO(GAP in-the-app)\nexport const a = 1;\n");
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.match(checked.out + checked.err, /in-the-app/);
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    put(dir, 'src/a.ts', 'export const a = 2;\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.match(read(dir, 'src/a.ts'), /export const a = 1;/);
  });

  test('a link inside the app does not take a folder\'s files under another name', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/lib/l.ts', "// TODO(GAP in-the-lib)\nexport const l = 1;\n");
    // `alias` sorts before `src`, so a walk that follows links would read the lib as alias/l.ts.
    symlinkSync('src/lib', join(dir, 'alias'));
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.match(checked.out + checked.err, /src\/lib\/l\.ts:1/);
    assert.doesNotMatch(checked.out + checked.err, /alias\/l\.ts/);
  });

  test('a subtree target declared through a link to the root is restored without moving the link', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    symlinkSync('.', join(dir, 'app'));
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy', '--target', './app'));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    put(dir, 'src/a.ts', 'export const a = 2;\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.equal(read(dir, 'src/a.ts'), 'export const a = 1;\n');
    assert.ok(lstatSync(join(dir, 'app')).isSymbolicLink(), 'the link the target is declared through stays');
  });
});

/** Whether the scratch disk ignores case, as the default macOS disk does. */
const ignoresCase = (): boolean => {
  const dir = scratch();
  put(dir, 'probe', 'x');
  return existsSync(join(dir, 'PROBE'));
};

/**
 * The lending fixture with its app at the root: its mandate names `domain`, `application` and
 * `adapters`, so a broken rule in `domain` is something the scan must find (R-64).
 */
const lendingAtRoot = (ignore = 'none'): string => {
  const dir = scratch();
  cpSync(join(ROOT, 'test', 'fixtures', 'lending'), dir, { recursive: true });
  writeFileSync(join(dir, 'speclift/project.md'), read(dir, 'speclift/project.md').replace('- path: ./target', `- path: .\n- ignore: ${ignore}`));
  return dir;
};

/** A domain file that breaks the mandate: an interface, where it says type aliases. */
const BROKEN = 'export interface Bad { readonly a: number }\n';
const REPO_MAIN = join(ROOT, 'src', 'cli', 'main.ts');
const portChecks = (dir: string): string => {
  const r = run(dir, REPO_MAIN, 'validate', '--stage', 'port');
  return r.out + r.err;
};

describe('a mandate layer is read, or the scan says it read nothing', () => {
  test('a link left out by ignore does not take the layer it points at out of the scan', () => {
    const dir = lendingAtRoot('vendor');
    put(dir, 'domain/bad.ts', BROKEN);
    symlinkSync('domain', join(dir, 'vendor'));
    assert.match(portChecks(dir), /domain\/bad\.ts:1[\s\S]*breaks TM-TYPES/);
  });

  test('an agent directory that is a link does not take the layer it points at out of the scan', () => {
    const dir = lendingAtRoot();
    put(dir, 'domain/bad.ts', BROKEN);
    symlinkSync('domain', join(dir, '.claude'));
    assert.match(portChecks(dir), /domain\/bad\.ts:1[\s\S]*breaks TM-TYPES/);
  });

  test('a layer that is itself a link is refused as read nothing', () => {
    const dir = lendingAtRoot();
    put(dir, 'packages/core/domain/bad.ts', BROKEN);
    symlinkSync('packages/core/domain', join(dir, 'domain'));
    assert.match(portChecks(dir), /the target mandate names 'domain', which holds files, and the scan read none of them under that name\. It is a link, listed under ignore, under a folder whose name starts with '\.', or spelled otherwise than the folder on disk/);
  });

  test('a layer under a folder whose name starts with a dot is refused, and the message names that cause', () => {
    const dir = lendingAtRoot();
    writeFileSync(join(dir, 'speclift/architecture.md'), read(dir, 'speclift/architecture.md').replace('domain at `domain/`', 'domain at `.app/domain/`'));
    put(dir, '.app/domain/bad.ts', BROKEN);
    assert.match(portChecks(dir), /the target mandate names '\.app\/domain', which holds files, and the scan read none of them[\s\S]*under a folder whose name starts with '\.'/);
  });

  test('a layer that holds only what the scan skips is not yet built, and is not refused', () => {
    const dir = lendingAtRoot();
    put(dir, 'domain/.gitkeep', '');
    put(dir, 'domain/.DS_Store', '');
    put(dir, 'domain/orders/.gitkeep', '');
    put(dir, 'domain/node_modules/x.js', BROKEN);
    mkdirSync(join(dir, 'domain/empty'));
    const said = portChecks(dir);
    assert.doesNotMatch(said, /the target mandate names 'domain', which holds files, and the scan read none/);
    assert.doesNotMatch(said, /holds code the scan does not read/);
  });

  test('a layer that holds only links is still refused as read nothing', () => {
    const dir = lendingAtRoot();
    put(dir, 'packages/core/bad.ts', BROKEN);
    mkdirSync(join(dir, 'domain'));
    symlinkSync('../packages/core/bad.ts', join(dir, 'domain/bad.ts'));
    assert.match(portChecks(dir), /the target mandate names 'domain', which holds files, and the scan read none of them/);
  });

  test('a file that cannot be read is said, not skipped', () => {
    const dir = lendingAtRoot();
    put(dir, 'domain/locked.ts', BROKEN);
    chmodSync(join(dir, 'domain/locked.ts'), 0o000);
    try {
      assert.match(portChecks(dir), /domain\/locked\.ts\n\s+could not be read, so nothing in it was checked/);
    } finally {
      chmodSync(join(dir, 'domain/locked.ts'), 0o644);
    }
  });
});

describe('a port in a git repository', () => {
  test('takes no snapshot and restores none, and says to use git', () => {
    const dir = scratch();
    const main = pin(dir);
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy'));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    const snap = run(dir, main, 'target', 'snapshot', 's1');
    assert.equal(snap.code, 1);
    assert.match(snap.err, /the target is in a git repository, so it takes no snapshot/);
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1')));
    const back = run(dir, main, 'target', 'restore', 's1');
    assert.equal(back.code, 1);
    assert.match(back.err, /git restore/);
    assert.match(run(dir, main, 'target').out, /the target is in a git repository, and git keeps the target's history/);
  });

  test('whose target lies outside the repository still takes a snapshot, since git does not hold the target (R-94, ADR-0007)', () => {
    const dir = scratch();
    const outside = scratch();
    const main = pin(dir);
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    put(dir, 'legacy/Loans.vb', 'the source\n');
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './legacy', '--target', outside));
    put(outside, 'src/a.ts', 'export const a = 1;\n');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    assert.equal(read(dir, 'speclift/snapshots/s1/src/a.ts'), 'export const a = 1;\n');
  });
});

describe('on a disk that ignores case', { skip: !ignoresCase() && 'this disk tells case apart' }, () => {
  test('a source or a target spelled in another case is where it lands', () => {
    const dir = scratch();
    const main = pin(dir);
    put(dir, 'legacy/Loans.vb', "' TODO(GAP in-the-source)\n");
    ok(run(dir, main, 'init', '--name', 'shop', '--source', './Legacy', '--target', dir.toUpperCase().replace(/^\/PRIVATE/, '/private').replace(/^\/VAR/, '/var')));
    put(dir, 'src/a.ts', 'export const a = 1;\n');
    const checked = run(dir, main, 'validate', '--stage', 'port');
    assert.doesNotMatch(checked.out + checked.err, /in-the-source/, 'the source is not read as the app');
    ok(run(dir, main, 'target', 'snapshot', 's1'));
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1/legacy')), 'the source is not copied');
    assert.ok(!existsSync(join(dir, 'speclift/snapshots/s1/speclift')), 'the record is not copied');
    put(dir, 'legacy/Loans.vb', 'the source, changed since\n');
    put(dir, 'src/a.ts', 'export const a = 2;\n');
    ok(run(dir, main, 'target', 'restore', 's1'));
    assert.equal(read(dir, 'src/a.ts'), 'export const a = 1;\n');
    assert.equal(read(dir, 'legacy/Loans.vb'), 'the source, changed since\n');
  });

  test('a layer the mandate spells in another case than the folder is refused as read nothing, and cannot be ignored', () => {
    const dir = lendingAtRoot();
    writeFileSync(join(dir, 'speclift/architecture.md'), read(dir, 'speclift/architecture.md').replace('domain at `domain/`', 'domain at `Domain/`'));
    put(dir, 'domain/bad.ts', BROKEN);
    assert.match(portChecks(dir), /the target mandate names 'Domain', which holds files, and the scan read none of them under that name \(on disk it is 'domain'\)/);
    writeFileSync(join(dir, 'speclift/project.md'), read(dir, 'speclift/project.md').replace('- ignore: none', '- ignore: domain'));
    const declared = run(dir, REPO_MAIN, 'validate', '--stage', 'declare');
    assert.match(declared.out + declared.err, /'domain' holds the domain layer, at Domain/);
  });

  test('a mandate folder written in another case is refused', () => {
    const dir = scratch();
    cpSync(join(ROOT, 'test', 'fixtures', 'lending'), dir, { recursive: true });
    writeFileSync(join(dir, 'speclift/project.md'), read(dir, 'speclift/project.md').replace('- path: ./target', '- path: .\n- ignore: Domain'));
    mkdirSync(join(dir, 'domain'), { recursive: true });
    const checked = run(dir, join(ROOT, 'src', 'cli', 'main.ts'), 'validate', '--stage', 'declare');
    assert.match(checked.out + checked.err, /'domain' holds the domain layer/);
  });
});

