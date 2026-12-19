import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { countSignatures, signedDecisions } from '../../src/domain/index.ts';
import { fromFixture } from '../support/harness.ts';

/** A placeholder or a word that names nobody is not a signature, so it is counted as unsigned (R-86, R-87). */
describe('a signature that names nobody is counted as unsigned', () => {
  for (const written of ['[NEEDS DECISION: who signs the mandate]', 'TBD', 'none']) {
    test(`the mandate signed '${written}'`, () => {
      const h = fromFixture();
      const path = `${h.layout.root}/architecture.md`;
      const text = h.files.read(path);
      assert.ok(text.ok);
      h.files.write(path, text.value.replace('- signed: the engineer', `- signed: ${written}`));
      const before = countSignatures(signedDecisions(app.readView(fromFixture())));
      const after = countSignatures(signedDecisions(app.readView(h)));
      assert.equal(after.person, before.person - 1);
      assert.equal(after.unsigned, before.unsigned + 1);
    });
  }
});
