import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  checksRunFor,
  mandateRules,
  readMandate,
  violations,
  type MandateRule,
  type MandateSection,
  type TargetFile,
  type TargetMandate,
} from '../../src/domain/index.ts';

const FIELDS: Readonly<Record<string, string>> = {
  signed: 'Alex',
  style: 'hexagonal',
  layers: 'domain at `domain/`; application at `application/`; adapters at `adapters/`',
  'may-depend-on': 'domain on nothing; application on domain; adapters on application, domain',
  ports: '`application/ports.ts`',
  'error-model': 'result. Every expected failure is returned.',
  'result-type': '`Result<T, E>`',
  'throw-helper': '`domain/unreachable.ts`',
  'may-still-throw': 'an invariant that cannot happen',
  'type-conventions': 'type aliases, and no interface',
  language: 'typescript',
  stack: 'the runtime and its test runner',
  'allowed-dependencies': 'db-driver (the driver, adapters only), left-pad-ish',
  'target-state': 'staging',
  'staging-means': 'the staging host, against the staging database',
};

const written = (over: Readonly<Record<string, string>> = {}): MandateSection => ({
  kind: 'written',
  fields: { ...FIELDS, ...over },
});

const mandate = (over: Readonly<Record<string, string>> = {}): TargetMandate => {
  const m = readMandate(written(over)).mandate;
  assert.ok(m !== undefined, JSON.stringify(readMandate(written(over)).problems));
  return m;
};

const rule = (id: string, m: TargetMandate = mandate()): MandateRule => {
  const r = mandateRules(m, './target').find((x) => x.id === id);
  assert.ok(r !== undefined, `no rule ${id}`);
  return r;
};

const found = (id: string, files: readonly TargetFile[], m: TargetMandate = mandate()): readonly string[] =>
  violations(rule(id, m), files, m.language).map((v) => v.where);

