import { err, ok, refused, type PortError, type Result } from '../shared/index.ts';

/**
 * The kinds of evolution, which are the completion test when the driver is evolvability
 * rather than a blocked feature.
 *
 * Three of them compare the target against the source. `rebuilding` has no source side:
 * it asks whether the record we made is enough to regrow what it describes.
 */
export type EvolutionKind = 'adding' | 'extending' | 'inserting' | 'rebuilding';

export const EVOLUTION_KINDS: readonly EvolutionKind[] = [
  'adding',
  'extending',
  'inserting',
  'rebuilding',
];

/** The kinds a baseline is taken for. `rebuilding` is measured on the target only. */
export const BASELINE_KINDS: readonly EvolutionKind[] = ['adding', 'extending', 'inserting'];

export const isEvolutionKind = (value: string): value is EvolutionKind =>
  (EVOLUTION_KINDS as readonly string[]).includes(value);

/** What each kind demands, and the number that counts as arriving. */
export const KIND_DEMAND: Readonly<Record<EvolutionKind, string>> = {
  adding: 'isolation. How many working things must be edited to let a new one in',
  extending: 'that the thing was built open. Whether the change stays local',
  inserting: 'an adapter slot. How many places change when a step goes in',
  rebuilding:
    'that the record is enough. How many questions a person had to answer to rebuild a ' +
    'contract from its document and its ledger alone',
};

/**
 * What each kind costs in a target the research would call evolvable.
 *
 * A **default**, not a rule. The engineer declares the target architecture and declares
 * what each kind may cost in it, per ADR-0005, R-84: an architecture where adding a thing costs
 * one edit may be perfectly sound, and this framework has no standing to call that a
 * failure. These four are what the numbers are compared against when nobody said.
 */
export const DEFAULT_KIND_TARGET: Readonly<Record<EvolutionKind, number>> = {
  adding: 0,
  extending: 1,
  inserting: 1,
  rebuilding: 0,
};

/** What the engineer declared each kind may cost. A kind absent from it takes the default. */
export type DeclaredTargets = Readonly<Partial<Record<EvolutionKind, number>>>;

/** How many places may change: the engineer's number when declared, else the default. */
export const placesAllowed = (kind: EvolutionKind, declared: DeclaredTargets): number =>
  declared[kind] ?? DEFAULT_KIND_TARGET[kind];

/** Whether the engineer set this one, so a pack can say whose bar it was. */
export const targetIsDeclared = (
  kind: EvolutionKind,
  declared: DeclaredTargets,
): boolean => declared[kind] !== undefined;

/** Which system was measured. A baseline can only be taken before anything moves. */
export type MeasuredOn = 'source' | 'target';

export type Measure = {
  readonly kind: EvolutionKind;
  readonly on: MeasuredOn;
  /** What was added, extended or inserted. */
  readonly what: string;
  /** How many places had to change. The number the target is compared against. */
  readonly placesChanged: number;
  readonly takenAt: string;
  /** The insertion point this proves, for a measure of kind `inserting`. */
  readonly slot: string;
  /**
   * What the new thing was inserted beside, for a target-side `inserting` measure.
   *
   * The rule was "proven by inserting a stub" and it never asked what was already in the
   * slot. Putting a stub beside a stub measures the wiring and proves nothing about the
   * slot holding something that works, which is what the port is for.
   */
  readonly beside: string;
  readonly note: string;
};

export type Evolvability = {
  readonly measures: readonly Measure[];
};

export const emptyEvolvability = (): Evolvability => ({ measures: [] });

export const measuresOn = (e: Evolvability, on: MeasuredOn): readonly Measure[] =>
  e.measures.filter((m) => m.on === on);

export const baselineFor = (e: Evolvability, kind: EvolutionKind): Measure | undefined =>
  e.measures.find((m) => m.on === 'source' && m.kind === kind);

export const targetFor = (e: Evolvability, kind: EvolutionKind): Measure | undefined =>
  e.measures.filter((m) => m.on === 'target' && m.kind === kind).at(-1);

/** Kinds with a baseline but no matching measurement on the target. */
export const unmeasured = (e: Evolvability): readonly EvolutionKind[] =>
  EVOLUTION_KINDS.filter(
    (kind) => baselineFor(e, kind) !== undefined && targetFor(e, kind) === undefined,
  );

/** A target that needs more places changed than the source did has got worse. */
export const regressions = (e: Evolvability): readonly EvolutionKind[] =>
  EVOLUTION_KINDS.filter((kind) => {
    const before = baselineFor(e, kind);
    const after = targetFor(e, kind);
    return before !== undefined && after !== undefined && after.placesChanged > before.placesChanged;
  });

export const meetsTarget = (m: Measure, declared: DeclaredTargets): boolean =>
  m.placesChanged <= placesAllowed(m.kind, declared);

export const record = (
  e: Evolvability,
  measure: Measure,
): Result<Evolvability, PortError> => {
  if (measure.what === '') {
    return err(refused('a measure needs to say what was added, extended or inserted.'));
  }
  if (!Number.isInteger(measure.placesChanged) || measure.placesChanged < 0) {
    return err(refused('places changed must be a whole number, zero or more.'));
  }
  if (measure.kind === 'inserting' && measure.slot === '') {
    return err(
      refused(
        'a measure of kind inserting must name the insertion point it proves.',
        'Otherwise it records that something was inserted somewhere, which proves nothing.',
      ),
    );
  }
  if (measure.kind === 'inserting' && measure.on === 'target' && measure.beside === '') {
    return err(
      refused(
        'a target-side inserting measure must say what it was inserted beside.',
        'A stub beside a stub measures the wiring and says nothing about the slot holding ' +
          'something that works, which is the thing the port is for.',
      ),
    );
  }
  if (measure.kind === 'rebuilding' && measure.on === 'source') {
    return err(
      refused(
        'rebuilding is measured on the target only.',
        'The test is whether our record can regrow what it describes. The source was ' +
          'never built from our record, so there is no baseline to compare against.',
      ),
    );
  }
  if (measure.on === 'source' && baselineFor(e, measure.kind) !== undefined) {
    return err(
      refused(
        `a baseline for '${measure.kind}' already exists.`,
        'A baseline can only be taken before anything moves, so it is taken once.',
      ),
    );
  }
  return ok({ measures: [...e.measures, measure] });
};
