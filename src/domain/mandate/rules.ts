/**
 * Rules a check can prove, derived from the target mandate (ADR-0005, R-36, R-62). Each is a structural rule
 * like any other: it gets a calibration row, it is listed in every brief, and `speclift validate
 * --stage port` runs its check over the target rather than trusting the builder. Each also
 * carries a command a verifier can run by hand, and says what that command cannot see.
 *
 * The checks read text, line by line, with no parser. That keeps them simple and close to what
 * a grep would find, and it is also their limit: each rule says where it approximates.
 * TypeScript is the language implemented; for any other the rules are still derived and
 * listed with their commands, and validation says it did not run them.
 */
import type { Invariant } from '../project/project.ts';
import {
  describeAllowed,
  importMapOf,
  judge,
  parseSpecifier,
  resolveImport,
  type AllowedDependency,
  type Specifier,
} from './dependency.ts';
import { CHECKED_LANGUAGES, isUnder, layerOf, normalisePath, type Layer, type TargetMandate } from './mandate.ts';

/** One file of the target, its path relative to the target's root. */
export type TargetFile = {
  readonly path: string;
  readonly text: string;
};

/** What a rule's check proves, as data, so each kind is handled once and exhaustively. */
export type RuleCheck =
  /** Each layer's code imports only itself and the layers it may depend on. */
  | { readonly kind: 'layer-dependencies'; readonly layers: readonly Layer[] }
  /** Only the adapters touch the database, the network, the clock, the environment or the console. */
  | { readonly kind: 'io-only-in-adapters'; readonly core: readonly Layer[] }
  /** The ports are types: no value, function or class is declared where they live. */
  | { readonly kind: 'ports-are-types'; readonly ports: string }
  /** No `throw` in the core outside the one helper that may. */
  | { readonly kind: 'no-throw'; readonly core: readonly Layer[]; readonly helper: string }
  /** Every exported function of the core that can fail says it returns the result type. */
  | { readonly kind: 'returns-result'; readonly core: readonly Layer[]; readonly type: string; readonly helper: string }
  /** No `interface` declaration anywhere in the target. */
  | { readonly kind: 'no-interface' }
  /** No package imported that the mandate does not allow. */
  | { readonly kind: 'allowed-dependencies'; readonly allowed: readonly AllowedDependency[] };

export type MandateRule = {
  /** Stable, by what it checks, so a changed mandate does not renumber the calibration rows. */
  readonly id: string;
  readonly statement: string;
  /** The command a verifier runs, and what it cannot see. */
  readonly howChecked: string;
  readonly check: RuleCheck;
};

export type Violation = {
  readonly rule: string;
  /** `<file>:<line>`, relative to the target. */
  readonly where: string;
  readonly text: string;
};

/** Every derived rule's id starts with this, so a rule can be told from one `project.md` declares. */
export const MANDATE_RULE_PREFIX = 'TM-';

export const isMandateRule = (id: string): boolean => id.startsWith(MANDATE_RULE_PREFIX);

/** Whether the checks are implemented for a language, by the name the mandate read (R-37). */
export const checksRunFor = (language: string): boolean => CHECKED_LANGUAGES[language] !== undefined;

export const isCodeFile = (language: string, path: string): boolean =>
  CHECKED_LANGUAGES[language]?.files.test(path) === true;

/** The runtime's own modules that reach the outside. Importing one is I/O. */
const IO_MODULES = new Set([
  'fs', 'fs/promises', 'net', 'http', 'https', 'http2', 'dgram', 'dns', 'dns/promises', 'tls',
  'child_process', 'os', 'readline', 'worker_threads', 'cluster', 'process', 'inspector',
]);

/** The runtime's own modules. Importing one is not importing a package. */
const BUILTINS = new Set([
  ...IO_MODULES, 'assert', 'assert/strict', 'buffer', 'crypto', 'events', 'path', 'querystring',
  'stream', 'string_decoder', 'timers', 'url', 'util', 'zlib', 'test', 'module', 'perf_hooks',
]);

