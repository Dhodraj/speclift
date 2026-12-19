/**
 * A semantic mapping: one construct in the source dependency, and what preserves it
 * in the target dependency.
 *
 * A declared break is the wrong shape for this. A break says a behaviour must not be
 * preserved. A mapping says it must be preserved, and here is the translation that
 * preserves it.
 */
import type { ContractId } from '../shared/index.ts';

/**
 * Whether the claim behind a mapping can be falsified by looking at data.
 *
 * A testable claim is about data and becomes an assertion. An accepted claim is about
 * the application and no query can contradict it, so it needs a name against it. An
 * unclassified assumption is a refusal.
 */
export type AssumptionKind = 'testable' | 'accepted';

export const ASSUMPTION_KINDS: readonly AssumptionKind[] = ['testable', 'accepted'];

export const isAssumptionKind = (value: string): value is AssumptionKind =>
  (ASSUMPTION_KINDS as readonly string[]).includes(value);

export type Mapping = {
  readonly id: string;
  /** The construct in the source dependency. */
  readonly construct: string;
  /** What it does there. */
  readonly from: string;
  /** What preserves it in the target dependency. */
  readonly to: string;
  /** How this goes wrong quietly if the mapping is wrong. */
  readonly hazard: string;
  readonly assumption: AssumptionKind | '';
  /** The claim. For a testable assumption, the assertion to run. */
  readonly claim: string;
  /** Required for an accepted assumption: who signed it. */
  readonly signature: string;
  /** Contracts whose recorded behaviour depends on this mapping. */
  readonly affects: readonly ContractId[];
};

/** No target construct is chosen yet: building either side would be the decision. */
export const isUndecided = (m: Mapping): boolean =>
  m.to === '' || /\bundecided\b|NEEDS DECISION/i.test(m.to);

export type MappingProblem = {
  readonly id: string;
  readonly message: string;
};

export const mappingProblems = (
  mappings: readonly Mapping[],
  knownContracts: ReadonlySet<string>,
): readonly MappingProblem[] => {
  const out: MappingProblem[] = [];
  const seen = new Set<string>();

  for (const m of mappings) {
    if (m.id === '') {
      out.push({ id: '(unnamed)', message: 'mapping has no id' });
      continue;
    }
    if (seen.has(m.id)) out.push({ id: m.id, message: 'duplicate mapping id' });
    seen.add(m.id);

    for (const [field, value] of [
      ['construct', m.construct],
      ['from', m.from],
      ['to', m.to],
      ['hazard', m.hazard],
    ] as const) {
      if (value === '') out.push({ id: m.id, message: `${field} is required` });
    }

    if (m.assumption === '') {
      out.push({
        id: m.id,
        message:
          'the assumption is unclassified. Say testable, meaning a query could ' +
          'contradict it, or accepted, meaning none could and somebody signs for it',
      });
    }
    if (m.assumption === 'testable' && m.claim === '') {
      out.push({
        id: m.id,
        message: 'a testable assumption needs the claim, as something that can be run',
      });
    }
    if (m.assumption === 'accepted' && m.signature === '') {
      out.push({
        id: m.id,
        message:
          'an accepted assumption needs a name against it. No query can falsify it, so a ' +
          'person is the only thing standing behind it',
      });
    }
    for (const contract of m.affects) {
      if (!knownContracts.has(contract)) {
        out.push({ id: m.id, message: `affects '${contract}', which is not a contract` });
      }
    }
  }
  return out;
};

export const byId = (mappings: readonly Mapping[], id: string): Mapping | undefined =>
  mappings.find((m) => m.id === id);

export type MappingSummary = {
  readonly total: number;
  readonly testable: number;
  readonly accepted: number;
  readonly unclassified: number;
};

export const summariseMappings = (mappings: readonly Mapping[]): MappingSummary => ({
  total: mappings.length,
  testable: mappings.filter((m) => m.assumption === 'testable').length,
  accepted: mappings.filter((m) => m.assumption === 'accepted').length,
  unclassified: mappings.filter((m) => m.assumption === '').length,
});
