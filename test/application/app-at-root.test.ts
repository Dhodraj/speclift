import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { validate } from '../../src/domain/index.ts';
import { empty, fromFixture, type Harness } from '../support/harness.ts';

/**
 * The app sits at the repository's root by default, and one rule says what lies inside the target
 * and is not it (ADR-0006, R-93). These run on the in-memory store, where a path is where it
 * is spelled; the cases that turn on links and spellings run on a real disk, in test/cli.
 */
const ROOT = join(import.meta.dirname, '..', '..');

/**
 * The fixture with its target at the port's root and the things a real repository holds there.
 * Its source is `legacy/lending`, so `legacy/` also holds app files beside it. The running tool
 * is pinned in `.framework/`, as a port that keeps the package in its repository does.
 */
const atRoot = (ignore = 'docs, bin'): Harness => {
  const fixture = fromFixture();
  const h: Harness = { ...fixture, layout: { ...fixture.layout, tool: '/port/.framework' } };
  const text = h.files.read(h.layout.project);
  assert.ok(text.ok);
  h.files.write(h.layout.project, text.value.replace('- path: ./target', `- path: .\n- ignore: ${ignore}`));
  assert.ok(app.amend(h, { kind: 'change', who: 'the engineer', what: 'the app sits at the root', why: 'the normal layout', invalidates: ['nothing'] }).ok);
  h.files.write('/port/src/loan.ts', 'export const level = (): number => 1;\n');
  h.files.write('/port/legacy/tools/helper.ts', 'export const help = (): number => 1;\n');
  h.files.write('/port/.gitignore', 'node_modules\n');
  h.files.write('/port/.github/workflows/ci.yml', 'on: push\n');
  h.files.write('/port/docs/notes.md', 'A gap is marked TODO(GAP renewal) in code, and tagged confidence: C-9.\n');
  h.files.write('/port/bin/port', '#!/bin/sh\n');
  h.files.write('/port/.framework/main.js', 'the pinned tool\n');
  h.files.write('/port/.claude/commands/speclift/move.md', 'the agent command\n');
  h.files.write('/port/node_modules/left-pad-ish/index.js', 'a package\n');
  return h;
};

const snapshotFiles = (h: Harness, name: string): readonly string[] =>
  [...h.files.files.keys()].filter((p) => p.startsWith(`/port/speclift/snapshots/${name}/`)).map((p) => p.slice(`/port/speclift/snapshots/${name}/`.length));

const NOT_THE_APP = ['speclift/', 'legacy/lending/', 'docs/', 'bin/', '.framework/', '.claude/', 'node_modules/'];

