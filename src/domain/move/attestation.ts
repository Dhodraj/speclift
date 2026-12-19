/**
 * What a person or an agent puts their name to as a move closes (R-67, R-68). The framework
 * computes what it can when a move is archived, and none of that is a box. What is left is what
 * only the builder, the verifier or the operator can say, and the words are the framework's: a
 * line that is missing, reworded or unticked refuses the archive.
 *
 * In a run a script ticked every box, and when the archive refused on one box left open,
 * the agent reworded the box and ticked it.
 */
export type Attester = 'operator' | 'builder' | 'verifier';

export const ATTESTERS: readonly Attester[] = ['operator', 'builder', 'verifier'];

export const isAttester = (value: string): value is Attester =>
  (ATTESTERS as readonly string[]).includes(value);

/** The section of a move's tasks that holds the attestations, one heading per attester under it. */
export const ATTESTATIONS_HEADING = 'Attestations';

/** One statement the template asks somebody to attest. */
export type Attestation = {
  readonly by: Attester;
  readonly text: string;
};

/** A statement as it stands in a move's tasks: who it is under, its words, and whether it is ticked. */
export type WrittenAttestation = Attestation & { readonly done: boolean };

export type AttestationProblem =
  /** No line under that attester carries these words: it was removed, or reworded. */
  | { readonly kind: 'missing'; readonly attestation: Attestation }
  | { readonly kind: 'unticked'; readonly attestation: Attestation };

const words = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * What stands between a move's tasks and the attestations the template requires. A line counts
 * when it is under the same attester and carries the same words, however it is wrapped.
 */
export const attestationProblems = (
  required: readonly Attestation[],
  written: readonly WrittenAttestation[],
): readonly AttestationProblem[] =>
  required.flatMap((attestation): readonly AttestationProblem[] => {
    const found = written.filter((w) => w.by === attestation.by && words(w.text) === words(attestation.text));
    if (found.length === 0) return [{ kind: 'missing', attestation }];
    return found.some((w) => w.done) ? [] : [{ kind: 'unticked', attestation }];
  });

export const describeAttestationProblem = (p: AttestationProblem): string => {
  const line = `the ${p.attestation.by}'s attestation "${words(p.attestation.text)}"`;
  switch (p.kind) {
    case 'missing':
      return `${line} is missing or reworded`;
    case 'unticked':
      return `${line} is not ticked`;
    default: {
      const never: never = p;
      return never;
    }
  }
};

/**
 * Attestations a template once asked for and no longer does, because the framework now works
 * them out. A move created before keeps the line in its tasks; it counts as no task, ticked or
 * not, so the move closes on the computed check alone (R-67).
 */
export const RETIRED_ATTESTATIONS: readonly string[] = [
  // Computed at archive (R-67).
  'Substrate this contract depends on is already ported, and its version is pinned',
];

/** Whether a task's text is an attestation the template no longer asks for. */
export const isRetiredAttestation = (text: string): boolean =>
  RETIRED_ATTESTATIONS.some((r) => words(r) === words(text));

