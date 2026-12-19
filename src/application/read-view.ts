/**
 * Assemble the read model the domain rules work from. This is the only place that knows which file
 * holds what.
 */
import { loadLedger } from './ledger-store.ts';
import {
  normalisePath,
  asInvariant,
  contractId as asContractId,
  mandateOf,
  mandateRules,
  MANDATE_HEADING,
  STAGING_FILE,
  emptyConfidence,
  emptyScan,
  isCodeFile,
  REPORT_FILE,
  scanText,
  emptyEvolvability,
  emptyLedger,
  capturesNamed,
  filesNamed,
  lineCount,
  emptyLog,
  moveId as asMoveId,
  type ContractId,
  type Diagnostic,
  type MoveWithDelta,
  type PortView,
  type StagingDoc,
  type TargetFile,
  type TargetScan,
} from '../domain/index.ts';
import type { ArtefactCodec, FileStore, Layout, MoveSource } from './ports.ts';
import { isThisPackage } from './record-folder.ts';

export type ViewDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
};

const textOf = (files: FileStore, path: string): string => {
  const r = files.read(path);
  return r.ok ? r.value : '';
};

export const contractPath = (deps: ViewDeps, id: string): string =>
  deps.files.join(deps.layout.contracts, `${id}.md`);

export const listContractIds = (deps: ViewDeps): readonly ContractId[] => {
  const r = deps.files.listFiles(deps.layout.contracts, '.md');
  return r.ok ? r.value.map((name) => asContractId(name.replace(/\.md$/, ''))).sort() : [];
};

const moveSources = (deps: ViewDeps): readonly MoveSource[] => {
  const { files, layout } = deps;
  const read = (base: string, dir: string, archived: boolean): MoveSource => ({
    id: asMoveId(dir),
    contract: asContractId(dir.replace(/^\d{3}-/, '')),
    archived,
    brief: textOf(files, files.join(base, dir, 'brief.md')),
    plan: textOf(files, files.join(base, dir, 'plan.md')),
    tasks: textOf(files, files.join(base, dir, 'tasks.md')),
    evidence: textOf(files, files.join(base, dir, 'evidence.md')),
    declaration: textOf(files, files.join(base, dir, 'declaration.md')),
  });

  const open = files.listDirectories(layout.moves);
  const done = files.listDirectories(layout.archive);
  return [
    ...(open.ok ? open.value.map((d) => read(layout.moves, d, false)) : []),
    ...(done.ok ? done.value.map((d) => read(layout.archive, d, true)) : []),
  ];
};

/**
 * A move's directory name from what a person typed: `004-card_check`, or a path to it such as
 * `speclift/moves/004-card_check/`, which the help shows as `<move-dir>`.
 */
export const moveName = (typed: string): string =>
  typed.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) ?? typed;

export const moveDirectory = (deps: ViewDeps, id: string, archived: boolean): string =>
  deps.files.join(archived ? deps.layout.archive : deps.layout.moves, id);

const isAbsolute = (path: string): boolean => /^([A-Za-z]:)?[\\/]/.test(path);

/** The declared target as a path, or undefined when `project.md` declares none. */
export const resolveTarget = (deps: ViewDeps, declared: string): string | undefined => {
  const d = declared.trim();
  if (d === '' || /NEEDS/.test(d)) return undefined;
  if (isAbsolute(d)) return d;
  const relative = d.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  return relative === '' || relative === '.' ? deps.layout.cwd : deps.files.join(deps.layout.cwd, relative);
};

/**
 * A file of the declared source, by its name as a source path writes it (R-21): under the
 * source's directory, or written from the port's directory and lying inside the source. Undefined
 * when the source is not declared or holds no such file.
 */
