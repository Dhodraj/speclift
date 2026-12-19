import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { QUESTIONS_HEADING } from '../../src/domain/index.ts';
import { fromFixture } from '../support/harness.ts';

/**
 * The rebuild test ships. Its prompt lived in `docs/regeneration/`, which the package does not
 * ship, so a port using the package could not run it. It is now `commands/rebuild.md`, with the
 * procedure for running it from a neutral directory.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const command = readFileSync(join(ROOT, 'commands', 'rebuild.md'), 'utf8');
const shipped = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { files: readonly string[] };

/** The prompt, as the fenced block the command gives the builder. */
const prompt = /````text\n([^]*?)\n````/.exec(command)?.[1] ?? '';

test('the rebuild command is in a folder the package ships', () => {
  assert.ok(shipped.files.includes('commands'));
  assert.match(command, /^---\ndescription: /);
});

test('it says how to run the test from a neutral directory, and how to record it', () => {
  assert.match(command, /speclift move brief <contract> > <neutral-dir>\/BRIEF\.md/);
  assert.match(command, /speclift questions import <neutral-dir>\/REPORT\.md/);
  assert.match(command, /speclift evolvability record --kind rebuilding --on target/);
  assert.match(command, /foreground/);
});

test('the prompt reads only the brief, and its report has the heading the import reads', () => {
  assert.match(prompt, /Your ONLY input is BRIEF\.md/);
  assert.ok(prompt.includes(QUESTIONS_HEADING), 'the questions heading the import looks for');

  // A report written to the prompt's headings imports, question by question.
  const h = fromFixture();
  const headings = [...prompt.matchAll(/^## .+$/gm)].map((m) => m[0]);
  const report = headings
    .map((heading) => (heading === QUESTIONS_HEADING ? `${heading}\n\n1. Which port does it listen on?\n` : `${heading}\n\nnone\n`))
    .join('\n');
  const imported = app.importQuestions(h, report, 'rebuild of card_check');
  assert.ok(imported.ok, imported.ok ? '' : JSON.stringify(imported.error));
});

/**
 * The rebuild runs isolated, and the command says exactly how (R-79). In a run an
 * instruction file in a parent directory and the session's own task list reached the rebuild
 * agent, and the run was counted.
 */
const flat = command.replace(/\s+/g, ' ');

test('it says exactly how to make the directory: new, under the temporary directory, with no instruction file in it or above it', () => {
  assert.match(flat, /Make a new directory under the system's temporary directory/);
  assert.match(command, /^mktemp -d$/m);
  assert.match(flat, /No instruction file may be in it or in any directory above it/);
  // The check it gives walks every directory up to the root.
  assert.match(command, /d=\$\(dirname "\$d"\)/);
  assert.match(command, /\[ "\$d" = \/ \] && break/);
  assert.match(flat, /The directory holds only the brief/);
});

test('it says what a fresh agent is: a new process, no project or user settings, no memory, and not a sub-agent', () => {
  assert.match(flat, /a new process of the agent's command-line program, with `<neutral-dir>` as its working directory/);
  assert.match(flat, /It is not a sub-agent, a task or a fork of your own session/);
  assert.match(flat, /No project settings and no user settings/);
  assert.match(flat, /\*\*No memory\.\*\* A new session, not a resumed one/);
  assert.match(flat, /If the agent cannot be started that way on this machine, the run cannot be isolated/);
});

test('a run whose Confirmation reports anything else is recorded as not isolated and is not counted', () => {
  assert.match(prompt, /Everything that reached you other than this message and BRIEF\.md, whether you went looking for it or it was in front of you when you started/);
  assert.match(prompt, /nothing but this message and BRIEF\.md/);
  assert.match(flat, /The run is isolated only when the Confirmation reports nothing but the message and `BRIEF\.md`/);
  assert.match(flat, /the run was \*\*not isolated, and it is not counted\*\*/);
  assert.match(flat, /do not import its questions, and do not record a `rebuilding` measure from it/);
  assert.match(command, /speclift questions add "the rebuild of <contract> was not isolated: <what reached the builder>\. It is not counted\."/);
  assert.match(flat, /Do not count a run because the builder says what reached it made no difference/);
});

test('recording a run as not isolated puts it on the record, blocks the gate, and an isolated run closes it', () => {
  const h = fromFixture();
  const measures = app.readView(h).evolvability.measures.length;
  const recorded = app.addQuestion(
    h,
    'the rebuild of card_check was not isolated: an instruction file in a parent directory reached the builder. It is not counted.',
    'rebuild of card_check',
  );
  assert.ok(recorded.ok, recorded.ok ? '' : JSON.stringify(recorded.error));
  assert.equal(recorded.value.status, 'open');
  // Nothing was recorded as a measure, so the run is not counted.
  assert.equal(app.readView(h).evolvability.measures.length, measures);
  const open = (): number => app.readView(h).questions.filter((q) => q.status === 'open' && q.from === 'rebuild of card_check').length;
  assert.equal(open(), 1);
  assert.ok(app.reportStatus(h).blockers.some((b) => /question\(s\) builders asked are still open/.test(b)));
  const closed = app.resolveQuestion(h, recorded.value.id, 'answered', 'evolvability.md, the rebuilding measure of 2026-09-30');
  assert.ok(closed.ok, closed.ok ? '' : JSON.stringify(closed.error));
  assert.equal(open(), 0);
});
