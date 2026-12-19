/**
 * Something the target holds that no contract asked for.
 *
 * The framework validates the declaration against the source and the checks against the
 * source. Nothing asked what the target contains, so a build could add a capability the
 * source never had and every rule would pass. A mapping says a behaviour must be preserved
 * and a declared break says it must not. This is the third case, and it had no artefact:
 * something that is in the target and in no contract.
 *
 * It cannot be detected by reading the target, because the framework is agnostic to the
 * target's language and will not parse it. So it is declared by whoever built it, and what
 * the framework does is refuse the kinds that must not exist.
 */
import type { ContractId } from '../shared/index.ts';

export type AdditionKind =
  /** The target's stack requires it and no contract asked for it: a manifest, an entry point. */
  | 'scaffolding'
  /** A stub the framework itself demanded, as proof that an insertion point exists. */
  | 'insertion-stub'
  /** A test double. It stands in for something real in a test and ships in no build. */
  | 'double'
  /**
   * Something a caller can use. The source did not have it.
   *
   * Always a refusal. A capability with no contract behind it is not a port, and it is the
   * one addition that changes what the system does.
   */
  | 'capability';

export const ADDITION_KINDS: readonly AdditionKind[] = [
  'scaffolding',
  'insertion-stub',
  'double',
  'capability',
];

export const isAdditionKind = (value: string): value is AdditionKind =>
  (ADDITION_KINDS as readonly string[]).includes(value);

export type Addition = {
  readonly id: string;
  /** The file, module or configuration value. Named precisely enough to find. */
  readonly what: string;
  readonly kind: AdditionKind;
  readonly why: string;
  /**
   * Whether a caller can reach it, by a request, a configuration value or a flag.
   *
   * The load-bearing field. Whatever it is called, an addition a caller can reach is a
   * capability, and a capability needs a contract.
   */
  readonly reachable: boolean;
  /** The insertion point it proves, for kind `insertion-stub`. */
  readonly slot: string;
  /** The contract whose move created it. Empty for scaffolding the port needed once. */
  readonly fromMove: ContractId | '';
};

export type AdditionProblem = {
  readonly id: string;
  readonly message: string;
};

export const additionProblems = (
  additions: readonly Addition[],
  slots: ReadonlySet<string>,
): readonly AdditionProblem[] => {
  const out: AdditionProblem[] = [];
  const seen = new Set<string>();

  for (const a of additions) {
    if (seen.has(a.id)) out.push({ id: a.id, message: 'declared twice' });
    seen.add(a.id);

    if (a.what === '') {
      out.push({ id: a.id, message: 'does not say what was added. Name the file or the value' });
    }
    if (a.why === '') {
      out.push({
        id: a.id,
        message:
          'no reason. Something in the target that nothing asked for and nobody explained is ' +
          'indistinguishable from a mistake, and in six months nobody will be able to tell',
      });
    }

    if (a.reachable) {
      out.push({
        id: a.id,
        message:
          `a caller can reach this and it is declared '${a.kind}'. Whatever it is called, ` +
          'something a caller can reach is a capability, and a capability needs a contract, or ' +
          'the target architecture has to specify it. Give it one of the two, or put it out of ' +
          'reach',
      });
    }

    if (a.kind === 'capability') {
      out.push({
        id: a.id,
        message:
          'a capability the source did not have. That is not a port. Open a contract for it ' +
          'and move it, or take it out. Building it here is how a port quietly becomes a ' +
          'rewrite',
      });
    }

    if (a.kind === 'insertion-stub') {
      if (a.slot === '') {
        out.push({ id: a.id, message: 'an insertion stub must name the slot it proves' });
      } else if (!slots.has(a.slot)) {
        out.push({ id: a.id, message: `names slot '${a.slot}', which is not declared` });
      }
    } else if (a.slot !== '') {
      out.push({
        id: a.id,
        message: `names slot '${a.slot}' and is '${a.kind}'. Only an insertion stub proves a slot`,
      });
    }
  }
  return out;
};

/** Stubs standing in an insertion point, so a measurement can say what it inserted beside. */
export const stubsInSlot = (additions: readonly Addition[], slot: string): readonly Addition[] =>
  additions.filter((a) => a.kind === 'insertion-stub' && a.slot === slot);

export type AdditionSummary = {
  readonly total: number;
  readonly reachable: number;
  readonly byKind: Readonly<Record<AdditionKind, number>>;
};

export const summariseAdditions = (additions: readonly Addition[]): AdditionSummary => ({
  total: additions.length,
  reachable: additions.filter((a) => a.reachable).length,
  byKind: Object.fromEntries(
    ADDITION_KINDS.map((kind) => [kind, additions.filter((a) => a.kind === kind).length]),
  ) as Record<AdditionKind, number>,
});
