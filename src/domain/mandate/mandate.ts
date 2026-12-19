/**
 * The engineer's target mandate (ADR-0005, R-36, R-62): the decisions about the target that are the
 * engineer's to take and nobody else's. The architecture style and its layers, the error model,
 * the type conventions, the stack and the dependencies it may use, and the state the target must
 * reach, such as running in staging.
 *
 * A run had all of them decided and none of them reached the target: the builder chose its
 * own layering, threw exceptions everywhere, declared 33 interfaces and never showed the service
 * running. The mandate is now a named, person-signed section of the target architecture, read as
 * fields, turned into rules a check can prove, and carried at the head of every brief.
 */
import { notAPerson } from '../shared/index.ts';
import { readAllowedDependencies, type AllowedDependency } from './dependency.ts';

/** How the target document holds it: missing, or written as named fields. */
export type MandateSection =
  | { readonly kind: 'missing' }
  | { readonly kind: 'written'; readonly fields: Readonly<Record<string, string>> };

export type Layer = {
  readonly name: string;
  /** The directory it lives in, relative to the target's root, with no leading `./` or trailing `/`. */
  readonly path: string;
  /** The layers its code may import from, besides itself. */
  readonly mayDependOn: readonly string[];
};

export type ArchitectureStyle =
  /** Domain, application with its ports, and adapters, which alone touch the outside. */
  | { readonly kind: 'hexagonal'; readonly ports: string }
  | { readonly kind: 'other'; readonly name: string };

export type ErrorModel =
  /**
   * Expected failures are returned as a value of `type`. Only the file `throwHelper` may throw,
   * for what `mayThrow` says, such as an invariant that cannot happen.
   */
  | { readonly kind: 'result'; readonly type: string; readonly throwHelper: string; readonly mayThrow: string }
  | { readonly kind: 'other'; readonly text: string };

export type TypeConvention =
  /** Type aliases for products and sums, and no `interface` declaration. */
  | { readonly kind: 'type-aliases'; readonly text: string }
  | { readonly kind: 'other'; readonly text: string };

export type TargetState =
  /** The target runs as a service in staging; `means` says what that environment is. */
  | { readonly kind: 'staging'; readonly means: string }
  | { readonly kind: 'other'; readonly text: string };

export type TargetMandate = {
  /** A person's name. Never a delegation: an agent may propose the mandate, only a person signs it. */
  readonly signed: string;
  readonly style: ArchitectureStyle;
  readonly layers: readonly Layer[];
  readonly errors: ErrorModel;
  readonly types: TypeConvention;
  /**
   * The language's name: the first word of the field, lower case, such as `typescript` for
   * "TypeScript in strict mode" (R-37). It picks the checks that can run.
   */
  readonly language: string;
  /** The field as the engineer wrote it, which the brief carries. */
  readonly languageAsWritten: string;
  readonly stack: string;
  /**
   * The packages the target may import, read from the specifiers the field names (R-38, R-63).
   * Empty when the answer is `none`.
   */
  readonly dependencies: readonly AllowedDependency[];
  /** The field as the engineer wrote it, which the brief carries. */
  readonly dependenciesAsWritten: string;
  readonly state: TargetState;
};

/** The heading the section is found under, in the target architecture. */
export const MANDATE_HEADING = 'The target mandate';

/** Every field, by its key, with what it asks, in the order the template shows them. */
export const MANDATE_FIELDS = {
  signed: 'the name of the person who decided it',
  style: 'the architecture style, such as hexagonal',
  layers: 'each layer and the directory it lives in, as `<name> at <path>`, separated by `;`',
  'may-depend-on': 'which layer may import from which, as `<layer> on <a>, <b>` or `<layer> on nothing`, separated by `;`',
  ports: 'for a hexagonal style, where the ports live, inside the application layer',
  'error-model': 'how failure is expressed, such as result',
  'result-type': 'for a result model, the name of the type every failing function returns, such as `Result`',
  'throw-helper': 'for a result model, the one file that may throw',
  'may-still-throw': 'for a result model, what may still throw, and only through that file',
  'type-conventions': 'how types are declared, such as type aliases, with no interface',
  language: 'the language of the target, its name as the first word, then anything else about it, such as a mode or a version',
  stack: 'the runtime, the frameworks and the tools',
  'allowed-dependencies':
    'the packages the target may import, each specifier in backticks such as `db-driver` or `npm:left-pad-ish@1.0.0`, or none',
  'target-state': 'the state the target must reach, such as staging',
  'staging-means': 'for a staging state, what staging is: where it runs and what it is pointed at',
} as const;