describe('reading the target mandate', () => {
  test('a complete mandate signed by a person reads as typed fields', () => {
    const m = mandate();
    assert.equal(m.signed, 'Alex');
    assert.deepEqual(m.style, { kind: 'hexagonal', ports: 'application/ports.ts' });
    assert.deepEqual(
      m.layers.map((l) => `${l.name}@${l.path}:${l.mayDependOn.join('+')}`),
      ['domain@domain:', 'application@application:domain', 'adapters@adapters:application+domain'],
    );
    assert.deepEqual(m.errors, {
      kind: 'result',
      type: 'Result',
      throwHelper: 'domain/unreachable.ts',
      mayThrow: 'an invariant that cannot happen',
    });
    assert.equal(m.types.kind, 'type-aliases');
    assert.deepEqual(m.dependencies.map((d) => d.name), ['db-driver', 'left-pad-ish'], 'a note in brackets is not a package, even with a comma in it');
    assert.deepEqual(m.state, { kind: 'staging', means: 'the staging host, against the staging database' });
  });

  test('a missing section is refused, and says what it is for', () => {
    const r = readMandate({ kind: 'missing' });
    assert.equal(r.mandate, undefined);
    assert.equal(r.problems[0]?.field, 'section');
    assert.match(r.problems[0]!.message, /signed by a person, before the bar is declared/);
  });

  test('every field left open is named, and nothing is derived from a half-answered mandate', () => {
    const r = readMandate(written({ 'error-model': '[NEEDS DECISION: how failure is expressed]', language: '' }));
    assert.equal(r.mandate, undefined);
    assert.deepEqual(r.problems.map((p) => p.field), ['error-model', 'language']);
  });

  test('the language is the first word of its field, however the rest is phrased', () => {
    for (const text of ['TypeScript in strict mode', 'typescript (strict)', '`TypeScript` 5.7, strict', 'TS, strict', 'Typescript-strict']) {
      const m = mandate({ language: text });
      assert.equal(m.language, 'typescript', text);
      assert.ok(checksRunFor(m.language), text);
      assert.equal(m.languageAsWritten, text, 'the brief carries the field as the engineer wrote it');
    }
    for (const glued of ['TypeScript5', 'TypeScript5.7, strict', 'ts5']) {
      assert.equal(mandate({ language: glued }).language, 'typescript', `${glued}: a version written against the name`);
    }
    assert.equal(mandate({ language: 'Go 1.23' }).language, 'go');
    assert.equal(mandate({ language: 'C# 12, nullable enabled' }).language, 'c#');
  });

  test('a language the field does not name first is refused, so its checks are never skipped quietly', () => {
    for (const text of ['strict TypeScript', 'Deno 2, with TypeScript in strict mode', 'JavaScript, moving to TypeScript']) {
      const r = readMandate(written({ language: text }));
      assert.equal(r.mandate, undefined, text);
      assert.deepEqual(r.problems.map((p) => p.field), ['language'], text);
      assert.match(r.problems[0]!.message, /names typescript, but not as its first word/, text);
      assert.match(r.problems[0]!.message, /Write the language first/, text);
    }
    // The short name counts as naming it, wherever it is.
    for (const text of ['strict TS', 'JS, moving to TS', 'Deno with TS5']) {
      const r = readMandate(written({ language: text }));
      assert.equal(r.mandate, undefined, text);
      assert.match(r.problems[0]!.message, /names typescript, but not as its first word/, text);
    }
    assert.deepEqual(readMandate(written({ language: 'TBD' })).problems.map((p) => p.message), [
      "'language' is not answered: the language of the target, its name as the first word, then anything else about it, such as a mode or a version",
    ]);
    const noName = readMandate(written({ language: '5.7, strict' }));
    assert.equal(noName.mandate, undefined);
    assert.match(noName.problems[0]!.message, /does not begin with the name of a language/);
  });

  const MIXED_DEPENDENCIES =
    '`npm:left-pad-ish@1.0.0` to read requests and configuration, and `npm:db-driver` (a database driver) at the latest 2.x release, ' +
    'pinned to the exact version first fetched and recorded. Nothing else';

  const allowed = (field: string): readonly string[] =>
    mandate({ 'allowed-dependencies': field }).dependencies.map((d) => `${d.registry}|${d.name}|${d.version}`);

  test('the allowed dependencies are the specifiers the field names, not its prose', () => {
    // A port's field, which was read as the packages npm:left-pad-ish@1.0.0, and, pinned.
    assert.deepEqual(allowed(MIXED_DEPENDENCIES), ['npm|left-pad-ish|1.0.0', 'npm|db-driver|']);
    assert.equal(mandate({ 'allowed-dependencies': MIXED_DEPENDENCIES }).dependenciesAsWritten, MIXED_DEPENDENCIES);
    assert.match(
      rule('TM-DEPS', mandate({ 'allowed-dependencies': MIXED_DEPENDENCIES })).statement,
      /Allowed: npm:left-pad-ish@1.0.0, npm:db-driver at any version\.$/,
    );
    // Without backticks, a token only a specifier can be is taken, and the words round it are not.
    assert.deepEqual(
      allowed('npm:left-pad-ish@1.0.0 to read requests, and npm:db-driver (a database driver) at the latest 2.x release. Nothing else'),
      ['npm|left-pad-ish|1.0.0', 'npm|db-driver|'],
    );
    assert.deepEqual(allowed('db-driver (the driver, adapters only), left-pad-ish'), ['|db-driver|', '|left-pad-ish|'], 'a plain list of names');
    assert.deepEqual(allowed('`@std/assert`, and `jsr:@std/path@1.0.8` for paths'), ['|@std/assert|', 'jsr|@std/path|1.0.8']);
    assert.deepEqual(allowed('none'), []);
    assert.deepEqual(allowed('Nothing, the runtime is enough'), []);
    assert.deepEqual(allowed('no-case, none-the-less'), ['|no-case|', '|none-the-less|'], 'a name that opens with no or none is a package');
  });

  test('a field whose packages cannot be told from its prose is refused, not guessed at', () => {
    for (const field of ['db-driver for the database, and whatever validates requests', 'the usual two or three, see `the wiki page`']) {
      const r = readMandate(written({ 'allowed-dependencies': field }));
      assert.equal(r.mandate, undefined, field);
      assert.ok(r.problems.length > 0 && r.problems.every((p) => p.field === 'allowed-dependencies'), field);
    }
    // A plain name joined to a specifier by `and` may be a package or a word: refused, not dropped.
    for (const field of ['left-pad-ish@1.0.0 and db-driver', 'db-driver or npm:postgres']) {
      const joined = readMandate(written({ 'allowed-dependencies': field }));
      assert.deepEqual(joined.problems.map((p) => p.field), ['allowed-dependencies'], field);
    }
    assert.deepEqual(allowed('`none`'), [], 'none in backticks still says none');
    assert.deepEqual(readMandate(written({ 'allowed-dependencies': 'TBD' })).problems.map((p) => p.field), ['allowed-dependencies']);
    const r = readMandate(written({ 'allowed-dependencies': 'db-driver for the database, and left-pad-ish' }));
    assert.deepEqual(r.problems.map((p) => p.field), ['allowed-dependencies']);
    assert.match(r.problems[0]!.message, /cannot tell which words of 'db-driver for the database' are packages\. Put each package's specifier in backticks/);
  });

  test('a delegated signature is refused: an agent may propose it, only a person signs it', () => {
    const r = readMandate(written({ signed: 'delegated by agent: keep what the engineer said in chat' }));
    assert.equal(r.mandate, undefined);
    assert.match(r.problems[0]!.message, /only a person decides it/);
    assert.ok(readMandate(written({ signed: 'person: Alex' })).mandate !== undefined);
  });

  test('a word that names nobody, or a delegation in other words, is refused as the signature (R-87)', () => {
    for (const nobody of ['n/a', 'none', 'nobody', 'not applicable']) {
      const r = readMandate(written({ signed: nobody }));
      assert.equal(r.mandate, undefined, nobody);
      assert.match(r.problems[0]!.message, /names nobody\. Only a person decides the target mandate/);
    }
    const r = readMandate(written({ signed: "delegated to the agent under the engineer's policy" }));
    assert.equal(r.mandate, undefined);
    assert.match(r.problems[0]!.message, /is signed under a delegation/);
    // `none` stays an answer where it is one: a target may allow no dependency at all.
    assert.ok(readMandate(written({ 'allowed-dependencies': 'none' })).mandate !== undefined);
  });

  test('a hexagonal style names its three layers, and its ports sit in the application layer', () => {
    const noAdapters = readMandate(
      written({ layers: 'domain at domain; application at application', 'may-depend-on': 'application on domain' }),
    );
    assert.ok(noAdapters.problems.some((p) => p.field === 'layers' && /'adapters' layer/.test(p.message)));
    const outside = readMandate(written({ ports: 'domain/ports.ts' }));
    assert.ok(outside.problems.some((p) => p.field === 'ports' && /not inside the application layer/.test(p.message)));
  });

  test('a dependency between layers names declared layers only', () => {
    const r = readMandate(written({ 'may-depend-on': 'domain on nothing; application on persistence' }));
    assert.ok(r.problems.some((p) => /names 'persistence'/.test(p.message)));
  });

  test('a result model needs its type, its one throwing file and what may throw there', () => {
    const r = readMandate(written({ 'result-type': '', 'throw-helper': '[NEEDS DECISION]' }));
    assert.deepEqual(r.problems.map((p) => p.field), ['result-type', 'throw-helper']);
  });

  test('another style, error model or state asks for none of their fields', () => {
    const m = mandate({
      style: 'layered',
      ports: '',
      'error-model': 'exceptions, caught at the transport',
      'result-type': '',
      'throw-helper': '',
      'may-still-throw': '',
      'target-state': 'a library, published',
      'staging-means': '',
    });
    assert.deepEqual(m.style, { kind: 'other', name: 'layered' });
    assert.deepEqual(
      mandateRules(m, 'target').map((r) => r.id),
      ['TM-LAYERS', 'TM-TYPES', 'TM-DEPS'],
      'only the rules this mandate implies',
    );
  });
});

describe('the rules the mandate implies', () => {
  test('hexagonal, a result model and type aliases give seven rules, each with a command naming real directories', () => {
    const rules = mandateRules(mandate(), './target');
    assert.deepEqual(rules.map((r) => r.id), [
      'TM-LAYERS',
      'TM-IO',
      'TM-PORTS',
      'TM-THROW',
      'TM-RESULT',
      'TM-TYPES',
      'TM-DEPS',
    ]);
    assert.match(rule('TM-THROW').howChecked, /grep -rnwE "throw" target\/domain target\/application .*grep -v "\^target\/domain\/unreachable\.ts:"/);
    // Scoped to the layers: at the repository's root the whole target holds the record and the tooling (ADR-0006, R-93).
    assert.match(rule('TM-TYPES').howChecked, /interface\[\[:space:\]\]\+.* target\/domain target\/application target\/adapters --include='\*\.ts'/);
    for (const r of rules) assert.doesNotMatch(r.howChecked, /port (validate|rules|mandate)/, 'a builder cannot run the framework');
  });

  test('checks run for typescript, and for another language the rules are still derived', () => {
    assert.ok(checksRunFor('typescript'));
    assert.ok(!checksRunFor('csharp'));
    assert.equal(mandateRules(mandate({ language: 'csharp' }), 'target').length, 7);
  });
});

describe('each rule reads the target', () => {
  const f = (path: string, text: string): TargetFile => ({ path, text });

  test('TM-LAYERS: the domain imports nothing from the application or the adapters', () => {
    const files = [
      f('domain/loan.ts', "import { pool } from '../adapters/db.ts';\nimport type { Port } from '../application/ports.ts';\nimport { x } from './x.ts';\n"),
      f('application/check.ts', "import { cardCheck } from '../domain/card-check.ts';\n"),
      f('adapters/db.ts', "import { run } from '../application/check.ts';\n"),
      f('main.ts', "import { pool } from './adapters/db.ts';\n"),
    ];
    assert.deepEqual(found('TM-LAYERS', files), ['domain/loan.ts:1', 'domain/loan.ts:2']);
  });

  test('TM-IO: the environment, the console, the clock, the network and packages stay in the adapters', () => {
    const files = [
      f('domain/a.ts', "const url = process.env.DB;\nconsole.log('x');\nconst t = Date.now();\nconst d = new Date();\n"),
      f('application/b.ts', "import { readFileSync } from 'node:fs';\nimport driver from 'db-driver';\nimport type { Pool } from 'db-driver';\nimport { join } from 'node:path';\n"),
      f('application/c.ts', "// console.log('commented out')\nconst s = 'process.env is only text here';\nconst d = new Date('2026-01-01');\n"),
      f('adapters/db.ts', "import driver from 'db-driver';\nconst url = process.env.DB;\n"),
    ];
    assert.deepEqual(found('TM-IO', files), [
      'domain/a.ts:1',
      'domain/a.ts:2',
      'domain/a.ts:3',
      'domain/a.ts:4',
      'application/b.ts:1',
      'application/b.ts:2',
    ]);
  });

  test('TM-PORTS: the ports declare types only', () => {
    const files = [
      f('application/ports.ts', 'export type Loan = { readonly find: (loan: string) => Promise<number> };\nexport const make = () => 1;\nexport class Db {}\n'),
      f('application/use.ts', 'export const run = () => 1;\n'),
    ];
    assert.deepEqual(found('TM-PORTS', files), ['application/ports.ts:2', 'application/ports.ts:3']);
  });

  test('TM-THROW: nothing throws outside the one helper, and a word in a comment or a string is not a throw', () => {
    const files = [
      f('domain/unreachable.ts', 'export const unreachable = (x: never): never => { throw new Error(String(x)); };\n'),
      f('domain/a.ts', "// we never throw here\nconst s = 'throw';\nif (bad) throw new RangeError('no');\n"),
      f('adapters/db.ts', "throw new Error('the adapters may');\n"),
    ];
    assert.deepEqual(found('TM-THROW', files), ['domain/a.ts:3']);
  });

  test('TM-RESULT: an exported function that can fail says it returns the result type', () => {
    const files = [
      f(
        'application/check.ts',
        [
          'export const good = async (loan: string): Promise<Result<number, string>> => ok(1);',
          'export const bad = async (loan: string): Promise<number> => 1;',
          'export async function untyped(loan: string) {',
          '  return await find(loan);',
          '}',
          'export const pure = (a: number): number => a + 1;',
          "export const refuses = (a: number): number => { if (a < 0) return err('negative'); return a; };",
          'export function typed(a: number): Result<number, string> {',
          "  return a < 0 ? err('negative') : ok(a);",
          '}',
        ].join('\n'),
      ),
    ];
    assert.deepEqual(found('TM-RESULT', files), ['application/check.ts:2', 'application/check.ts:3', 'application/check.ts:7']);
  });

  test('TM-RESULT: a function is read to its own end, not into the unexported ones after it', () => {
    // A real target: a pure exported function, followed by helpers that await and catch, was
    // reported as able to fail because its text was read as far as the next export (R-38, R-63).
    const files = [
      f(
        'application/login.ts',
        [
          'export function valNumber(text: string): number {',
          '  const match = /^\\d+/.exec(text);',
          '  return match ? Number(match[0]) : 0;',
          '}',
          '',
          'function shortText(code: string | null): string {',
          '  return `${code}`;',
          '}',
          '',
          'async function checkLoan(db: Db): Promise<string> {',
          '  try {',
          '    return await db.one();',
          '  } catch (e) {',
          '    return shortText(null);',
          '  }',
          '}',
          '',
          'const retry = async (db: Db): Promise<string> => checkLoan(db);',
          '',
          'export async function login(db: Db): Promise<string> {',
          '  return await retry(db);',
          '}',
        ].join('\n'),
      ),
    ];
    assert.deepEqual(found('TM-RESULT', files), ['application/login.ts:20']);
  });

  test('TM-TYPES: no interface declaration anywhere, tests included', () => {
    const files = [
      f('domain/a.ts', 'export type A = { readonly a: number };\nexport interface B { b: number }\n'),
      f('test/a.test.ts', 'interface Local { x: number }\n'),
      f('README.md', 'interface Documented {}\n'),
    ];
    assert.deepEqual(found('TM-TYPES', files), ['domain/a.ts:2', 'test/a.test.ts:1']);
  });

  const IMPORT_MAP = f('deno.json', JSON.stringify({ imports: { 'left-pad-ish': 'npm:left-pad-ish@1.0.0', 'db-driver': 'npm:db-driver@2.4.0' } }));
  const realMandate = (): TargetMandate =>
    mandate({ 'allowed-dependencies': '`npm:left-pad-ish@1.0.0` to read requests, and `npm:db-driver` at the latest 2.x release. Nothing else' });

  test('TM-DEPS: a bare import is read through the import map before it is judged', () => {
    const files = [
      IMPORT_MAP,
      f('adapters/db.ts', 'import { Pool } from "db-driver";\nimport { z } from "left-pad-ish";\nimport { Client } from "db-driver/lib/client.js";\n'),
      f('adapters/log.ts', 'import { format } from "date-ish";\nimport { x } from "npm:left-pad-ish@1.0.0";\n'),
    ];
    assert.deepEqual(found('TM-DEPS', files, realMandate()), ['adapters/log.ts:1']);
  });

  test('TM-DEPS: a version the mandate pins is held to, and a package with no version allows any', () => {
    const m = realMandate();
    const at = (imports: Readonly<Record<string, string>>): readonly string[] =>
      violations(
        rule('TM-DEPS', m),
        [f('deno.json', JSON.stringify({ imports })), f('adapters/a.ts', 'import { z } from "left-pad-ish";\nimport driver from "db-driver";\n')],
        m.language,
      ).map((v) => `${v.where} ${v.text}`);
    assert.deepEqual(at({ 'left-pad-ish': 'npm:left-pad-ish@1.0.0', 'db-driver': 'npm:db-driver@8.11.3' }), []);
    const moved = at({ 'left-pad-ish': 'npm:left-pad-ish@3.24.1', 'db-driver': 'npm:db-driver@9.0.0' });
    assert.equal(moved.length, 1);
    assert.match(moved[0]!, /^adapters\/a\.ts:1 imports 'left-pad-ish' at 3\.24\.1, as deno\.json maps 'left-pad-ish' to 'npm:left-pad-ish@3\.24\.1', and the mandate allows it at 1.0.0/);
    const swapped = at({ 'left-pad-ish': 'jsr:@left-pad-ish/left-pad-ish@1.0.0', 'db-driver': 'npm:db-driver@2.4.0' });
    assert.match(swapped[0]!, /imports '@left-pad-ish\/left-pad-ish', as deno\.json maps 'left-pad-ish' to 'jsr:@left-pad-ish\/left-pad-ish@1.0.0', which the mandate does not allow/);
  });

  test('TM-DEPS: a package manifest is read the same way, behind the import map, with comments allowed in either', () => {
    const m = realMandate();
    const files = [
      f('deno.jsonc', '{\n  // pinned\n  "imports": { "left-pad-ish": "npm:left-pad-ish@1.0.0" } /* only left-pad-ish */\n}\n'),
      f('package.json', JSON.stringify({ dependencies: { 'left-pad-ish': '^3.0.0', 'db-driver': '^8.11.0' }, devDependencies: { tsx: '4.19.0' } })),
      f('adapters/a.ts', 'import { z } from "left-pad-ish";\nimport driver from "db-driver";\nimport { run } from "tsx";\n'),
    ];
    assert.deepEqual(found('TM-DEPS', files, m), ['adapters/a.ts:3'], 'deno.json wins for left-pad-ish, and db-driver at any version is allowed');
    const onlyManifest = [files[1]!, files[2]!];
    assert.deepEqual(found('TM-DEPS', onlyManifest, m), ['adapters/a.ts:1', 'adapters/a.ts:3'], 'a range is not the pinned version');
  });

  test('TM-DEPS: a range a package manifest gives is a version of the package, whatever it is written with', () => {
    const files = [
      f('package.json', JSON.stringify({ dependencies: { 'left-pad-ish': '>=3.0.0 <4.0.0', 'db-driver': '^8.0.0 || ^9.0.0' } })),
      f('adapters/a.ts', 'import { z } from "left-pad-ish";\nimport driver from "db-driver/lib/index.js";\n'),
    ];
    const any = mandate({ 'allowed-dependencies': '`left-pad-ish`, `db-driver`' });
    assert.deepEqual(found('TM-DEPS', files, any), []);
    const pinned = realMandate();
    const text = violations(rule('TM-DEPS', pinned), files, pinned.language).map((v) => `${v.where} ${v.text}`);
    assert.equal(text.length, 1);
    assert.match(text[0]!, /^adapters\/a\.ts:1 imports 'left-pad-ish' at >=3\.0\.0 <4\.0\.0, as package\.json maps 'left-pad-ish' to 'npm:left-pad-ish@>=3\.0\.0 <4\.0\.0', and the mandate allows it at 1.0.0/);
  });

  test('TM-DEPS: a manifest with a trailing comma is read, and one that cannot be read is reported, not skipped', () => {
    const m = realMandate();
    const code = f('adapters/a.ts', 'import driver from "db-driver";\nimport { z } from "left-pad-ish";\n');
    const trailing = f('deno.json', '{\n  "imports": {\n    "left-pad-ish": "npm:left-pad-ish@3.24.1",\n    "db-driver": "npm:db-driver@2.4.0",\n  },\n}\n');
    assert.deepEqual(found('TM-DEPS', [trailing, code], m), ['adapters/a.ts:2'], 'the pin is still held to');
    const broken = f('deno.json', '{ "imports": { "left-pad-ish": "npm:left-pad-ish@3.24.1" \n');
    const text = violations(rule('TM-DEPS', m), [broken, code], m.language).map((v) => `${v.where} ${v.text}`);
    assert.deepEqual(text.map((t) => t.split(' ')[0]), ['deno.json:1']);
    assert.match(text[0]!, /cannot be read, so no import was resolved through it and no version it gives was held to the mandate/);
  });

  test('TM-IO: a test beside the code may use the runtime\'s test function', () => {
    const files = [
      f('domain/money_test.ts', 'Deno.test("adds", () => {});\nDeno.bench("adds", () => {});\nconst home = Deno.env.get("HOME");\n'),
    ];
    assert.deepEqual(found('TM-IO', files), ['domain/money_test.ts:3']);
  });

  test('TM-RESULT: a statement at the top of the file after a function is not part of it', () => {
    const files = [
      f(
        'application/run.ts',
        ['export function twice(n: number): number {', '  return n * 2;', '}', '', 'if (import.meta.main) {', '  await main();', '}'].join('\n'),
      ),
    ];
    assert.deepEqual(found('TM-RESULT', files), []);
  });

  test('TM-IO and TM-DEPS: a name the import map gives to a path is not a package, and one it gives to a package is', () => {
    const m = realMandate();
    const files = [
      f('deno.json', JSON.stringify({ imports: { '@/': './', files: 'node:fs', 'left-pad-ish': 'npm:left-pad-ish@1.0.0' } })),
      f('application/use.ts', 'import { cardCheck } from "@/domain/card-check.ts";\nimport { readFileSync } from "files";\nimport { z } from "left-pad-ish";\nimport type { Schema } from "left-pad-ish";\n'),
    ];
    assert.deepEqual(found('TM-DEPS', files, m), []);
    assert.deepEqual(found('TM-IO', files, m), ['application/use.ts:2', 'application/use.ts:3']);
    assert.match(
      violations(rule('TM-IO', m), files, m.language)[0]!.text,
      /^imports 'files' outside the adapters, as deno\.json maps 'files' to 'node:fs'/,
    );
    // With no map, the same alias was read as a package called `@/domain`.
    assert.deepEqual(found('TM-IO', [files[1]!], m), ['application/use.ts:1', 'application/use.ts:2', 'application/use.ts:3']);
  });

  test('TM-LAYERS: a name the import map gives to a path is held to the layers like any relative import', () => {
    // Once such a name is no longer read as a package, TM-IO stops refusing it, so TM-LAYERS has to see it.
    const files = [
      f('deno.json', JSON.stringify({ imports: { '@/': './', db: './adapters/db.ts', 'left-pad-ish': 'npm:left-pad-ish@1.0.0' } })),
      f('domain/loan.ts', 'import { pool } from "@/adapters/db.ts";\nimport { run } from "db";\nimport { x } from "@/domain/x.ts";\nimport { z } from "left-pad-ish";\n'),
      f('adapters/db.ts', 'import { cardCheck } from "@/domain/card-check.ts";\n'),
    ];
    assert.deepEqual(found('TM-LAYERS', files), ['domain/loan.ts:1', 'domain/loan.ts:2']);
    assert.match(
      violations(rule('TM-LAYERS'), files, 'typescript')[0]!.text,
      /^domain imports from adapters, as deno\.json maps '@\/adapters\/db\.ts' to '\.\/adapters\/db\.ts'/,
    );
  });

  test('TM-IO: the Deno runtime is reached only from the adapters', () => {
    const files = [
      f('domain/a.ts', 'const url = Deno.env.get("DB");\nawait Deno.readTextFile("x");\n// Deno.env is only named here\n'),
      f('adapters/env.ts', 'export const port = Deno.env.get("PORT");\n'),
    ];
    assert.deepEqual(found('TM-IO', files), ['domain/a.ts:1', 'domain/a.ts:2']);
    assert.match(rule('TM-IO').howChecked, /process\\\.env\|Deno\\\.\|/);
  });

  test('TM-DEPS: only the runtime and the allowed packages are imported', () => {
    const files = [
      f('adapters/db.ts', "import driver from 'db-driver';\nimport { z } from 'left-pad-ish';\nimport { format } from 'date-ish/format';\nimport { x } from '@scope/pkg/sub';\n"),
      f('test/a.test.ts', "import { test } from 'node:test';\nimport assert from 'assert';\n"),
    ];
    assert.deepEqual(found('TM-DEPS', files), ['adapters/db.ts:3', 'adapters/db.ts:4']);
  });
});

describe('a field that holds a path holds only that (R-39)', () => {
  test('a sentence after the ports path, the throwing file or a layer directory is refused', () => {
    const ports = readMandate(written({ ports: 'application/ports.ts, inside the application layer. Types only.' }));
    assert.equal(ports.mandate, undefined);
    assert.deepEqual(ports.problems.map((p) => p.field), ['ports']);
    assert.match(ports.problems[0]!.message, /is not a path\. 'ports' takes one path and nothing else: it is written into the brief and into the commands that check the rule/);

    const helper = readMandate(written({ 'throw-helper': 'domain/unreachable.ts, the one file that may throw' }));
    assert.deepEqual(helper.problems.map((p) => p.field), ['throw-helper']);

    const layers = readMandate(written({ layers: 'domain at `domain/`, the pure core; application at `application/`; adapters at `adapters/`' }));
    assert.ok(layers.problems.some((p) => p.field === 'layers' && /is not a path/.test(p.message)));
  });

  test('a full stop left after the path is refused: it went into the check with it', () => {
    const r = readMandate(written({ ports: '`application/ports.ts`.' }));
    assert.equal(r.mandate, undefined);
    assert.match(r.problems[0]!.message, /is not a path/);
  });

  test('a path in backticks, with a trailing slash or dots, is one', () => {
    assert.ok(readMandate(written({ ports: '`./application/ports.ts`' })).mandate !== undefined);
    assert.ok(readMandate(written({ 'throw-helper': 'domain/unreachable.ts' })).mandate !== undefined);
  });

  test('ports outside the application layer says what to write', () => {
    const r = readMandate(written({ ports: 'adapters/ports.ts' }));
    assert.match(r.problems[0]!.message, /is not inside the application layer, 'application'\. Ports are types in the application layer: write the path of the ports file, under that directory/);
  });
});
