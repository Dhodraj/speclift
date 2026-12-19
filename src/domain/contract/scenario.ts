/** The scenario, which in a port is a check. The grain is borrowed from OpenSpec. */
import { slugify, type CheckId, type ContractId } from '../shared/index.ts';
import type { DiscoverySource } from '../discovery/index.ts';

export type Provenance = 'observed' | 'probed' | 'read' | 'counterexample';

export const PROVENANCES: readonly Provenance[] = [
  'observed',
  'probed',
  'read',
  'counterexample',
];

export const isProvenance = (value: string): value is Provenance =>
  (PROVENANCES as readonly string[]).includes(value);

/** A claim read out of code is not an observation of the system. */
export const claimsObservation = (p: Provenance): boolean =>
  p === 'observed' || p === 'probed';

/** The three places a case can be written down, all at the same grain. */
export type BehaviourSection = 'Recorded behaviour' | 'Unnamed behaviour' | 'Counterexamples';

export const BEHAVIOUR_SECTIONS: readonly BehaviourSection[] = [
  'Recorded behaviour',
  'Unnamed behaviour',
  'Counterexamples',
];

export type Scenario = {
  /** `<contract>:<scenario-slug>`. Readable, and stable within a contract. */
  readonly id: CheckId;
  readonly contract: ContractId;
  readonly requirement: string;
  readonly title: string;
  readonly slug: string;
  readonly provenance: Provenance;
  /**
   * Which discovery source this came from. Blank is allowed and means the source is the
   * code, which is what `read` provenance already says.
   *
   * An observation has to name one. Traffic, a query log, a screen recording and a
   * support ticket are all observations of the real system and they grade differently on
   * coverage, so `observed` on its own cannot be placed.
   */
  readonly source: DiscoverySource | '';
  /**
   * Where the case was seen, so it can be found again: a capture file, `<file>:<lines>` in the
   * source, a log entry. Blank on a case recorded before the label existed (ADR-0003, R-92).
   */
  readonly evidence: string;
  /**
   * The source paths this case covers, by id, as its contract lists them (R-21). Empty on a
   * case that names none.
   */
  readonly paths: readonly string[];
  readonly when: readonly string[];
  readonly then: readonly string[];
  /** Which caller, identity or role. Blank when the answer does not depend on one. */
  readonly who: readonly string[];
  /** Which host, database or environment the answer depends on. */
  readonly where: readonly string[];
  /**
   * Why the behaviour exists, if anybody knows.
   *
   * Optional, and `unknown` is the correct answer when it is unknown. Asking why of an
   * accident produces a fluent rationalisation that then gets preserved, which the
   * research names as the single largest risk in the method.
   */
  readonly why: string;
  /** Other contracts this case also constrains. The register reads these. */
  readonly affects: readonly string[];
  /** Wire surfaces this case applies to. Empty means all of them. */
  readonly bindings: readonly string[];
  /** Mapping ids this case depends on. */
  readonly mappings: readonly string[];
  /**
   * Mapping ids whose decision this case waits on. While any of them is undecided the case
   * cannot be met, so it stays off the bar: a move measured against it can only escalate.
   */
  readonly blockedBy: readonly string[];
  /**
   * Contracts this case waits to be built with. It needs one of their operations, so it is a
   * check on each of their bars and not on its own contract's, which may move first and would
   * otherwise be judged against test doubles for what is not built yet (R-30).
   */
  readonly deferredTo: readonly string[];
  /** A check id this one replaces, set when a delta is folded in. */
  readonly supersedes: string;
  /** Set on the older case when something supersedes it. */
  readonly supersededBy: string;
  readonly attempt: number;
};

export type Requirement = {
  readonly title: string;
  readonly slug: string;
  readonly statement: string;
  readonly scenarios: readonly Scenario[];
};

export const deriveCheckId = (contract: ContractId, scenarioTitle: string): CheckId =>
  `${contract}:${slugify(scenarioTitle)}` as CheckId;

export const scenariosOf = (requirements: readonly Requirement[]): readonly Scenario[] =>
  requirements.flatMap((r) => r.scenarios);

/** A scenario something later replaced is history, not a live check. */
export const live = (scenarios: readonly Scenario[]): readonly Scenario[] =>
  scenarios.filter((s) => s.supersededBy === '');

export type ScenarioProblem = {
  readonly id: string;
  readonly message: string;
};

/**
 * What makes a scenario usable as a check. The bar is mechanical on purpose. Whether the case is
 * the right case is a judgement nothing here can make. Whether it is a case at all is a fact.
 */
export const scenarioProblems = (
  requirements: readonly Requirement[],
): readonly ScenarioProblem[] => {
  const out: ScenarioProblem[] = [];
  const counts = new Map<string, number>();

  for (const req of requirements) {
    if (req.statement === '') {
      out.push({ id: req.title, message: 'requirement has no statement under its heading' });
    }
    if (req.scenarios.length === 0) {
      out.push({
        id: req.title,
        message:
          'requirement has no scenario. A requirement with no case is a sentence, and a ' +
          'sentence cannot be checked against anything',
      });
    }
    for (const s of req.scenarios) {
      counts.set(s.id, (counts.get(s.id) ?? 0) + 1);
      if (s.when.length === 0) out.push({ id: s.id, message: 'scenario has no WHEN' });
      if (s.then.length === 0) out.push({ id: s.id, message: 'scenario has no THEN' });
      // A stated intent that is neither a reason nor an admission of not knowing is the
      // rationalisation the research warns about.
      if (s.why !== '' && /^(n\/?a|none|tbd|\?+)$/i.test(s.why.trim())) {
        out.push({
          id: s.id,
          message:
            'WHY is filled in with a placeholder. Write the reason, or write `unknown`, ' +
            'which is a real answer and a better one than a guess',
        });
      }
    }
  }

  for (const [id, count] of counts) {
    if (count > 1) {
      out.push({
        id,
        message: `${count} scenarios share this title in one contract. A check id has to be stable`,
      });
    }
  }
  return out;
};
