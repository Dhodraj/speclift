/**
 * Status, derived on read. There is no status field anywhere. A tracked status drifts the moment
 * anyone forgets to update it, and in a port driven by agents nobody notices for weeks.
 */
import {
  declaredNoBaseline,
  decidedNotToHoldBack,
  dispositionOf,
  holdsCasesBack,
  idsIn,
  standingAllowance,
  type ProbeAllowance,
} from '../project/index.ts';
import {
  counterexampleCount,
  scenariosFor,
  unnamedCount,
  type Disposition,
} from '../contract/index.ts';
import { maskSealed, rowsFor, summarise, type CheckSummary } from '../check/index.ts';
import { usedWholeBudget, type MoveState } from '../move/index.ts';
import { weakest, type OracleClass } from '../oracle/index.ts';
import { validate } from '../validation/index.ts';
import { contractIds, currentMove, type PortView } from '../view.ts';
import { countSignatures, signedDecisions, type SignatureCounts } from '../signed.ts';
import { pathCoverage, type PortCoverage } from '../path-coverage.ts';

export type ContractState = MoveState | 'not started';

export type ContractRow = {
  readonly id: string;
  readonly disposition: Disposition | 'unassigned';
  readonly seam: string;
  readonly oracleClass: OracleClass;
  readonly state: ContractState;
  /** The current move's attempt number. */
  readonly attempt: number;
  /** Every move the contract has had, escalated and archived ones included (R-83). */
  readonly moves: number;
  /** Attempts over every move of the contract, not only its current one. */
  readonly attempts: number;
  /** Moves of the contract that escalated. */
  readonly escalations: number;
  /** Live scenarios in the contract document. Not checks: a case AFFECTS fans out to more rows. */
  readonly scenarios: number;
  readonly unnamed: number;
  readonly counterexamples: number;
  readonly calibrated: number;
  readonly uncalibrated: number;
  readonly heldOut: number;
  /** Human touches over every move of the contract. */
  readonly touches: number;
  readonly suspect: boolean;
  /** Source paths the contract lists, and how many of them a case covers (R-21). */
  readonly paths: number;
  readonly pathsCovered: number;
};

export type PortStatus = {
  readonly name: string;
  readonly sourceOracleClass: OracleClass;
  readonly weakestOracleClass: OracleClass | 0;
  readonly rows: readonly ContractRow[];
  readonly moving: number;
  readonly closed: number;
  readonly closureRate: number | null;
  readonly closureNote: string;
  readonly touchesPerClosed: number | null;
  readonly checks: CheckSummary;
  /** Who decided the port holds no cases back, and why, when it does not (R-29). */
  readonly heldBackNotUsed: { readonly who: string; readonly why: string } | undefined;
  /** Who decided no baseline was taken, why, and the completion test instead (R-41). */
  readonly noBaseline: { readonly who: string; readonly why: string; readonly instead: string } | undefined;
  readonly blockers: readonly string[];
  /** Who stands behind each signed decision: a person, a delegation, or nobody (R-86). */
  readonly decisions: SignatureCounts;
  /**
   * What may be sent to the source (R-18): the allowance as declared, and whether it stands.
   * One that `declare` refuses does not, and nothing may be sent under it.
   */
  readonly probes: { readonly allowance: ProbeAllowance; readonly stands: boolean };
  /**
   * Source paths listed, paths with a case, and paths left uncovered with their reasons, per
   * contract and for the port (R-21). No case is named, held back or not.
   */
  readonly paths: PortCoverage;
};

export type ClosureTimes = {
  /** Epoch milliseconds, one per closed contract, as recorded when it closed. */
  readonly times: readonly number[];
  /** Closed contracts whose closing time was never recorded, so they cannot be placed. */
  readonly unrecorded?: number;
};

