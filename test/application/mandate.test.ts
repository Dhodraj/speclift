import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { signedDecisions, validate } from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A run had the engineer mandate a hexagonal architecture, a `Result` error model, type
 * aliases and a target that runs in staging, and none of it reached the target (ADR-0005, R-36, R-62). The
 * fixture now carries that mandate, signed by the engineer, in its target architecture.
 */
const edit = (h: Harness, change: (text: string) => string): void => {
  const t = h.files.read(h.layout.architecture);
  assert.ok(t.ok);
  h.files.write(h.layout.architecture, change(t.value));
};

const errorsAt = (h: Harness, stage: 'declare' | 'port'): readonly string[] =>
  validate(app.readView(h), stage)
    .filter((d) => d.severity === 'error' && d.stage === stage)
    .map((d) => `${d.where}: ${d.message}`);

describe('the target mandate is a required declaration', () => {
  test('the fixture carries one, signed by the engineer, and is clean at declare and at port', () => {
    const h = fromFixture();
    assert.deepEqual(errorsAt(h, 'declare'), []);
    assert.deepEqual(errorsAt(h, 'port'), []);
    const m = app.reportMandate(h).mandate;
    assert.equal(m?.signed, 'the engineer');
    assert.equal(m?.style.kind, 'hexagonal');
  });

  test('declare refuses a port whose mandate is missing, and no move starts', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/## The target mandate[\s\S]*?(?=\n## 1\.)/, ''));
    const errors = errorsAt(h, 'declare');
    assert.ok(errors.some((e) => /^architecture\.md#The target mandate: the target architecture has no 'The target mandate' section/.test(e)));
    const move = app.createMove(h, 'card_check', false);
    assert.ok(!move.ok);
    assert.match(JSON.stringify(move.error), /The target mandate/);
  });

  test('declare refuses a field left as NEEDS DECISION, by name', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- error model: .*$/m, '- error model: [NEEDS DECISION: how failure is expressed]'));
    assert.ok(errorsAt(h, 'declare').some((e) => /^architecture\.md#The target mandate\.error-model: 'error-model' is not answered/.test(e)));
    // Reported once, by the mandate, and not again as an open decision in the architecture.
    assert.ok(!errorsAt(h, 'port').some((e) => /decision still open: .*how failure is expressed/.test(e)));
  });

  test('declare refuses a mandate signed by a delegation', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- signed: .*$/m, '- signed: delegated by agent: what the engineer said in the kickoff'));
    assert.ok(errorsAt(h, 'declare').some((e) => /target mandate\.signed: is signed under a delegation/.test(e)));
  });

  test("the mandate's signature is counted among the decisions a person signed", () => {
    const d = signedDecisions(app.readView(fromFixture())).find((x) => x.what === 'the target mandate');
    assert.equal(d?.signature?.kind, 'person');
  });
});

