/**
 * A contradiction between two inputs, found when the scope is declared. The source does something
 * a target rule forbids.
 */
import type { CheckId, ContractId } from '../shared/index.ts';
import type { Disposition } from '../contract/seam.ts';
import type { Scenario } from '../contract/scenario.ts';
import type { DeclaredBreak, Invariant } from './project.ts';

export type Resolution =
  | { readonly kind: 'unresolved' }
  /** A break declared before any result, naming this rule. */
  | { readonly kind: 'declared-break'; readonly id: string }
  /** The target provides it by other means, so no ported code will do this. */
  | { readonly kind: 'superseded' }
  /** It is not being ported, so the rule never applies to it. */
  | { readonly kind: 'out-of-scope'; readonly disposition: Disposition };

export type Conflict = {
  readonly invariant: string;
  readonly statement: string;
  readonly contract: ContractId;
  readonly check: CheckId;
  readonly excerpt: string;
  readonly resolution: Resolution;
};

export const isUnresolved = (c: Conflict): boolean => c.resolution.kind === 'unresolved';

/** Everything a rule could be matched against: the requirement and both halves. */
const textOf = (s: Scenario): string =>
  [s.requirement, s.title, ...s.when, ...s.then].join(' — ');

export type ConflictInput = {
  readonly invariants: readonly Invariant[];
  readonly breaks: readonly DeclaredBreak[];
  readonly scenarios: readonly Scenario[];
  readonly dispositionOf: (id: ContractId) => Disposition | undefined;
};

const resolve = (
  input: ConflictInput,
  invariant: Invariant,
  contract: ContractId,
): Resolution => {
  const disposition = input.dispositionOf(contract);
  if (disposition === 'superseded') return { kind: 'superseded' };
  if (disposition !== undefined && disposition !== 'moves') {
    return { kind: 'out-of-scope', disposition };
  }
  const covering = input.breaks.find(
    (b) => b.contract === contract && b.addresses.includes(invariant.id),
  );
  if (covering !== undefined) return { kind: 'declared-break', id: covering.id };
  return { kind: 'unresolved' };
};

export const findConflicts = (input: ConflictInput): readonly Conflict[] => {
  const out: Conflict[] = [];

  for (const invariant of input.invariants) {
    if (invariant.forbids === '') continue;
    let pattern: RegExp;
    try {
      pattern = new RegExp(invariant.forbids, 'i');
    } catch {
      // An unusable pattern is reported by validation, not silently skipped here.
      continue;
    }
    for (const scenario of input.scenarios) {
      const text = textOf(scenario);
      const found = pattern.exec(text);
      if (found === null) continue;
      out.push({
        invariant: invariant.id,
        statement: invariant.statement,
        contract: scenario.contract,
        check: scenario.id,
        excerpt: found[0].slice(0, 120),
        resolution: resolve(input, invariant, scenario.contract),
      });
    }
  }

  return out;
};

export const badPatterns = (invariants: readonly Invariant[]): readonly string[] =>
  invariants
    .filter((i) => {
      if (i.forbids === '') return false;
      try {
        new RegExp(i.forbids);
        return false;
      } catch {
        return true;
      }
    })
    .map((i) => i.id);
