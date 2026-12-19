/**
 * Every operation on the ledger, as a pure function of the ledger it is given. Nothing here
 * mutates.
 */
import {
  err,
  notAPerson,
  ok,
  refused,
  sealed as sealedError,
  type CheckId,
  type ContractId,
  type PortError,
  type Result,
  type Timestamp,
} from '../shared/index.ts';
import type { Scenario } from '../contract/index.ts';
import {
  ORPHANED,
  isOpen,
  isOrphaned,
  isSealed,
  liveRows,
  type Calibration,
  type CheckRow,
  type Ledger,
  type Partition,
  type Seal,
} from './check.ts';
import { methodProblem, parseMethod } from './method.ts';
import { partitionRequirement, type Draw, type Hasher } from './partition.ts';

export type SyncReport = {
  readonly ledger: Ledger;
  readonly added: readonly CheckRow[];
  readonly orphaned: readonly CheckRow[];
  readonly repartitioned: readonly CheckId[];
  /** Checks the draw would hold back and that stay tuned, because a brief has shown them (R-28). */
  readonly keptTuned: readonly CheckId[];
  readonly total: number;
};

export type SyncInput = {
  readonly ledger: Ledger;
  readonly scenarios: readonly Scenario[];
  readonly salt: string;
  readonly fraction: number;
  /** Contracts with a document of their own. Only these get a row. */
  readonly owners: ReadonlySet<string>;
  readonly hash: Hasher;
  /**
   * Whether the port holds cases back (R-29). When it does not, every case is tuned, so it
   * is on a bar and in a brief. Left out, the port holds cases back.
   */
  readonly holdsBack?: boolean;
  /**
   * Contracts a move has been created for, so a brief has shown their tuned cases. A case a
   * builder has seen cannot be held back afterwards: it would be counted as unseen (R-28).
   */
  readonly shown?: ReadonlySet<string>;
};

/**
 * Bring the ledger level with the contract documents. Level-triggered: the whole set of scenarios
 * is compared, rather than the ledger being updated as a side effect of something else.
 */
/**
 * Every check a set of scenarios produces, with the requirement it is drawn within. A borrowed
 * check, one a scenario's AFFECTS copies into another contract, is drawn within its source
 * requirement as it appears in that contract.
 *
 * A case DEFERRED TO another contract is a check on that contract and not on its own: it needs
 * an operation the other contract moves, so the move of its own contract cannot meet it
 * (R-30). A deferral naming no contract with a document leaves the case where it is.
 */
export const caseGroups = (
  scenarios: readonly Scenario[],
  owners: ReadonlySet<string>,
): ReadonlyMap<CheckId, { readonly scenario: Scenario; readonly owner: string; readonly group: string }> => {
  const out = new Map<CheckId, { scenario: Scenario; owner: string; group: string }>();
  for (const s of scenarios) {
    const deferred = s.deferredTo.filter((d) => d !== s.contract && owners.has(d));
    const fanout = [...new Set([...s.affects, ...deferred])].filter((a) => a !== s.contract && owners.has(a));
    for (const owner of [...(deferred.length > 0 ? [] : [s.contract as string]), ...fanout]) {
      const id = (owner === s.contract ? s.id : `${owner}:${s.slug}`) as CheckId;
      out.set(id, { scenario: s, owner, group: `${owner}|${s.contract}|${s.requirement}` });
    }
  }
  return out;
};

