import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import { packageCommands } from '../../src/adapters/package-assets.ts';
import * as render from '../../src/cli/render.ts';

/**
 * The instructions an agent follows say what the code does. A review found
 * `recut.md`, `move.md` and the help behind the code, and nothing read them: a stale document is
 * worse than a missing one, because an agent trusts it.
 */
const ROOT = join(import.meta.dirname, '..', '..');
const command = (name: string): string => readFileSync(join(ROOT, 'commands', name), 'utf8');

describe('the shipped instructions agree with the code', () => {
  test('the help names every command the package ships', () => {
    for (const file of readdirSync(join(ROOT, 'commands')).filter((f) => f.endsWith('.md') && f !== 'README.md')) {
      assert.match(render.HELP, new RegExp(`/speclift:${file.slice(0, -3)}\\b`), file);
    }
  });

  test('the commands guide names every command the CLI and the package have, and is not installed as one', () => {
    const guide = command('README.md');
    const forms = new Set(
      [...render.HELP.matchAll(/^ {2}speclift ([a-z]+)(?: ([a-z]+)\b(?![-:]))?/gm)].map((m) =>
        m[2] === undefined ? m[1]! : `${m[1]} ${m[2]}`,
      ),
    );
    assert.ok(forms.size > 40, `read ${forms.size} command forms from the help`);
    for (const form of forms) assert.match(guide, new RegExp(`speclift ${form}\\b`), form);
    const shipped = packageCommands.names();
    assert.ok(shipped.ok);
    assert.ok(!shipped.value.includes('README'), 'the guide is not an agent command');
    for (const name of shipped.value) assert.match(guide, new RegExp(`/speclift:${name}\\b`), name);
  });

  test('recut says path ids are per contract, and that the old contract goes to Deleted with who decided', () => {
    const text = command('recut.md');
    assert.match(text, /Source paths are numbered within one contract/);
    assert.match(text, /goes from \*\*Moves\*\* to \*\*Deleted\*\*, as `replaced by <the new ids>`/);
    assert.match(text, /`Decided by <name>\.`/);
  });

  test('move describes the tasks file as it is: steps under Building, the rest left alone', () => {
    const text = command('move.md');
    assert.doesNotMatch(text, /before-and-after checklists/);
    assert.match(text, /Write the steps under \*\*Building\*\*, and only there/);
    assert.match(text, /Do not reword, remove or\s+tick one here/);
    assert.match(text, /speclift move brief <contract-id> --write/);
  });

  test('the help says how a path is withdrawn, how a brief is written again, and that stale commands are reported', () => {
    assert.match(render.HELP, /speclift contract path <contract> <P-n> --withdraw REASON/);
    assert.match(render.HELP, /speclift move brief <contract> \[--write\]/);
    assert.match(render.HELP, /'speclift agents install' puts it level/);
  });
});
