/**
 * The codec, tested directly. It has to be, because a bug here looks exactly like a bug in a rule.
 * That is the cost named in ADR-0003 of owning the format instead of taking a dependency.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { contractId } from '../../src/domain/index.ts';
import { markdownCodec } from '../../src/adapters/markdown/index.ts';
import * as m from '../../src/adapters/markdown/primitives.ts';

describe('primitives', () => {
  test('finds sections at any depth', () => {
    const text = '# A\n\n## B\n\nbody\n\n### C\n\ndeep\n';
    assert.equal(m.find(text, 'B')?.body, 'body');
    assert.equal(m.find(text, 'C')?.body, 'deep');
    assert.equal(m.find(text, 'B')?.children.length, 1);
  });

  test('ignores a heading inside a fence', () => {
    const text = '# A\n\n```\n# not a heading\n```\n\n## B\n';
    const titles = m.parse(text).flatMap((s) => [s.title, ...s.children.map((c) => c.title)]);
    assert.deepEqual(titles, ['A', 'B']);
  });

  test('keeps the rest of a wrapped field and a wrapped bullet', () => {
    assert.equal(
      m.fields('- what: a value that runs\n  onto a second line\n')['what'],
      'a value that runs onto a second line',
    );
    assert.deepEqual(m.bullets('_guidance_\n\n- an entry that runs\n  onto a line\n'), [
      'an entry that runs onto a line',
    ]);
  });

  test('reports an open decision once, collapsed to one line', () => {
    assert.deepEqual(m.openDecisions('a [NEEDS DECISION: over\ntwo lines] b'), ['over two lines']);
  });

  test('round-trips a pipe table', () => {
    const rendered = m.renderTable(['a', 'b'], [['1', '2']]);
    const parsed = m.parseTable(rendered);
    assert.deepEqual(parsed?.headers, ['a', 'b']);
    assert.deepEqual(parsed?.rows, [['1', '2']]);
  });

  test('appendTo adds under the right heading and leaves the rest alone', () => {
    const text = '# T\n\n## One\n\n- a\n\n## Two\n\n- z\n';
    const out = m.appendTo(text, 'One', '- b');
    assert.match(out, /## One\n\n- a\n\n- b\n\n## Two/);
    assert.match(out, /## Two\n\n- z/);
  });

  test('reads labelled scenario lines, including repeats and wraps', () => {
    const found = m.labels('- **WHEN** first\n- **WHEN** second\n- **THEN** a long one\n  wrapped\n');
    assert.deepEqual(found.get('WHEN'), ['first', 'second']);
    assert.deepEqual(found.get('THEN'), ['a long one wrapped']);
  });
});

describe('a delta reference written the way the template writes it', () => {
  test('SUPERSEDES with backticks resolves, because every template writes the id as code', () => {
    const text = [
      '# Behaviour delta: card_check',
      '',
      '## MODIFIED Requirements',
      '',
      '### Requirement: the reading was wrong',
      '',
      'The system SHALL do the other thing.',
      '',
      '#### Scenario: long password',
      '',
      '- **SUPERSEDES** `card_check:long-key`',
      '- **PROVENANCE** read',
      '- **WHEN** it is long',
      '- **THEN** it wraps',
      '',
    ].join('\n');

    const delta = markdownCodec.decodeDelta(text, contractId('card_check'));
    assert.ok(delta !== undefined);
    const scenario = delta.modified[0]?.scenarios[0];
    assert.equal(scenario?.supersedes, 'card_check:long-key');
  });
});

describe('the codec', () => {
  const CONTRACT = [
    '# Contract: Thing',
    '',
    '## Boundary',
    '',
    '- operation: Do(x)',
    '- seam: introducible',
    '- oracle class: 3',
    '- depends on substrate: card_check',
    '',
    '## Recorded behaviour',
    '',
    '### Requirement: It does the thing',
    '',
    'The system SHALL do the thing.',
    '',
    '#### Scenario: happy',
    '',
    '- **PROVENANCE** read',
    '- **WHEN** called with x',
    '- **THEN** returns y',
    '- **AFFECTS** other',
    '',
    '## Unnamed behaviour',
    '',
    '## Counterexamples',
    '',
    '## Decisions',
    '',
    '### Deviations',
    '',
    '-',
    '',
    '### Preserved under protest',
    '',
    '- something dubious',
    '',
  ].join('\n');

  test('decodes a contract into domain values', () => {
    const { value } = markdownCodec.decodeContract(contractId('thing'), CONTRACT);
    assert.equal(value.name, 'Thing');
    assert.equal(value.seam, 'introducible');
    assert.equal(value.oracleClass, 3);
    assert.deepEqual(value.dependsOnSubstrate, ['card_check']);
    assert.deepEqual(value.preservedUnderProtest, ['something dubious']);
    const scenario = value.sections['Recorded behaviour'][0]?.scenarios[0];
    assert.equal(scenario?.id, 'thing:happy');
    assert.deepEqual(scenario?.affects, ['other']);
  });

  test('reports a requirement written outside a behaviour section', () => {
    const misplaced = `${CONTRACT}\n### Requirement: Stray\n\nSHALL.\n\n#### Scenario: s\n\n- **WHEN** a\n- **THEN** b\n`;
    const { diagnostics } = markdownCodec.decodeContract(contractId('thing'), misplaced);
    assert.ok(
      diagnostics.some((d) => /not under Recorded behaviour/.test(d.message)),
      'a requirement nothing parses must not pass silently',
    );
  });

  test('round-trips a ledger', () => {
    const ledger = {
      seal: {
        fraction: 0.25,
        salt: 'salt',
        sealedAt: '2026-09-25T00:00:00Z',
        heldOutCount: 1,
        digest: 'sha256:abcd',
        openings: [{ at: '2026-09-25T01:00:00Z', who: 'someone', why: 'gate' }],
      },
      rules: [{ id: 'INV-1', verdict: 'holds' as const, note: '' }],
      rows: [
        {
          // Recorded in its own contract, so there is no other source. The encoder writes
          // `-` for that and the decoder has to read it back as empty, or every own-contract
          // row looks borrowed from a contract named `-`.
          id: 'a:one' as never,
          contract: 'a' as never,
          source: '',
          provenance: 'read' as const,
          partition: 'held-out' as const,
          calibration: 'calibrated' as const,
          note: '',
          calibratedAgainst: 'vabc1234567',
          method: 'read Loans.vb:12-30',
          compared: 'the refusal string | byte for byte',
          batch: '',
        },
        {
          // Genuinely borrowed. The source has to survive the round trip.
          id: 'a:two' as never,
          contract: 'a' as never,
          source: 'b',
          provenance: 'read' as const,
          partition: 'tuned' as const,
          calibration: 'uncalibrated' as const,
          note: '',
          calibratedAgainst: '',
          method: '',
          compared: '',
          batch: '',
        },
      ],
    };
    const decoded = markdownCodec.decodeLedger(markdownCodec.encodeLedger(ledger));
    assert.deepEqual(decoded, ledger);
  });

  test('markSuperseded annotates in place, once', () => {
    const text = '## Recorded behaviour\n\n### Requirement: R\n\nS.\n\n#### Scenario: old case\n\n- **WHEN** a\n- **THEN** b\n\n## Next\n';
    const once = markdownCodec.markSuperseded(text, 'old-case', 'c:new');
    assert.match(once, /- \*\*THEN\*\* b\n- \*\*SUPERSEDED BY\*\* c:new/);
    assert.match(once, /## Next/);
    assert.equal(markdownCodec.markSuperseded(once, 'old-case', 'c:other'), once);
  });

  test('config drops its own guidance, which spans a whole italic paragraph', () => {
    const template = [
      '# Config',
      '',
      '## Context',
      '',
      '_Shown to the agent in every brief. Tech stack, conventions, domain vocabulary,',
      'anything it would otherwise guess at._',
      '',
      '[NEEDS DECISION: or delete this section]',
      '',
    ].join('\n');
    assert.equal(markdownCodec.decodeConfig(template).context, '');
    assert.equal(
      markdownCodec.decodeConfig('# C\n\n## Context\n\nReal context.\n').context,
      'Real context.',
    );
  });

  test('the brief rule check matches the domain constant, not a copy of it', () => {
    assert.ok(markdownCodec.briefCarriesRule('Move the behaviour unchanged. Propose improvements separately.'));
    assert.ok(!markdownCodec.briefCarriesRule('Port it nicely.'));
  });
});
