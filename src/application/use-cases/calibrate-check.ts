/**
 * Record whether a check holds against the frozen source. A check that fails there is a broken
 * detector, not a finding about the port. An accept records how the check was tried and what
 * was compared, one row at a time or as a bulk calibration that still carries both per row.
 */
import { saveLedger } from '../ledger-store.ts';
import { RECORD_DIR } from '../record-folder.ts';
import {
  calibrate,
  checkId as asCheckId,
  err,
  evidenceProblem,
  flatMap,
  ok,
  refused,
  type Calibration,
  type CheckRow,
  type Ledger,
  type PortError,
  type PortView,
  type Result,
} from '../../domain/index.ts';
import type { ArtefactCodec, Clock, FileStore, Layout } from '../ports.ts';
import { readPortFile, readView } from '../read-view.ts';

export type CalibrateDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
  readonly clock: Clock;
};

export type CalibrateInput = {
  readonly id: string;
  readonly verdict: Exclude<Calibration, 'uncalibrated'>;
  /** The reason, for a rejection. */
  readonly note: string;
  /** How the check was tried. Required for an accept. */
  readonly method?: string;
  /** What was compared. Required for an accept. */
  readonly compared?: string;
};

/** One row of a bulk calibration: every row names its own method and what it compared. */
export type BulkEntry = {
  readonly id: string;
  readonly method: string;
  readonly compared: string;
};

const LOG_HEADER = [
  '# Calibration log',
  '',
  '> Append only. Every verdict against the frozen source, in order.',
  '> A rejected detector is evidence about the checker, so it is kept.',
  '',
  '',
].join('\n');

const logLine = (at: string, row: CheckRow): string =>
  `- ${at} \`${row.id}\` ${row.calibration}` +
  (row.batch === '' ? '' : ' in bulk') +
  (row.method === '' ? '' : ` by ${row.method}`) +
  (row.compared === '' ? '' : `, compared ${row.compared}`) +
  (row.note === '' ? '' : `: ${row.note}`) +
  '\n';

const appendLog = (deps: CalibrateDeps, lines: string): Result<void, PortError> => {
  const existing = deps.files.read(deps.layout.calibrationLog);
  const log = existing.ok ? existing.value : LOG_HEADER;
  return deps.files.write(deps.layout.calibrationLog, log + lines);
};

/**
 * Why the evidence a method cites is not in the port (R-27), as a refusal, or undefined when
 * it is there. A file is looked for as written under the port's directory, then under
 * the record folder, where captures are kept, then under the declared source.
 */
const evidenceMissing = (
  deps: CalibrateDeps,
  view: PortView,
  id: string,
  method: string | undefined,
): PortError | undefined => {
  const source = view.project.source.path.replace(/`/g, '').trim();
  const sourceDir = source === '' || /NEEDS/.test(source) ? undefined : source;
  const textOf = (file: string): string | undefined => readPortFile(deps, view.project.source.path, file);
  const problem = evidenceProblem(method ?? '', textOf);
  return problem === undefined
    ? undefined
    : refused(
        `'${id}': ${problem}.`,
        `A file is looked for as written under the port's directory, under ${RECORD_DIR}/ and under the source` +
          `${sourceDir === undefined ? '' : `, ${sourceDir}`}, and nowhere outside them. A calibration cites evidence somebody can open, or it is a vote.`,
      );
};

export const calibrateCheck = (
  deps: CalibrateDeps,
  input: CalibrateInput,
): Result<CheckRow, PortError> => {
  const view = readView(deps);
  const updated = calibrate(view.ledger, asCheckId(input.id), input.verdict, input.note, view.project.version, {
    ...(input.method === undefined ? {} : { method: input.method }),
    ...(input.compared === undefined ? {} : { compared: input.compared }),
  });
  if (!updated.ok) return updated;
  const missing = evidenceMissing(deps, view, input.id, input.method);
  if (missing !== undefined) return err(missing);

  const row = updated.value.rows.find((r) => r.id === input.id) as CheckRow;
  return flatMap(saveLedger(deps, updated.value), () =>
    flatMap(appendLog(deps, logLine(deps.clock.now(), row)), () => ok(row)),
  );
};

/**
 * Accept several checks in one command. All or nothing: one row that cannot be accepted refuses
 * the whole batch, so a batch is never half recorded. Every row carries its own method and what
 * it compared, and the batch time, so the pack can say which checks were accepted in bulk.
 */
export const calibrateBulk = (
  deps: CalibrateDeps,
  entries: readonly BulkEntry[],
): Result<readonly CheckRow[], PortError> => {
  if (entries.length === 0) {
    return err(refused('the bulk calibration file has no rows.', 'One row per check: | check | method | note |.'));
  }
  const view = readView(deps);
  const batch = deps.clock.now();
  let ledger: Ledger = view.ledger;
  for (const entry of entries) {
    const next = calibrate(ledger, asCheckId(entry.id), 'calibrated', '', view.project.version, {
      method: entry.method,
      compared: entry.compared,
      batch,
    });
    if (!next.ok) return next;
    // Bulk is allowed; evidence that is not there is not, one row or many (R-27).
    const missing = evidenceMissing(deps, view, entry.id, entry.method);
    if (missing !== undefined) return err(missing);
    ledger = next.value;
  }
  const ids = new Set(entries.map((e) => e.id));
  const rows = ledger.rows.filter((r) => ids.has(r.id as string));
  return flatMap(saveLedger(deps, ledger), () =>
    flatMap(appendLog(deps, rows.map((r) => logLine(batch, r)).join('')), () => ok(rows)),
  );
};
