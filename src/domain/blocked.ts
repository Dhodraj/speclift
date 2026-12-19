import { scenariosFor, type Contract } from './contract/index.ts';
import { isUndecided, type Mapping } from './mapping/index.ts';

/**
 * Every case that waits on an undecided mapping, with the mappings it waits on.
 *
 * A move measured against such a case can only escalate, because no target meets a
 * behaviour nobody has chosen. A move that proceeds anyway ports behaviour nobody chose. A mapping
 * the case names that is not declared counts as undecided, since nothing chose it either.
 */
export const blockedCases = (
  contracts: readonly Contract[],
  mappings: readonly Mapping[],
): ReadonlyMap<string, readonly string[]> => {
  const byId = new Map(mappings.map((m) => [m.id, m]));
  const out = new Map<string, readonly string[]>();
  for (const contract of contracts) {
    for (const scenario of scenariosFor(contract)) {
      const waiting = scenario.blockedBy.filter((id) => {
        const m = byId.get(id);
        return m === undefined || isUndecided(m);
      });
      if (waiting.length > 0) out.set(scenario.id as string, waiting);
    }
  }
  return out;
};
