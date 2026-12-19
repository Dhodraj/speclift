/**
 * A path through the source for one contract (R-21): a branch taken or not taken, a loop with
 * none or many, an exit, an error or catch path, a call into a dependency. Listed so that how much
 * of the source a contract records can be checked against the code, and not only counted in cases.
 *
 * A path may also be something the hosting platform answers and no source file holds, such as a
 * generated help page (R-24). It is listed the same way, so it cannot be dropped by omission.
 */
export type SourcePath = {
  /** `P-1`, `P-2`, in the order they were listed. Stable within the contract. */
  readonly id: string;
  /**
   * Where it is, as written: `<file>:<lines>` in the declared source, or `platform: <what
   * provides it>` for behaviour the platform produces.
   */
  readonly where: string;
  /** What it is, in one line. */
  readonly what: string;
  /**
   * For a platform path, the evidence that the behaviour exists: `capture <file>`, a saved answer
   * in the port, `documented <where>`, where the platform documents it, or `stated by <person>:
   * <how they know>` (R-24). Empty for a path in the source, which is its own evidence.
   */
  readonly evidence: string;
  /** Why no case covers it, when it is marked not covered. Empty when it is not marked. */
  readonly notCovered: string;
  /**
   * Who decided the path goes without a case. A path with no case is left out of what is built,
   * since the brief carries cases and never paths, so that is a person's decision (R-14, R-23).
   */
  readonly decidedBy?: string;
  /**
   * Why it was taken off the list, when it was (R-22). A withdrawn path keeps its row and its
   * id, is counted nowhere, and is reported with its reason wherever uncovered paths are.
   */
  readonly withdrawn?: string;
};

/** The section of a contract document that lists its source paths. */
export const PATHS_HEADING = 'Source paths';

const PATH_ID = /^P-(\d+)$/;

export const isPathId = (value: string): boolean => PATH_ID.test(value);

/** The id the next path listed in a contract takes: one past the highest there. */
export const nextPathId = (paths: readonly SourcePath[]): string =>
  `P-${paths.reduce((n, p) => Math.max(n, Number.parseInt(PATH_ID.exec(p.id)?.[1] ?? '0', 10)), 0) + 1}`;

/** Whether the path was taken off the list. Its row stays, so its id is never given again. */
export const isWithdrawn = (p: SourcePath): boolean => (p.withdrawn ?? '').trim() !== '';
