/**
 * A contract: one named boundary with a defined input and output, verifiable on its own and
 * revertible on its own. The unit of work.
 */
import type { ContractId, SubstrateId } from '../shared/index.ts';
import type { OracleClass } from '../oracle/index.ts';
import type { Seam } from './seam.ts';
import type { Authorship, Gap } from './authorship.ts';
import type { Binding } from './binding.ts';
import type { SourcePath } from './path.ts';
import {
  BEHAVIOUR_SECTIONS,
  live,
  scenariosOf,
  type BehaviourSection,
  type Requirement,
  type Scenario,
} from './scenario.ts';

export type Contract = {
  readonly id: ContractId;
  readonly name: string;
  readonly operation: string;
  readonly seam: Seam;
  readonly oracleClass: OracleClass;
  readonly dependsOnSubstrate: readonly SubstrateId[];
  /** Who writes the implementation. Declared by the engineer. */
  readonly authorship: Authorship;
  /** Regions an agent must leave for a person. */
  readonly gaps: readonly Gap[];
  /** The wire surfaces this one boundary is reachable on. */
  readonly bindings: readonly Binding[];
  /** How this contract was found. Some sources need something running. */
  readonly discoveredFrom: import('../discovery/discovery.ts').DiscoverySource;
  /** Immovable dependency ids this contract touches. */
  readonly dependsOn: readonly string[];
  readonly sections: Readonly<Record<BehaviourSection, readonly Requirement[]>>;
  /**
   * The first line of each bullet or paragraph of prose under Unnamed behaviour. The framework
   * reads a requirement with a scenario there and nothing else, so none of this is counted, is a
   * check or reaches a brief (R-20). Kept so validation can say so instead of calling the
   * section empty.
   */
  readonly unnamedProse: readonly string[];
  /** Each path through the source for this contract, as its `## Source paths` lists them (R-21). */
  readonly paths: readonly SourcePath[];
  readonly deviations: readonly string[];
  readonly preservedUnderProtest: readonly string[];
  /** Present when the seam is `none`, recording the person's decision. */
  readonly escalation: string;
};

export const requirementsOf = (c: Contract): readonly Requirement[] =>
  BEHAVIOUR_SECTIONS.flatMap((section) => c.sections[section]);

/** Live scenarios only. A superseded reading is history, not a check. */
export const scenariosFor = (c: Contract): readonly Scenario[] =>
  live(scenariosOf(requirementsOf(c)));

export const unnamedCount = (c: Contract): number => c.sections['Unnamed behaviour'].length;

export const counterexampleCount = (c: Contract): number =>
  c.sections['Counterexamples'].length;

/**
 * A contract cannot be observed more strongly than the system it belongs to. Evidence may be
 * declared weak; it may not be declared stronger than it is.
 */
export const overclaimsOracle = (c: Contract, source: OracleClass): boolean =>
  c.oracleClass < source;
