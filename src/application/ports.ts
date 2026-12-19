/** The interfaces the application needs from the outside world. */
import type {
  Amendment,
  Addition,
  AmendmentLog,
  CaseResult,
  CheckRow,
  ConfidenceRecord,
  Question,
  DeclaredTargets,
  Contract,
  ContractId,
  Delta,
  Diagnostic,
  Discovery,
  Evolvability,
  Ledger,
  MandateSection,
  SmokeRun,
  StagingDoc,
  Mapping,
  Move,
  MoveId,
  PortError,
  Project,
  Requirement,
  Result,
  Scenario,
  SourcePath,
  Timestamp,
  WrittenAttestation,
} from '../domain/index.ts';

/** Resolved absolute paths. Domain never sees a path; it deals in ids. */
export type Layout = {
  readonly cwd: string;
  readonly root: string;
  readonly project: string;
  readonly architecture: string;
  readonly config: string;
  readonly ledger: string;
  /** The held-back rows, kept apart from `ledger` while the partition is sealed. */
  readonly sealedLedger: string;
  readonly calibrationLog: string;
  readonly evolvability: string;
  readonly mappings: string;
  readonly additions: string;
  readonly questions: string;
  /** The confidence items and their evidence, written only by the CLI (R-54, R-55, R-56). */
  readonly confidence: string;
  /** Every smoke run, written only by the CLI (R-65). */
  readonly staging: string;
  readonly discovery: string;
  readonly amendments: string;
  readonly contracts: string;
  readonly moves: string;
  readonly archive: string;
  readonly evidence: string;
  /** Copies of the target, one per archived move, for a port with no version control. */
  readonly snapshots: string;
  /**
   * The directory the running `speclift` package lives in. A port that pins the package inside its
   * repository keeps it there, and it is never part of the target (ADR-0006, R-93).
   */
  readonly tool?: string;
};

export type FileStore = {
  exists(path: string): boolean;
  read(path: string): Result<string, PortError>;
  write(path: string, content: string): Result<void, PortError>;
  /** Writes only when nothing is there, unless `force`. Reports whether it wrote. */
  writeNew(path: string, content: string, force: boolean): Result<boolean, PortError>;
  makeDirectory(path: string): Result<void, PortError>;
  listFiles(path: string, extension: string): Result<readonly string[], PortError>;
  listDirectories(path: string): Result<readonly string[], PortError>;
  rename(from: string, to: string): Result<void, PortError>;
  /** Every file and directory directly under `path`, by name. */
  listEntries(path: string): Result<readonly string[], PortError>;
  /**
   * Copy a directory tree, bytes unchanged, leaving out every path in `skip` and everything
   * under it. Refuses when `to` exists.
   */
  copyTree(
    from: string,
    to: string,
    skip: readonly string[],
    /** Follow `from` when it is a link to a directory, as a target declared through one is. */
    followTop?: boolean,
  ): Result<void, PortError>;
  modifiedAt(path: string): Result<number, PortError>;
  join(...parts: readonly string[]): string;
  relative(to: string): string;
  /** Where the path lands once every link in it is followed. The path itself when nothing is there. */
  realPath(path: string): string;
};

export type Clock = {
  now(): Timestamp;
};

export type Hasher = {
  digest(input: string): string;
};

export type TemplateStore = {
  read(name: string): Result<string, PortError>;
};

export type CommandStore = {
  names(): Result<readonly string[], PortError>;
  copyInto(directory: string, filename: (name: string) => string): Result<readonly string[], PortError>;
  /**
   * The commands installed in `directory` that are not the package's: `changed` differ in their
   * text, `missing` are not installed at all. Both empty when nothing of the package's is
   * installed there, since an agent that was never set up has nothing out of date (R-95).
   */
  differing(
    directory: string,
    filename: (name: string) => string,
  ): Result<{ readonly changed: readonly string[]; readonly missing: readonly string[] }, PortError>;
};

/** What the codec produced, and what it noticed while producing it. */
export type { Amendment };

export type Decoded<T> = {
  readonly value: T;
  readonly diagnostics: readonly Diagnostic[];
};

