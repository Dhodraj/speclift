/**
 * A FileStore that lives in a map. No mocking library: a port is an interface, and a test supplies
 * an object.
 */
import { ioError, ok, err, type PortError, type Result } from '../../src/domain/index.ts';
import type { FileStore } from '../../src/application/ports.ts';

export type MemoryFileStore = FileStore & {
  readonly files: Map<string, string>;
  seed(path: string, content: string): void;
};

const dirOf = (path: string): string => path.slice(0, path.lastIndexOf('/'));

export const memoryFileStore = (): MemoryFileStore => {
  const files = new Map<string, string>();
  const directories = new Set<string>();

  const store: MemoryFileStore = {
    files,
    seed: (path, content) => {
      files.set(path, content);
      directories.add(dirOf(path));
    },

    exists: (path) => files.has(path) || directories.has(path),

    read: (path) => {
      const found = files.get(path);
      return found === undefined ? err(ioError(path, 'ENOENT')) : ok(found);
    },

    write: (path, content) => {
      files.set(path, content);
      directories.add(dirOf(path));
      return ok(undefined);
    },

    writeNew: (path, content, force) => {
      if (files.has(path) && !force) return ok(false);
      files.set(path, content);
      directories.add(dirOf(path));
      return ok(true);
    },

    makeDirectory: (path) => {
      directories.add(path);
      return ok(undefined);
    },

    listFiles: (path, extension) =>
      ok(
        [...files.keys()]
          .filter((f) => dirOf(f) === path && f.endsWith(extension))
          .map((f) => f.slice(path.length + 1))
          .sort(),
      ),

    listDirectories: (path) =>
      ok(
        [
          ...new Set(
            [...files.keys(), ...directories]
              .filter((f) => f.startsWith(`${path}/`))
              .map((f) => f.slice(path.length + 1).split('/')[0] as string),
          ),
        ]
          .filter((n) => n !== '')
          .sort(),
      ),

    rename: (from, to) => {
      const moved = [...files.entries()].filter(([p]) => p === from || p.startsWith(`${from}/`));
      if (moved.length === 0) return err(ioError(from, 'ENOENT'));
      for (const [path, content] of moved) {
        files.delete(path);
        files.set(to + path.slice(from.length), content);
      }
      for (const dir of [...directories].filter((d) => d === from || d.startsWith(`${from}/`))) {
        directories.delete(dir);
        directories.add(to + dir.slice(from.length));
      }
      directories.add(to);
      return ok(undefined);
    },

    listEntries: (path) =>
      ok(
        [
          ...new Set(
            [...files.keys(), ...directories]
              .filter((f) => f.startsWith(`${path}/`))
              .map((f) => f.slice(path.length + 1).split('/')[0] as string),
          ),
        ]
          .filter((n) => n !== '')
          .sort(),
      ),

    copyTree: (from, to, skip) => {
      if (files.has(to) || directories.has(to)) return err(ioError(to, 'EEXIST'));
      const left = (p: string): boolean => skip.some((s) => p === s || p.startsWith(`${s}/`));
      const single = files.get(from);
      if (single !== undefined) {
        files.set(to, single);
        directories.add(dirOf(to));
        return ok(undefined);
      }
      for (const [path, content] of [...files.entries()]) {
        if (!path.startsWith(`${from}/`) || left(path)) continue;
        const copy = to + path.slice(from.length);
        files.set(copy, content);
        directories.add(dirOf(copy));
      }
      directories.add(to);
      return ok(undefined);
    },

    modifiedAt: (path) => (files.has(path) ? ok(1_700_000_000_000) : err(ioError(path, 'ENOENT'))),

    join: (...parts) => parts.filter((p) => p !== '').join('/').replace(/\/+/g, '/'),
    relative: (to) => to,
    realPath: (path) => path,
  };
  return store;
};

export const failingHash = (): PortError => ioError('x', 'unused');
export type { Result };
