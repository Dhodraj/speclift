/**
 * The check: the framework's first-class object. The research settles on one thesis above the
 * others.
 */
import type { CheckId, ContractId } from '../shared/index.ts';
import type { Provenance } from '../contract/index.ts';
import type { RuleRow } from './rule-calibration.ts';

export type Calibration = 'uncalibrated' | 'calibrated' | 'rejected';

export type Partition = 'tuned' | 'held-out';

export type CheckRow = {
  readonly id: CheckId;
  readonly contract: ContractId;
  /** Where the case is written down, when it came from another contract. */
  readonly source: string;
  readonly provenance: Provenance;
  readonly partition: Partition;
  readonly calibration: Calibration;
  readonly note: string;
  /** The declaration version this was calibrated against. Empty when uncalibrated. */
  readonly calibratedAgainst: string;
  /**
   * How it was tried against the source's evidence, such as `read Loans.vb:12-30`. Empty on a
   * row with no method recorded, which the pack counts as such (R-26).
   */
  readonly method: string;
  /** What was compared when it was accepted. */
  readonly compared: string;
  /** The time of the bulk calibration that accepted it, or empty when accepted on its own. */
  readonly batch: string;
};

export type Opening = {
  readonly at: string;
  readonly who: string;
  readonly why: string;
};

export type Seal = {
  readonly fraction: number;
  readonly salt: string;
  /** Empty means not sealed. */
  readonly sealedAt: string;
  readonly heldOutCount: number;
  readonly digest: string;
  readonly openings: readonly Opening[];
};

export type Ledger = {
  readonly seal: Seal;
  readonly rows: readonly CheckRow[];
  /** One row per declared structural rule. See rule-calibration.ts. */
  readonly rules: readonly RuleRow[];
};

export const ORPHANED = 'orphaned';

/** A row whose scenario is gone. Marked, never removed: it is part of the port. */
export const isOrphaned = (r: CheckRow): boolean => r.note === ORPHANED;

export const isSealed = (l: Ledger): boolean => l.seal.sealedAt !== '';

export const isOpen = (l: Ledger): boolean => l.seal.openings.length > 0;

export const liveRows = (l: Ledger): readonly CheckRow[] => l.rows.filter((r) => !isOrphaned(r));

export const rowsFor = (l: Ledger, contract: ContractId): readonly CheckRow[] =>
  liveRows(l).filter((r) => r.contract === contract);

/** A check that never earned trust cannot be used to decide anything. */
export const usable = (r: CheckRow): boolean => r.calibration === 'calibrated';

export type CheckSummary = {
  readonly total: number;
  readonly tuned: number;
  readonly heldOut: number;
  readonly calibrated: number;
  readonly rejected: number;
  readonly uncalibrated: number;
  readonly orphaned: number;
  readonly sealed: boolean;
  readonly opened: boolean;
};

export const summarise = (l: Ledger): CheckSummary => {
  const rows = liveRows(l);
  const count = (f: (r: CheckRow) => boolean): number => rows.filter(f).length;
  return {
    total: rows.length,
    tuned: count((r) => r.partition === 'tuned'),
    heldOut: count((r) => r.partition === 'held-out'),
    calibrated: count((r) => r.calibration === 'calibrated'),
    rejected: count((r) => r.calibration === 'rejected'),
    uncalibrated: count((r) => r.calibration === 'uncalibrated'),
    orphaned: l.rows.length - rows.length,
    sealed: isSealed(l),
    opened: isOpen(l),
  };
};

export const EMPTY_SEAL: Seal = {
  fraction: 0.25,
  salt: '',
  sealedAt: '',
  heldOutCount: 0,
  digest: '',
  openings: [],
};

export const emptyLedger = (): Ledger => ({ seal: EMPTY_SEAL, rows: [], rules: [] });

/** The held-back ids nobody may see: every held-back row while the seal is shut, else none. */
export const sealedIds = (l: Ledger): readonly string[] =>
  isSealed(l) && !isOpen(l)
    ? l.rows.filter((r) => r.partition === 'held-out').map((r) => r.id as string)
    : [];

/**
 * Text with every held-back id replaced while the seal is shut. An id is the case's title, so
 * printing one tells a builder what the gate will measure (ADR-0003, R-48, R-75).
 */
export const maskSealed = (l: Ledger, text: string): string =>
  [...sealedIds(l)]
    .sort((a, b) => b.length - a.length)
    .reduce((out, id) => out.replaceAll(id, 'a held-back case'), text);
