/**
 * "Runs in staging" as a checked target state (R-65). When the target mandate names it, the
 * target documents how it runs in `STAGING.md` at its root, and a smoke run, recorded with the
 * command that ran it, its result and a file of evidence, shows the real service started, served
 * real requests against a real database, and stopped. The gate needs a passing run on the target
 * as it stands, and a move does not close without one on the target it leaves.
 *
 * What a text check can show is shown: the documentation is there, the health path is served
 * somewhere in the code, a stop signal is handled. Whether configuration is refused at startup,
 * whether the logs are structured, and whether the service answers at all is what the smoke run
 * shows, and nothing here stands in for it.
 */
import type { TargetFile } from './rules.ts';
import { readMandate, type MandateSection } from './mandate.ts';

/** Whether the target mandate names running in staging as the state the target must reach. */
export const mustRunInStaging = (section: MandateSection): boolean =>
  readMandate(section).mandate?.state.kind === 'staging';

/** The file at the target's root that says how the target runs in staging. */
export const STAGING_FILE = 'STAGING.md';

/** What `STAGING.md` says, field by field. An empty field was not written. */
export type StagingDoc = {
  readonly start: string;
  readonly health: string;
  readonly logs: string;
  readonly shutdown: string;
  readonly smoke: string;
  /** One row per environment variable: its name, whether it is required, and what it is. */
  readonly configuration: readonly { readonly variable: string; readonly required: string; readonly meaning: string }[];
};

export type SmokeResult = 'passed' | 'failed';

export const isSmokeResult = (value: string): value is SmokeResult => value === 'passed' || value === 'failed';

/** One smoke run, as `speclift staging record` wrote it. */
export type SmokeRun = {
  readonly at: string;
  readonly result: SmokeResult;
  readonly command: string;
  /** The file holding what the run printed and what it compared, relative to the port. */
  readonly evidence: string;
  /** The target's content hash when the run was recorded. */
  readonly target: string;
};

export type StagingRequirement = {
  readonly id: string;
  readonly statement: string;
};

/** What running in staging requires, in the order the brief lists it. */
export const STAGING_REQUIREMENTS: readonly StagingRequirement[] = [
  {
    id: 'ST-START',
    statement: `One documented start command: \`- start:\` in \`${STAGING_FILE}\` at the target's root.`,
  },
  {
    id: 'ST-CONFIG',
    statement:
      'Configuration from the environment only, every variable in a `## Configuration` table in ' +
      `\`${STAGING_FILE}\` with the columns variable, required and meaning, and a refusal to start, naming the ` +
      'variable, when one is missing or invalid.',
  },
  {
    id: 'ST-HEALTH',
    statement: 'A health endpoint: `- health:` names its path, and the service answers it.',
  },
  {
    id: 'ST-LOGS',
    statement: 'Structured logs: `- logs:` says where they go and their format, one structured record per line.',
  },
  {
    id: 'ST-SHUTDOWN',
    statement: 'Graceful shutdown: on a stop signal the service stops taking requests, finishes those in flight, closes its connections and exits. `- shutdown:` says how.',
  },
  {
    id: 'ST-SMOKE',
    statement:
      'A smoke test: `- smoke:` names one command that starts the real service as a process against a real ' +
      'database, sends it real requests, checks the answers, and stops it. It also starts the service once ' +
      'with a required variable missing and checks that it refuses.',
  },
];

const isCode = (f: TargetFile): boolean => !/\.(md|txt)$/i.test(f.path);

/** The path a `- health:` field names: the first thing that starts with `/`. */
export const healthPath = (field: string): string =>
  /(^|[\s`'"])(\/[^\s`'"]*)/.exec(field)?.[2] ?? '';

/** Where the target falls short of running in staging, as far as its text can show. */
export const stagingProblems = (
  doc: StagingDoc | undefined,
  files: readonly TargetFile[],
): readonly { readonly id: string; readonly message: string }[] => {
  if (doc === undefined) {
    return STAGING_REQUIREMENTS.map((r) => ({
      id: r.id,
      message: `the target has no ${STAGING_FILE} at its root, which documents what ${r.id} requires`,
    }));
  }
  const out: { id: string; message: string }[] = [];
  const need = (id: string, value: string, field: string): void => {
    if (value.trim() === '') out.push({ id, message: `${STAGING_FILE} has no \`- ${field}:\`` });
  };
  need('ST-START', doc.start, 'start');
  if (doc.configuration.length === 0) {
    out.push({
      id: 'ST-CONFIG',
      message: `${STAGING_FILE} has no \`## Configuration\` table naming each environment variable the service reads`,
    });
  }
  need('ST-HEALTH', doc.health, 'health');
  const path = healthPath(doc.health);
  const code = files.filter(isCode);
  if (doc.health.trim() !== '') {
    if (path === '') out.push({ id: 'ST-HEALTH', message: '`- health:` names no path beginning with `/`' });
    else if (!code.some((f) => f.text.includes(path))) {
      out.push({ id: 'ST-HEALTH', message: `nothing in the target's code serves '${path}', the health path ${STAGING_FILE} names` });
    }
  }
  need('ST-LOGS', doc.logs, 'logs');
  need('ST-SHUTDOWN', doc.shutdown, 'shutdown');
  if (!code.some((f) => /\bSIG(TERM|INT)\b/.test(f.text))) {
    out.push({ id: 'ST-SHUTDOWN', message: "nothing in the target's code handles a stop signal, SIGTERM or SIGINT" });
  }
  need('ST-SMOKE', doc.smoke, 'smoke');
  return out;
};

/**
 * Why the smoke runs do not show the target runs in staging as it stands, or undefined. The latest
 * run decides: it has to have passed, against the target's current content.
 */
export const smokeProblem = (runs: readonly SmokeRun[], current: string): string | undefined => {
  const latest = runs.at(-1);
  if (latest === undefined) {
    return 'no smoke run is recorded. Run the smoke test against the real service and record it with ' +
      "'speclift staging record --command \"...\" --result passed|failed --evidence <file>'";
  }
  if (latest.result === 'failed') {
    return `the latest smoke run, at ${latest.at}, failed (evidence: ${latest.evidence}). The target does not run in staging until one passes`;
  }
  if (latest.target !== current) {
    return `the latest smoke run, at ${latest.at}, passed against a target that has changed since (${latest.target}, now ${current}). Run it again on the target as it stands`;
  }
  return undefined;
};
