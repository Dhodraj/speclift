import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { readView, reportUnknowns } from '../../src/application/index.ts';
import { fromFixture } from '../support/harness.ts';

const found = (): readonly { where: string; what: string; blocks: string }[] => {
  const h = fromFixture();
  return reportUnknowns({ files: h.files, codec: h.codec, layout: h.layout });
};

describe('the unknowns report', () => {
  test('the fixture has open questions, and says where each one lives', () => {
    const list = found();
    assert.ok(list.length > 0);
    for (const u of list) {
      assert.notEqual(u.where, '');
      assert.notEqual(u.what, '');
      assert.notEqual(u.blocks, '');
    }
  });

  test('an oracle class below 1 is reported as a limit on what can be known', () => {
    // The fixture is class 1, so the case is made here rather than relied on.
    const h = fromFixture();
    const p = h.files.read(h.layout.project);
    assert.ok(p.ok);
    h.files.write(h.layout.project, p.value.replace(/^- oracle class: 1 probe$/m, '- oracle class: 3 read source'));
    const list = reportUnknowns({ files: h.files, codec: h.codec, layout: h.layout });
    const oracle = list.find((u) => u.where === 'project.md#Source');
    assert.ok(oracle, 'the source oracle class should be listed');
    assert.match(oracle.what, /Oracle class 3/);
    assert.match(oracle.blocks, /probing, replay/);
  });

  test('an accepted mapping with no signature is an open question, not a silent default', () => {
    // Tested against the set of unsigned accepted mappings, not a fixed list, so a new one
    // recorded honestly does not break it.
    const unsignedIn = (list: ReturnType<typeof found>): readonly string[] =>
      list.filter((u) => /a person has to sign/.test(u.blocks)).map((u) => u.where).sort();

    const h = fromFixture();
    const mappings = h.files.read(`${h.layout.root}/mappings.md`);
    assert.ok(mappings.ok);
    h.files.write(
      `${h.layout.root}/mappings.md`,
      mappings.value.replace(/- signature: the engineer, [^\n]+/g, '- signature:'),
    );
    // Every accepted mapping whose signature was just taken away, and no other.
    const accepted = readView(h)
      .mappings.filter((m) => m.assumption === 'accepted')
      .map((m) => `mappings.md#${m.id}`)
      .sort();
    assert.ok(accepted.length > 0);
    assert.deepEqual(
      unsignedIn(reportUnknowns({ files: h.files, codec: h.codec, layout: h.layout })),
      accepted,
    );
  });

  test('a speculative discovery is reported as not knowing what callers send', () => {
    const list = found();
    const speculative = list.find((u) => u.where.startsWith('discovery.md#'));
    assert.ok(speculative, 'the loan_history endpoint should be listed');
    assert.match(speculative.what, /what callers actually send/);
    assert.match(speculative.blocks, /fence is carrying this/);
  });

  test('a declared gap is listed until a person confirms how it was built, and blocks nothing', () => {
    const list = found();
    const gaps = list.filter((u) => /^contracts\/.*#Gap\./.test(u.where));
    assert.ok(gaps.length > 0, 'the fixture declares a gap for a business rule');
    for (const gap of gaps) assert.match(gap.blocks, /^nothing\. It is built on the most likely behaviour/);

    const h = fromFixture();
    const gapItem = app.readView(h).confidence.items.find((i) => i.gap === 'closing-days');
    assert.ok(gapItem, 'the fixture records how the gap was built');
    assert.ok(app.confirmItem(h, gapItem.id, 'the engineer').ok);
    assert.ok(!app.reportUnknowns(h).some((u) => u.where.endsWith('#Gap.closing-days')));
  });

  test('a confirmed source identity is not reported as unknown', () => {
    const list = found();
    assert.ok(!list.some((u) => u.where === 'project.md#Source identity'));
  });
});
