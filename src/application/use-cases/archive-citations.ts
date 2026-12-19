/**
 * Move the citations with the move. `archive` renames `<record>/moves/<id>` to
 * `<record>/archive/<id>`, and every record that cited the old path is rewritten in the same step,
 * so no citation is left dangling and nothing has to refuse one later (R-70, R-27).
 */
import { describe, rewriteMoveCitations } from '../../domain/index.ts';
import type { FileStore, Layout } from '../ports.ts';

export type CitationDeps = {
  readonly files: FileStore;
  readonly layout: Layout;
};

export type CitationsRewritten = {
  /** The record files that were rewritten, by path. Empty when nothing cited the move. */
  readonly files: readonly string[];
  readonly instances: number;
  /** A record that could not be read or written. The move is closed either way. */
  readonly problems: readonly string[];
};

/**
 * The four documents the declaration's version is computed from. Rewriting one changes that
 * version, which is a `declare` warning and a `gate` error until an amendment records the new one
 * (`declarationVersion`, `src/adapters/markdown/codec.ts`; `staleness`,
 * `src/domain/amendment/amendment.ts`). Closing a move does not amend the declaration, so a
 * citation in one of these is left as it is and reported.
 */
const declarationDocuments = ['project.md', 'architecture.md', 'mappings.md', 'discovery.md'];

/** The last segment of a layout path, so the two segments a citation carries come from the layout. */
const segmentOf = (path: string): string => path.split(/[\\/]/).at(-1) ?? path;

/**
 * Every `.md` at any depth under `directory`. Markdown only. A `.log` is a transcript of what a
 * command printed, and rewriting one would make the record say something else.
 *
 * `listDirectories` returns only entries whose `isDirectory()` is true, which a symbolic link is
 * not, so the recursion cannot follow a link back to an ancestor (R-70).
 */
const markdownUnder = (deps: CitationDeps, directory: string, into: string[]): void => {
  const files = deps.files.listFiles(directory, '.md');
  if (files.ok) for (const name of files.value) into.push(deps.files.join(directory, name));
  const directories = deps.files.listDirectories(directory);
  if (directories.ok) {
    for (const name of directories.value) markdownUnder(deps, deps.files.join(directory, name), into);
  }
};

/**
 * The records that can cite a move. The record folder's own documents are swept one level deep,
 * so a folder the framework does not own is left alone. In a port a checksum file covers
 * `captures/`, and `snapshots/` holds copies of the target that stay as they were copied. Under
 * `contracts/`, `evidence/`, `moves/` and `archive/` the sweep goes all the way down, because a
 * port keeps a move's report in a subdirectory of the move.
 */
export const recordsThatCiteMoves = (deps: CitationDeps): readonly string[] => {
  const paths: string[] = [];
  const root = deps.files.listFiles(deps.layout.root, '.md');
  if (root.ok) {
    for (const name of root.value) {
      if (!declarationDocuments.includes(name)) paths.push(deps.files.join(deps.layout.root, name));
    }
  }
  for (const directory of [deps.layout.contracts, deps.layout.evidence, deps.layout.moves, deps.layout.archive]) {
    markdownUnder(deps, directory, paths);
  }
  return paths;
};

/**
 * Rewrite every citation of the archived move's old directory to its new one. Run after the
 * rename, so the move's own records are swept at the path they now sit in.
 *
 * Reading or writing one record can fail without the move being any less closed. A failure is
 * collected and reported rather than returned as an error, which is what the snapshot and the
 * ledger sync after the rename already do (R-70).
 */
export const rewriteCitationsOfArchived = (
  deps: CitationDeps,
  moveDirName: string,
): CitationsRewritten => {
  const from = `${segmentOf(deps.layout.moves)}/${moveDirName}`;
  const to = `${segmentOf(deps.layout.archive)}/${moveDirName}`;
  const files: string[] = [];
  const problems: string[] = [];
  let instances = 0;

  for (const path of recordsThatCiteMoves(deps)) {
    const text = deps.files.read(path);
    if (!text.ok) {
      problems.push(`${deps.files.relative(path)} could not be read: ${describe(text.error)}`);
      continue;
    }
    const rewrite = rewriteMoveCitations(text.value, from, to);
    if (rewrite.instances === 0) continue;
    const saved = deps.files.write(path, rewrite.text);
    if (!saved.ok) {
      problems.push(`${deps.files.relative(path)} could not be written: ${describe(saved.error)}`);
      continue;
    }
    files.push(path);
    instances += rewrite.instances;
  }

  return { files, instances, problems };
};