/** The globals that reach the outside without an import. */
const IO_GLOBALS: readonly (readonly [RegExp, string])[] = [
  [/\bprocess\.env\b/, 'the environment'],
  // Everything under the Deno runtime's own namespace reaches the process or the machine: its
  // environment, its files, its sockets, its streams. None of it belongs in the core.
  // Its test and benchmark functions reach nothing, and a test may sit beside the code.
  [/\bDeno\.(?!(test|bench)\b)\w+/, 'the runtime'],
  [/\bprocess\.(stdout|stderr|stdin)\b/, 'the console'],
  [/\bconsole\.\w+/, 'the console'],
  [/\bDate\.now\s*\(/, 'the clock'],
  [/\bnew\s+Date\s*\(\s*\)/, 'the clock'],
  [/\bperformance\.now\s*\(/, 'the clock'],
  [/\bfetch\s*\(/, 'the network'],
];

/** The target's path as a command names it. */
const shown = (target: string): string => {
  const t = normalisePath(target);
  // An absolute target keeps its leading slash, or the command searches a path that is not there.
  const absolute = /^\s*`?\//.test(target) ? `/${t}` : t;
  return absolute === '' ? '.' : absolute;
};

const dirs = (target: string, layers: readonly Layer[]): string =>
  layers.map((l) => `${shown(target)}/${l.path}`.replace(/^\.\//, '')).join(' ');

/**
 * The rules the mandate implies. `target` is where the target lives, as `project.md` declares it,
 * so each command names real directories.
 */
export const mandateRules = (m: TargetMandate, target: string): readonly MandateRule[] => {
  const t = shown(target);
  // A command that would search the whole target searches the mandate's layers instead. At the
  // repository's root the whole target holds the record, the source and the tooling, and no
  // `--exclude-dir` list reads them out the way the framework's own check does (ADR-0006, R-93).
  const code = m.layers.length === 0 ? t : dirs(t, m.layers);
  const rules: MandateRule[] = [];
  const include = checksRunFor(m.language) ? " --include='*.ts' --include='*.tsx'" : '';
  const describeDeps = m.layers
    .map((l) => `${l.name} on ${l.mayDependOn.length === 0 ? 'nothing' : l.mayDependOn.join(', ')}`)
    .join('; ');

  if (m.layers.length > 0) {
    rules.push({
      id: 'TM-LAYERS',
      statement:
        `Each layer imports only from itself and the layers it may depend on (${describeDeps}), so ` +
        (m.style.kind === 'hexagonal'
          ? 'the domain imports nothing from the application or the adapters.'
          : 'no layer reaches past what the mandate allows.'),
      howChecked:
        `list every import in each layer, such as \`grep -rnE "(from|import|require)[[:space:](]*['\\"]" ${dirs(t, m.layers)}${include}\`, ` +
        'resolve each relative path, and each name the target\'s import map gives to a path, and refuse one that lands ' +
        'in a layer not allowed. The framework\'s own check does this on every validation; it reads static imports ' +
        'and cannot see a path built at run time.',
      check: { kind: 'layer-dependencies', layers: m.layers },
    });
  }

  const core = m.layers.filter((l) => l.name !== 'adapters');
  if (m.style.kind === 'hexagonal') {
    rules.push({
      id: 'TM-IO',
      statement:
        'Only the adapters touch the database, the network, the clock, the environment or the console. The domain ' +
        'and the application do no I/O and import no package at run time.',
      howChecked:
        `\`grep -rnE "process\\.env|Deno\\.|process\\.std(out|err|in)|console\\.|Date\\.now|new Date\\(\\)|performance\\.now|fetch\\(" ${dirs(t, core)}${include}\` ` +
        'finds nothing, and no import there names an I/O module of the runtime or a package outside a type-only import. ' +
        "A bare name is read through the target's import map or package manifest first, so a name that stands for a " +
        'path is not a package. A package in the core is refused whatever it does, because its name does not say ' +
        'whether it does I/O.',
      check: { kind: 'io-only-in-adapters', core },
    });
    rules.push({
      id: 'TM-PORTS',
      statement: `The ports are types in the application layer, in \`${m.style.ports}\`: no value, function or class is declared there.`,
      howChecked:
        `\`grep -rnE "^[[:space:]]*(export[[:space:]]+)?(default[[:space:]]+)?(async[[:space:]]+)?(const|let|var|function|class|enum|abstract)[[:space:]]" ${t}/${m.style.ports}\` ` +
        'finds nothing.',
      check: { kind: 'ports-are-types', ports: m.style.ports },
    });
  }

  if (m.errors.kind === 'result') {
    rules.push({
      id: 'TM-THROW',
      statement:
        `Expected failures are returned as \`${m.errors.type}\`, never thrown. No \`throw\` in ${core.map((l) => l.name).join(' or ')} ` +
        `code outside \`${m.errors.throwHelper}\`, which may throw only for this: ${m.errors.mayThrow}`,
      howChecked:
        `\`grep -rnwE "throw" ${dirs(t, core)}${include} | grep -v "^${t}/${m.errors.throwHelper}:"\` finds nothing outside comments.`,
      check: { kind: 'no-throw', core, helper: m.errors.throwHelper },
    });
    rules.push({
      id: 'TM-RESULT',
      statement:
        `Every exported function of ${core.map((l) => l.name).join(' and ')} that can fail says it returns \`${m.errors.type}\`. ` +
        'A function can fail when it is asynchronous, awaits, catches, or builds a failure.',
      howChecked:
        `list the exported functions, such as \`grep -rnE "export (async )?function|export const [A-Za-z_$]+ = (async )?[(<]" ${dirs(t, core)}${include}\`, ` +
        `and read each one's return type for \`${m.errors.type}\`. The framework's own check does this from the ` +
        'text, so it treats a function with no written return type as not returning one.',
      check: { kind: 'returns-result', core, type: m.errors.type, helper: m.errors.throwHelper },
    });
  }

  if (m.types.kind === 'type-aliases') {
    rules.push({
      id: 'TM-TYPES',
      statement: `Types are declared as the mandate says (${m.types.text}): no \`interface\` declaration anywhere in the target.`,
      howChecked: `\`grep -rnE "^[[:space:]]*(export[[:space:]]+)?(default[[:space:]]+)?(declare[[:space:]]+)?interface[[:space:]]+[A-Za-z_$]" ${code}${include}\` finds nothing in the layers. The check that counts reads every file of the target.`,
      check: { kind: 'no-interface' },
    });
  }

  rules.push({
    id: 'TM-DEPS',
    statement:
      `The target imports no package the mandate does not allow. Allowed: ${m.dependencies.length === 0 ? 'none' : m.dependencies.map(describeAllowed).join(', ')}.`,
    howChecked:
      `\`grep -rhoE "from ['\\"][^./'\\"][^'\\"]*['\\"]" ${code}${include} | sort -u\` names, in the layers, only the runtime's own modules and the allowed packages, ` +
      "each bare name read through the target's import map or package manifest, where it has one, for the package and version it stands for.",
    check: { kind: 'allowed-dependencies', allowed: m.dependencies },
  });
  return rules;
};

