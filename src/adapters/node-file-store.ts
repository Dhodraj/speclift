/**
 * The filesystem, wrapped so nothing above it sees an exception. Every call that can fail catches
 * and returns an error value.
 */
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

import { ioError, ok, type PortError, type Result, err } from '../domain/index.ts';
import type { FileStore } from '../application/ports.ts';

const cause = (e: unknown): string =>
  e instanceof Error ? `${e.name}: ${e.message}` : String(e);

export const nodeFileStore: FileStore = {
  exists: (path) => existsSync(path),

  read: (path) => {
    try {
      // Only a regular file is read: a pipe or a device at the path would block the read for
      // good, and a scan that walks a repository meets them (ADR-0006, R-93).
      if (!statSync(path).isFile()) return err(ioError(path, 'not a regular file'));
      return ok(readFileSync(path, 'utf8'));
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  write: (path, content) => {
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content, 'utf8');
      return ok(undefined);
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  writeNew: (path, content, force) => {
    if (existsSync(path) && !force) return ok(false);
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content, 'utf8');
      return ok(true);
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  makeDirectory: (path) => {
    try {
      mkdirSync(path, { recursive: true });
      return ok(undefined);
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  listFiles: (path, extension) => {
    if (!existsSync(path)) return ok([]);
    try {
      return ok(readdirSync(path).filter((f) => f.endsWith(extension)).sort());
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  listDirectories: (path) => {
    if (!existsSync(path)) return ok([]);
    try {
      return ok(
        readdirSync(path, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .sort(),
      );
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  rename: (from, to) => {
    try {
      renameSync(from, to);
      return ok(undefined);
    } catch (e) {
      return err(ioError(from, cause(e)));
    }
  },

  listEntries: (path) => {
    if (!existsSync(path)) return ok([]);
    try {
      return ok(readdirSync(path).sort());
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  copyTree: (from, to, skip, followTop = false) => {
    if (existsSync(to)) return err(ioError(to, 'EEXIST: a copy is never written over'));
    // Skipped by spelling and by where a path lands, so a spelling in another case, or a link,
    // cannot carry a skipped path into the copy (ADR-0006, R-93).
    const landed = (p: string): string => {
      try {
        return realpathSync.native(p);
      } catch {
        return resolve(p);
      }
    };
    const left = skip.map((p) => resolve(p));
    const leftReal = skip.map(landed);
    const under = (at: string, list: readonly string[]): boolean => list.some((p) => at === p || at.startsWith(`${p}/`));
    const kept = (source: string): boolean => !under(resolve(source), left) && !under(landed(source), leftReal);
    try {
      // Walked by hand, entry by entry. A link is copied as the link it is, relative where it was
      // relative, and one that points nowhere is copied too: following it failed the copy
      // halfway, which `cpSync` does whatever it is told (ADR-0006, R-93). Walking also lets a target
      // that holds the record folder be copied into it, which a copy of the whole directory refuses.
      // The tree being copied is followed when asked and it is itself a link to a directory, as a
      // target declared through one is. Every other link is copied as a link, one that points
      // nowhere included (ADR-0006, R-93). A restore copies entry by entry and never asks: following
      // there turned each link to a directory into a copy of it (ADR-0006, R-93).
      const followed = (src: string): boolean => {
        try {
          return statSync(src).isDirectory();
        } catch {
          return false;
        }
      };
      const copy = (src: string, dest: string, top = false): void => {
        const own = lstatSync(src);
        const stat = top && own.isSymbolicLink() && followed(src) ? statSync(src) : own;
        if (stat.isSymbolicLink()) {
          symlinkSync(readlinkSync(src), dest);
        } else if (stat.isDirectory()) {
          mkdirSync(dest, { recursive: true });
          for (const entry of readdirSync(src)) {
            const inner = join(src, entry);
            if (kept(inner)) copy(inner, join(dest, entry));
          }
        } else if (stat.isFile()) {
          copyFileSync(src, dest);
          chmodSync(dest, stat.mode);
        }
        // A pipe, a socket or a device is not copied: reading one blocks, and none is the app's code.
      };
      copy(from, to, followTop);
      return ok(undefined);
    } catch (e) {
      return err(ioError(from, cause(e)));
    }
  },

  modifiedAt: (path) => {
    try {
      return ok(statSync(path).mtimeMs);
    } catch (e) {
      return err(ioError(path, cause(e)));
    }
  },

  join: (...parts) => join(...parts),
  relative: (to) => relative(process.cwd(), to) || '.',
  realPath: (path) => {
    try {
      // The native call answers in the disk's own spelling: on a disk that ignores case, the
      // plain one keeps the case it is given, and `Legacy` was taken for another folder than
      // `legacy` (ADR-0006, R-93).
      return realpathSync.native(path);
    } catch {
      return resolve(path);
    }
  },
};

export { resolve };