describe('the rules the mandate implies are structural rules the guard checks', () => {
  test('they join the declared rules, each with a calibration row', () => {
    const view = app.readView(fromFixture());
    assert.deepEqual(
      view.project.invariants.map((i) => i.id),
      ['INV-1', 'INV-2', 'INV-3', 'INV-4', 'TM-LAYERS', 'TM-IO', 'TM-PORTS', 'TM-THROW', 'TM-RESULT', 'TM-TYPES', 'TM-DEPS'],
    );
    const h = fromFixture();
    const synced = app.syncRuleCalibration(h);
    assert.ok(synced.ok);
    assert.deepEqual(synced.value.added, [], 'the fixture already calibrated each one');
    assert.equal(app.listRules(h).length, 11);
  });

  test('validation at port runs each check over the target, and says where it breaks', () => {
    const h = fromFixture();
    h.files.write(
      '/port/target/domain/loan.ts',
      [
        "import { pool } from '../adapters/db.ts';",
        'export interface Level { readonly loan: string }',
        'export const level = async (loan: string): Promise<number> => {',
        "  if (loan === '') throw new Error('empty');",
        '  console.log(loan);',
        '  return 1;',
        '};',
      ].join('\n'),
    );
    h.files.write('/port/target/adapters/db.ts', "import mysql from 'mysql2';\nexport const pool = mysql;\n");
    const errors = errorsAt(h, 'port');
    const on = (rule: string): readonly string[] =>
      errors.filter((e) => e.includes(`breaks ${rule},`)).map((e) => e.split(': ')[0]!);
    assert.deepEqual(on('TM-LAYERS'), ['target/domain/loan.ts:1']);
    assert.deepEqual(on('TM-IO'), ['target/domain/loan.ts:5']);
    assert.deepEqual(on('TM-THROW'), ['target/domain/loan.ts:4']);
    assert.deepEqual(on('TM-RESULT'), ['target/domain/loan.ts:3']);
    assert.deepEqual(on('TM-TYPES'), ['target/domain/loan.ts:2']);
    assert.deepEqual(on('TM-DEPS'), ['target/adapters/db.ts:1']);
    assert.match(errors[0]!, /The mandate is not negotiable/);
    const report = app.reportMandate(h);
    assert.equal(report.rules.find((r) => r.rule.id === 'TM-TYPES')?.violations.length, 1);
  });

  test('a rule broken in many places lists ten and counts the rest', () => {
    const h = fromFixture();
    h.files.write('/port/target/domain/many.ts', Array.from({ length: 14 }, (_, i) => `interface I${i} { a: number }`).join('\n'));
    const errors = errorsAt(h, 'port').filter((e) => /TM-TYPES/.test(e));
    assert.equal(errors.filter((e) => e.startsWith('target/')).length, 10);
    assert.ok(errors.some((e) => /^checks\.md#TM-TYPES: 4 more place\(s\) break TM-TYPES/.test(e)));
  });

  test('a language written with more than its name still has every check run', () => {
    // A port's mandate said "TypeScript in strict mode", and every rule was skipped as
    // "not run by the framework for typescript in strict mode" (R-37).
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- language: .*$/m, '- language: TypeScript in strict mode'));
    assert.deepEqual(errorsAt(h, 'declare'), []);
    h.files.write('/port/target/domain/loan.ts', 'export interface Level { readonly loan: string }\n');
    assert.ok(errorsAt(h, 'port').some((e) => /^target\/domain\/loan\.ts:1: breaks TM-TYPES,/.test(e)));
    assert.ok(!validate(app.readView(h), 'port').some((d) => /not run: the framework checks/.test(d.message)));
    const report = app.reportMandate(h);
    assert.ok(report.rules.length === 7 && report.rules.every((r) => r.run));
    assert.match(render.mandate(report), /TM-TYPES\s+BROKEN in 1 place\(s\)/);
    assert.doesNotMatch(render.mandate(report), /not run by the framework/);
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.match(brief.value, /^- language: TypeScript in strict mode$/m);
  });

  test('declare refuses a language the field does not name first, and no move starts', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- language: .*$/m, '- language: strict TypeScript'));
    assert.ok(
      errorsAt(h, 'declare').some((e) =>
        /^architecture\.md#The target mandate\.language: 'strict TypeScript' names typescript, but not as its first word/.test(e),
      ),
    );
    assert.ok(!app.createMove(h, 'card_check', false).ok);
    assert.match(render.mandate(app.reportMandate(h)), /the target mandate cannot be built against yet:\n  language: /);
  });

  test('the allowed dependencies are read as specifiers, and an import is judged through the import map', () => {
    // A port's field, read as "npm:left-pad-ish@1.0.0, and, pinned", with every bare import refused (R-38, R-63).
    const field =
      '`npm:left-pad-ish@1.0.0` to read requests and configuration, and `npm:db-driver` (a database driver) at the latest 8.x ' +
      'release, pinned to the exact version first fetched and recorded. Nothing else';
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- allowed dependencies: .*$/m, `- allowed dependencies: ${field}`));
    h.files.write('/port/target/deno.json', JSON.stringify({ imports: { 'left-pad-ish': 'npm:left-pad-ish@1.0.0', 'db-driver': 'npm:db-driver@2.4.0' } }));
    h.files.write('/port/target/adapters/db.ts', 'import { Pool } from "db-driver";\nexport const pool = new Pool();\n');
    h.files.write('/port/target/adapters/env.ts', 'import { z } from "left-pad-ish";\nexport const port = z.string();\n');
    assert.deepEqual(errorsAt(h, 'declare'), []);
    assert.deepEqual(errorsAt(h, 'port'), []);
    assert.match(render.mandate(app.reportMandate(h)), /TM-DEPS\s+holds\n.*Allowed: npm:left-pad-ish@1.0.0, npm:db-driver at any version\./);
    const brief = app.buildBrief(h, 'card_check', 1);
    assert.ok(brief.ok);
    assert.ok(brief.value.includes(`- dependencies allowed: ${field}. Ask before adding any other.`));
    // With none allowed the line is two sentences too (R-38).
    const none = fromFixture();
    edit(none, (t) => t.replace(/^- allowed dependencies: .*$/m, '- allowed dependencies: none'));
    const bare = app.buildBrief(none, 'card_check', 1);
    assert.ok(bare.ok);
    assert.ok(bare.value.includes('- dependencies allowed: none. Ask before adding any other.'));

    // A package the import map brings in and the mandate does not name is still refused, in the core too.
    h.files.write('/port/target/deno.json', JSON.stringify({ imports: { 'left-pad-ish': 'npm:left-pad-ish@1.0.0', 'db-driver': 'npm:db-driver@2.4.0', dates: 'npm:date-ish@4.1.0' } }));
    h.files.write('/port/target/domain/when.ts', 'import { format } from "dates";\nexport const day = (d: Date): string => format(d, "P");\n');
    const errors = errorsAt(h, 'port');
    assert.ok(errors.some((e) => /^target\/domain\/when\.ts:1: breaks TM-DEPS, .*imports 'date-ish', as deno\.json maps 'dates' to 'npm:date-ish@4\.1\.0', which the mandate does not allow/.test(e)));
    assert.ok(errors.some((e) => /^target\/domain\/when\.ts:1: breaks TM-IO, /.test(e)));
  });

  test('declare refuses allowed dependencies it cannot read as packages', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- allowed dependencies: .*$/m, '- allowed dependencies: the database driver and a validation library'));
    assert.ok(
      errorsAt(h, 'declare').some((e) =>
        /^architecture\.md#The target mandate\.allowed-dependencies: cannot tell which words of 'the database driver and a validation library' are packages/.test(e),
      ),
    );
  });

  test('for a language the checks are not implemented for, each rule warns that it was not run', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- language: .*$/m, '- language: csharp'));
    h.files.write('/port/target/domain/Loan.cs', 'public interface ILoan {}\n');
    const view = app.readView(h);
    const found = validate(view, 'port').filter((d) => d.stage === 'port' && /not run: the framework checks/.test(d.message));
    assert.equal(found.length, 7);
    assert.ok(found.every((d) => d.severity === 'warning'));
  });
});

