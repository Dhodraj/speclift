/**
 * A confidence item: a point in the target where the source's behaviour was not established, so
 * the builder implemented the most likely behaviour and recorded it (R-54, R-55, R-56). The target never
 * holds a placeholder that fails; it holds complete code, and every such point is one of these,
 * tagged in the code as `confidence: C-n`.
 */
import type { ContractId } from '../shared/index.ts';
import { parseSignature } from '../shared/index.ts';

/**
 * What the builder's choice rests on.
 *
 * - `read`: the closest reading of the source's code.
 * - `platform`: how the source's runtime, library or driver behaves, not seen on the source.
 * - `default`: a choice with no evidence behind it.
 */
export type Basis = 'read' | 'platform' | 'default';

export const BASES: readonly Basis[] = ['read', 'platform', 'default'];

export const isBasis = (value: string): value is Basis => (BASES as readonly string[]).includes(value);

/**
 * What an item concerns (R-55, R-81).
 *
 * - `source`: what the source does, which the record did not establish. It bears on how faithful
 *   the port is, so it is scored.
 * - `target`: something the target adds that the source never had, such as the path of a health
 *   endpoint the target state requires. It says nothing about fidelity to the source, so it is in
 *   no score. It is a decision for a named person to confirm.
 */
export type Concern = 'source' | 'target';

export const CONCERNS: readonly Concern[] = ['source', 'target'];

export const isConcern = (value: string): value is Concern => (CONCERNS as readonly string[]).includes(value);

export type ConfidenceItem = {
  /** `C-1` onward, given by the CLI. */
  readonly id: string;
  readonly contract: ContractId;
  /** Where the builder put it, as `<file>:<line>` in the target. */
  readonly where: string;
  /** What was implemented at that point. */
  readonly what: string;
  readonly basis: Basis;
  /** What an engineer can do to raise it, as the builder saw it. */
  readonly action: string;
  /** The declared gap this implements, or empty. A gap's item is scored low until confirmed. */
  readonly gap: string;
  /**
   * Who confirmed a gap's implementation, or something the target adds. A person only: a
   * delegated signature does not count.
   */
  readonly confirmed: string;
  /** A case recorded since, whose evidence now stands for this item. Empty until one is. */
  readonly resolvedBy: string;
  /** What it concerns. An item recorded before the field existed concerns the source. */
  readonly concerns: Concern;
  /** For something the target adds, who must confirm it, as the builder named them. Else empty. */
  readonly confirmBy: string;
};

/** A mapping's testable claim, run, with what it returned. */
export type ClaimRun = {
  readonly mapping: string;
  readonly note: string;
};

/**
 * Where the environment verification ran in differs from production, and for which behaviours:
 * each a case id, a contract id, a mapping id, a break id or an item id.
 */
export type EnvironmentDifference = {
  readonly appliesTo: readonly string[];
  readonly how: string;
};

/**
 * An item withdrawn because the point it described is no longer in the target, such as the
 * items of an attempt that failed and was reverted. The row is kept, with the reason and the
 * day. It is in no score and no tag may name it (R-55, R-56).
 */
export type RetiredItem = {
  readonly id: string;
  readonly contract: ContractId;
  readonly what: string;
  readonly why: string;
  readonly on: string;
};

/** `confidence.md` in the record, written only by the CLI. */
export type ConfidenceRecord = {
  readonly items: readonly ConfidenceItem[];
  readonly retired: readonly RetiredItem[];
  readonly runs: readonly ClaimRun[];
  readonly differences: readonly EnvironmentDifference[];
};

export const emptyConfidence = (): ConfidenceRecord => ({ items: [], retired: [], runs: [], differences: [] });

/** The next free id, `C-1` onward. A retired item's id is never given again. */
export const nextItemId = (items: readonly { readonly id: string }[]): string => {
  const used = items.map((i) => Number(/^C-(\d+)$/.exec(i.id)?.[1])).filter((n) => Number.isFinite(n));
  return `C-${(used.length === 0 ? 0 : Math.max(...used)) + 1}`;
};

/** `<file>:<line>`, or `<file>:<line>-<line>`. */
export const isPlace = (where: string): boolean => /^\S+:\d+(?:-\d+)?$/.test(where.trim());

/** A gap's item stays low until a person, not a delegation, confirms it. */
export const isConfirmedByPerson = (item: ConfidenceItem): boolean =>
  parseSignature(item.confirmed)?.kind === 'person';

export type ItemProblem = { readonly id: string; readonly message: string };

/**
 * What makes a recorded item unusable. The contract and gap it names must exist, because an
 * engineer follows an item from the report to the code and to the contract.
 */
export const itemProblems = (
  record: ConfidenceRecord,
  gapsOf: (contract: string) => readonly string[] | undefined,
): readonly ItemProblem[] => {
  const out: ItemProblem[] = [];
  const seen = new Set<string>();
  for (const item of record.items) {
    if (seen.has(item.id)) out.push({ id: item.id, message: 'the same id is used twice' });
    seen.add(item.id);
    const gaps = gapsOf(item.contract);
    if (gaps === undefined) {
      out.push({ id: item.id, message: `names '${item.contract}', which has no contract document` });
    } else if (item.gap !== '' && !gaps.includes(item.gap)) {
      out.push({ id: item.id, message: `implements gap '${item.gap}', which '${item.contract}' does not declare` });
    }
    if (!isPlace(item.where)) out.push({ id: item.id, message: `'${item.where}' is not a place in the target, as <file>:<line>` });
    if (item.what.trim() === '') out.push({ id: item.id, message: 'says nothing about what was implemented' });
    if (item.action.trim() === '') out.push({ id: item.id, message: 'names no action that would raise it' });
    if (item.confirmed !== '' && item.gap === '' && item.concerns !== 'target') {
      out.push({
        id: item.id,
        message: 'is confirmed, but a person confirms only an item implementing a declared gap, or something the target adds',
      });
    }
    // Something the target adds is nothing the source did, so no gap and no case can be about it.
    if (item.concerns === 'target') {
      if (item.confirmBy.trim() === '') {
        out.push({ id: item.id, message: 'concerns something the target adds, and names nobody to confirm it' });
      }
      if (item.gap !== '') {
        out.push({
          id: item.id,
          message: `concerns something the target adds, and implements the declared gap '${item.gap}', which is a rule of the source`,
        });
      }
      if (item.resolvedBy !== '') {
        out.push({
          id: item.id,
          message: `concerns something the target adds, and is resolved by the case '${item.resolvedBy}', which records what the source does`,
        });
      }
    }
  }
  return out;
};