export type MoveSource = {
  readonly id: MoveId;
  readonly contract: ContractId;
  readonly archived: boolean;
  readonly brief: string;
  readonly plan: string;
  readonly tasks: string;
  readonly evidence: string;
  /** What `declaration.md` in the move's directory says, written when it was archived. */
  readonly declaration: string;
};

export type Config = {
  readonly context: string;
  readonly rules: Readonly<Record<string, readonly string[]>>;
};

export type ArtefactCodec = {
  decodeProject(text: string): Decoded<Project>;
  decodeContract(id: ContractId, text: string): Decoded<Contract>;
  decodeLedger(text: string): Ledger;
  encodeLedger(ledger: Ledger): string;
  /** The held-back rows on their own, for the file kept apart while sealed. */
  encodeSealedRows(rows: readonly CheckRow[]): string;
  decodeSealedRows(text: string): readonly CheckRow[];
  /** A bulk calibration file: one row per check, each with its own method and what it compared. */
  decodeCalibrationBatch(
    text: string,
  ): readonly { readonly id: string; readonly method: string; readonly compared: string }[];
  decodeMove(source: MoveSource): Move;
  /** The attestations in a move's tasks, or in the template they come from (R-67, R-68). */
  decodeAttestations(text: string): readonly WrittenAttestation[];
  decodeDelta(text: string, contract: ContractId): Delta | undefined;
  decodeConfig(text: string): Config;
  decodeEvolvability(text: string): Evolvability;
  encodeEvolvability(evolvability: Evolvability, declared: DeclaredTargets): string;
  decodeMappings(text: string): readonly Mapping[];
  decodeDiscovery(text: string): readonly Discovery[];
  decodeAdditions(text: string): readonly Addition[];
  encodeAdditions(additions: readonly Addition[]): string;
  decodeAmendments(text: string): AmendmentLog;
  decodeResults(text: string): readonly CaseResult[];
  decodeQuestions(text: string): readonly Question[];
  encodeQuestions(questions: readonly Question[]): string;
  decodeConfidence(text: string): ConfidenceRecord;
  encodeConfidence(record: ConfidenceRecord): string;
  encodeResults(results: readonly CaseResult[]): string;
  encodeAmendments(log: AmendmentLog): string;
  /** Content hash of one text. The declaration's version is a hash of what a move is built against (ADR-0004). */
  version(text: string): string;
  /**
   * The declaration's version: `project.md` without its priority list, with the architecture,
   * the mappings and the discovery record, since a move is built against all four.
   */
  declarationVersion(parts: {
    readonly project: string;
    readonly architecture: string;
    readonly mappings: string;
    readonly discovery: string;
  }): string;

  encodeRequirement(requirement: Requirement): string;
  /** One scenario block, for a case added under a requirement the contract already has. */
  encodeScenario(scenario: Scenario): string;
  /** A contract document with its `## Source paths` section holding these paths (R-21). */
  writePaths(text: string, paths: readonly SourcePath[]): string;
  /** A contract document with one scenario's `PATHS` label set to these path ids. */
  setScenarioPaths(text: string, scenarioSlug: string, paths: readonly string[]): string;
  /** The `[NEEDS DECISION]` markers left in any document, in order. */
  openDecisions(text: string): readonly string[];
  /** The target mandate's section of the target architecture, as named fields (ADR-0005, R-36, R-62). */
  decodeMandate(architecture: string): MandateSection;
  /** The document without one section and everything under it. */
  withoutSection(text: string, title: string): string;
  /** The target's `STAGING.md` (R-65). */
  decodeStagingDoc(text: string): StagingDoc;
  decodeSmokeRuns(text: string): readonly SmokeRun[];
  encodeSmokeRuns(runs: readonly SmokeRun[]): string;
  appendToSection(text: string, section: string, block: string): string;
  markSuperseded(text: string, scenarioSlug: string, by: string): string;
  fill(template: string, values: Readonly<Record<string, string>>): string;
  section(text: string, title: string): string;
  briefCarriesRule(text: string): boolean;
  /** The slug of every scenario heading in a brief. */
  briefCases(text: string): readonly string[];
};
