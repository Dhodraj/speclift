/**
 * What the target's code says about confidence, read line by line: the `confidence: C-n` tags an
 * engineer follows from the report to the code, and any gap marker, which a complete target never
 * holds (R-54, R-55, R-56).
 */

import type { TargetFile } from '../mandate/rules.ts';

/** A tag in the target, where it was found. */
export type Tag = {
  readonly id: string;
  /** `<file>:<line>`, the file relative to the target. */
  readonly where: string;
};

/** A placeholder that fails where it is reached, which the framework once told builders to leave. */
export type GapMarker = {
  readonly where: string;
  readonly text: string;
};

export type TargetScan = {
  /** Whether the declared target was there to read. */
  readonly exists: boolean;
  readonly tags: readonly Tag[];
  readonly markers: readonly GapMarker[];
  /** Every file read, so the target mandate's rules can be checked against it (ADR-0005, R-36, R-62). */
  readonly files: readonly TargetFile[];
  /**
   * A content hash of every file read, so a smoke run can say which target it ran against
   * (R-65). Empty when there is no target.
   */
  readonly version: string;
  /** Entries of the target that could be neither read nor listed, so nothing in them was checked (R-64). */
  readonly unreadable: readonly string[];
  /**
   * Entries of the app whose name starts with `.`, which the scan skips and does not enter, as paths
   * from the target's root. Not what the target's bounds leave out, and no link (R-64).
   */
  readonly dotNamed: readonly string[];
};

export const emptyScan = (): TargetScan => ({
  exists: false,
  tags: [],
  markers: [],
  files: [],
  version: '',
  unreadable: [],
  dotNamed: [],
});

/** The markers the framework's earlier briefs asked for, in any idiom a builder wrote them. */
export const GAP_MARKER = /TODO\(GAP\b|\bUNDECIDED:/;

const TAG = /\bconfidence:\s*(C-\d+(?:\s*,\s*C-\d+)*)/g;

/** The file the report writes at the target's root. It quotes item ids, so it is not scanned. */
export const REPORT_FILE = 'CONFIDENCE.md';

/** Every tag and gap marker in one file's text. */
export const scanText = (
  path: string,
  text: string,
): { readonly tags: readonly Tag[]; readonly markers: readonly GapMarker[] } => {
  const tags: Tag[] = [];
  const markers: GapMarker[] = [];
  text.split('\n').forEach((line, i) => {
    const where = `${path}:${i + 1}`;
    for (const m of line.matchAll(TAG)) {
      for (const id of m[1]!.split(',')) tags.push({ id: id.trim(), where });
    }
    if (GAP_MARKER.test(line)) markers.push({ where, text: line.trim() });
  });
  return { tags, markers };
};

/** Where each item is tagged, by id. */
export const tagsById = (scan: TargetScan): ReadonlyMap<string, readonly string[]> => {
  const out = new Map<string, string[]>();
  for (const t of scan.tags) out.set(t.id, [...(out.get(t.id) ?? []), t.where]);
  return out;
};
