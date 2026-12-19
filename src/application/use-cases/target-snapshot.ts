/**
 * Copies of the target, for a port where git is not available (ADR-0003, R-92). `speclift archive` takes
 * one named for the move it closed, so a failed attempt on the next move can be reverted to the
 * target as it stood when the last move closed. Nothing here deletes a file: a restore moves
 * what the target held aside, into the snapshots directory, before copying the snapshot in.
 */
import { err, notFound, ok, refused, type PortError, type Result } from '../../domain/index.ts';
import type { Clock } from '../ports.ts';
import { holdsLeftOut, isLeftOut, readView, resolveTarget, targetBounds, type TargetBounds, type ViewDeps } from '../read-view.ts';

export type SnapshotDeps = ViewDeps & { readonly clock: Clock };

/**
 * Whether the target lies in a git repository: a `.git` at its directory or any directory above
 * it, as in a repository that holds the app in a subfolder. Git reverts a failed attempt with its
 * history, so such a target takes no snapshot and restores none (ADR-0007). It is judged from where
 * the target lands, not from the port: a port in git whose target lay outside it took no snapshot,
 * and git did not hold the target either (R-94, ADR-0007).
 */
export const inGitRepository = (deps: ViewDeps, target: string): boolean => {
  let dir = deps.files.realPath(target).replace(/\/+$/, '');
  for (;;) {
    if (deps.files.exists(deps.files.join(dir, '.git'))) return true;
    const cut = dir.lastIndexOf('/');
    if (cut <= 0) return deps.files.exists('/.git');
    dir = dir.slice(0, cut);
  }
};

const GIT_REFUSAL = (doing: 'snapshot' | 'restore'): PortError =>
  refused(
    `the target is in a git repository, so it takes no ${doing === 'snapshot' ? 'snapshot' : 'snapshot back'}: git keeps the target's history.`,
    doing === 'snapshot'
      ? 'Commit the target where a snapshot would have been taken.'
      : 'Revert a failed attempt with git: `git restore` or `git checkout` the target, then start the next attempt.',
  );

/** Where the declared target is, or a refusal when none is declared. */
export const targetDirectory = (deps: ViewDeps): Result<string, PortError> => {
  const found = resolveTarget(deps, readView(deps).project.targetPath);
  return found === undefined ? err(refused('project.md declares no target path under Target.')) : ok(found);
};

/**
 * What a snapshot and a restore leave alone: whatever lies inside the target and is not it
 * (ADR-0006, R-93). At the repository's root that is the record, the source, the running
 * tool, the agent commands, version control, installed packages and what `ignore` declares.
 */
const boundsOf = (deps: ViewDeps): TargetBounds | undefined => targetBounds(deps, readView(deps).project);

const validName = (name: string): boolean => /^[\w.-]+$/.test(name) && !/^\.+$/.test(name);

/** Where a snapshot is copied while it is being taken; renamed to its name once it is whole. */
const PARTIAL = 'partial-';

/** The manifest beside a snapshot: what it copied and what it left out, so a restore copies back only that. */
const manifestPath = (deps: ViewDeps, name: string): string => deps.files.join(deps.layout.snapshots, `${name}.md`);

const readManifest = (deps: ViewDeps, name: string): ReadonlySet<string> | undefined => {
  const text = deps.files.read(manifestPath(deps, name));
  if (!text.ok) return undefined;
  const copied = text.value.split('\n## Copied\n')[1]?.split('\n## ')[0] ?? '';
  return new Set(
    copied
      .split('\n')
      .map((l) => /^- `(.+)`$/.exec(l.trim())?.[1])
      .filter((n): n is string => n !== undefined),
  );
};

/**
 * The snapshots taken, oldest name first, with what restores replaced (`replaced-*`), which can be
 * restored too. One a failed copy left (`partial-*`) and the manifests are not listed.
 */
export const listSnapshots = (deps: ViewDeps): Result<readonly string[], PortError> => {
  const found = deps.files.listDirectories(deps.layout.snapshots);
  return found.ok ? ok(found.value.filter((n) => !n.startsWith(PARTIAL) && !n.endsWith('.md'))) : found;
};