describe('what lies inside a target at the root and is not it', () => {
  test('the scan reads the app, including what sits beside the source, and nothing that is not the app', () => {
    const h = atRoot();
    const read = app.readView(h).target.files.map((f) => f.path);
    assert.ok(read.includes('src/loan.ts'));
    assert.ok(read.includes('legacy/tools/helper.ts'), 'the source is left out by its own path, not by its top folder');
    for (const outside of NOT_THE_APP) assert.ok(!read.some((p) => p.startsWith(outside)), outside);
    assert.ok(!validate(app.readView(h), 'port').some((d) => /docs\/notes\.md/.test(d.where)));
    const names = app.readView(h).targetLeftOut;
    for (const n of ['speclift', 'legacy/lending', '.framework', '.claude', 'node_modules', 'docs', 'bin']) assert.ok(names.includes(n), n);
    assert.ok(!names.includes('legacy') && !names.includes('.github') && !names.includes('.gitignore'));
  });

  test('a snapshot copies the app, its own dot files included, and nothing that is not the app', () => {
    const h = atRoot();
    const taken = app.snapshotTarget(h, 'start');
    assert.ok(taken.ok, taken.ok ? '' : JSON.stringify(taken.error));
    const copied = snapshotFiles(h, 'start');
    for (const app_ of ['src/loan.ts', 'legacy/tools/helper.ts', '.gitignore', '.github/workflows/ci.yml']) assert.ok(copied.includes(app_), app_);
    for (const outside of NOT_THE_APP) assert.ok(!copied.some((p) => p.startsWith(outside)), outside);
    const manifest = h.files.read('/port/speclift/snapshots/start.md');
    assert.ok(manifest.ok);
    assert.match(manifest.value, /## Copied\n\n(- `[^`]+`\n)*- `src`\n/);
    assert.deepEqual(app.listSnapshots(h).ok && (app.listSnapshots(h) as { value: readonly string[] }).value, ['start']);
  });

  test('a restore puts the app back, enters a folder that holds the source, and leaves the rest alone', () => {
    const h = atRoot();
    assert.ok(app.snapshotTarget(h, 'start').ok);
    h.files.write('/port/src/loan.ts', 'export const level = (): number => 2;\n');
    h.files.write('/port/legacy/tools/helper.ts', 'a later helper\n');
    h.files.write('/port/legacy/lending/Added.vb', 'a source file\n');
    h.files.write('/port/docs/notes.md', 'changed after the snapshot\n');
    h.files.write('/port/.framework/main.js', 'a newer pinned tool\n');
    const restored = app.restoreTarget(h, 'start');
    assert.ok(restored.ok, restored.ok ? '' : JSON.stringify(restored.error));
    assert.equal(h.files.files.get('/port/src/loan.ts'), 'export const level = (): number => 1;\n');
    assert.equal(h.files.files.get('/port/legacy/tools/helper.ts'), 'export const help = (): number => 1;\n', 'beside the source is the app, and put back');
    assert.equal(h.files.files.get('/port/legacy/lending/Added.vb'), 'a source file\n');
    assert.equal(h.files.files.get('/port/docs/notes.md'), 'changed after the snapshot\n');
    assert.equal(h.files.files.get('/port/.framework/main.js'), 'a newer pinned tool\n');
    assert.ok(restored.value.restored.includes('src'));
  });

  test('a snapshot taken before the manifest gives back only what is the target now', () => {
    const h = atRoot();
    h.files.write('/port/speclift/snapshots/old/src/loan.ts', 'the old app\n');
    h.files.write('/port/speclift/snapshots/old/.claude/settings.json', 'old agent settings\n');
    h.files.write('/port/speclift/snapshots/old/node_modules/left-pad-ish/index.js', 'an old package\n');
    h.files.files.delete('/port/node_modules/left-pad-ish/index.js');
    const restored = app.restoreTarget(h, 'old');
    assert.ok(restored.ok, restored.ok ? '' : JSON.stringify(restored.error));
    assert.equal(h.files.files.get('/port/src/loan.ts'), 'the old app\n');
    assert.equal(h.files.files.get('/port/node_modules/left-pad-ish/index.js'), undefined, 'packages are not the target, absent or not');
    assert.equal(h.files.files.get('/port/.claude/settings.json'), undefined);
    assert.deepEqual([...restored.value.leftAlone].sort(), ['.claude', 'node_modules']);
  });

  test('a restore that would put nothing back is refused before anything moves', () => {
    const h = atRoot();
    h.files.write('/port/speclift/snapshots/empty/node_modules/x.js', 'only a package\n');
    const before = h.files.files.get('/port/src/loan.ts');
    const r = app.restoreTarget(h, 'empty');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /holds nothing that is the target now, so restoring it would put nothing back/);
    assert.equal(h.files.files.get('/port/src/loan.ts'), before);
  });

  test('a file named like the report is the app\'s anywhere but the root', () => {
    const h = atRoot();
    h.files.write('/port/src/CONFIDENCE.md', 'TODO(GAP nested-report)\n');
    h.files.write('/port/CONFIDENCE.md', 'the report\n');
    const read = app.readView(h).target.files.map((f) => f.path);
    assert.ok(read.includes('src/CONFIDENCE.md'));
    assert.ok(!read.includes('CONFIDENCE.md'));
  });

  test('a finding in the app is placed where the file is, with no target/ prefix', () => {
    const h = atRoot();
    h.files.write('/port/src/renewal.ts', '// TODO(GAP renewal) the rule is the branch\'s\nexport const r = 0;\n');
    const found = validate(app.readView(h), 'port').filter((d) => /renewal\.ts/.test(d.where)).map((d) => d.where);
    assert.deepEqual(found, ['src/renewal.ts:1']);
  });

  test('the mandate\'s commands search its layers, never the whole repository', () => {
    const h = atRoot();
    const rules = app.readView(h).project.invariants.filter((i) => i.id === 'TM-TYPES' || i.id === 'TM-DEPS');
    assert.equal(rules.length, 2);
    for (const rule of rules) {
      assert.match(rule.howChecked, / domain application adapters /, rule.id);
      assert.doesNotMatch(rule.howChecked, /speclift|exclude-dir/, rule.id);
    }
  });
});

