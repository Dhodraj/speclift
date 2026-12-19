/**
 * Which side of the seal a check falls on. Deterministic, from a salt declared once and the
 * check's own id, and drawn within each requirement rather than across the whole port.
 */
import type { Partition } from './check.ts';
import type { Provenance } from '../contract/index.ts';

/** A hex digest of a string. Supplied by an adapter. */
export type Hasher = (input: string) => string;

/** Where a check's id lands in [0, 1], from the salt. The same salt always gives the same draw. */
const drawFor = (hash: Hasher, salt: string, id: string): number =>
  Number.parseInt(hash(`${salt}|${id}`).slice(0, 8), 16) / 0xffffffff;

export const partitionFor = (
  hash: Hasher,
  salt: string,
  id: string,
  fraction: number,
): Partition => {
  if (fraction <= 0) return 'tuned';
  return drawFor(hash, salt, id) < fraction ? 'held-out' : 'tuned';
};

/**
 * A counterexample is always tuned. It is a case the port has already been corrected against, so
 * holding it back would measure nothing.
 */
export const partitionForScenario = (
  hash: Hasher,
  salt: string,
  id: string,
  fraction: number,
  provenance: Provenance,
): Partition =>
  provenance === 'counterexample' ? 'tuned' : partitionFor(hash, salt, id, fraction);

/** One case in a requirement, as the partition sees it. */
export type Draw = { readonly id: string; readonly provenance: Provenance };

/**
 * The partition for every case of one requirement.
 *
 * Drawn independently, a requirement with one case is either built blind or held back whole,
 * and a requirement with several can lose all of them to the seal. Either way the builder is
 * handed a rule with no case, or the gate measures a rule the port was never shown. So the draw
 * is kept, and two limits are put on it: the only case of a requirement is never held back, and
 * at least one case of every requirement stays tuned. Where the draw would hold back all of
 * them, the case drawn last goes tuned, which keeps the result reproducible from the salt.
 */
export const partitionRequirement = (
  hash: Hasher,
  salt: string,
  fraction: number,
  cases: readonly Draw[],
): ReadonlyMap<string, Partition> => {
  const out = new Map<string, Partition>(cases.map((c) => [c.id, 'tuned']));
  if (cases.length < 2 || fraction <= 0) return out;

  const held = cases
    .filter((c) => c.provenance !== 'counterexample')
    .map((c) => ({ id: c.id, draw: drawFor(hash, salt, c.id) }))
    .filter((c) => c.draw < fraction)
    .sort((a, b) => a.draw - b.draw || a.id.localeCompare(b.id));
  const keep = held.length === cases.length ? held.slice(0, -1) : held;
  for (const c of keep) out.set(c.id, 'held-out');
  return out;
};
