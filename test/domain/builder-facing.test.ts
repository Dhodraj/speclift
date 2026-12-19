import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { FRAMEWORK_ARTEFACTS, frameworkReferences } from '../../src/domain/index.ts';

describe('what a builder cannot resolve', () => {
  test('a framework file name is found, whatever surrounds it', () => {
    assert.deepEqual(frameworkReferences('The rules are in `project.md`.'), ['project.md']);
    assert.deepEqual(frameworkReferences('see checks.md and mappings.md'), ['checks.md', 'mappings.md']);
  });

  test('a framework command is found, and a word that merely starts the same is not', () => {
    assert.deepEqual(frameworkReferences('run `speclift amend` first'), ['speclift amend']);
    assert.deepEqual(frameworkReferences('then /speclift:observe'), ['/speclift:observe']);
    // A port of a service and a port number are the target's words, not the framework's.
    assert.deepEqual(frameworkReferences('This port moves one contract at a time.'), []);
    assert.deepEqual(frameworkReferences('listening on port 1521'), []);
  });

  test('a file whose name only ends like a framework file is not flagged', () => {
    assert.deepEqual(frameworkReferences('the target has sub-project.md in it'), []);
  });

  test('every artefact the framework writes is known to it', () => {
    for (const name of ['project.md', 'checks.md', 'additions.md', 'amendments.md']) {
      assert.ok(FRAMEWORK_ARTEFACTS.includes(name), name);
    }
  });
});