export const sync = (input: SyncInput): SyncReport => {
  const { ledger, scenarios, salt, fraction, owners, hash } = input;
  const drawnFraction = input.holdsBack === false ? 0 : fraction;
  const seal: Seal = { ...ledger.seal, salt, fraction };
  const cases = caseGroups(scenarios, owners);

  // Once sealed, the held-back set is fixed by definition. A case discovered afterwards cannot
  // be part of what the digest attested, so it goes to tuned rather than being held back
  // without attestation. Before that, the draw is made within each requirement.
  const drawn = new Map<string, Partition>();
  if (!isSealed(ledger)) {
    const byGroup = new Map<string, Draw[]>();
    for (const [id, c] of cases) {
      const group = byGroup.get(c.group) ?? [];
      group.push({ id, provenance: c.scenario.provenance });
      byGroup.set(c.group, group);
    }
    for (const group of byGroup.values()) {
      for (const [id, p] of partitionRequirement(hash, salt, drawnFraction, group)) drawn.set(id, p);
    }
  }

  const wanted = new Map<CheckId, CheckRow>();
  for (const [id, { scenario: s, owner }] of cases) {
    wanted.set(id, {
      id,
      contract: owner as ContractId,
      source: owner === s.contract ? '-' : s.contract,
      provenance: s.provenance,
      partition: drawn.get(id) ?? 'tuned',
      calibration: 'uncalibrated',
      note: '',
      calibratedAgainst: '',
      method: '',
      compared: '',
      batch: '',
    });
  }

  const existing = new Map(ledger.rows.map((r) => [r.id, r]));
  const added: CheckRow[] = [];
  const repartitioned: CheckId[] = [];
  const keptTuned: CheckId[] = [];
  const shown = input.shown ?? new Set<string>();
  const next = new Map<CheckId, CheckRow>();

  for (const [id, row] of wanted) {
    const before = existing.get(id);
    if (before === undefined) {
      added.push(row);
      next.set(id, row);
      continue;
    }
    const seen = before.partition === 'tuned' && row.partition === 'held-out' && shown.has(before.contract as string);
    if (seen && !isSealed(ledger)) keptTuned.push(id);
    const movePartition = !isSealed(ledger) && before.partition !== row.partition && !seen;
    if (movePartition) repartitioned.push(id);
    next.set(id, {
      ...before,
      provenance: row.provenance,
      source: row.source,
      note: before.note === ORPHANED ? '' : before.note,
      partition: movePartition ? row.partition : before.partition,
    });
  }

  const orphaned: CheckRow[] = [];
  for (const [id, row] of existing) {
    if (next.has(id)) continue;
    if (isOrphaned(row)) {
      next.set(id, row);
      continue;
    }
    const marked: CheckRow = { ...row, note: ORPHANED };
    orphaned.push(marked);
    next.set(id, marked);
  }

  const rows = [...next.values()].sort((a, b) => a.id.localeCompare(b.id));
  return {
    ledger: { seal, rows, rules: ledger.rules },
    added,
    orphaned,
    repartitioned,
    keptTuned,
    total: rows.length,
  };
};

/** How a verdict was reached. Required for an accept, since an accept with no method is a vote. */
export type CalibrationEvidence = {
  /** How the check was tried, such as `run`, `capture <file>` or `read <file>:<lines>`. */
  readonly method?: string;
  /** What was compared. */
  readonly compared?: string;
  /** The time of the bulk calibration this verdict is part of. */
  readonly batch?: string;
};

export const calibrate = (
  ledger: Ledger,
  id: CheckId,
  verdict: Exclude<Calibration, 'uncalibrated'>,
  note: string,
  against: string,
  evidence: CalibrationEvidence = {},
): Result<Ledger, PortError> => {
  const row = ledger.rows.find((r) => r.id === id);
  if (row === undefined) {
    return err(refused(`no check '${id}'.`, "Run 'speclift checks sync' first."));
  }
  // Calibrating a held-back check means reading it, which is what the seal forbids. Sealing
  // already refuses while one is uncalibrated, so nothing needs this before the gate.
  if (row.partition === 'held-out' && isSealed(ledger) && !isOpen(ledger)) {
    return err(
      sealedError(
        'that check is in the held-back partition, which is sealed. Its calibration was ' +
          "recorded before sealing, and it is not changed until 'speclift checks open' at the gate",
      ),
    );
  }
  if (verdict === 'rejected' && note === '') {
    return err(
      refused(
        'rejecting a check needs a reason.',
        'A detector thrown away without one comes back.',
      ),
    );
  }
  const method = (evidence.method ?? '').trim();
  const compared = (evidence.compared ?? '').trim();
  if (verdict === 'calibrated') {
    const problem = methodProblem(row.provenance, method);
    if (problem !== undefined) {
      return err(refused(`'${id}': ${problem}.`, 'An accept with no evidence behind it is a vote.'));
    }
    if (compared === '') {
      return err(
        refused(
          `'${id}': accepting a check needs --note, saying what was compared.`,
          'Somebody reading the ledger later has to be able to repeat the comparison.',
        ),
      );
    }
  } else if (method !== '' && parseMethod(method) === undefined) {
    return err(refused(`'${id}': '${method}' is not a method.`));
  }
  return ok({
    ...ledger,
    rows: ledger.rows.map((r) =>
      r.id === id
        ? {
            ...r,
            calibration: verdict,
            note,
            calibratedAgainst: against,
            method,
            compared,
            batch: evidence.batch ?? '',
          }
        : r,
    ),
  });
};