describe('the mandate leads every brief', () => {
  const briefOf = (h: Harness): string => {
    const b = app.buildBrief(h, 'card_check', 1);
    assert.ok(b.ok);
    return b.value;
  };

  test('first, above the rule and the architecture, as the engineer\'s and not negotiable', () => {
    const brief = briefOf(fromFixture());
    const at = (s: string): number => brief.indexOf(s);
    assert.ok(at('## The target mandate') > 0);
    assert.ok(at('## The target mandate') < at('## The rule'));
    assert.ok(at('## The rule') < at('## The target this is built into'));
    assert.match(brief, /\*\*The engineer's, signed by the engineer\. It is not negotiable\.\*\*/);
    assert.match(brief, /that is a contradiction: stop the whole move/);
    assert.match(brief, /- \*\*TM-THROW\*\*: Expected failures are returned as `Result`, never thrown/);
    assert.match(brief, /or the target mandate at the top cannot be met/);
  });

  test('the embedded architecture does not repeat it', () => {
    const brief = briefOf(fromFixture());
    const architecture = brief.split('## The target this is built into')[1]!.split('\n## ')[0]!;
    assert.doesNotMatch(architecture, /target mandate|- signed:/);
    assert.match(architecture, /### 1\. Layers, and which may call which/);
  });

  test('the structural rules say which come from the mandate', () => {
    assert.match(briefOf(fromFixture()), /- \*\*TM-DEPS\*\*, from the engineer's target mandate: The target imports no package/);
  });

  test('with no complete mandate, the brief says to stop and ask', () => {
    const h = fromFixture();
    edit(h, (t) => t.replace(/^- style: .*$/m, '- style: [NEEDS DECISION]'));
    assert.match(briefOf(h), /\*\*No complete target mandate was declared\.\*\* Stop and ask/);
  });
});
