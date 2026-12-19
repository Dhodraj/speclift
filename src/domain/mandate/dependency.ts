/**
 * Packages (R-38, R-63): what the target mandate allows, what an import names, and what the
 * target's own import map says a bare name stands for.
 *
 * A port's field read "`npm:left-pad-ish@1.0.0` to pad strings, and `npm:db-driver`
 * at the latest release, pinned ...", and was read as the packages
 * `npm:left-pad-ish@1.0.0`, `and` and `pinned`. The field's specifiers are read now, and its prose is
 * left alone.
 */

/** A package as a mandate or an import writes it: `[registry:]name[@version][/path]`. */
export type Specifier = {
  /** The registry before the colon, such as `npm` or `jsr`. Empty when none is named. */
  readonly registry: string;
  /** The package: `left-pad-ish`, or `@scope/name`. Lower case. */
  readonly name: string;
  /** The version after `@`, as written. Empty when none is given. */
  readonly version: string;
};

/** A package the mandate allows. With no version, any version of it is allowed. */
export type AllowedDependency = Specifier & {
  /** The specifier as the engineer wrote it. */
  readonly text: string;
};

const SPECIFIER =
  /^(?:([a-z][a-z0-9+.-]*):)?((?:@[a-z0-9][\w.~-]*\/)?[a-z0-9][\w.~-]*)(?:@([^\s/@]+))?(\/\S*)?$/i;

/** The specifier a text is, or undefined when it is not one: a path, an address, or prose. */
export const parseSpecifier = (text: string): (Specifier & { readonly path: string }) | undefined => {
  const m = SPECIFIER.exec(text.trim());
  if (m === null) return undefined;
  return { registry: (m[1] ?? '').toLowerCase(), name: m[2]!.toLowerCase(), version: m[3] ?? '', path: m[4] ?? '' };
};

/** A specifier the field may name: a package, with no path inside it, whose name opens with a letter. */
const asAllowed = (text: string): AllowedDependency | undefined => {
  const clean = text.trim().replace(/[.,;:]+$/, '');
  const s = parseSpecifier(clean);
  if (s === undefined || s.path !== '' || !/^@?[a-z]/.test(s.name)) return undefined;
  return { registry: s.registry, name: s.name, version: s.version, text: clean };
};

/** A token that can only be a specifier: it names a registry, a version or a scope. */
const marked = (d: AllowedDependency): boolean => d.registry !== '' || d.version !== '' || d.name.startsWith('@');

/** The field, or an entry of it, says there is no package. A name such as `no-case` is a package. */
const SAYS_NONE = /^(none|nothing|no)(?![\w-])/i;

export type DependenciesRead = {
  readonly allowed: readonly AllowedDependency[];
  /** Each part of the field whose packages could not be told from its prose. */
  readonly unclear: readonly string[];
};

/**
 * The packages an `allowed dependencies` field names.
 *
 * - With backticks, each backticked specifier is a package and everything else is prose.
 * - Without, the field is a list separated by commas: each entry is one specifier, with an
 *   optional note in brackets, or holds a token only a specifier can be, such as `npm:db-driver`.
 * - An entry of several plain words is unclear: nothing says which word is the package.
 */
export const readAllowedDependencies = (field: string): DependenciesRead => {
  const text = field.trim();
  const unique = (found: readonly AllowedDependency[]): readonly AllowedDependency[] => [
    ...new Map(found.map((d) => [`${d.registry}:${d.name}@${d.version}`, d] as const)).values(),
  ];
  const ticked = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
  if (ticked.length > 0) {
    // `none` in backticks says none, as it does without them. It is not a package.
    if (ticked.every((t) => SAYS_NONE.test(t.trim()))) return { allowed: [], unclear: [] };
    const found = ticked.map(asAllowed).filter((d): d is AllowedDependency => d !== undefined);
    return found.length > 0 ? { allowed: unique(found), unclear: [] } : { allowed: [], unclear: [text] };
  }
  if (SAYS_NONE.test(text)) return { allowed: [], unclear: [] };

  const allowed: AllowedDependency[] = [];
  const unclear: string[] = [];
  // A note in brackets may hold a comma of its own, so it goes before the split.
  const entries = text
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;]|\.\s+|\.$/)
    .map((e) => e.trim())
    .filter((e) => e !== '');
  for (const entry of entries) {
    if (SAYS_NONE.test(entry)) continue;
    const tokens = entry.split(/\s+/).filter((t, i) => !(i === 0 && /^(and|or)$/i.test(t)));
    const found = tokens.map(asAllowed);
    const only = tokens.length === 1 ? found[0] : undefined;
    const certain = found.filter((d): d is AllowedDependency => d !== undefined && marked(d));
    // `left-pad-ish@1.0.0 and db-driver`: a plain name joined to a specifier may be a package or a word, and
    // taking the specifier alone would drop it without a word.
    const joined = tokens.some((t, i) => {
      if (!/^(and|or)$/i.test(t)) return false;
      const [left, right] = [found[i - 1], found[i + 1]];
      return left !== undefined && right !== undefined && marked(left) !== marked(right);
    });
    if (only !== undefined) allowed.push(only);
    else if (certain.length > 0 && !joined) allowed.push(...certain);
    else unclear.push(entry);
  }
  return { allowed: unique(allowed), unclear };
};

/** How an allowed package reads in a rule: its specifier, and that any version will do when it names none. */
export const describeAllowed = (d: AllowedDependency): string =>
  d.version === '' ? `${d.text} at any version` : d.text;