/** A derived rule as the rest of the framework holds a structural rule. */
export const asInvariant = (r: MandateRule): Invariant => ({
  id: r.id,
  statement: r.statement,
  howChecked: r.howChecked,
  forbids: '',
});

// Reading code as text -------------------------------------------------------

/**
 * The code on each line with comments and string contents blanked, so a word inside either is
 * not read as code. Line numbers are kept. Template literals are blanked on one line only.
 */
export const codeLines = (text: string): readonly string[] => {
  const out: string[] = [];
  let block = false;
  for (const line of text.split('\n')) {
    let code = '';
    let i = 0;
    while (i < line.length) {
      if (block) {
        const end = line.indexOf('*/', i);
        if (end < 0) {
          i = line.length;
        } else {
          block = false;
          i = end + 2;
        }
        continue;
      }
      const ch = line[i]!;
      if (ch === '/' && line[i + 1] === '*') {
        block = true;
        i += 2;
        continue;
      }
      if (ch === '/' && line[i + 1] === '/') break;
      if (ch === "'" || ch === '"' || ch === '`') {
        let j = i + 1;
        while (j < line.length && line[j] !== ch) j += line[j] === '\\' ? 2 : 1;
        code += `${ch}${' '.repeat(Math.max(0, Math.min(j, line.length) - i - 1))}${ch}`;
        i = j + 1;
        continue;
      }
      code += ch;
      i += 1;
    }
    out.push(code);
  }
  return out;
};