describe('the ignore list', () => {
  const ignoreFindings = (h: Harness) =>
    validate(app.readView(h), 'declare').filter((d) => d.where === 'project.md#Target.ignore');

  test('an entry is a plain name at the top of the target', () => {
    for (const bad of ['docs/sub', '..', '*', "it's", 'a b']) {
      assert.ok(ignoreFindings(atRoot(bad)).some((d) => d.severity === 'error'), bad);
    }
    assert.deepEqual(ignoreFindings(atRoot('docs, bin/')), []);
  });

  test('a folder the target mandate says holds the app\'s code cannot be ignored', () => {
    const errors = ignoreFindings(atRoot('docs, domain')).filter((d) => d.severity === 'error');
    assert.equal(errors.length, 1);
    assert.match(errors[0]!.message, /^'domain' holds the domain layer, at domain, which the target mandate names\. Ignoring it would leave that code unread by every check$/);
  });

  test('on a store that tells case apart, a mandate folder written in another case names nothing', () => {
    // The in-memory store tells case apart. `Domain` is not `domain` there, so nothing is left out,
    // and the name is warned about rather than refused (ADR-0006, R-93). A disk that ignores case is in test/cli.
    const found = ignoreFindings(atRoot('docs, Domain'));
    assert.ok(!found.some((d) => d.severity === 'error'), found.map((d) => d.message).join('\n'));
    assert.ok(found.some((d) => d.severity === 'warning' && /'Domain' is not at the top of the target/.test(d.message)));
    assert.ok(!app.readView(atRoot('docs, Domain')).targetLeftOut.includes('domain'));
  });

  test('on a store that tells case apart, a name in another case matches nothing, and the warning says so', () => {
    // The in-memory store tells case apart, as a case-sensitive disk does.
    const h = atRoot('Docs');
    assert.ok(app.readView(h).targetLeftOut.includes('Docs'));
    assert.ok(!app.readView(h).targetLeftOut.includes('docs'));
    assert.deepEqual(app.readView(h).targetIgnoreMissing, ['Docs']);
  });

  test('a name that is not there is warned about', () => {
    const found = ignoreFindings(atRoot('docs, dist'));
    assert.deepEqual(found.map((d) => `${d.severity} ${d.message}`), ["warning 'dist' is not at the top of the target. A name that is not there leaves nothing out"]);
  });

  test('a subtree target holds nothing else, and leaves out only what is inside it', () => {
    const h = fromFixture();
    assert.deepEqual([...app.readView(h).targetLeftOut].sort(), ['.agents', '.claude', '.cursor', '.git', 'node_modules']);
    assert.ok(!app.readView(h).targetLeftOut.includes('speclift'));
  });
});

