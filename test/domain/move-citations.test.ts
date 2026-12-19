/**
 * The rule that moves a citation with the move (R-70). Archiving renames
 * `<record>/moves/<id>` to `<record>/archive/<id>`, so a record citing the old path stops
 * resolving. The rule is matched whole-segment at both ends, so one move's path is never rewritten
 * while another is archived.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { rewriteMoveCitations } from '../../src/domain/index.ts';

const FROM = 'moves/001-card_check';
const TO = 'archive/001-card_check';

const rewrite = (text: string): string => rewriteMoveCitations(text, FROM, TO).text;
const instances = (text: string): number => rewriteMoveCitations(text, FROM, TO).instances;

describe('a citation moves with the move', () => {
  test('a citation is rewritten however the path in front of it was written', () => {
    assert.equal(
      rewrite('see speclift/moves/001-card_check/evidence.md:12'),
      'see speclift/archive/001-card_check/evidence.md:12',
    );
    assert.equal(
      rewrite('/Users/a/p/speclift/moves/001-card_check/tasks.md'),
      '/Users/a/p/speclift/archive/001-card_check/tasks.md',
    );
    // Written from the record folder, with nothing in front of it at all.
    assert.equal(rewrite('moves/001-card_check/brief.md'), 'archive/001-card_check/brief.md');
    // The directory on its own, at the end of a sentence and inside a code span.
    assert.equal(rewrite('it is in moves/001-card_check.'), 'it is in archive/001-card_check.');
    assert.equal(rewrite('`moves/001-card_check`'), '`archive/001-card_check`');
  });

  test('every citation in the text is rewritten, and counted', () => {
    const before = '- moves/001-card_check/brief.md\n- moves/001-card_check/plan.md\n- moves/002-rows/brief.md\n';
    const result = rewriteMoveCitations(before, FROM, TO);
    assert.equal(result.instances, 2);
    assert.equal(
      result.text,
      '- archive/001-card_check/brief.md\n- archive/001-card_check/plan.md\n- moves/002-rows/brief.md\n',
    );
  });

  test('another move whose name starts with this one is left alone', () => {
    // A move named 030-named-param-write exists, and 030-named-param would be a prefix of it.
    assert.equal(instances('moves/001-card_check-again/brief.md'), 0);
    assert.equal(rewrite('moves/001-card_check_2/brief.md'), 'moves/001-card_check_2/brief.md');
    assert.equal(rewrite('moves/001-card_checkes/brief.md'), 'moves/001-card_checkes/brief.md');
    // And one whose name this one is a prefix of, in the other direction.
    assert.equal(instances('moves/0010-card_check/brief.md'), 0);
  });

  test('a path that merely starts with the same digits is left alone', () => {
    // Archiving 03-anything does not touch 030-named-param-write.
    const digits = rewriteMoveCitations('moves/030-named-param-write/brief.md', 'moves/03', 'archive/03');
    assert.equal(digits.instances, 0);
    assert.equal(digits.text, 'moves/030-named-param-write/brief.md');
    // And the shorter real name is not a citation of the longer one.
    const shorter = rewriteMoveCitations(
      'moves/030-named-param/brief.md',
      'moves/030-named-param-write',
      'archive/030-named-param-write',
    );
    assert.equal(shorter.instances, 0);
    assert.equal(shorter.text, 'moves/030-named-param/brief.md');
  });

  test('a directory that only ends in moves is not the moves directory', () => {
    assert.equal(rewrite('submoves/001-card_check/brief.md'), 'submoves/001-card_check/brief.md');
    assert.equal(rewrite('old-moves/001-card_check/brief.md'), 'old-moves/001-card_check/brief.md');
  });

  test('rewriting twice changes nothing the second time', () => {
    const before = 'moves/001-card_check/brief.md and moves/001-card_check/plan.md\n';
    const once = rewriteMoveCitations(before, FROM, TO);
    assert.equal(once.instances, 2);
    const twice = rewriteMoveCitations(once.text, FROM, TO);
    assert.equal(twice.instances, 0);
    assert.equal(twice.text, once.text);
  });

  test('a text with no citation comes back exactly as it was', () => {
    const before = '# Confidence\n\nnothing cites a move here.\n';
    const result = rewriteMoveCitations(before, FROM, TO);
    assert.equal(result.instances, 0);
    assert.equal(result.text, before);
  });

  test('a citation already in the archive is not rewritten again', () => {
    assert.equal(instances('archive/001-card_check/brief.md'), 0);
  });
});
