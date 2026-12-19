/**
 * Running in staging, when the target mandate names it (R-65): what it requires, where the
 * target stands against each requirement, and every smoke run. `staging.md` in the record is written
 * only here.
 */
import {
  err,
  isSmokeResult,
  mustRunInStaging,
  ok,
  readMandate,
  refused,
  smokeProblem,
  STAGING_REQUIREMENTS,
  stagingProblems,
  type PortError,
  type Result,
  type SmokeRun,
  type StagingRequirement,
} from '../../domain/index.ts';
import type { Clock } from '../ports.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type StagingDeps = ViewDeps & { readonly clock: Clock };

export type NewSmokeRun = {
  readonly command: string;
  readonly result: string;
  readonly evidence: string;
};

/** Record one smoke run against the target as it stands now. */
export const recordSmoke = (deps: StagingDeps, input: NewSmokeRun): Result<SmokeRun, PortError> => {
  const view = readView(deps);
  if (!mustRunInStaging(view.mandate)) {
    return err(refused("the target mandate does not name staging as the target state, so there is no smoke run to record."));
  }
  if (input.command.trim() === '') return err(refused('say what was run, with --command, as the target documents it.'));
  if (!isSmokeResult(input.result)) return err(refused('--result is passed or failed.'));
  if (input.evidence.trim() === '') {
    return err(refused('name the file holding what the run printed and compared, with --evidence <file>.'));
  }
  const path = input.evidence.startsWith('/') ? input.evidence : deps.files.join(deps.layout.cwd, input.evidence);
  const text = deps.files.read(path);
  if (!text.ok || text.value.trim() === '') {
    return err(
      refused(
        `--evidence '${input.evidence}' is not a file with anything in it.`,
        'Keep what the smoke test printed: the service starting, each request and its answer, the refusal on a missing variable, and the service stopping.',
      ),
    );
  }
  if (!view.target.exists) return err(refused('there is no target to have run.'));
  const run: SmokeRun = {
    at: String(deps.clock.now()),
    result: input.result,
    command: input.command.trim(),
    evidence: input.evidence.trim(),
    target: view.target.version,
  };
  const written = deps.files.write(deps.layout.staging, deps.codec.encodeSmokeRuns([...view.staging.runs, run]));
  return written.ok ? ok(run) : written;
};

export type StagingReport = {
  /** Whether the target mandate names staging. Nothing else here applies when it does not. */
  readonly required: boolean;
  readonly means: string;
  readonly requirements: readonly (StagingRequirement & { readonly problems: readonly string[] })[];
  readonly runs: readonly SmokeRun[];
  /** Why the smoke runs do not yet show the target runs in staging, or undefined. */
  readonly smoke: string | undefined;
  /** The target's content hash now, which a passing run has to match. */
  readonly target: string;
};

export const reportStaging = (deps: ViewDeps): StagingReport => {
  const view = readView(deps);
  const state = readMandate(view.mandate).mandate?.state;
  const problems = stagingProblems(view.staging.doc, view.target.files);
  return {
    required: state?.kind === 'staging',
    means: state?.kind === 'staging' ? state.means : '',
    requirements: STAGING_REQUIREMENTS.map((r) => ({
      ...r,
      problems: problems.filter((p) => p.id === r.id).map((p) => p.message),
    })),
    runs: view.staging.runs,
    smoke: smokeProblem(view.staging.runs, view.target.version),
    target: view.target.version,
  };
};
