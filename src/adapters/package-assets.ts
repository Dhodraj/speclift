/**
 * The templates and agent commands that ship with the package. Resolved relative to this module,
 * so the CLI works whether it is run from `dist/` or from `src/` with type stripping.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { err, ioError, ok, type PortError, type Result } from '../domain/index.ts';
import type { CommandStore, TemplateStore } from '../application/ports.ts';

export const packageDir = (): string =>
  resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const packageVersion = (): string =>
  (JSON.parse(readFileSync(join(packageDir(), 'package.json'), 'utf8')) as { version: string }).version;

export const templatesDir = (): string => join(packageDir(), 'templates');
export const commandsDir = (): string => join(packageDir(), 'commands');

export const packageTemplates: TemplateStore = {
  read: (name) => {
    const path = join(templatesDir(), name);
    try {
      return ok(readFileSync(path, 'utf8'));
    } catch (e) {
      return err(ioError(path, e instanceof Error ? e.message : String(e)));
    }
  },
};

const commandText = (name: string): string => readFileSync(join(commandsDir(), `${name}.md`), 'utf8');

export const packageCommands: CommandStore = {
  names: () => {
    try {
      return ok(
        readdirSync(commandsDir())
          // The folder's README is the guide to the commands, not one of them.
          .filter((f) => f.endsWith('.md') && f !== 'README.md')
          .map((f) => f.slice(0, -3))
          .sort(),
      );
    } catch (e) {
      return err(ioError(commandsDir(), e instanceof Error ? e.message : String(e)));
    }
  },

  copyInto: (directory, filename) => {
    const found = packageCommands.names();
    if (!found.ok) return found;
    try {
      mkdirSync(directory, { recursive: true });
      const written = found.value.map((name) => {
        const to = join(directory, filename(name));
        writeFileSync(to, commandText(name));
        return to;
      });
      return ok(written);
    } catch (e) {
      return err(ioError(directory, e instanceof Error ? e.message : String(e)));
    }
  },

  differing: (directory, filename) => {
    const found = packageCommands.names();
    if (!found.ok) return found;
    try {
      const installed = found.value.filter((name) => existsSync(join(directory, filename(name))));
      if (installed.length === 0) return ok({ changed: [], missing: [] });
      return ok({
        changed: installed.filter(
          (name) =>
            readFileSync(join(directory, filename(name)), 'utf8') !== commandText(name),
        ),
        missing: found.value.filter((name) => !installed.includes(name)),
      });
    } catch (e) {
      return err(ioError(directory, e instanceof Error ? e.message : String(e)));
    }
  },
};