export type MandateField = keyof typeof MANDATE_FIELDS;

export type MandateProblem = {
  /** The field, or the section itself when the whole mandate is missing. */
  readonly field: MandateField | 'section';
  readonly message: string;
};

export type MandateRead = {
  /** Present when every field is answered and consistent, so rules can be derived from it. */
  readonly mandate: TargetMandate | undefined;
  readonly problems: readonly MandateProblem[];
};

/** What stands where an answer should be: a template's `<...>`, or a word that says it is not decided yet. */
const PLACEHOLDER = /^(<[^>]*>|tbd|tbc|todo|to be decided|unknown|\?+)\.?$/i;

const unanswered = (value: string | undefined): boolean =>
  value === undefined ||
  value.trim() === '' ||
  value.trim() === '-' ||
  /\[NEEDS/i.test(value) ||
  PLACEHOLDER.test(value.replace(/`/g, '').trim());

const bare = (value: string): string => value.replace(/`/g, '').trim();

/**
 * Why a field that holds a path does not: it is written into the brief and into the commands
 * that check the rule, so a sentence there breaks both, and `declare` said nothing. A run
 * wrote a path followed by `, inside the application layer. Types only.` and the brief's
 * check became a search of a path that does not exist (R-39).
 */
const pathProblem = (field: string, value: string): string | undefined =>
  // A path, not ending in a full stop: one left after the closing backtick went into the check too.
  /^[\w@.\/\\-]*[\w\/\\-]$/.test(bare(value))
    ? undefined
    : `'${bare(value)}' is not a path. '${field}' takes one path and nothing else: ` +
      'it is written into the brief and into the commands that check the rule. Say anything more in the prose below the mandate';

/** A directory as the rules compare it: relative, forward slashes, no `./` and no trailing `/`. */
export const normalisePath = (path: string): string => {
  const parts: string[] = [];
  for (const part of bare(path).replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
};

/** Whether `path` is `dir` or lies under it. */
export const isUnder = (path: string, dir: string): boolean =>
  dir === '' || path === dir || path.startsWith(`${dir}/`);

const listOf = (text: string, separator: string): readonly string[] =>
  text.split(separator).map((x) => x.trim()).filter((x) => x !== '');

/**
 * The languages the mandate's checks are implemented for (ADR-0005, R-36, R-62): the files each reads as
 * code, and the short names its field may open with instead of the full one.
 */
export const CHECKED_LANGUAGES: Readonly<
  Record<string, { readonly files: RegExp; readonly alsoWritten: readonly string[] }>
> = {
  typescript: { files: /\.(ts|tsx|mts|cts)$/, alsoWritten: ['ts'] },
};

/** What the `language` field names: a language, or nothing the framework can act on. */
export type LanguageRead =
  | { readonly kind: 'named'; readonly name: string }
  | { readonly kind: 'unclear'; readonly why: string };

/**
 * The language a field names (R-37). The first word is the name, in any case and whatever
 * follows it: "TypeScript in strict mode", "typescript (strict)" and "TS, strict" are all
 * `typescript`. A port's checks were all skipped because the whole field was compared with
 * `typescript`.
 *
 * A field is unclear, and refused, when its first word is not a name at all, or when it names a
 * language the checks are implemented for, by its name or a short name, anywhere but first, as
 * "strict TypeScript" and "strict TS" do: read as the language `strict`, every check would be
 * skipped without anyone deciding that.
 */
export const readLanguage = (field: string): LanguageRead => {
  const text = bare(field);
  // A version written against the name, as in `TypeScript5.7`, is not part of it.
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((w) => w.replace(/[\d.]+$/, ''))
    .filter((w) => w !== '');
  // The field's first word as written, which is the name of any language the checks are not
  // implemented for: `c#` and `objective-c` keep their spelling.
  const opening = text.toLowerCase().split(/[\s,;:()]+/)[0] ?? '';
  const first = /^[a-z]/.test(opening) ? (words[0] ?? '') : '';
  const example = 'such as `TypeScript in strict mode`';
  if (first === '') {
    return {
      kind: 'unclear',
      why:
        `'${text}' does not begin with the name of a language. Write the language first, ${example}: ` +
        'its first word picks the checks that run on the target',
    };
  }
  const checked = Object.keys(CHECKED_LANGUAGES);
  const names = (word: string): string | undefined =>
    checked.find((name) => name === word || CHECKED_LANGUAGES[name]?.alsoWritten.includes(word));
  const opensWith = names(first);
  if (opensWith !== undefined) return { kind: 'named', name: opensWith };
  // A short name counts too: `strict TS` names typescript as surely as `strict TypeScript` does.
  const later = words.slice(1).map(names).find((name) => name !== undefined);
  if (later !== undefined) {
    return {
      kind: 'unclear',
      why:
        `'${text}' names ${later}, but not as its first word, so nothing says whether ${later} is the ` +
        `target's language or only mentioned. Write the language first, ${example}. Read as ` +
        `'${first}', every check the mandate implies would be skipped`,
    };
  }
  return { kind: 'named', name: opening.replace(/\.$/, '') };
};

/**
 * Read the mandate's fields into a typed mandate, and say what is missing or inconsistent. A
 * field left as `[NEEDS DECISION]` is missing; a signature that is a delegation is refused.
 */
export const readMandate = (section: MandateSection): MandateRead => {
  if (section.kind === 'missing') {
    return {
      mandate: undefined,
      problems: [
        {
          field: 'section',
          message:
            `the target architecture has no '${MANDATE_HEADING}' section. The engineer's decisions about the ` +
            'target (its architecture style and layers, its error model, its type conventions, its stack and ' +
            'dependencies, and the state it must reach) are required, and signed by a person, before the bar is ' +
            'declared. Without them the builder chooses each one itself',
        },
      ],
    };
  }
  const f = section.fields;
  const problems: MandateProblem[] = [];
  const need = (field: MandateField): string => {
    const value = f[field];
    if (unanswered(value)) {
      problems.push({ field, message: `'${field}' is not answered: ${MANDATE_FIELDS[field]}` });
      return '';
    }
    return (value ?? '').trim();
  };

  const signed = need('signed');
  if (signed !== '') {
    const who = notAPerson(signed);
    if (who === 'delegated') {
      problems.push({
        field: 'signed',
        message:
          'is signed under a delegation. An agent may propose the target mandate; only a person decides it, ' +
          'so it is signed with a person\'s name',
      });
    } else if (who === 'nobody') {
      problems.push({
        field: 'signed',
        message: `'${signed}' names nobody. Only a person decides the target mandate, so it is signed with a person's name`,
      });
    }
  }

  const styleText = need('style');
  const layersText = need('layers');
  const dependsText = need('may-depend-on');

  const layers: Layer[] = [];
  for (const entry of listOf(layersText, ';')) {
    const m = /^(.+?)\s+at\s+(.+)$/i.exec(bare(entry));
    if (m === null) {
      problems.push({ field: 'layers', message: `'${entry}' is not '<name> at <path>'` });
      continue;
    }
    const notPath = pathProblem('layers', m[2]!);
    if (notPath !== undefined) problems.push({ field: 'layers', message: notPath });
    layers.push({ name: m[1]!.trim().toLowerCase(), path: normalisePath(m[2]!), mayDependOn: [] });
  }
  const names = new Set(layers.map((l) => l.name));
  const depends = new Map<string, readonly string[]>();
  for (const entry of listOf(dependsText, ';')) {
    const m = /^(.+?)\s+on\s+(.+)$/i.exec(bare(entry));
    if (m === null) {
      problems.push({ field: 'may-depend-on', message: `'${entry}' is not '<layer> on <a>, <b>' or '<layer> on nothing'` });
      continue;
    }
    const layer = m[1]!.trim().toLowerCase();
    const on = /^(nothing|none)$/i.test(m[2]!.trim()) ? [] : listOf(m[2]!, ',').map((x) => x.toLowerCase());
    for (const name of [layer, ...on]) {
      if (layersText !== '' && !names.has(name)) {
        problems.push({ field: 'may-depend-on', message: `names '${name}', which is not one of the layers` });
      }
    }
    depends.set(layer, on);
  }
  const withDepends = layers.map((l) => ({ ...l, mayDependOn: depends.get(l.name) ?? [] }));

  let style: ArchitectureStyle = { kind: 'other', name: styleText };
  if (/^hexagonal\b/i.test(styleText)) {
    const ports = need('ports');
    for (const required of ['domain', 'application', 'adapters']) {
      if (layersText !== '' && !names.has(required)) {
        problems.push({
          field: 'layers',
          message: `a hexagonal style has a '${required}' layer, and none is named. Name domain, application and adapters`,
        });
      }
    }
    const application = layers.find((l) => l.name === 'application');
    const notPath = ports === '' ? undefined : pathProblem('ports', ports);
    if (notPath !== undefined) {
      problems.push({ field: 'ports', message: notPath });
    } else if (ports !== '' && application !== undefined && !isUnder(normalisePath(ports), application.path)) {
      problems.push({
        field: 'ports',
        message:
          `'${bare(ports)}' is not inside the application layer, '${application.path}'. Ports are types in the application ` +
          'layer: write the path of the ports file, under that directory',
      });
    }
    style = { kind: 'hexagonal', ports: normalisePath(ports) };
  }

  const errorText = need('error-model');
  let errors: ErrorModel = { kind: 'other', text: errorText };
  if (/^result\b/i.test(errorText) || /\bResult\s*</.test(errorText)) {
    const type = bare(need('result-type')).replace(/<.*$/, '').trim();
    const helper = need('throw-helper');
    const notPath = helper === '' ? undefined : pathProblem('throw helper', helper);
    if (notPath !== undefined) problems.push({ field: 'throw-helper', message: notPath });
    errors = {
      kind: 'result',
      type,
      throwHelper: normalisePath(helper),
      mayThrow: need('may-still-throw'),
    };
  }

  const typesText = need('type-conventions');
  const types: TypeConvention = /type aliases?/i.test(typesText)
    ? { kind: 'type-aliases', text: typesText }
    : { kind: 'other', text: typesText };

  const languageAsWritten = need('language');
  const languageRead = languageAsWritten === '' ? undefined : readLanguage(languageAsWritten);
  if (languageRead?.kind === 'unclear') problems.push({ field: 'language', message: languageRead.why });
  const language = languageRead?.kind === 'named' ? languageRead.name : '';
  const stack = need('stack');
  const dependenciesAsWritten = need('allowed-dependencies');
  const depsRead = readAllowedDependencies(dependenciesAsWritten);
  for (const part of depsRead.unclear) {
    problems.push({
      field: 'allowed-dependencies',
      message:
        `cannot tell which words of '${part}' are packages. Put each package's specifier in backticks, such as ` +
        '`db-driver` or `npm:left-pad-ish@1.0.0`, and say the rest in words, or write none. A word read as a package by ' +
        'mistake allows it, and a package not read is refused everywhere it is imported',
    });
  }
  const dependencies = depsRead.allowed;

  const stateText = need('target-state');
  const state: TargetState = /^staging\b/i.test(stateText)
    ? { kind: 'staging', means: need('staging-means') }
    : { kind: 'other', text: stateText };

  return {
    mandate:
      problems.length === 0
        ? {
            signed,
            style,
            layers: withDepends,
            errors,
            types,
            language,
            languageAsWritten,
            stack,
            dependencies,
            dependenciesAsWritten,
            state,
          }
        : undefined,
    problems,
  };
};

/** The mandate when it can be built against, else undefined. */
export const mandateOf = (section: MandateSection): TargetMandate | undefined => readMandate(section).mandate;

/** The layer a path in the target lies in: the deepest whose directory holds it. */
export const layerOf = (layers: readonly Layer[], path: string): Layer | undefined =>
  layers
    .filter((l) => isUnder(path, l.path))
    .toSorted((a, b) => b.path.length - a.path.length)[0];