export type Import = {
  readonly spec: string;
  readonly line: number;
  /** A type-only import, which is erased before the code runs. */
  readonly typeOnly: boolean;
};

/** Every static import, re-export and require in one file, with where it is. */
export const importsOf = (text: string): readonly Import[] => {
  const out: Import[] = [];
  const code = codeLines(text);
  const raw = text.split('\n');
  // Specifiers are read from the raw text, at positions the code says are not in a comment.
  const statement = /\b(import|export)\b([^'";]*?)\bfrom\s*(['"])([^'"]+)\3|\bimport\s*\(?\s*(['"])([^'"]+)\5|\brequire\s*\(\s*(['"])([^'"]+)\7/g;
  raw.forEach((line, i) => {
    const kept = code[i] ?? '';
    if (!/\b(import|export|require)\b/.test(kept)) return;
    for (const m of line.matchAll(statement)) {
      if (kept.slice(m.index ?? 0, (m.index ?? 0) + 6).trim() === '') continue;
      const spec = m[4] ?? m[6] ?? m[8] ?? '';
      const typeOnly = m[1] !== undefined && /^\s*type\b/.test(m[2] ?? '');
      out.push({ spec, line: i + 1, typeOnly });
    }
  });
  return out;
};

const dirOf = (path: string): string => path.split('/').slice(0, -1).join('/');

/**
 * The package an import names, or undefined for a relative path or the runtime's own module.
 * Give it the import as the target's import map resolves it (R-38, R-63): `npm:left-pad-ish@1.0.0` is the
 * package `left-pad-ish` from `npm` at `1.0.0`.
 */
export const packageOf = (spec: string): Specifier | undefined => {
  if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('node:')) return undefined;
  if (BUILTINS.has(spec)) return undefined;
  const read = parseSpecifier(spec);
  if (read !== undefined) return { registry: read.registry, name: read.name, version: read.version };
  // Not a specifier, such as an address: named by its first part, as it was before.
  const parts = spec.split('/');
  return { registry: '', name: (spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]) ?? spec, version: '' };
};

const isIoModule = (spec: string): boolean => IO_MODULES.has(spec.replace(/^node:/, ''));

/** Said of an import the target's import map gave a meaning to: what it stands for, and where that is written. */
const asMapped = (written: string, r: { readonly spec: string; readonly via: string }): string =>
  r.via === '' ? '' : `, as ${r.via} maps '${written}' to '${r.spec}'`;

const inCore = (core: readonly Layer[], path: string): boolean => core.some((l) => isUnder(path, l.path));

/**
 * A line that starts something new at the top of a file: a declaration or a statement written
 * with no indent, or an export. An exported function's text ends there.
 */
const NEXT_DECLARATION =
  /^(import|function|async\s+function|const|let|var|class|type|enum|abstract|declare|namespace|interface|if|for|while|try|switch|await)\b|^\s*export\s/;

/**
 * An exported function, the text of its signature, and its body: as far as the next declaration
 * at the top of the file, exported or not. Read as far as the next export, a function took in
 * every unexported one after it, and a pure function was reported for what its neighbours do.
 */
type Exported = {
  readonly name: string;
  readonly line: number;
  /** The written return type, or the variable's written type, empty when neither is written. */
  readonly returns: string;
  readonly body: string;
};

const exportedFunctions = (text: string): readonly Exported[] => {
  const code = codeLines(text);
  const starts: { name: string; line: number; decl: 'function' | 'const' }[] = [];
  code.forEach((line, i) => {
    const fn = /^\s*export\s+(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/.exec(line);
    if (fn !== null) {
      starts.push({ name: fn[1]!, line: i, decl: 'function' });
      return;
    }
    const arrow = /^\s*export\s+const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]*)?=\s*(?:async\s+)?(?:<[^>]*>\s*)?(?:\(|[A-Za-z_$][\w$]*\s*=>)/.exec(line);
    if (arrow !== null) starts.push({ name: arrow[1]!, line: i, decl: 'const' });
  });
  return starts.map((s, k) => {
    const end = code.findIndex((line, i) => i > s.line && NEXT_DECLARATION.test(line));
    const until = Math.min(end < 0 ? code.length : end, starts[k + 1]?.line ?? code.length);
    const chunk = code.slice(s.line, until).join('\n');
    return { name: s.name, line: s.line + 1, returns: returnType(chunk, s.decl), body: chunk };
  });
};

/** The return type written after the parameter list, or the variable's type, else empty. */
const returnType = (chunk: string, decl: 'function' | 'const'): string => {
  const varType = decl === 'const' ? /^\s*export\s+const\s+[\w$]+\s*:\s*([^=]+)=/.exec(chunk)?.[1] ?? '' : '';
  const open = chunk.indexOf('(', decl === 'const' ? chunk.indexOf('=') : 0);
  if (open < 0) return varType.trim();
  let depth = 0;
  let close = -1;
  for (let i = open; i < chunk.length; i++) {
    if (chunk[i] === '(') depth += 1;
    else if (chunk[i] === ')') {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close < 0) return varType.trim();
  const after = chunk.slice(close + 1);
  const written = decl === 'function' ? /^\s*:\s*([\s\S]+?)\s*\{/.exec(after) : /^\s*:\s*([\s\S]+?)\s*=>/.exec(after);
  return (written?.[1] ?? varType).trim();
};

/**
 * Whether a function can fail, read from its text: it is asynchronous, awaits, catches, or calls
 * `err`, `fail` or `failure`, the names a failure value is usually built with.
 */
const canFail = (f: Exported): boolean =>
  /\basync\b|\bawait\b|\bcatch\b|\bPromise\s*</.test(f.body) || /(^|[^\w$.])(err|fail|failure)\s*\(/.test(f.body);

/**
 * Where the target breaks one rule. Every file is read, and only the files the rule concerns are
 * checked: code in the mandate's language, in the layers the rule names.
 */
export const violations = (
  rule: MandateRule,
  files: readonly TargetFile[],
  language: string,
): readonly Violation[] => {
  const code = files.filter((f) => isCodeFile(language, f.path));
  const at = (f: TargetFile, line: number, text: string): Violation => ({
    rule: rule.id,
    where: `${f.path}:${line}`,
    text: text.trim(),
  });
  const rawLine = (f: TargetFile, line: number): string => f.text.split('\n')[line - 1] ?? '';
  const c = rule.check;
  switch (c.kind) {
    case 'layer-dependencies': {
      const map = importMapOf(files);
      return code.flatMap((f) => {
        const from = layerOf(c.layers, f.path);
        if (from === undefined) return [];
        return importsOf(f.text).flatMap((imp) => {
          // A relative import is resolved against its file. A name the target's import map gives
          // to a path is resolved against the target's root, where the map is.
          const mapped = resolveImport(map, imp.spec);
          const path = imp.spec.startsWith('.')
            ? normalisePath(`${dirOf(f.path)}/${imp.spec}`)
            : mapped.via !== '' && mapped.spec.startsWith('.')
              ? normalisePath(mapped.spec)
              : undefined;
          if (path === undefined) return [];
          const to = layerOf(c.layers, path);
          return to === undefined || to.name === from.name || from.mayDependOn.includes(to.name)
            ? []
            : [at(f, imp.line, `${from.name} imports from ${to.name}${asMapped(imp.spec, mapped)}: ${rawLine(f, imp.line)}`)];
        });
      });
    }
    case 'io-only-in-adapters': {
      const map = importMapOf(files);
      return code
        .filter((f) => inCore(c.core, f.path))
        .flatMap((f) => [
          ...importsOf(f.text).flatMap((imp) => {
            const resolved = resolveImport(map, imp.spec);
            const pkg = resolved.package ?? packageOf(resolved.spec);
            return imp.typeOnly || !(isIoModule(resolved.spec) || pkg !== undefined)
              ? []
              : [at(f, imp.line, `imports '${imp.spec}' outside the adapters${asMapped(imp.spec, resolved)}: ${rawLine(f, imp.line)}`)];
          }),
          ...codeLines(f.text).flatMap((line, i) =>
            IO_GLOBALS.filter(([pattern]) => pattern.test(line)).map(([, what]) =>
              at(f, i + 1, `touches ${what} outside the adapters: ${rawLine(f, i + 1)}`),
            ),
          ),
        ]);
    }
    case 'ports-are-types':
      return code
        .filter((f) => isUnder(f.path.replace(/\.[^./]+$/, ''), c.ports.replace(/\.[^./]+$/, '')))
        .flatMap((f) =>
          codeLines(f.text).flatMap((line, i) =>
            /^\s*(export\s+)?(default\s+)?(async\s+)?(const|let|var|function|class|enum|abstract)\s/.test(line)
              ? [at(f, i + 1, `a port declares a value, not a type: ${rawLine(f, i + 1)}`)]
              : [],
          ),
        );
    case 'no-throw':
      return code
        .filter((f) => inCore(c.core, f.path) && f.path !== c.helper)
        .flatMap((f) =>
          codeLines(f.text).flatMap((line, i) =>
            /(^|[^\w$.])throw\b/.test(line) ? [at(f, i + 1, `throws outside ${c.helper}: ${rawLine(f, i + 1)}`)] : [],
          ),
        );
    case 'returns-result': {
      const type = new RegExp(`(^|[^\\w$])${c.type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      return code
        .filter((f) => inCore(c.core, f.path) && f.path !== c.helper)
        .flatMap((f) =>
          exportedFunctions(f.text)
            .filter((fn) => canFail(fn) && !type.test(fn.returns))
            .map((fn) =>
              at(
                f,
                fn.line,
                fn.returns === ''
                  ? `'${fn.name}' can fail and writes no return type, so nothing says it returns ${c.type}`
                  : `'${fn.name}' can fail and returns ${fn.returns}, not ${c.type}`,
              ),
            ),
        );
    }
    case 'no-interface':
      return code.flatMap((f) =>
        codeLines(f.text).flatMap((line, i) =>
          /^\s*(export\s+)?(default\s+)?(declare\s+)?interface\s+[A-Za-z_$]/.test(line)
            ? [at(f, i + 1, `declares an interface: ${rawLine(f, i + 1)}`)]
            : [],
        ),
      );
    case 'allowed-dependencies': {
      const map = importMapOf(files);
      // A manifest that is there and cannot be read resolves nothing, so a version it pins would
      // go unchecked. That is reported, where the file is, and not passed over.
      const unread = map.unreadable.map((path) => ({
        rule: rule.id,
        where: `${path}:1`,
        text:
          `${path} cannot be read, so no import was resolved through it and no version it gives was held ` +
          'to the mandate. Make it valid, then check again',
      }));
      const imported = code.flatMap((f) =>
        importsOf(f.text).flatMap((imp) => {
          const resolved = resolveImport(map, imp.spec);
          const pkg = resolved.package ?? packageOf(resolved.spec);
          if (pkg === undefined) return [];
          const verdict = judge(c.allowed, pkg);
          switch (verdict.kind) {
            case 'allowed':
              return [];
            case 'not-allowed':
              return [
                at(f, imp.line, `imports '${pkg.name}'${asMapped(imp.spec, resolved)}, which the mandate does not allow: ${rawLine(f, imp.line)}`),
              ];
            case 'other-version':
              return [
                at(
                  f,
                  imp.line,
                  `imports '${pkg.name}' at ${pkg.version}${asMapped(imp.spec, resolved)}, and the mandate allows it at ` +
                    `${verdict.allowed.join(' or ')}: ${rawLine(f, imp.line)}`,
                ),
              ];
            default: {
              const never: never = verdict;
              return never;
            }
          }
        }),
      );
      return [...unread, ...imported];
    }
    default: {
      const never: never = c;
      return never;
    }
  }
};