describe('a fresh port puts the app at the root', () => {
  test('init writes the root as the target, with an empty ignore list, and the template says what is left out', () => {
    const h = empty();
    assert.ok(app.initialisePort(h, { name: 'x', source: './legacy', target: '.', force: false }).ok);
    const text = h.files.read(h.layout.project);
    assert.ok(text.ok);
    assert.match(text.value, /^- path: \.$/m);
    assert.match(text.value, /^- ignore: none$/m);
    assert.deepEqual(app.readView(h).project.targetIgnore, []);
    const template = readFileSync(join(ROOT, 'templates', 'project.md'), 'utf8');
    assert.match(template, /`\.`, the default, is this repository's root/);
  });
});

describe('code the scan skips inside a mandate layer is said (R-64, ADR-0006)', () => {
  test('a dot-named folder or code file in a layer is warned about, and a dot file that is not code is not', () => {
    const h = atRoot();
    h.files.write('/port/domain/loan.ts', 'export const level = (): number => 1;\n');
    h.files.write('/port/domain/.internal/hidden.ts', 'export interface Hidden { readonly a: number }\n');
    h.files.write('/port/domain/orders/.old.ts', 'export interface Old { readonly a: number }\n');
    h.files.write('/port/domain/.gitkeep', '');
    h.files.write('/port/domain/.config/settings.json', '{}\n');
    h.files.write('/port/domain/node_modules/pkg/index.ts', 'export interface Pkg { readonly a: number }\n');
    const said = validate(app.readView(h), 'port').filter((d) => /holds code the scan does not read/.test(d.message));
    assert.deepEqual(said.map((d) => d.where).sort(), ['domain/.internal', 'domain/orders/.old.ts']);
    assert.ok(said.every((d) => d.severity === 'warning'));
  });
});

describe('hidden code is taken from the scan (R-64)', () => {
  test('a dot-named entry the target\'s bounds leave out is not named, such as a tool pinned inside a layer', () => {
    const base = atRoot();
    const h: Harness = { ...base, layout: { ...base.layout, tool: '/port/domain/.tool' } };
    h.files.write('/port/domain/loan.ts', 'export const level = (): number => 1;\n');
    h.files.write('/port/domain/.tool/main.ts', 'export interface Tool { readonly a: number }\n');
    h.files.write('/port/domain/.internal/hidden.ts', 'export interface Hidden { readonly a: number }\n');
    const said = validate(app.readView(h), 'port').filter((d) => /holds code the scan does not read/.test(d.message));
    assert.deepEqual(said.map((d) => d.where), ['domain/.internal']);
  });

  test('an entry inside two paths the mandate names, the ports inside a layer, is said once', () => {
    const h = atRoot();
    const text = h.files.read(h.layout.architecture);
    assert.ok(text.ok);
    h.files.write(h.layout.architecture, text.value.replace('- ports: `application/ports.ts`', '- ports: `application/ports/`'));
    h.files.write('/port/application/ports/loan.ts', 'export type Loan = { readonly level: number };\n');
    h.files.write('/port/application/ports/.gen/port.ts', 'export interface Gen { readonly a: number }\n');
    const said = validate(app.readView(h), 'port').filter((d) => /holds code the scan does not read/.test(d.message));
    assert.deepEqual(said.map((d) => d.where), ['application/ports/.gen']);
  });
});

describe('a copy of the package pinned inside the target is left out by its name (ADR-0008)', () => {
  test('a copy named speclift is not read as the app', () => {
    const h = atRoot();
    h.files.write('/port/tools/package.json', '{ "name": "speclift", "bin": { "port": "dist/cli/main.js" } }\n');
    h.files.write('/port/tools/src/gap.ts', '// TODO(GAP pinned-copy)\n');
    const view = app.readView(h);
    assert.ok(view.targetLeftOut.includes('tools'), view.targetLeftOut.join(', '));
    assert.ok(!view.target.files.some((f) => f.path.startsWith('tools/')));
  });

  test('a folder whose manifest names another package is the app\'s', () => {
    const h = atRoot();
    h.files.write('/port/tools/package.json', '{ "name": "shop-tools" }\n');
    h.files.write('/port/tools/src/a.ts', 'export const a = 1;\n');
    assert.ok(app.readView(h).target.files.some((f) => f.path === 'tools/src/a.ts'));
  });
});