export const snapshotTarget = (deps: ViewDeps, name: string): Result<string, PortError> => {
  const target = targetDirectory(deps);
  if (!target.ok) return target;
  if (inGitRepository(deps, target.value)) return err(GIT_REFUSAL('snapshot'));
  if (!validName(name) || name.startsWith(PARTIAL)) {
    return err(refused(`'${name}' is not a snapshot name. Use a move id, such as 003-card_check.`));
  }
  // The port's own directory is there whenever the record is, which a store that keeps no
  // directories cannot say of it.
  const atPortRoot = target.value.replace(/\/+$/, '') === deps.layout.cwd.replace(/\/+$/, '');
  if (!atPortRoot && !deps.files.exists(target.value)) return err(notFound(`the target at ${target.value}`));
  const to = deps.files.join(deps.layout.snapshots, name);
  if (deps.files.exists(to)) {
    return err(refused(`a snapshot named '${name}' exists already.`, 'A snapshot is never written over.'));
  }
  const made = deps.files.makeDirectory(deps.layout.snapshots);
  if (!made.ok) return made;
  const bounds = boundsOf(deps);
  const leftOut = bounds?.leftOut ?? [deps.layout.root];
  // Taken under another name and renamed once whole: a copy that fails halfway leaves a partial
  // one that is never listed or restored, and does not use up the name (ADR-0006, R-93).
  const partial = deps.files.join(deps.layout.snapshots, `${PARTIAL}${name}`);
  if (deps.files.exists(partial)) {
    return err(refused(`${partial} is left from a snapshot that failed. Move it away and take the snapshot again.`));
  }
  const copied = deps.files.copyTree(target.value, partial, leftOut, true);
  if (!copied.ok) {
    return err(refused(`the snapshot could not be taken: ${copied.error.kind === 'io' ? copied.error.cause : 'a file could not be copied'}.`, `What was copied is in ${partial}, and is not a snapshot.`));
  }
  const renamed = deps.files.rename(partial, to);
  if (!renamed.ok) return renamed;
  const entries = deps.files.listEntries(to);
  const manifest = [
    `# Snapshot ${name}`,
    '',
    `Taken by \`speclift target snapshot\` from ${target.value}. A restore copies back what is listed under Copied, and nothing else.`,
    '',
    '## Copied',
    '',
    ...(entries.ok ? entries.value.map((n) => `- \`${n}\``) : []),
    '',
    '## Left out',
    '',
    ...(bounds?.names ?? []).map((n) => `- \`${n}\``),
    '',
  ].join('\n');
  const wrote = deps.files.write(manifestPath(deps, name), manifest);
  return wrote.ok ? ok(to) : wrote;
};

export type Restored = {
  readonly from: string;
  /** Where what the target held before the restore was moved to. */
  readonly keptAt: string;
  /** What was put back, relative to the target. */
  readonly restored: readonly string[];
  /** What the snapshot held and was not put back, because it is not the target. */
  readonly leftAlone: readonly string[];
};

