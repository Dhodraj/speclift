/**
 * The assembled read model the rules work from. Built by the application from the ports, so
 * `domain/` never asks where anything came from.
 */
import type { Addition } from './addition/index.ts';
import type { ConfidenceRecord, TargetScan } from './confidence/index.ts';
import type { Contract } from './contract/index.ts';
import type { AmendmentLog } from './amendment/index.ts';
import type { Discovery } from './discovery/index.ts';
import type { CaseResult } from './evidence/index.ts';
import type { Evolvability } from './evolvability/index.ts';
import type { MandateSection, SmokeRun, StagingDoc } from './mandate/index.ts';
import type { Mapping } from './mapping/index.ts';
import type { Ledger } from './check/index.ts';
import type { Delta, Move } from './move/index.ts';
import type { Project } from './project/index.ts';
import type { Question } from './question/index.ts';
import type { Stage } from './stage.ts';

export type Severity = 'error' | 'warning';

/** A path the target mandate names, as the target holds it (R-64). */
export type MandatePath = {
  /**
   * What the mandate names it as. The one file that may throw is an exemption no rule reads, and
   * code that never throws never writes it (R-64).
   */
  readonly kind: 'layer' | 'ports' | 'throw-helper';
  /** As the mandate writes it, normalised: `domain`, `application/ports.ts`. */
  readonly path: string;
  /** The entry at the top of the target its first segment names, in the disk's spelling. */
  readonly topEntry: string;
  /**
   * Whether something for the scan is there: a file, or a file or link under a name the scan does
   * not skip. `.gitkeep`, empty folders and `node_modules` alone are nothing yet (R-64).
   */
  readonly holds: boolean;
  /**
   * Dot-named entries inside it that are or hold code the mandate's rules would read, from the
   * target's root: the scan skips them, so no rule checked that code (R-64, ADR-0006).
   */
  readonly hidden: readonly string[];
  /** Whether the scan read a file at or under the path as the mandate spells it. */
  readonly read: boolean;
};

/**
 * One finding, addressable by artefact, id and field. Never by line and column, because a line
 * number is useless to a form and useless to an agent proposing a diff.
 */
export type Diagnostic = {
  readonly severity: Severity;
  readonly stage: Stage;
  readonly where: string;
  readonly message: string;
  /**
   * A warning that is expected until a review comes, such as a fence's, holding the review
   * point as written. `--strict` leaves it a warning until that review has come (R-73).
   */
  readonly expectedUntil?: string;
};

/** The same warning, marked as expected until the review point given. */
export const expectedUntil = (d: Diagnostic, review: string): Diagnostic => ({
  ...d,
  expectedUntil: review,
});

/**
 * Whether a review point has come. A point that names a date has come on that date. Any other
 * point, such as months of production traffic, is measured on traffic the target serves, so it
 * cannot come before the cutover the gate decides.
 */
export const reviewHasCome = (review: string, today: string): boolean => {
  const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(review)?.[1];
  return date !== undefined && today !== '' && date <= today.slice(0, 10);
};

export const error = (stage: Stage, where: string, message: string): Diagnostic => ({
  severity: 'error',
  stage,
  where,
  message,
});

export const warning = (stage: Stage, where: string, message: string): Diagnostic => ({
  severity: 'warning',
  stage,
  where,
  message,
});

export const hasErrors = (ds: readonly Diagnostic[]): boolean =>
  ds.some((d) => d.severity === 'error');

export type MoveWithDelta = {
  readonly move: Move;
  readonly delta: Delta | undefined;
  readonly briefCarriesRule: boolean;
  /** The slug of every case the move's brief showed, so a later bar can be compared with it. */
  readonly briefCases: readonly string[];
  readonly archived: boolean;
};

