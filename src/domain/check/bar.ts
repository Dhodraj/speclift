/**
 * The bar: exactly which checks a move is measured against, computed once.
 *
 * Every consumer used to derive it by subtraction, independently. The brief filtered the
 * held-back partition, then separately worked out which checks a break excused, then
 * separately found the ones borrowed through AFFECTS. The gate had its own filter. Each
 * derivation was wrong a different way and each was found one at a time: the brief leaked
 * the sealed partition, told the builder to preserve behaviour a break said to remove,
 * omitted a borrowed case, and a helper that read only the contract's own breaks sat unused
 * beside one that read all of them.
 *
 * This is the only place the question is answered. Every row for a contract lands in
 * exactly one bucket, and a test holds that the buckets are total and disjoint, which is
 * what makes a fifth wrong derivation impossible rather than something to find.
 */
import type { ContractId } from '../shared/index.ts';
import { isOrphaned, type CheckRow, type Ledger } from './check.ts';

/**
 * A declared break, in the shape the bar needs. Structural, so `check` does not import
 * `project`: anything with these three fields will do.
 */
export type Excuse = {
  readonly id: string;
  readonly covers: readonly string[];
  readonly expect: string;
};

/** Why a row for this contract is not on the bar. */
export type Exclusion =
  /** Its scenario is gone. Marked, never removed. */
  | 'orphaned'
  /** Sealed until the gate. The builder does not read it. */
  | 'held-out'
  /** Asserts nothing a run could contradict. Not a detector. */
  | 'rejected'
  /** Never tried against the frozen source, so it has not earned the right to decide. */
  | 'uncalibrated'
  /** Waits on a mapping nobody has decided, so no target can meet it yet. */
  | 'blocked';

export type Differ = {
  readonly row: CheckRow;
  /**
   * Every break that covers it, in the order they are declared, each with what the target
   * does instead. The target meets all of them (R-90).
   */
  readonly by: readonly Pick<Excuse, 'id' | 'expect'>[];
};

export type Bar = {
  readonly contract: ContractId;
  /** The target must agree with the source on each of these. */
  readonly must: readonly CheckRow[];
  /** A declared break says the target must not agree. Each is verified as a difference. */
  readonly mustDiffer: readonly Differ[];
  /** On the ledger for this contract and on no bar, each with the reason. */
  readonly excluded: readonly { readonly row: CheckRow; readonly why: Exclusion }[];
};

/**
 * The bar for one contract.
 *
 * Precedence decides the bucket when more than one reason applies, and the order is not
 * arbitrary. Orphaned first, because a row whose scenario is gone is about nothing. Then
 * held-out, because the sealed partition must not reach the builder by any route, including
 * through the excused list. Then the two calibration states, because a check that has not
 * earned trust against the source cannot verify agreement or a difference. Then blocked,
 * because a case that waits on an undecided mapping cannot be met or differed from until
 * someone decides. Only a calibrated, tuned, live, decidable row reaches a break's excuse or
 * the bar.
 */
export const barFor = (
  ledger: Ledger,
  contract: ContractId,
  excuses: readonly Excuse[],
  blocked: ReadonlySet<string> = new Set(),
): Bar => {
  // A case two breaks cover keeps both. Keeping one per case showed the builder only the
  // last break's `expect`, so a target could be built to that break alone.
  const excusedBy = new Map<string, Excuse[]>();
  for (const excuse of excuses) {
    for (const id of new Set(excuse.covers)) excusedBy.set(id, [...(excusedBy.get(id) ?? []), excuse]);
  }

  const must: CheckRow[] = [];
  const mustDiffer: Differ[] = [];
  const excluded: { row: CheckRow; why: Exclusion }[] = [];

  for (const row of ledger.rows.filter((r) => r.contract === contract)) {
    const why = exclusionOf(row) ?? (blocked.has(row.id as string) ? 'blocked' : undefined);
    if (why !== undefined) {
      excluded.push({ row, why });
      continue;
    }
    const by = excusedBy.get(row.id as string);
    if (by !== undefined) {
      mustDiffer.push({ row, by: by.map((b) => ({ id: b.id, expect: b.expect })) });
      continue;
    }
    must.push(row);
  }

  return { contract, must, mustDiffer, excluded };
};

const exclusionOf = (row: CheckRow): Exclusion | undefined => {
  if (isOrphaned(row)) return 'orphaned';
  if (row.partition === 'held-out') return 'held-out';
  if (row.calibration === 'rejected') return 'rejected';
  if (row.calibration === 'uncalibrated') return 'uncalibrated';
  return undefined;
};

/** The rows on the bar whose wording lives in another contract's document. */
export const borrowedOnBar = (bar: Bar): readonly CheckRow[] => bar.must.filter((r) => r.source !== '');

/** The rows a builder may be shown: everything on the bar, in either direction. */
export const visibleOnBar = (bar: Bar): ReadonlySet<string> =>
  new Set([...bar.must, ...bar.mustDiffer.map((d) => d.row)].map((r) => r.id as string));

/** How many were set aside for each reason, for a brief or a pack to report. */
export const excludedFromBar = (bar: Bar, why: Exclusion): number =>
  bar.excluded.filter((e) => e.why === why).length;

/**
 * Whether a move was measured against anything.
 *
 * Nothing on the bar in either direction means every check was held out, rejected,
 * uncalibrated or orphaned. The old rule caught only the all-rejected case, and a contract
 * whose every check was held back or excused passed a gate having verified nothing.
 */
export const barIsEmpty = (bar: Bar): boolean => bar.must.length === 0 && bar.mustDiffer.length === 0;