export const readSourceFile = (deps: ViewDeps, declared: string, file: string): string | undefined => {
  const source = declared.replace(/`/g, '').trim().replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  if (source === '' || /NEEDS/.test(source)) return undefined;
  const root = isAbsolute(source) ? source : deps.files.join(deps.layout.cwd, source);
  if (isOneFile(deps, root)) return sameFile(deps, sourceFileNamed(deps, root, file), root) ? readText(deps, root) : undefined;
  const places = isAbsolute(file) ? [file] : [deps.files.join(root, file), deps.files.join(deps.layout.cwd, file)];
  for (const place of places) {
    if (!lexical(place).startsWith(`${lexical(root)}/`)) continue;
    if (!lexical(deps.files.realPath(place)).startsWith(`${lexical(deps.files.realPath(root))}/`)) continue;
    const text = deps.files.read(place);
    if (text.ok) return text.value;
  }
  return undefined;
};

/**
 * Whether the declared source is one file, such as a WSDL, rather than a folder. It holds only
 * itself: looked for under it as a folder, no path through it could be found (R-25).
 */
const isOneFile = (deps: ViewDeps, root: string): boolean => deps.files.read(root).ok;

/** Where a file named in the record lands, when the source is one file: by its own name, or from the port's directory. */
const sourceFileNamed = (deps: ViewDeps, root: string, file: string): string =>
  isAbsolute(file) ? file : file === (root.split('/').at(-1) ?? '') ? root : deps.files.join(deps.layout.cwd, file);

/** Whether two paths are one file, by their spelling and by where they land. */
const sameFile = (deps: ViewDeps, a: string, b: string): boolean =>
  lexical(a) === lexical(b) || lexical(deps.files.realPath(a)) === lexical(deps.files.realPath(b));

const readText = (deps: ViewDeps, path: string): string | undefined => {
  const text = deps.files.read(path);
  return text.ok ? text.value : undefined;
};

/** How many lines each file has, of those the source paths name and the declared source holds. */
export const sourceLinesOf = (
  deps: ViewDeps,
  declared: string,
  files: readonly string[],
): Readonly<Record<string, number>> => {
  const out: Record<string, number> = {};
  for (const file of new Set(files)) {
    const text = readSourceFile(deps, declared, file);
    if (text !== undefined) out[file] = lineCount(text);
  }
  return out;
};

/** A path with its `.` and `..` segments worked out, so where it lands can be compared by text. */
const lexical = (path: string): string => {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return `${/^[\\/]/.test(path) ? '/' : ''}${out.join('/')}`;
};

/**
 * A file of the port, as evidence cites it (R-27, R-24): as written under the port's
 * directory, under the record folder, where captures are kept, or under the declared source. A name
 * that lands outside all three is not the port's evidence, whether it is absolute or climbs out
 * with `..`: `read /etc/hosts:1` calibrated a check (R-91). Undefined when no such file.
 */
export const readPortFile = (deps: ViewDeps, declared: string, file: string): string | undefined => {
  const source = declared.replace(/`/g, '').trim().replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  const sourceAt = source === '' || /NEEDS/.test(source) ? undefined : isAbsolute(source) ? source : deps.files.join(deps.layout.cwd, source);
  const roots = [deps.layout.cwd, deps.layout.root, ...(sourceAt === undefined ? [] : [sourceAt])];
  // A source declared as one file is evidence by itself, named by its file name (R-25).
  const oneFile = sourceAt !== undefined && isOneFile(deps, sourceAt) ? sourceAt : undefined;
  // By its name, and by where it lands once links are followed: a link inside the port that
  // points out of it is not the port's evidence either (R-91).
  const under = (place: string, root: string): boolean => lexical(place).startsWith(`${lexical(root)}/`);
  const inside = (place: string): boolean =>
    (oneFile !== undefined && sameFile(deps, place, oneFile)) ||
    (roots.some((root) => under(place, root)) &&
      roots.some((root) => under(deps.files.realPath(place), deps.files.realPath(root))));
  const places = isAbsolute(file)
    ? [file]
    : [...roots.map((root) => deps.files.join(root, file)), ...(oneFile === undefined ? [] : [sourceFileNamed(deps, oneFile, file)])];
  for (const place of places) {
    if (!inside(place)) continue;
    const text = deps.files.read(place);
    if (text.ok) return text.value;
  }
  return undefined;
};

/** The captures, of those named, that are files in the port (R-24). */
export const capturesFound = (deps: ViewDeps, declared: string, named: readonly string[]): readonly string[] =>
  [...new Set(named)].filter((file) => readPortFile(deps, declared, file) !== undefined);

/**
 * What lies inside the target's directory and is not the target (ADR-0006), as absolute paths and
 * as the names at its top. One rule for every reader of the target: the scan, a snapshot, a
 * restore and the mandate's commands. With the target at the repository's root, the app sits
 * beside the record, the source, the pinned tool and the docs, and each reader keeping its own
 * list let a restore move the tool and the source aside and the scan read docs as code.
 */