/**
 * Freeze the held-back partition. Calibration comes first, and the ordering is forced rather than
 * advised.
 */
export const seal = (
  ledger: Ledger,
  now: Timestamp,
  hash: Hasher,
): Result<Ledger, PortError> => {
  if (isSealed(ledger)) return err(refused('already sealed.'));
  if (ledger.seal.salt === '' || /NEEDS/.test(ledger.seal.salt)) {
    return err(
      refused(
        'set a salt in checks.md, in the record, before sealing.',
        'Never change it afterwards: it is what makes the split reproducible.',
      ),
    );
  }

  const held = liveRows(ledger).filter((r) => r.partition === 'held-out');
  if (ledger.seal.fraction > 0 && held.length === 0) {
    return err(
      refused(
        'nothing in the held-back partition.',
        'Record behaviour and sync before sealing, or a sealed set of nothing gets ' +
          'reported at the gate as though it measured something.',
      ),
    );
  }

  const uncalibrated = held.filter((r) => r.calibration === 'uncalibrated');
  if (uncalibrated.length > 0) {
    return err(
      refused(
        `${uncalibrated.length} of ${held.length} held-back check(s) are uncalibrated, ` +
          `starting with '${uncalibrated[0]?.id}'.`,
        'Calibrate before sealing: calibrating one later means opening the partition, ' +
          'which spends the one independent measurement you have.',
      ),
    );
  }

  const digest = hash(
    held
      .map((r) => r.id as string)
      .sort()
      .join('\n'),
  ).slice(0, 16);

  return ok({
    ...ledger,
    seal: {
      ...ledger.seal,
      sealedAt: now,
      heldOutCount: held.length,
      digest: `sha256:${digest}`,
    },
  });
};

/** Open the held-back partition. Once, at the gate. Nothing prevents a second opening. */
export const open = (
  ledger: Ledger,
  who: string,
  why: string,
  now: Timestamp,
): Result<Ledger, PortError> => {
  if (who === '' || notAPerson(who) === 'nobody') {
    return err(refused('a name is required.', 'An opening with no name is not a record.'));
  }
  if (!isSealed(ledger)) {
    return err(refused('cannot open a partition that was never sealed.'));
  }
  return ok({
    ...ledger,
    seal: {
      ...ledger.seal,
      openings: [...ledger.seal.openings, { at: now, who, why }],
    },
  });
};

export type ListFilter = {
  readonly contract?: ContractId;
  readonly partition?: Partition;
  readonly calibration?: Calibration;
  readonly includeOrphaned?: boolean;
};

/**
 * The checks a caller is allowed to see. While the seal is shut no held-back row is ever in the
 * answer, whatever the filter, and asking for the held-back partition by name refuses (R-75).
 */
export const list = (
  ledger: Ledger,
  filter: ListFilter = {},
): Result<readonly CheckRow[], PortError> => {
  const shut = isSealed(ledger) && !isOpen(ledger);
  if (filter.partition === 'held-out' && shut) {
    return err(
      sealedError(
        'the held-back partition is sealed. It is opened once, at the gate, with ' +
          "'speclift checks open --who <name>', and the opening is recorded in checks.md, in the record",
      ),
    );
  }
  return ok(
    ledger.rows.filter((r) => {
      if (shut && r.partition === 'held-out') return false;
      if (filter.includeOrphaned !== true && isOrphaned(r)) return false;
      if (filter.contract !== undefined && r.contract !== filter.contract) return false;
      if (filter.partition !== undefined && r.partition !== filter.partition) return false;
      if (filter.calibration !== undefined && r.calibration !== filter.calibration) return false;
      return true;
    }),
  );
};