export const derive = (view: PortView, closures: ClosureTimes): PortStatus => {
  const { project, ledger } = view;
  const paths = pathCoverage(view);
  const rows: readonly ContractRow[] = view.contracts.map((c) => {
    const listed = paths.contracts.find((x) => x.contract === c.id);
    const entry = currentMove(view.moves, c.id as string);
    // Every move, not only the current one: a contract that escalated twice and closed on its
    // third move showed one attempt and no touches, as though it had gone through first time.
    const own = view.moves.filter((m) => m.move.contract === c.id);
    const ledgerRows = rowsFor(ledger, c.id);
    const state: ContractState = entry === undefined ? 'not started' : entry.move.state;
    return {
      id: c.id,
      disposition: dispositionOf(project.scope, c.id) ?? 'unassigned',
      seam: c.seam,
      oracleClass: c.oracleClass,
      state,
      attempt: entry?.move.attempt ?? 0,
      moves: own.length,
      attempts: own.reduce((n, m) => n + m.move.attempt, 0),
      escalations: own.filter(
        (m) => m.move.state === 'escalated' || m.move.attempts.some((a) => a.outcome === 'escalated'),
      ).length,
      scenarios: scenariosFor(c).length,
      unnamed: unnamedCount(c),
      counterexamples: counterexampleCount(c),
      calibrated: ledgerRows.filter((r) => r.calibration === 'calibrated').length,
      uncalibrated: ledgerRows.filter((r) => r.calibration === 'uncalibrated').length,
      heldOut: ledgerRows.filter((r) => r.partition === 'held-out').length,
      touches: own.reduce((n, m) => n + m.move.touches, 0),
      suspect: entry !== undefined && usedWholeBudget(entry.move),
      paths: listed?.listed ?? 0,
      pathsCovered: listed?.covered ?? 0,
    };
  });

  const moving = rows.filter((r) => r.disposition === 'moves');
  const closed = moving.filter((r) => r.state === 'closed');
  const checks = summarise(ledger);
  const measured = closureRate(closures.times);
  const unrecorded = closures.unrecorded ?? 0;
  const rate =
    unrecorded === 0
      ? measured
      : { ...measured, note: `${measured.note}; ${unrecorded} closed before closing times were recorded, not counted` };
  const touches = rows.reduce((n, r) => n + r.touches, 0);

  return {
    name: project.name,
    sourceOracleClass: project.source.oracleClass,
    weakestOracleClass: weakest(moving.map((r) => r.oracleClass)),
    rows,
    moving: moving.length,
    closed: closed.length,
    closureRate: rate.value,
    closureNote: rate.note,
    touchesPerClosed: closed.length === 0 ? null : touches / closed.length,
    checks,
    heldBackNotUsed: decidedNotToHoldBack(project, ledger),
    noBaseline: declaredNoBaseline(project, view.evolvability),
    decisions: countSignatures(signedDecisions(view)),
    probes: { allowance: project.probeAllowance, stands: standingAllowance(project, contractIds(view)) !== undefined },
    paths,
    // Everything validation refuses up to the gate blocks it too. The pack once said nothing
    // blocked the gate while validation reported six errors, because this list read only the
    // contract rows.
    blockers: [
      ...blockers(rows, checks, holdsCasesBack(project, ledger)),
      ...validate(view, 'gate')
        .filter((d) => d.severity === 'error')
        .map((d) => maskSealed(ledger, `${d.where}: ${d.message}`)),
    ],
  };
};

/**
 * Closures per day. Undefined until three, because two points make a line. Reading an absent rate
 * as zero would make a cold start look identical to a stall, and those need opposite responses.
 */
const closureRate = (times: readonly number[]): { value: number | null; note: string } => {
  if (times.length < 3) {
    return {
      value: null,
      note: `undefined: ${times.length} closed, needs 3. Undefined is not zero`,
    };
  }
  const sorted = [...times].sort((a, b) => a - b);
  const first = sorted[0] ?? 0;
  const last = sorted[sorted.length - 1] ?? 0;
  const days = (last - first) / 86_400_000;
  if (days <= 0) {
    return { value: null, note: 'undefined: every closure lands in the same moment' };
  }
  return {
    value: times.length / days,
    note: `${times.length} closures over ${days.toFixed(1)} days`,
  };
};

/**
 * What stops the gate being approached. Not whether to go through it. Every contract closed is
 * necessary and not sufficient, which is why the list carries the awkward ones too.
 */
const blockers = (
  rows: readonly ContractRow[],
  checks: CheckSummary,
  holdsBack: boolean,
): readonly string[] => {
  const out: string[] = [];
  for (const r of rows) {
    if (r.disposition !== 'moves') continue;
    if (r.state !== 'closed') out.push(`${r.id} is ${r.state}`);
    if (r.suspect) out.push(`${r.id} used the whole budget and was not reviewed`);
    if (r.uncalibrated > 0 && r.state === 'closed') {
      out.push(`${r.id} closed with ${r.uncalibrated} uncalibrated check(s)`);
    }
  }
  // A port that holds nothing back has nothing to seal (R-29).
  if (holdsBack && checks.total > 0 && !checks.sealed) {
    out.push('the held-back partition was never sealed, so it measures nothing');
  }
  if (checks.uncalibrated > 0) {
    out.push(`${checks.uncalibrated} check(s) have never been tried against the source`);
  }
  return out;
};

/** The unnamed-behaviour register, computed rather than maintained. */
export type RegisterEntry = {
  readonly id: string;
  readonly writtenIn: string;
  readonly affects: readonly string[];
  readonly provenance: string;
  readonly requirement: string;
};

export const register = (view: PortView): readonly RegisterEntry[] =>
  view.contracts
    .flatMap(scenariosFor)
    .filter((s) => s.affects.length > 0)
    .map((s) => ({
      id: s.id,
      writtenIn: s.contract,
      affects: s.affects,
      provenance: s.provenance,
      requirement: s.requirement,
    }));

export const movingIds = (view: PortView): readonly string[] =>
  idsIn(view.project.scope, 'moves') as readonly string[];