export type TargetBounds = {
  readonly root: string;
  /** Absolute paths inside the target that no reader enters. */
  readonly leftOut: readonly string[];
  /** The same, relative to the target, in full: `legacy/lending`, not `legacy`. */
  readonly names: readonly string[];
  /**
   * Where each left-out thing really is, inside the target or not. A link in the app that lands
   * in one of them is left out too: a link at the root to the source let the scan read the source
   * as target code (ADR-0006, R-93).
   */
  readonly realLeftOut: readonly string[];
  /** Where a path really lands. */
  readonly realOf: (path: string) => string;
};

/**
 * The entry an `ignore` name names, in that entry's spelling. A name that differs only in case is
 * matched only where the disk itself finds it by that spelling, that is, a disk that ignores case;
 * on one that tells case apart the name stands as written (ADR-0006, R-93).
 */
export const matchIgnored = (deps: ViewDeps, root: string, entries: readonly string[], name: string): string => {
  if (entries.includes(name)) return name;
  if (!deps.files.exists(deps.files.join(root, name))) return name;
  return entries.find((e) => e.toLowerCase() === name.toLowerCase()) ?? name;
};

/** The agent command directories `speclift agents install` writes into, at the top of a repository. */
const AGENT_ROOTS: readonly string[] = ['.claude', '.cursor', '.agents'];

