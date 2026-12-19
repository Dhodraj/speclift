/**
 * Bring the rule rows level with the declared invariants, and record a verdict. The symmetry with
 * behaviour calibration is the point.
 */
import { saveLedger } from '../ledger-store.ts';
import {
  calibrateRule,
  flatMap,
  ok,
  syncRules,
  type PortError,
  type Result,
  type RuleRow,
  type RuleSyncReport,
  type RuleVerdict,
} from '../../domain/index.ts';
import type { ArtefactCodec, Clock, FileStore, Layout } from '../ports.ts';
import { readView } from '../read-view.ts';

export type RuleDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
  readonly clock: Clock;
};

const save = (deps: RuleDeps, rows: readonly RuleRow[]): Result<void, PortError> => {
  const view = readView(deps);
  return flatMap(deps.files.makeDirectory(deps.layout.root), () =>
    saveLedger(deps, { ...view.ledger, rules: rows }),
  );
};

export const syncRuleCalibration = (deps: RuleDeps): Result<RuleSyncReport, PortError> => {
  const view = readView(deps);
  const report = syncRules(view.ledger.rules, view.project.invariants);
  return flatMap(save(deps, report.rows), () => ok(report));
};

export const listRules = (deps: RuleDeps): readonly RuleRow[] => readView(deps).ledger.rules;

const LOG_HEADER = [
  '# Calibration log',
  '',
  '> Append only. Every verdict against the frozen source, in order.',
  '> A rejected detector is evidence about the checker, so it is kept.',
  '',
  '',
].join('\n');

export const recordRuleVerdict = (
  deps: RuleDeps,
  input: {
    readonly id: string;
    readonly verdict: Exclude<RuleVerdict, 'uncalibrated'>;
    readonly note: string;
  },
): Result<RuleRow, PortError> => {
  const view = readView(deps);
  const updated = calibrateRule(view.ledger.rules, input.id, input.verdict, input.note);
  if (!updated.ok) return updated;

  const row = updated.value.find((r) => r.id === input.id) as RuleRow;
  const saved = save(deps, updated.value);
  if (!saved.ok) return saved;

  const line =
    `- ${deps.clock.now()} rule \`${input.id}\` ${input.verdict}` +
    (input.note === '' ? '' : `: ${input.note}`) +
    '\n';
  const existing = deps.files.read(deps.layout.calibrationLog);
  const written = deps.files.write(
    deps.layout.calibrationLog,
    (existing.ok ? existing.value : LOG_HEADER) + line,
  );
  return written.ok ? ok(row) : written;
};