/** What the mandate says about one package an import names. */
export type Judgement =
  | { readonly kind: 'allowed' }
  | { readonly kind: 'not-allowed' }
  /** The package is allowed, at the versions given and not at this one. */
  | { readonly kind: 'other-version'; readonly allowed: readonly string[] };

/**
 * Whether the mandate allows a package. It is matched by name, and by registry where both name
 * one. A version is compared only where both give one: an allowed package with no version
 * allows any, and an import whose version nothing states cannot be judged on it.
 */
export const judge = (allowed: readonly AllowedDependency[], s: Specifier): Judgement => {
  const named = allowed.filter(
    (a) => a.name === s.name && (a.registry === '' || s.registry === '' || a.registry === s.registry),
  );
  if (named.length === 0) return { kind: 'not-allowed' };
  if (s.version === '' || named.some((a) => a.version === '' || a.version === s.version)) return { kind: 'allowed' };
  return { kind: 'other-version', allowed: named.map((a) => a.version) };
};

/** One name the target gives a meaning to, and the file that says so. */
export type ImportMapEntry = {
  /** The bare name, or a prefix ending in `/`. */
  readonly key: string;
  /** What it stands for: a specifier, a path or an address. */
  readonly target: string;
  /** The file it was read from, relative to the target. */
  readonly from: string;
  /**
   * The package it stands for, where the file states it outright: a manifest's dependency is the
   * package it names at the range it gives, whatever the range is written with.
   */
  readonly package?: Specifier;
};

export type ImportMap = {
  readonly entries: readonly ImportMapEntry[];
  /** Manifests that are there and could not be read, so nothing was resolved through them. */
  readonly unreadable: readonly string[];
};

/** JSON with `//` and block comments taken out, outside strings, so a commented manifest still parses. */
const withoutComments = (text: string): string => {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
};

/** A comma before a closing bracket, outside strings, which a manifest with comments may carry. */
const withoutTrailingCommas = (text: string): string => {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (ch === ',' && /^\s*[}\]]/.test(text.slice(i + 1))) {
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
};

/** The object a manifest holds, or undefined when it cannot be read as one. */
const objectIn = (text: string): Readonly<Record<string, unknown>> | undefined => {
  try {
    const parsed: unknown = JSON.parse(withoutTrailingCommas(withoutComments(text)));
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
};

const stringsOf = (value: unknown): readonly (readonly [string, string])[] =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as const] : []))
    : [];

/** The manifests read at the target's root, in the order their entries win. */
const IMPORT_MAP_FILES = ['deno.json', 'deno.jsonc'];
const PACKAGE_MANIFEST = 'package.json';
const MANIFEST_SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

/**
 * What the target says its bare import names stand for: the `imports` of a `deno.json` at its
 * root, then the dependency lists of a `package.json` there. An entry read first wins.
 */
export const importMapOf = (files: readonly { readonly path: string; readonly text: string }[]): ImportMap => {
  const at = (path: string): string | undefined => files.find((f) => f.path === path)?.text;
  const entries: ImportMapEntry[] = [];
  const unreadable: string[] = [];
  for (const path of IMPORT_MAP_FILES) {
    const text = at(path);
    if (text === undefined) continue;
    const parsed = objectIn(text);
    if (parsed === undefined) unreadable.push(path);
    else for (const [key, target] of stringsOf(parsed['imports'])) entries.push({ key, target, from: path });
  }
  const manifest = at(PACKAGE_MANIFEST);
  if (manifest !== undefined) {
    const parsed = objectIn(manifest);
    if (parsed === undefined) unreadable.push(PACKAGE_MANIFEST);
    for (const section of parsed === undefined ? [] : MANIFEST_SECTIONS) {
      for (const [key, range] of stringsOf(parsed?.[section])) {
        // `npm:other@1` names another package. Anything else is a range of the package named,
        // taken as written: a range may hold spaces, so it is not read back out of a string.
        const aliased = /^(npm|jsr):/i.test(range) ? parseSpecifier(range) : undefined;
        entries.push({
          key,
          target: aliased === undefined ? `npm:${key}@${range}` : range,
          from: PACKAGE_MANIFEST,
          package:
            aliased === undefined
              ? { registry: 'npm', name: key.toLowerCase(), version: range }
              : { registry: aliased.registry, name: aliased.name, version: aliased.version },
        });
      }
    }
  }
  return { entries, unreadable };
};

export type ResolvedImport = {
  /** What the import stands for once the map is applied. The import itself when nothing maps it. */
  readonly spec: string;
  /** The file whose entry mapped it, or empty. */
  readonly via: string;
  /** The package it stands for, where the entry that mapped it states one. */
  readonly package?: Specifier;
};

/** An import as the target's import map resolves it. The longest matching name wins. */
export const resolveImport = (map: ImportMap, spec: string): ResolvedImport => {
  if (spec.startsWith('.') || spec.startsWith('/')) return { spec, via: '' };
  const hit = map.entries
    .filter((e) => spec === e.key || spec.startsWith(e.key.endsWith('/') ? e.key : `${e.key}/`))
    .toSorted((a, b) => b.key.length - a.key.length)[0];
  if (hit === undefined) return { spec, via: '' };
  return hit.package === undefined
    ? { spec: `${hit.target}${spec.slice(hit.key.length)}`, via: hit.from }
    : { spec: hit.target, via: hit.from, package: hit.package };
};
