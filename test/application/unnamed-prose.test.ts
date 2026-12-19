import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { contractId, validate } from '../../src/domain/index.ts';
import { markdownCodec } from '../../src/adapters/markdown/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * On a port every contract wrote its Unnamed behaviour section as prose bullets. The
 * framework reads only requirements with scenarios there, so it counted nothing and said the
 * section was empty (R-20). Prose is not turned into checks; the warning now says what is
 * true, and shows the form.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const PROSE = [
  '- Confirmed live: a bare `GET /loans` answers 200 with the help page, 6939 bytes',
  '  (`captures/help.http`). No contract claims it.',
  '- Not probed: what the service does for any other method or path.',
  '',
  'A timeout after thirty seconds was seen once and never reproduced.',
].join('\n');

/** The fixture with one contract's Unnamed behaviour section replaced. */
const withUnnamed = (contract: string, body: string): Harness => {
  const h = fromFixture();
  const path = `${h.layout.contracts}/${contract}.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  const next = text.value.replace(/## Unnamed behaviour\n[\s\S]*?(?=\n## )/, `## Unnamed behaviour\n\n${body}\n`);
  assert.notEqual(next, text.value);
  h.files.write(path, next);
  return h;
};

const warnings = (h: Harness, contract: string): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'warning' && d.where === `contracts/${contract}.md#Unnamed behaviour`)
    .map((d) => d.message);

describe('prose under Unnamed behaviour', () => {
  test('is read as nothing, and the contract says how much of it there is', () => {
    const h = withUnnamed('card_check', PROSE);
    const c = app.readView(h).contracts.find((x) => x.id === 'card_check');
    assert.ok(c);
    assert.equal(c.sections['Unnamed behaviour'].length, 0, 'prose is not parsed into a case');
    assert.deepEqual(c.unnamedProse, [
      'Confirmed live: a bare `GET /loans` answers 200 with the help page, 6939 bytes',
      'Not probed: what the service does for any other method or path.',
      'A timeout after thirty seconds was seen once and never reproduced.',
    ]);
  });

  test('the warning says the section has text that is not read as cases, and shows the form', () => {
    const found = warnings(withUnnamed('card_check', PROSE), 'card_check');
    assert.equal(found.length, 1);
    const message = found[0]!;
    assert.match(message, /^has 3 item\(s\) of text the framework does not read as cases, starting with 'Confirmed live: a bare `GET \/loans` answers 200/);
    assert.match(message, /None of it is counted, becomes a check or reaches a brief/);
    assert.match(message, /`### Requirement: <what the source does>`/);
    assert.match(message, /`#### Scenario: <a short name>`/);
    assert.match(message, /\*\*PROVENANCE\*\*.*\*\*WHEN\*\*.*\*\*THEN\*\*/);
    assert.match(message, /speclift contract case card_check --unnamed/);
    assert.doesNotMatch(message, /^empty\./, 'it is not empty, and is no longer called so');
  });

  test('a section with nothing in it still says it is empty', () => {
    for (const body of ['', '_Timeouts, retry semantics and ordering._\n\n_An empty section is an answer\nonly if somebody looked._']) {
      const found = warnings(withUnnamed('card_check', body), 'card_check');
      assert.equal(found.length, 1, body);
      assert.match(found[0]!, /^empty\. Timeouts, ordering, idempotency/);
    }
  });

  test('prose beside real cases is reported too, and cases with no prose are not', () => {
    const h = fromFixture();
    assert.deepEqual(warnings(h, 'card_check'), []);
    const path = `${h.layout.contracts}/card_check.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(path, text.value.replace('## Unnamed behaviour\n', '## Unnamed behaviour\n\n- The hash is stable across restarts, which callers rely on.\n'));
    const found = warnings(h, 'card_check');
    assert.equal(found.length, 1);
    assert.match(found[0]!, /^has 1 item\(s\) of text the framework does not read as cases/);
  });

  test('an item is a bullet or a paragraph: a heading or a rule is not one, and only a bare none says none', () => {
    const body = [
      '### Not probed',
      '',
      '- What a malformed envelope is answered with.',
      '- None of the error paths could be probed; a bad id answers 500.',
      '',
      '---',
      '',
      '- none: nobody could probe the write paths',
      '- None.',
    ].join('\n');
    const c = app.readView(withUnnamed('card_check', body)).contracts.find((x) => x.id === 'card_check');
    assert.deepEqual(c?.unnamedProse, [
      'What a malformed envelope is answered with.',
      'None of the error paths could be probed; a bad id answers 500.',
    ]);
  });

  test('the template section reads as empty: its guidance and its example are not prose to report', () => {
    const template = readFileSync(join(ROOT, 'templates', 'contract.md'), 'utf8');
    const decoded = markdownCodec.decodeContract(contractId('x'), template).value;
    assert.deepEqual(decoded.unnamedProse, []);
    assert.equal(decoded.sections['Unnamed behaviour'].length, 0, 'the example is fenced, so it is not a requirement');
  });

  test('the template example is not reported as a requirement outside its section', () => {
    // A raw scan of the text read the fenced example as a requirement under no section, so every
    // contract made from the shipped template was refused at declare and no move could start.
    const template = readFileSync(join(ROOT, 'templates', 'contract.md'), 'utf8');
    const { diagnostics } = markdownCodec.decodeContract(contractId('x'), template);
    const fromExample = diagnostics.filter((d) => /Requirement:/.test(d.where));
    assert.deepEqual(fromExample.map((d) => `${d.where}: ${d.message}`), []);
  });
});

describe('the form is shown where the section is introduced', () => {
  const unnamedPart = (path: string, heading: RegExp): string => {
    const text = readFileSync(join(ROOT, path), 'utf8');
    const at = text.search(heading);
    assert.ok(at >= 0, path);
    return text.slice(at).split(/\n## /)[1] === undefined ? text.slice(at) : text.slice(at, at + 1 + text.slice(at + 1).search(/\n## /));
  };

  test('in the contract template', () => {
    const part = unnamedPart('templates/contract.md', /^## Unnamed behaviour$/m);
    assert.match(part, /### Requirement: <what the source does/);
    assert.match(part, /#### Scenario: <a short name/);
    assert.match(part, /- \*\*WHEN\*\* </);
    assert.match(part.replace(/\s+/g, ' '), /prose here is read as nothing/);
  });

  test('in the observe command', () => {
    const part = unnamedPart('commands/observe.md', /^## Unnamed behaviour, found on purpose$/m);
    assert.match(part, /### Requirement: /);
    assert.match(part, /#### Scenario: /);
    assert.match(part.replace(/\s+/g, ' '), /A bullet or a paragraph of prose under that heading is read as nothing/);
  });
});
