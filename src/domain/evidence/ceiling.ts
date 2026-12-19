/**
 * What a source makes a scenario worth.
 *
 * This sits above `contract` and `discovery` rather than inside either, because it is the
 * one rule that needs both: a scenario declares what kind of evidence it is, a discovery
 * source says where the evidence came from, and only together do they say whether the
 * claim is admissible.
 */
import { DIRECTNESS, type DiscoverySource } from '../discovery/index.ts';
import type { Provenance } from '../contract/index.ts';

/**
 * The strongest provenance a scenario taken from this source may claim.
 *
 * A witness counts. A screen recording, a support call and a closed ticket are all
 * somebody seeing the real system, which is why they may claim `observed` and a
 * specification may not.
 */
export const provenanceCeiling = (source: DiscoverySource): Provenance => {
  if (source === 'probe') return 'probed';
  const directness = DIRECTNESS[source];
  return directness === 'machine-witnessed' || directness === 'person-witnessed'
    ? 'observed'
    : 'read';
};

/** How strong a claim each provenance is, so a ceiling can be compared against it. */
const PROVENANCE_RANK: Readonly<Record<Provenance, number>> = {
  observed: 0,
  probed: 1,
  read: 2,
  // A counterexample is not a claim about the source. It is a record of what an attempt
  // got wrong, and it is admissible from anywhere.
  counterexample: 0,
};

/**
 * Whether a scenario may claim this provenance, given where it came from.
 *
 * A counterexample is always admissible: it says what an attempt got wrong, which is a
 * fact about the attempt rather than a claim about the source.
 */
export const claimIsAdmissible = (
  provenance: Provenance,
  source: DiscoverySource,
): boolean =>
  provenance === 'counterexample' ||
  PROVENANCE_RANK[provenance] >= PROVENANCE_RANK[provenanceCeiling(source)];

/**
 * Whether a provenance names an observation without saying which one.
 *
 * `read` needs no source: the source is the code, and the scenario says so by being
 * `read`. An observation does not identify itself. Traffic, a log, a video and a support
 * ticket are all observations, and they grade differently on coverage, so a scenario that
 * claims one without naming it cannot be placed.
 */
export const needsNamedSource = (provenance: Provenance): boolean =>
  provenance === 'observed' || provenance === 'probed';
