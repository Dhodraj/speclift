/**
 * Where everything lives. One directory, `speclift/`, that owns neither the source nor the target.
 * It sits beside the app at the repository's root by default, inside the target's directory and
 * never part of the target (ADR-0006, R-93).
 */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import type { Layout } from '../application/ports.ts';
import { RECORD_DIR } from '../application/record-folder.ts';
import { packageDir } from './package-assets.ts';

export const layoutFor = (cwd: string): Layout => {
  const root = join(cwd, RECORD_DIR);
  return {
    cwd,
    root,
    project: join(root, 'project.md'),
    architecture: join(root, 'architecture.md'),
    config: join(root, 'config.md'),
    ledger: join(root, 'checks.md'),
    sealedLedger: join(root, 'checks.sealed.md'),
    calibrationLog: join(root, 'calibration-log.md'),
    evolvability: join(root, 'evolvability.md'),
    mappings: join(root, 'mappings.md'),
    additions: join(root, 'additions.md'),
    questions: join(root, 'questions.md'),
    confidence: join(root, 'confidence.md'),
    staging: join(root, 'staging.md'),
    discovery: join(root, 'discovery.md'),
    amendments: join(root, 'amendments.md'),
    contracts: join(root, 'contracts'),
    moves: join(root, 'moves'),
    archive: join(root, 'archive'),
    evidence: join(root, 'evidence'),
    snapshots: join(root, 'snapshots'),
    tool: packageDir(),
  };
};

/** Walk up for an existing record, so commands work from a subdirectory. */
export const discoverLayout = (from: string = process.cwd()): Layout | undefined => {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, RECORD_DIR, 'project.md'))) return layoutFor(dir);
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
};
