import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { blockedCases, barFor, frameworkReferences, idsIn, slugify, type Bar } from '../../src/domain/index.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * The brief shows exactly the bar, and nothing else.
 *
 * The earlier tests asserted that particular strings appeared in a brief. None asserted that
 * the brief agreed with the ledger, which is how a brief could print every held-back case
 * while stating it did not, and could list an excused case under the heading that said to
 * preserve it. These hold the property instead, for every moving contract in the
 * fixture, so a new way of getting it wrong fails here rather than being found in a move.
 */

/** The text of one `## ` section, up to the next one. */
const section = (brief: string, heading: string): string => {
  const start = brief.indexOf(`## ${heading}`);
  if (start < 0) return '';
  const rest = brief.slice(start + heading.length + 3);
  const next = rest.search(/^## /m);
  return next < 0 ? rest : rest.slice(0, next);
};

/** The slug of every scenario heading in a piece of text. */
const scenarioSlugs = (text: string): readonly string[] =>
  [...text.matchAll(/^#### Scenario:\s*(.+)$/gm)].map((m) => slugify(m[1]!.trim())).sort();

const slugOf = (id: string): string => id.split(':')[1]!;

const briefAndBar = (h: Harness, contract: string): { brief: string; bar: Bar } => {
  const built = app.buildBrief(h, contract, 1);
  assert.ok(built.ok, built.ok ? '' : JSON.stringify(built.error));
  const view = app.readView(h);
  const id = view.contracts.find((c) => (c.id as string) === contract)!.id;
  const blocked = new Set(blockedCases(view.contracts, view.mappings).keys());
  return { brief: built.value, bar: barFor(view.ledger, id, view.project.declaredBreaks, blocked) };
};

const moving = (h: Harness): readonly string[] =>
  idsIn(app.readView(h).project.scope, 'moves') as readonly string[];

describe('the brief is the bar', () => {
  test('what the source does holds exactly the cases the target must agree with', () => {
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief, bar } = briefAndBar(h, contract);
      const shown = scenarioSlugs(
        section(brief, 'What the source does') + section(brief, 'Counterexamples so far'),
      );
      const must = bar.must.map((r) => slugOf(r.id as string)).sort();
      assert.deepEqual(shown, must, contract);
    }
  });

  test('every case a break excuses is under the excused heading and nowhere else', () => {
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief, bar } = briefAndBar(h, contract);
      const excused = scenarioSlugs(section(brief, 'Checks a break excuses'));
      const differ = bar.mustDiffer.map((d) => slugOf(d.row.id as string)).sort();
      assert.deepEqual(excused, differ, contract);

      // An excused case under the heading that says to preserve it is the contradiction
      // this replaced. It must not come back.
      const preserve = new Set(scenarioSlugs(section(brief, 'What the source does')));
      for (const slug of differ) assert.ok(!preserve.has(slug), `${contract}: ${slug}`);
    }
  });

  test('every break that excuses a case in the brief is declared in it', () => {
    // The excused section read every break and the declared section read only the
    // contract's own, so a brief said a case was excused by BRK-2 and never declared BRK-2.
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief, bar } = briefAndBar(h, contract);
      const declared = section(brief, 'Declared breaks');
      for (const by of new Set(bar.mustDiffer.flatMap((d) => d.by.map((b) => b.id)))) {
        assert.match(declared, new RegExp(`^### ${by}$`, 'm'), `${contract}: ${by}`);
      }
    }
  });

  test("a case two breaks cover shows each break's expect (R-90)", () => {
    // The brief showed only the last break's `expect`, so a builder could meet that break alone.
    const h = fromFixture();
    const path = `${h.layout.root}/project.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(
      path,
      text.value.replace(
        '\n## Substrate\n',
        '\n### BRK-3\n\n- contract: fine_amount\n- what: The error text names the database.\n' +
          '- why: It leaks internals.\n- expect: The answer names no database.\n- addresses: INV-1\n' +
          '- breaches: none\n- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: the engineer\n\n## Substrate\n',
      ),
    );
    const { brief } = briefAndBar(h, 'fine_amount');
    const excused = section(brief, 'Checks a break excuses');
    assert.match(excused, /excused by \*\*BRK-1\*\* and \*\*BRK-3\*\*/);
    assert.match(excused, /- \*\*BRK-1\*\*: The target counts the days after the due date only\./);
    assert.match(excused, /- \*\*BRK-3\*\*: The answer names no database\./);
    assert.match(section(brief, 'Declared breaks'), /^### BRK-3$/m);
  });

  test('nothing held back reaches the brief, by heading or by name', () => {
    // The breaks list is a second route: a check id is a slug of its title, so naming a
    // covered held-back check tells the builder the sealed case.
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief, bar } = briefAndBar(h, contract);
      const headings = new Set(scenarioSlugs(brief));
      for (const { row, why } of bar.excluded) {
        if (why !== 'held-out') continue;
        const id = row.id as string;
        assert.ok(!headings.has(slugOf(id)), `${contract} shows held-back case ${id}`);
        assert.ok(!brief.includes(id), `${contract} names held-back case ${id}`);
      }
    }
  });

  test('a case that is not a check is not shown as one', () => {
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief, bar } = briefAndBar(h, contract);
      const headings = new Set(scenarioSlugs(brief));
      for (const { row, why } of bar.excluded) {
        if (why !== 'rejected' && why !== 'uncalibrated') continue;
        assert.ok(!headings.has(slugOf(row.id as string)), `${contract}: ${row.id}`);
      }
    }
  });
});

describe('the brief carries what the builder needs to know', () => {
  test('the target architecture is in the brief, pushed under its own section', () => {
    // The first rebuild could not tell the language, the layers or the layout, because
    // conformance to an architecture was demanded and the architecture was not shown.
    const { brief } = briefAndBar(fromFixture(), 'card_check');
    const target = section(brief, 'The target this is built into');
    assert.match(target, /### Target architecture: lending/);
    assert.match(target, /#### 2\. What each part owns, and must never own/);
    // Its headings must not read as sections of the brief.
    assert.ok(!/^## \d/m.test(brief), 'an architecture heading escaped into the brief');
  });

  test('a decided mapping a case depends on is carried with its decision', () => {
    const { brief } = briefAndBar(fromFixture(), 'card_check');
    const mappings = section(brief, 'Mappings these cases depend on');
    assert.match(mappings, /### MAP-1:/);
    assert.match(mappings, /in the target: reproduce the host's ANSI code page/);
    // MAP-1 is decided, so its own block says no stop. Another mapping may be undecided.
    const map1 = mappings.split('### MAP-1:')[1]!.split('\n### ')[0]!;
    assert.ok(!/Stop at this point/.test(map1));
    // Only the mappings the bar depends on, not every mapping in the port.
    assert.ok(!/### MAP-2:/.test(mappings));
  });

  test('an undecided mapping says to stop rather than showing a guess', () => {
    // The first rebuild met a mapping it could not see and chose a side.
    const h = fromFixture();
    const text = h.files.read(`${h.layout.root}/mappings.md`);
    assert.ok(text.ok);
    h.files.write(
      `${h.layout.root}/mappings.md`,
      text.value.replace(/^- to: reproduce the host's ANSI code page[^\n]*$/m, '- to: undecided'),
    );
    const { brief } = briefAndBar(h, 'card_check');
    const mappings = section(brief, 'Mappings these cases depend on');
    // An undecided point is built on the most likely behaviour and marked (R-54, R-55, R-56). The
    // brief never asks for a placeholder that fails, and keeps one stop, for a contradiction.
    assert.match(mappings, /in the target: \*\*undecided\.\*\* Build the most likely behaviour here/);
    assert.match(mappings, /Mark the point as a confidence item/);
    assert.ok(!/marked gap|fails if it is reached/.test(mappings), mappings);
    const stops = section(brief, 'When to stop');
    assert.match(stops, /\*\*Stop the whole move\*\* when two parts of this brief contradict each other/);
    assert.match(stops, /\*\*Build the most likely behaviour\*\*/);
    assert.ok(!/Stop at a point/.test(stops), stops);
  });

  test('the record history is not handed to the builder', () => {
    // SUPERSEDES names checks the builder cannot see and has no use for.
    const { brief } = briefAndBar(fromFixture(), 'card_check');
    assert.ok(!/SUPERSEDE/.test(brief));
  });

  test('a mapping declared against the contract is carried, even when no case names it', () => {
    // A mapping once said it affected a contract whose only case was borrowed from another
    // contract without a MAPPINGS label. The brief left the mapping out, so the builder met the
    // decision it records with nothing to go on.
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief } = briefAndBar(h, contract);
      const mappings = section(brief, 'Mappings these cases depend on');
      for (const m of app.readView(h).mappings) {
        if (!m.affects.some((a) => (a as string) === contract)) continue;
        assert.match(mappings, new RegExp(`^### ${m.id}:`, 'm'), `${contract}: ${m.id}`);
      }
    }
  });

  test('names what the declaration does with every other contract', () => {
    // The final rebuild could not tell a deleted operation from one that stays or is not
    // moved yet, because the brief did not carry the scope.
    const { brief } = briefAndBar(fromFixture(), 'due_date');
    assert.match(brief, /## The rest of the service/);
    assert.match(brief, /- \*\*moves\*\*: [^\n]*`due_date` \(this one\)/);
    assert.match(brief, /- \*\*deleted\*\*:\n  - `branch_codes`: /);
    assert.match(brief, /  - `renew_loan`: /);
  });

  test('marks substrate among the contracts that move', () => {
    const { brief } = briefAndBar(fromFixture(), 'due_date');
    assert.match(brief, /`card_check` \(substrate, not a published operation\)/);
  });

  test('carries every captured answer the architecture names, with its line endings', () => {
    // The ninth rebuild was told to serve pages byte for byte that it could not open.
    const h = fromFixture();
    const captures = `${h.layout.root}/captures`;
    h.files.makeDirectory(captures);
    h.files.makeDirectory(`${captures}/probe`);
    h.files.write(
      `${captures}/probe/99-page.http`,
      'HTTP/1.1 500 Internal Server Error\r\nContent-Type: text/html\r\n\r\n\r\n\r\n<html>\r\n</html>',
    );
    const arch = h.files.read(h.layout.architecture);
    assert.ok(arch.ok);
    h.files.write(
      h.layout.architecture,
      `${arch.value}\n\n## 8. The help page, served by due_date\n\nServe the body of \`99-page.http\` byte for byte.\n`,
    );
    const { brief } = briefAndBar(h, 'due_date');
    assert.match(brief, /### probe\/99-page\.http/);
    assert.match(brief, /a carriage return and a line feed, and there is no line ending after the last line/);
    // The body starts with two blank lines. Collapsing blank lines inside a fence took them out
    // of the ninth rebuild's help page.
    assert.match(brief, /````\n\n\n<html>\n<\/html>\n````/);
    assert.match(brief, /The body is exactly 19 bytes\./);
  });

  /** The fixture with one capture on disk and the architecture's text extended by `more`. */
  const withCapture = (more: string): Harness => {
    const h = fromFixture();
    const captures = `${h.layout.root}/captures`;
    h.files.makeDirectory(captures);
    h.files.makeDirectory(`${captures}/probe`);
    h.files.write(`${captures}/probe/41-help.http`, 'HTTP/1.1 200 OK\nContent-Type: text/html\n\n<p>help</p>\n');
    const arch = h.files.read(h.layout.architecture);
    assert.ok(arch.ok);
    h.files.write(h.layout.architecture, `${arch.value}\n\n${more}\n`);
    return h;
  };

  test('a capture named in another contract\'s part is listed by name and status line only', () => {
    // A brief does not carry captured pages that only another contract needs.
    const h = withCapture('## 8. The help page, for fine_amount\n\nServe `41-help.http` byte for byte.');
    const other = briefAndBar(h, 'due_date').brief;
    assert.match(other, /### Named for other parts of the service/);
    assert.match(other, /- `probe\/41-help\.http`: HTTP\/1\.1 200 OK/);
    assert.doesNotMatch(other, /<p>help<\/p>/);
    assert.doesNotMatch(other, /### probe\/41-help\.http/);

    const owner = briefAndBar(h, 'fine_amount').brief;
    assert.match(owner, /### probe\/41-help\.http/);
    assert.match(owner, /<p>help<\/p>/);
    assert.doesNotMatch(owner, /### Named for other parts of the service/);
  });

  test('a capture named where no heading names a contract is listed in every brief', () => {
    const h = withCapture('Requests no operation owns get `41-help.http`.');
    for (const contract of moving(h)) {
      const { brief } = briefAndBar(h, contract);
      assert.match(brief, /- `probe\/41-help\.http`: HTTP\/1\.1 200 OK/, contract);
      assert.doesNotMatch(brief, /<p>help<\/p>/, contract);
    }
  });

  test('a heading may name several contracts, and each of their briefs carries the capture whole', () => {
    const h = withCapture('## 8. Unowned requests, for due_date and fine_amount\n\nServe `41-help.http`.');
    for (const contract of ['due_date', 'fine_amount']) {
      assert.match(briefAndBar(h, contract).brief, /<p>help<\/p>/, contract);
    }
    assert.doesNotMatch(briefAndBar(h, 'card_check').brief, /<p>help<\/p>/);
  });

  test('a capture a case on the bar names is carried whole, wherever the architecture names it', () => {
    const h = withCapture('Requests no operation owns get `41-help.http`.');
    const { bar } = briefAndBar(h, 'due_date');
    const slug = slugOf(bar.must.find((r) => r.source === '')!.id as string);
    const path = `${h.layout.contracts}/due_date.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    // Put an EVIDENCE line naming the capture on the case the bar holds.
    const heading = [...text.value.matchAll(/^#### Scenario:\s*(.+)$/gm)].find((m) => slugify(m[1]!.trim()) === slug)!;
    const end = heading.index + heading[0].length;
    h.files.write(path, `${text.value.slice(0, end)}\n\n- **EVIDENCE** captures/probe/41-help.http${text.value.slice(end).replace(/^\n\n/, '\n')}`);
    assert.match(briefAndBar(h, 'due_date').brief, /<p>help<\/p>/);
    assert.doesNotMatch(briefAndBar(h, 'fine_amount').brief, /<p>help<\/p>/);
  });

  test('a contract no mapping touches says so', () => {
    const h = fromFixture();
    const path = `${h.layout.root}/mappings.md`;
    const text = h.files.read(path);
    assert.ok(text.ok);
    h.files.write(path, text.value.replace(/^- affects: .*due_date.*$/gm, '- affects: loan_history'));
    // Its own cases, and the case it borrows from loan_history through AFFECTS.
    for (const name of ['due_date', 'loan_history']) {
      const contract = `${h.layout.root}/contracts/${name}.md`;
      const own = h.files.read(contract);
      assert.ok(own.ok);
      h.files.write(contract, own.value.replace(/^- \*\*(MAPPINGS|BLOCKED BY)\*\* .*\n/gm, ''));
    }
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(h.layout.project, project.value.replace(/\bMAP-\d+\b/g, 'a mapping'));
    const { brief } = briefAndBar(h, 'due_date');
    assert.match(
      section(brief, 'Mappings these cases depend on'),
      /none is declared against this contract, and no structural rule names one/,
    );
  });
});

describe('the brief says how a case is read', () => {
  // A rebuild stopped on a case that named a source construct a mapping replaces, and asked whether a case can pass against configuration the target ships
  // without. It also asked which rule wins when a break turns every failure into an answer
  // and a gap has to fail loudly. None of the three was answered.
  const read = (): string => briefAndBar(fromFixture(), 'due_date').brief;

  test('a case naming a source construct a mapping replaces is read through that mapping', () => {
    assert.match(section(read(), 'What the source does'), /checked against what that mapping says the target uses instead/);
  });

  test('a test may supply what the target ships without, and nothing the case does not state', () => {
    assert.match(section(read(), 'What the source does'), /A test may supply what the target ships without/);
  });

  test('the move rule reads on its own, in a port between languages', () => {
    // The seventh rebuild found "Never fix either" with nothing for "either" to name, and a
    // rename rule that means nothing when every line of the source is rewritten.
    const rule = section(read(), 'The rule');
    assert.ok(!/\beither\b/.test(rule), rule);
    assert.ok(!/diff contains a rename/.test(rule), rule);
    assert.match(rule, /Keep every name a caller or a check can see/);
    assert.match(rule, /Where it leaves behaviour undecided, build the most likely behaviour, mark the point, and list it\./);
    assert.match(rule, /never leave a placeholder that fails\./);
  });

  test('the builder decides what nobody can observe, and asks about the rest', () => {
    // The sixth rebuild counted file placement and TypeScript typing alongside the bytes a
    // caller receives, so the question count stopped measuring what the record lacks.
    assert.match(section(read(), 'When to stop'), /\*\*Decide what nobody can observe\.\*\*/);
    assert.match(section(read(), 'When to stop'), /only where the answer changes what a caller receives/);
  });

  test('what the builder cannot settle is built complete, marked and listed, never left to fail', () => {
    // The rule about error handling catching a gap went with the gaps (R-54, R-55, R-56): the target
    // holds no placeholder for a break to turn into an answer.
    const stops = section(read(), 'When to stop');
    assert.match(stops, /Never leave a placeholder that fails when it\s+is reached/);
    assert.match(stops, /holding `confidence: ` and the item's id/);
    assert.match(stops, /`## Confidence items`/);
    assert.ok(!/catch a gap/.test(stops), stops);
  });
});

describe('the brief speaks to someone who has never seen this framework', () => {
  test('no brief names a framework file or command, outside what a person fills in', () => {
    // The second rebuild could not resolve `project.md` or `speclift amend`. They reached it
    // through an embedded document written for the engineer.
    //
    // The region reserved for a person is excluded, and deliberately. A gap's source is
    // addressed to whoever fills the gap, a teammate who can open any of these files. The
    // builder is told not to write there, only to leave a marker that carries the reference
    // on to that person.
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief } = briefAndBar(h, contract);
      const forBuilder = brief.replace(section(brief, 'Who writes this'), '');
      assert.deepEqual(frameworkReferences(forBuilder), [], contract);
    }
  });

  test('every scenario label a brief uses is defined in it', () => {
    const h = fromFixture();
    for (const contract of moving(h)) {
      const { brief } = briefAndBar(h, contract);
      const glossary = section(brief, 'Terms this brief uses');
      const labels = new Set([...brief.matchAll(/^- \*\*([A-Z]+)\*\* /gm)].map((m) => m[1]!));
      for (const label of labels) {
        assert.match(glossary, new RegExp(`\\*\\*${label}\\*\\*`), `${contract}: ${label}`);
      }
    }
  });

  test('a contract id is explained where the brief uses one', () => {
    // A rebuild met a contract id in an AFFECTS list and had to guess which operation it
    // named. The explanation is the brief's own, whichever contract the brief is for.
    const glossary = section(briefAndBar(fromFixture(), 'due_date').brief, 'Terms this brief uses');
    assert.match(glossary, /\*\*AFFECTS\*\*[^]*contract id[^]*`due_date` is\s+`Due_Date`/);
  });

  test('the oracle class is said in plain words', () => {
    const { brief } = briefAndBar(fromFixture(), 'card_check');
    assert.match(brief, /how its behaviour was established: oracle class 3, by reading its code/);
    assert.ok(!/- oracle: class 3, read source/.test(brief));
  });
});