export const targetBounds = (
  deps: ViewDeps,
  project: { readonly targetPath: string; readonly targetIgnore: readonly string[]; readonly source: { readonly path: string } },
): TargetBounds | undefined => {
  const root = resolveTarget(deps, project.targetPath);
  if (root === undefined) return undefined;
  const top = lexical(root);
  // Compared by where a path lands, not how it is spelled: a root or a source written through a
  // link, such as /tmp for /private/tmp, was once taken for somewhere else, and a snapshot
  // copied the record into itself (ADR-0006, R-93).
  const realTop = lexical(deps.files.realPath(root));
  const underRoot = (path: string): string | undefined => {
    const real = lexical(deps.files.realPath(path));
    return real.startsWith(`${realTop}/`) ? lexical(deps.files.join(root, real.slice(realTop.length + 1))) : undefined;
  };
  const source = project.source.path.replace(/`/g, '').trim().replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  const sourceDir =
    source === '' || /NEEDS/.test(source) ? undefined : isAbsolute(source) ? source : deps.files.join(deps.layout.cwd, source);
  // Located wherever they are declared or run from: the record, the source, the running tool.
  const located = [deps.layout.root, deps.layout.snapshots, sourceDir, deps.layout.tool]
    .filter((p): p is string => p !== undefined)
    .map(underRoot)
    .filter((p): p is string => p !== undefined);
  // Named at the top of the target: version control, installed packages, the agent commands,
  // and what `ignore` lists. A name starting with `.` that the app owns, such as `.github` or
  // `.gitignore`, stays the app's.
  const listed = deps.files.listEntries(root);
  const entries = listed.ok ? listed.value : [];
  const asListed = (n: string): string => matchIgnored(deps, root, entries, n);
  // A copy of this package pinned at the top of the target is never the app, whichever copy runs:
  // a restore run from another copy once reverted the pinned one (ADR-0006, R-93).
  const pinned = entries.filter((e) => {
    const manifest = deps.files.read(deps.files.join(root, e, 'package.json'));
    return manifest.ok && isThisPackage(manifest.value);
  });
  const named = ['.git', 'node_modules', ...AGENT_ROOTS, ...pinned, ...project.targetIgnore.map(asListed)].map((n) =>
    lexical(deps.files.join(root, n)),
  );
  const leftOut = [...new Set([...located, ...named])].filter((p) => p !== top);
  const names = leftOut.map((p) => p.slice(top.length + 1));
  const realOf = (path: string): string => lexical(deps.files.realPath(path));
  // The record, the source and the running tool are followed to where they are. A name left out at
  // the top is the entry itself and is not followed: `vendor -> domain` under `ignore` once took
  // the whole domain layer out of the scan (R-64).
  const followed = [deps.layout.root, sourceDir, deps.layout.tool, ...located]
    .filter((p): p is string => p !== undefined)
    .map(realOf);
  const asEntries = named.map((p) => lexical(`${realTop}/${p.slice(top.length + 1)}`));
  const realLeftOut = [
    ...new Set(
      [...followed, ...asEntries]
        // A path that holds the target, such as a source declared as `..` or a port inside the
        // checkout that runs `speclift`, cannot be left out of it: everything would be (ADR-0006, R-93).
        .filter((p) => p !== realTop && !realTop.startsWith(`${p}/`)),
    ),
  ];
  return { root, leftOut, names, realLeftOut, realOf };
};

/**
 * Whether a path is one of the left-out ones or lies inside one, by its spelling or by where it
 * lands: a link in the app that lands in the source or the record is left out with them.
 */
export const isLeftOut = (bounds: TargetBounds, path: string): boolean => {
  const within = (p: string, list: readonly string[]): boolean => list.some((l) => p === l || p.startsWith(`${l}/`));
  return within(lexical(path), bounds.leftOut) || within(bounds.realOf(path), bounds.realLeftOut);
};

/** Whether a path holds a left-out one inside it, so moving it would move that too. */
export const holdsLeftOut = (bounds: TargetBounds, path: string): boolean => {
  const p = lexical(path);
  return bounds.leftOut.some((l) => l.startsWith(`${p}/`));
};

/** What is never read in the target: what its bounds leave out, any name starting with `.`, and the report. */
const skipped = (bounds: TargetBounds, path: string, name: string): boolean =>
  isLeftOut(bounds, path) ||
  name.startsWith('.') ||
  name === 'node_modules' ||
  // The report is written at the target's root only; a file of that name elsewhere is the app's.
  lexical(path) === lexical(`${bounds.root}/${REPORT_FILE}`);

/**
 * Whether a path the mandate names holds something for the scan to read: a file or a link under a
 * name the scan does not skip. A layer holding only `.gitkeep`, empty folders or `node_modules` is
 * not built yet; counted as holding files, it was refused as read nothing (R-64). The path
 * itself is followed when it is a link, since the refusal is about that link.
 */
const holdsScanned = (deps: ViewDeps, bounds: TargetBounds, path: string): boolean => {
  if (deps.files.read(path).ok) return true;
  const within = (dir: string): boolean => {
    const entries = deps.files.listEntries(dir);
    if (!entries.ok) return false;
    const realDir = bounds.realOf(dir);
    return entries.value.some((name) => {
      if (name.startsWith('.') || name === 'node_modules') return false;
      const at = deps.files.join(dir, name);
      // A link inside the layer is not followed by the scan, so it holds code the rules never saw.
      if (bounds.realOf(at) !== lexical(`${realDir}/${name}`)) return true;
      return deps.files.read(at).ok || within(at);
    });
  };
  return within(path);
};

/**
 * Of the dot-named entries the scan skipped, those inside a path the mandate names that are or hold
 * code its rules would read. Code kept in `domain/.internal/` was never checked, and nothing said so
 * (R-64, ADR-0006). Taken from the scan, so a layer is not walked twice, and what the target's bounds
 * leave out is not named (R-64). No inner link is followed, and `node_modules` is not the app's.
 */
const hiddenCode = (deps: ViewDeps, bounds: TargetBounds, dotNamed: readonly string[], path: string, language: string): readonly string[] => {
  const isCode = (at: string, name: string): boolean => {
    if (isCodeFile(language, name) && deps.files.read(at).ok) return true;
    const entries = deps.files.listEntries(at);
    if (!entries.ok) return false;
    const realAt = bounds.realOf(at);
    return entries.value.some((n) => {
      const inner = deps.files.join(at, n);
      return n !== 'node_modules' && bounds.realOf(inner) === lexical(`${realAt}/${n}`) && isCode(inner, n);
    });
  };
  return dotNamed.filter(
    (d) => d.startsWith(`${path}/`) && isCode(deps.files.join(bounds.root, d), d.split('/').at(-1) ?? d),
  );
};

/**
 * Every `confidence: C-n` tag and gap marker in the target's files (R-54, R-55, R-56). A directory is
 * whatever cannot be read as a file, so the walk needs nothing from the store but reads and
 * listings.
 */
export const scanTarget = (deps: ViewDeps, bounds: TargetBounds | undefined): TargetScan => {
  if (bounds === undefined) return emptyScan();
  const { root } = bounds;
  const top = deps.files.listEntries(root);
  if (!deps.files.exists(root) && !(top.ok && top.value.length > 0)) return emptyScan();
  const tags: TargetScan['tags'][number][] = [];
  const markers: TargetScan['markers'][number][] = [];
  const read: TargetFile[] = [];
  const unreadable: string[] = [];
  const dotNamed: string[] = [];
  // A link that lands outside the target is not the target's, and a directory already read is not
  // read again: a link to `.` sent the scan round until it ran out of memory (ADR-0006, R-93).
  const realRoot = bounds.realOf(root);
  const seen = new Set<string>();
  const walk = (dir: string, prefix: string): void => {
    const realDir = bounds.realOf(dir);
    if (seen.has(realDir)) return;
    seen.add(realDir);
    const entries = deps.files.listEntries(dir);
    if (!entries.ok) return;
    for (const name of entries.value) {
      const path = deps.files.join(dir, name);
      if (skipped(bounds, path, name)) {
        // Said by the mandate's checks when it holds code in a layer (R-64, ADR-0006).
        if (name.startsWith('.') && !isLeftOut(bounds, path) && bounds.realOf(path) === lexical(`${realDir}/${name}`)) {
          dotNamed.push(`${prefix}${name}`);
        }
        continue;
      }
      // A link is not followed: whatever it lands on inside the target is read under its own
      // name, and what lies outside is not the target's. Followed, a link to a mandate layer
      // could take the layer's files under another name, and the layer's check passed with
      // nothing read (ADR-0006, R-93).
      const lands = bounds.realOf(path);
      if (lands !== lexical(`${realDir}/${name}`)) continue;
      if (lands !== realRoot && !lands.startsWith(`${realRoot}/`)) continue;
      const text = deps.files.read(path);
      if (text.ok) {
        const found = scanText(`${prefix}${name}`, text.value);
        tags.push(...found.tags);
        markers.push(...found.markers);
        read.push({ path: `${prefix}${name}`, text: text.value });
      } else if (deps.files.listEntries(path).ok) {
        walk(path, `${prefix}${name}/`);
      } else {
        // Neither a file it could read nor a directory it could list: said, not skipped (R-64).
        unreadable.push(`${prefix}${name}`);
      }
    }
  };
  walk(root, '');
  const files = read.toSorted((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return {
    exists: true,
    tags,
    markers,
    files,
    version: deps.codec.version(files.map((f) => `${f.path}\u0000${f.text}`).join('\u0000')),
    unreadable: unreadable.toSorted(),
    dotNamed: dotNamed.toSorted(),
  };
};

/** The target's `STAGING.md`, or undefined when there is none (R-65). */
const stagingDoc = (deps: ViewDeps, declared: string): StagingDoc | undefined => {
  const root = resolveTarget(deps, declared);
  if (root === undefined) return undefined;
  const text = deps.files.read(deps.files.join(root, STAGING_FILE));
  return text.ok ? deps.codec.decodeStagingDoc(text.value) : undefined;
};

export const readView = (deps: ViewDeps): PortView => {
  const { files, codec, layout } = deps;
  const diagnostics: Diagnostic[] = [];

  const projectText = textOf(files, layout.project);
  const project = codec.decodeProject(projectText);
  diagnostics.push(...project.diagnostics);

  const contracts = listContractIds(deps).map((id) => {
    const decoded = codec.decodeContract(id, textOf(files, contractPath(deps, id)));
    diagnostics.push(...decoded.diagnostics);
    return decoded.value;
  });

  const ledgerExists = files.exists(layout.ledger);
  const ledger = ledgerExists ? loadLedger(deps, textOf(files, layout.ledger)) : emptyLedger();

  const moves: readonly MoveWithDelta[] = moveSources(deps).map((source) => {
    const dir = moveDirectory(deps, source.id, source.archived);
    const deltaText = textOf(files, files.join(dir, 'behaviour-delta.md'));
    return {
      move: codec.decodeMove(source),
      delta: deltaText === '' ? undefined : codec.decodeDelta(deltaText, source.contract),
      briefCarriesRule: codec.briefCarriesRule(source.brief),
      briefCases: codec.briefCases(source.brief),
      archived: source.archived,
    };
  });

  const evolvabilityText = textOf(files, layout.evolvability);
  const mappingsText = textOf(files, layout.mappings);
  const discoveryText = textOf(files, layout.discovery);
  const amendmentsText = textOf(files, layout.amendments);

  const architectureText =
    textOf(files, files.join(layout.cwd, project.value.architecturePath)) ||
    textOf(files, layout.architecture);

  // The target mandate's rules join the declared ones (ADR-0005, R-36, R-62), so each is synced, calibrated,
  // briefed and checked like any structural rule.
  const mandate = codec.decodeMandate(architectureText);
  const decided = mandateOf(mandate);
  const bounds = targetBounds(deps, project.value);
  const scan = scanTarget(deps, bounds);
  const leftOutNames = bounds?.names ?? [];
  const derived = decided === undefined ? [] : mandateRules(decided, project.value.targetPath).map(asInvariant);

  return {
    // Everything a move is built against, not project.md alone (ADR-0004).
    project: {
      ...project.value,
      invariants: [...project.value.invariants, ...derived],
      version: codec.declarationVersion({
        project: projectText,
        architecture: architectureText,
        mappings: mappingsText,
        discovery: discoveryText,
      }),
    },
    contracts,
    moves,
    ledger,
    ledgerExists,
    evolvability:
      evolvabilityText === '' ? emptyEvolvability() : codec.decodeEvolvability(evolvabilityText),
    mappings: mappingsText === '' ? [] : codec.decodeMappings(mappingsText),
    additions: codec.decodeAdditions(textOf(files, layout.additions)),
    results: codec.decodeResults(textOf(files, files.join(layout.evidence, 'results.md'))),
    questions: codec.decodeQuestions(textOf(files, layout.questions)),
    discoveries: discoveryText === '' ? [] : codec.decodeDiscovery(discoveryText),
    amendments: amendmentsText === '' ? emptyLog() : codec.decodeAmendments(amendmentsText),
    confidence: files.exists(layout.confidence)
      ? codec.decodeConfidence(textOf(files, layout.confidence))
      : emptyConfidence(),
    target: scan,
    mandatePaths:
      decided === undefined || bounds === undefined
        ? []
        : [
            ...decided.layers.map((l) => ({ kind: 'layer' as const, path: l.path })),
            ...(decided.style.kind === 'hexagonal' ? [{ kind: 'ports' as const, path: decided.style.ports }] : []),
            ...(decided.errors.kind === 'result' ? [{ kind: 'throw-helper' as const, path: decided.errors.throwHelper }] : []),
          ]
            .map((p) => ({ ...p, path: normalisePath(p.path) }))
            .filter((p) => p.path !== '')
            .map(({ kind, path }) => {
              const top = files.listEntries(bounds.root);
              return {
                kind,
                path,
                topEntry: matchIgnored(deps, bounds.root, top.ok ? top.value : [], path.split('/')[0] ?? path),
                holds: holdsScanned(deps, bounds, files.join(bounds.root, path)),
                hidden: hiddenCode(deps, bounds, scan.dotNamed, path, decided.language),
                read: scan.files.some((f) => f.path === path || f.path.startsWith(`${path}/`)),
              };
            }),
    targetLeftOut: leftOutNames,
    targetIgnoreMissing:
      bounds === undefined
        ? []
        : project.value.targetIgnore.filter((n) => {
            const top = files.listEntries(bounds.root);
            return !(top.ok ? top.value : []).includes(matchIgnored(deps, bounds.root, top.ok ? top.value : [], n));
          }),
    targetIgnoreMatched:
      bounds === undefined
        ? project.value.targetIgnore
        : project.value.targetIgnore.map((n) => {
            const top = files.listEntries(bounds.root);
            return matchIgnored(deps, bounds.root, top.ok ? top.value : [], n);
          }),
    sourceLines: sourceLinesOf(
      deps,
      project.value.source.path,
      contracts.flatMap((c) => filesNamed(c.paths)),
    ),
    pathCaptures: capturesFound(
      deps,
      project.value.source.path,
      contracts.flatMap((c) => capturesNamed(c.paths)),
    ),
    architectureExists:
      project.value.architecturePath !== '' &&
      (files.exists(files.join(layout.cwd, project.value.architecturePath)) ||
        files.exists(layout.architecture)),
    // The mandate's own open fields are refused at declare, by name.
    architectureOpen: codec.openDecisions(codec.withoutSection(architectureText, MANDATE_HEADING)),
    architectureText,
    mandate,
    staging: {
      doc: stagingDoc(deps, project.value.targetPath),
      runs: codec.decodeSmokeRuns(textOf(files, layout.staging)),
    },
    decodeDiagnostics: diagnostics,
  };
};