export const restoreTarget = (deps: SnapshotDeps, name: string): Result<Restored, PortError> => {
  const target = targetDirectory(deps);
  if (!target.ok) return target;
  if (inGitRepository(deps, target.value)) return err(GIT_REFUSAL('restore'));
  const base = name.replace(/\/+$/, '').split('/').at(-1) ?? '';
  if (!validName(base) || base.startsWith(PARTIAL)) return err(refused(`'${name}' is not a snapshot name.`));
  const from = deps.files.join(deps.layout.snapshots, base);
  const held = deps.files.listEntries(from);
  if (!deps.files.exists(from) && !(held.ok && held.value.length > 0)) {
    const taken = listSnapshots(deps);
    const names = taken.ok ? taken.value.filter((n) => !n.startsWith('replaced-')) : [];
    return err(notFound(`snapshot '${base}'`, names.length === 0 ? 'None has been taken.' : `Taken: ${names.join(', ')}.`));
  }
  const bounds = boundsOf(deps);
  // An entry that lands on the target itself, or on a folder holding it, such as a subtree target
  // declared through a link to the root, is never moved: moving it moves the target (ADR-0006, R-93).
  const realTarget = bounds === undefined ? undefined : bounds.realOf(target.value);
  const holdsTarget = (path: string): boolean => {
    if (bounds === undefined || realTarget === undefined) return false;
    const real = bounds.realOf(path);
    return real === realTarget || realTarget.startsWith(`${real}/`);
  };
  const outside = (path: string): boolean => bounds !== undefined && (isLeftOut(bounds, path) || holdsTarget(path));
  const holds = (path: string): boolean => bounds !== undefined && holdsLeftOut(bounds, path);

  // Planned in full before anything moves (ADR-0006, R-93). A snapshot with a manifest gives back what
  // it copied; one taken before had none, and gives back what is the target now.
  const manifest = readManifest(deps, base);
  const snapshotEntries = deps.files.listEntries(from);
  if (!snapshotEntries.ok) return snapshotEntries;
  const planned = snapshotEntries.value.filter((e) => manifest === undefined || manifest.has(e));
  const leftAlone = planned.filter((e) => outside(deps.files.join(target.value, e))).concat(
    snapshotEntries.value.filter((e) => manifest !== undefined && !manifest.has(e)),
  );
  const putBack = planned.filter((e) => !outside(deps.files.join(target.value, e)));
  if (putBack.length === 0) {
    return err(
      refused(
        `snapshot '${base}' holds nothing that is the target now, so restoring it would put nothing back.`,
        leftAlone.length === 0 ? 'It is empty.' : `What it holds is left out of the target: ${leftAlone.join(', ')}.`,
      ),
    );
  }

  const keptAt = deps.files.join(
    deps.layout.snapshots,
    `replaced-${String(deps.clock.now()).replace(/\D/g, '').slice(0, 14)}`,
  );
  if (deps.files.exists(keptAt)) return err(refused(`${keptAt} exists already. Wait a second and restore again.`));
  const made = deps.files.makeDirectory(keptAt);
  if (!made.ok) return made;

  // Holes, not holders: a directory that holds something left out is entered, and only its other
  // entries are moved. Leaving the whole directory alone turned a restore into one that put
  // nothing back and said it had (ADR-0006, R-93).
  const moveAside = (dir: string, into: string): Result<void, PortError> => {
    const entries = deps.files.listEntries(dir);
    if (!entries.ok) return entries;
    for (const entry of entries.value) {
      const path = deps.files.join(dir, entry);
      if (outside(path)) continue;
      if (holds(path)) {
        const sub = deps.files.join(into, entry);
        const there = deps.files.makeDirectory(sub);
        if (!there.ok) return there;
        const inner = moveAside(path, sub);
        if (!inner.ok) return inner;
        continue;
      }
      const moved = deps.files.rename(path, deps.files.join(into, entry));
      if (!moved.ok) return moved;
    }
    return ok(undefined);
  };
  const aside = moveAside(target.value, keptAt);
  if (!aside.ok) return aside;

  const copyBack = (src: string, dest: string): Result<void, PortError> => {
    if (outside(dest)) return ok(undefined);
    if (holds(dest)) {
      const there = deps.files.makeDirectory(dest);
      if (!there.ok) return there;
      const entries = deps.files.listEntries(src);
      if (!entries.ok) return entries;
      for (const entry of entries.value) {
        const inner = copyBack(deps.files.join(src, entry), deps.files.join(dest, entry));
        if (!inner.ok) return inner;
      }
      return ok(undefined);
    }
    return deps.files.copyTree(src, dest, []);
  };
  const there = deps.files.makeDirectory(target.value);
  if (!there.ok) return there;
  for (const entry of putBack) {
    const copied = copyBack(deps.files.join(from, entry), deps.files.join(target.value, entry));
    // Said plainly: the target now holds part of the snapshot, and what it held is kept aside.
    if (!copied.ok) {
      return err(
        refused(
          `the restore stopped while copying '${entry}' back: ${copied.error.kind === 'io' ? copied.error.cause : 'a file could not be copied'}. ` +
            `The target now holds part of snapshot '${base}', and what it held before is kept in ${keptAt}.`,
          'Fix the cause and restore again: a restore moves what the target holds aside before it copies anything back.',
        ),
      );
    }
  }
  return ok({ from, keptAt, restored: putBack, leftAlone });
};
