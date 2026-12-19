import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { smokeProblem } from '../../src/domain/index.ts';
import { fromFixture, smokePassed } from '../support/harness.ts';

/**
 * `speclift confidence` writes `CONFIDENCE.md` at the target's root (R-81). On a port the
 * target's own format check then failed on it, after the port had passed its gate: nothing had
 * told the builder the file would be there, or to leave it out of the target's own checks
 * (R-66).
 */
const ROOT = join(import.meta.dirname, '..', '..');
/** Prose wraps where it wraps, so text is compared with every run of white space as one space. */
const flat = (text: string): string => text.replace(/\s+/g, ' ');
const shipped = (path: string): string => flat(readFileSync(join(ROOT, path), 'utf8'));

describe('the builder is told about the file the framework writes into the target', () => {
  test('every brief says it is there, is not the builder\'s, and is left out of the target\'s own checks', () => {
    const brief = app.buildBrief(fromFixture(), 'card_check', 1);
    assert.ok(brief.ok);
    const text = flat(brief.value);
    assert.match(text, /\*\*One file at the target's root is not yours\.\*\* A report named `CONFIDENCE\.md`/);
    assert.match(text, /leave it out of the target's formatter, its linter and any other check of the target's own that reads every file/);
    assert.match(text, /The target's verify command has to pass with that file there/);
  });

  test('the file says so itself, for whoever finds a check of the target failing on it', () => {
    const h = fromFixture();
    assert.ok(app.reportConfidence(h).ok);
    const md = h.files.read('/port/target/CONFIDENCE.md');
    assert.ok(md.ok);
    assert.match(md.value, /^> Leave it out of the target's formatter and linter: it is written in the framework's layout,\n> not the target's\.$/m);
  });

  test('the commands tell the builder to leave it out, and the verifier to run the target\'s checks with it there', () => {
    assert.match(shipped('commands/implement.md'), /## The report at the target's root[^]*leave it out of the target's formatter, its linter/);
    assert.match(shipped('commands/implement.md'), /Run `speclift confidence`, then the target's own verify command/);
    assert.match(shipped('commands/verify.md'), /Run `speclift confidence`, then the target's own verify command[^]*fails the move/);
    assert.match(shipped('docs/delegation/builder.md'), /`CONFIDENCE\.md`[^]*out of the target's formatter and linter/);
    assert.match(shipped('templates/architecture.md'), /leave out a file the builder did not write/);
  });
});

describe('writing the report does not touch what a smoke run is tied to', () => {
  test('the target\'s content hash leaves CONFIDENCE.md out, so speclift confidence takes no smoke run back', () => {
    const h = fromFixture();
    assert.ok(smokePassed(h));
    const before = app.readView(h).target.version;
    assert.ok(!h.files.exists('/port/target/CONFIDENCE.md'));

    assert.ok(app.reportConfidence(h).ok);
    assert.ok(h.files.exists('/port/target/CONFIDENCE.md'));
    const view = app.readView(h);
    assert.equal(view.target.version, before);
    assert.equal(smokeProblem(view.staging.runs, view.target.version), undefined);

    // Written again with other content, it still changes nothing a run is tied to.
    h.files.write('/port/target/CONFIDENCE.md', 'something else entirely\n');
    assert.equal(app.readView(h).target.version, before);

    // Any file of the target's own does, including the setting that leaves the report out.
    h.files.write('/port/target/formatter-settings.json', '{ "exclude": ["CONFIDENCE.md"] }\n');
    const after = app.readView(h);
    assert.notEqual(after.target.version, before);
    assert.match(smokeProblem(after.staging.runs, after.target.version) ?? '', /changed since/);
  });
});
