/**
 * How a check was tried against the source's evidence before it was accepted. An accept with no
 * method is a vote, not a calibration: checks accepted in bulk, many read from code that nobody read
 * again (R-26).
 */
import type { Provenance } from '../contract/index.ts';

/**
 * - `run`: the check was run against the source.
 * - `capture`: it was compared with a captured answer, named by file.
 * - `read`: the source was read again, as a separate act, at the file and lines named.
 * - `verify`: a counterexample, calibrated by the verify step that found the disagreement.
 */
export type MethodKind = 'run' | 'capture' | 'read' | 'verify';

export const METHOD_KINDS: readonly MethodKind[] = ['run', 'capture', 'read', 'verify'];

export type Method = {
  readonly kind: MethodKind;
  /** What follows the kind: a file for `capture`, `<file>:<lines>` for `read`, free text otherwise. */
  readonly detail: string;
};

/** `<file>:<lines>`, where lines are `12`, `12-30`, or several of those separated by commas. */
const FILE_AND_LINES = /^\S(?:.*\S)?:\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/;

const isMethodKind = (value: string): value is MethodKind =>
  (METHOD_KINDS as readonly string[]).includes(value);

/** The method as written, or undefined when it is not one. */
export const parseMethod = (text: string): Method | undefined => {
  const trimmed = text.trim();
  const first = trimmed.split(/\s+/)[0] ?? '';
  if (!isMethodKind(first)) return undefined;
  // Everything after the kind, as written: a file name may hold spaces.
  const detail = trimmed.slice(first.length).trim();
  if (first === 'capture' && detail === '') return undefined;
  if (first === 'read' && !FILE_AND_LINES.test(detail)) return undefined;
  return { kind: first, detail };
};

const USAGE =
  "--method is how the check was tried: 'run', 'capture <file>', or 'read <file>:<lines>'";

/**
 * Why a method cannot calibrate a check of this provenance, or undefined when it can. A case read
 * from code is only calibrated by reading the code again, at lines somebody can open.
 */
export const methodProblem = (provenance: Provenance, text: string): string | undefined => {
  if (text.trim() === '') return `accepting a check needs a method. ${USAGE}`;
  const method = parseMethod(text);
  if (method === undefined) {
    return `'${text.trim()}' is not a method. ${USAGE}, where lines are like 12-30`;
  }
  if (provenance === 'read' && method.kind !== 'read') {
    return (
      `the case was read from the source, so it is calibrated by reading the source again: ` +
      `--method "read <file>:<lines>", not '${method.kind}'`
    );
  }
  if (method.kind === 'verify' && provenance !== 'counterexample') {
    return "'verify' calibrates only a counterexample, which a verify step found";
  }
  return undefined;
};

/** A run of lines a `read` names: `12` is 12 to 12. */
export type LineRange = { readonly from: number; readonly to: number };

/** The file and the lines a `read <file>:<lines>` names. */
export const placeRead = (detail: string): { readonly file: string; readonly ranges: readonly LineRange[] } => {
  const at = detail.lastIndexOf(':');
  const ranges = detail
    .slice(at + 1)
    .split(',')
    .map((part) => {
      const [from, to] = part.split('-').map((n) => Number.parseInt(n, 10)) as [number, number | undefined];
      return { from, to: to ?? from };
    });
  return { file: detail.slice(0, at), ranges };
};

/** How many lines a text has. A last line with no line ending still counts; an ending adds none. */
export const lineCount = (text: string): number =>
  text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

/**
 * Why the evidence a method cites is not there, or undefined when it is (R-27). A `capture`
 * names a file that has to be in the port. A `read` names a file that has to be in the port and
 * lines that have to be in the file. `textOf` finds a file in the port, or returns undefined.
 *
 * A method and a note made an accept specific (R-26); nothing held the file or the lines to
 * exist, so a calibration could still cite evidence nobody can open.
 */
export const evidenceProblem = (
  text: string,
  textOf: (file: string) => string | undefined,
): string | undefined => {
  const method = parseMethod(text);
  if (method === undefined) return undefined;
  switch (method.kind) {
    case 'run':
    case 'verify':
      return undefined;
    case 'capture':
      return textOf(method.detail) === undefined
        ? `the method names the capture '${method.detail}', which is not a file in the port`
        : undefined;
    case 'read': {
      const { file, ranges } = placeRead(method.detail);
      const found = textOf(file);
      if (found === undefined) return `the method reads '${file}', which is not a file in the port`;
      const count = lineCount(found);
      const bad = ranges.find((r) => r.from < 1 || r.to < r.from || r.to > count);
      if (bad === undefined) return undefined;
      const named = bad.from === bad.to ? `line ${bad.from}` : `lines ${bad.from}-${bad.to}`;
      return bad.to < bad.from
        ? `the method reads ${file} at ${named}, which run backwards`
        : `the method reads ${file} at ${named}, and the file has ${count} line(s), numbered from 1`;
    }
    default: {
      const never: never = method.kind;
      return never;
    }
  }
};

/** The kind a row was calibrated by, or `none` when no method was recorded. */
export const methodKindOf = (method: string): MethodKind | 'none' =>
  parseMethod(method)?.kind ?? 'none';

/** How many accepted checks each method calibrated, one at a time and in bulk. */
export type MethodCount = {
  readonly kind: MethodKind | 'none';
  readonly single: number;
  readonly bulk: number;
};

/** One bulk calibration: when it ran, and the checks it accepted. */
export type BulkBatch = {
  readonly at: string;
  readonly ids: readonly string[];
};

type Accepted = {
  readonly id: string;
  readonly calibration: string;
  readonly method: string;
  readonly batch: string;
};

/** Every method, and `none`, with the accepted checks each one calibrated. */
export const calibrationByMethod = (rows: readonly Accepted[]): readonly MethodCount[] => {
  const accepted = rows.filter((r) => r.calibration === 'calibrated');
  return [...METHOD_KINDS, 'none' as const].map((kind) => {
    const mine = accepted.filter((r) => methodKindOf(r.method) === kind);
    return {
      kind,
      single: mine.filter((r) => r.batch === '').length,
      bulk: mine.filter((r) => r.batch !== '').length,
    };
  });
};

/** Every bulk calibration, in the order they ran. */
export const bulkBatches = (rows: readonly Accepted[]): readonly BulkBatch[] => {
  const byAt = new Map<string, string[]>();
  for (const r of rows.filter((x) => x.calibration === 'calibrated' && x.batch !== '')) {
    byAt.set(r.batch, [...(byAt.get(r.batch) ?? []), r.id]);
  }
  return [...byAt.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([at, ids]) => ({ at, ids }));
};