export type PortView = {
  /**
   * The declaration. Its structural rules are those `project.md` declares followed by those the
   * target mandate implies (ADR-0005, R-36, R-62), so every rule is calibrated, briefed and checked the same way.
   */
  readonly project: Project;
  readonly contracts: readonly Contract[];
  readonly moves: readonly MoveWithDelta[];
  readonly ledger: Ledger;
  readonly ledgerExists: boolean;
  readonly evolvability: Evolvability;
  readonly mappings: readonly Mapping[];
  /** Everything the target holds that no contract asked for. */
  readonly additions: readonly Addition[];
  /** What a person recorded for each case the gate is decided on. */
  readonly results: readonly CaseResult[];
  /** The questions builders asked that the record did not answer. */
  readonly questions: readonly Question[];
  readonly discoveries: readonly Discovery[];
  readonly amendments: AmendmentLog;
  /** The confidence items builders recorded, and the evidence that raises or lowers a score. */
  readonly confidence: ConfidenceRecord;
  /** The `confidence: C-n` tags and any gap markers in the target's code. */
  readonly target: TargetScan;
  /**
   * The names at the top of the target that are not the target (ADR-0006): the record, the
   * source, version control, the tooling, installed packages and what `ignore` declares, where
   * each lies inside it. Every reader of the target leaves them out.
   */
  readonly targetLeftOut: readonly string[];
  /** Names listed under `ignore` that are not at the top of the target. */
  readonly targetIgnoreMissing: readonly string[];
  /** The names listed under `ignore`, each as the entry it was matched to (ADR-0006, R-93). */
  readonly targetIgnoreMatched: readonly string[];
  /**
   * Each path the target mandate names (a layer, the ports, the one file that may throw), with the
   * entry at the top of the target it was matched to the way an `ignore` name is, whether it holds
   * anything there, and whether the scan read anything under it as the mandate spells it
   * (R-64). A path that holds files and had none read is a check that read nothing.
   */
  readonly mandatePaths: readonly MandatePath[];
  readonly architectureExists: boolean;
  /**
   * Decisions still open in the target architecture document.
   *
   * The framework does not read that document: it is the one hard human input and it is
   * prose on purpose. What it does read is whether the template's markers were answered,
   * because an architecture nobody finished cannot be built against.
   */
  readonly architectureOpen: readonly string[];
  /** The target architecture document as written, because the brief embeds it verbatim. */
  readonly architectureText: string;
  /**
   * The engineer's target mandate, read as named fields from its section of the target
   * architecture (ADR-0005, R-36, R-62). The one part of that document the framework reads.
   */
  readonly mandate: MandateSection;
  /**
   * Whether the target runs in staging (R-65): its `STAGING.md`, undefined when it has none,
   * and every smoke run recorded.
   */
  readonly staging: { readonly doc: StagingDoc | undefined; readonly runs: readonly SmokeRun[] };
  /**
   * The number of lines of each file a source path names, by the file's name as written, for the
   * files found in the declared source (R-21). A file that is not there has no entry. The
   * application reads them, since the domain opens no file.
   */
  readonly sourceLines: Readonly<Record<string, number>>;
  /**
   * Each capture a platform path cites as its evidence that is a file in the port, by its name as
   * written (R-24). One that is not there is not in the list.
   */
  readonly pathCaptures: readonly string[];
  /** Findings the codec produced while reading: missing sections, open decisions. */
  readonly decodeDiagnostics: readonly Diagnostic[];
};

export const contractById = (view: PortView, id: string): Contract | undefined =>
  view.contracts.find((c) => c.id === id);

export const contractIds = (view: PortView): ReadonlySet<string> =>
  new Set(view.contracts.map((c) => c.id as string));

/**
 * The move a contract is on now: its latest open move that is not escalated, since a later
 * move replaces an escalated one, or else its latest move of any kind. Moves are numbered in
 * order, so latest is the highest id. Reading the first or last in the list instead showed
 * an archived attempt while another move was under way.
 */
export const currentMove = (
  moves: readonly MoveWithDelta[],
  contract: string,
): MoveWithDelta | undefined => {
  const own = moves
    .filter((m) => (m.move.contract as string) === contract)
    .toSorted((a, b) => (a.move.id < b.move.id ? -1 : a.move.id > b.move.id ? 1 : 0));
  return own.filter((m) => !m.archived && m.move.state !== 'escalated').at(-1) ?? own.at(-1);
};

