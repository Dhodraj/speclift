/**
 * Behaviour deltas: a reviewable correction to what we recorded about the source. Borrowed from
 * OpenSpec's ADDED, MODIFIED and REMOVED sections, with one deliberate difference.
 */
import type { CheckId, ContractId } from '../shared/index.ts';
import type { Requirement, Scenario } from '../contract/index.ts';

export type Removal = {
  readonly id: CheckId;
  readonly why: string;
};

export type Delta = {
  readonly contract: ContractId;
  readonly added: readonly Requirement[];
  readonly modified: readonly Requirement[];
  readonly removed: readonly Removal[];
};

export type DeltaProblem = {
  readonly id: string;
  readonly message: string;
};

export const isEmpty = (d: Delta): boolean =>
  d.added.length === 0 && d.modified.length === 0 && d.removed.length === 0;

const words = (text: string): string => text.replace(/\s+/g, ' ').trim();
const lines = (xs: readonly string[]): string => xs.map(words).join('\n');

/**
 * The same case: every line its scenario block carries, compared with whitespace collapsed,
 * except the SUPERSEDED BY marker a later correction adds to the older reading.
 */
export const sameCase = (a: Scenario, b: Scenario): boolean =>
  a.slug === b.slug &&
  a.provenance === b.provenance &&
  a.source === b.source &&
  words(a.evidence) === words(b.evidence) &&
  lines(a.paths) === lines(b.paths) &&
  lines(a.when) === lines(b.when) &&
  lines(a.then) === lines(b.then) &&
  lines(a.who) === lines(b.who) &&
  lines(a.where) === lines(b.where) &&
  words(a.why) === words(b.why) &&
  lines(a.affects) === lines(b.affects) &&
  lines(a.bindings) === lines(b.bindings) &&
  lines(a.mappings) === lines(b.mappings) &&
  lines(a.blockedBy) === lines(b.blockedBy) &&
  lines(a.deferredTo) === lines(b.deferredTo) &&
  words(a.supersedes) === words(b.supersedes) &&
  a.attempt === b.attempt;

const clashMessage =
  'the contract already holds a case with this title and different content. Folding it would ' +
  'leave two scenarios with one title, and one check id for both. Say which reading is right: ' +
  'give the delta\'s case a title of its own, or take it out of the delta if the contract ' +
  'already says it';

/**
 * Problems with a delta against the contract it folds into. `existing` is the contract's live
 * check ids; `present` is every scenario it holds, superseded ones included, so a case already
 * folded, or applied by hand, can be told from a clash (R-69).
 */
export const deltaProblems = (
  delta: Delta,
  existing: ReadonlySet<string>,
  present: readonly Scenario[] = [],
): readonly DeltaProblem[] => {
  const out: DeltaProblem[] = [];
  const held = (s: Scenario): Scenario | undefined => present.find((p) => p.slug === s.slug);

  for (const req of [...delta.added, ...delta.modified]) {
    for (const s of req.scenarios) {
      const there = held(s);
      if (there !== undefined && !sameCase(there, s)) out.push({ id: s.id, message: clashMessage });
    }
  }

  for (const req of delta.added) {
    for (const s of req.scenarios) {
      const there = held(s);
      if (there !== undefined) continue;
      if (existing.has(s.id)) {
        out.push({
          id: s.id,
          message: 'listed as ADDED but already exists. A correction is MODIFIED, not ADDED',
        });
      }
    }
  }

  for (const req of delta.modified) {
    for (const s of req.scenarios) {
      if (s.supersedes === '') {
        out.push({
          id: s.id,
          message:
            'listed as MODIFIED with no SUPERSEDES. Name the check it replaces, or the ' +
            'record ends up holding two readings and no note of which came first',
        });
        continue;
      }
      const there = held(s);
      if (there !== undefined && sameCase(there, s)) continue;
      if (s.supersedes === (s.id as string)) {
        out.push({
          id: s.id,
          message:
            'supersedes itself, because the correction reuses the title of the reading it ' +
            'replaces and a check id derives from its title. Give the corrected reading a ' +
            'title that says what it now claims, or the record folds one scenario on top ' +
            'of another and keeps the old calibration for a statement it never saw',
        });
        continue;
      }
      if (!existing.has(s.supersedes)) {
        out.push({ id: s.id, message: `supersedes '${s.supersedes}', which does not exist` });
      }
    }
  }

  for (const r of delta.removed) {
    if (!existing.has(r.id)) {
      out.push({ id: r.id, message: 'listed as REMOVED but does not exist' });
    }
    if (r.why === '') {
      out.push({
        id: r.id,
        message:
          'removed with no reason. A reading withdrawn without one is indistinguishable ' +
          'from a reading nobody could make pass, and those need opposite responses',
      });
    }
  }

  return out;
};

/** What folding a delta will do. Computed before anything is written. */
export type FoldPlan = {
  /** Requirements to append, in order, holding only the cases the contract does not have. */
  readonly append: readonly Requirement[];
  /** Scenario slug, and the id or reason that replaced it. */
  readonly supersede: readonly { readonly slug: string; readonly by: string }[];
  readonly addedIds: readonly CheckId[];
  readonly modifiedIds: readonly CheckId[];
  readonly removedIds: readonly CheckId[];
  /** Cases the contract already holds with the same content, so folding them again is skipped. */
  readonly presentIds: readonly CheckId[];
  /** Cases whose title the contract holds with different content. The fold refuses on any. */
  readonly clashes: readonly DeltaProblem[];
};

const slugOf = (id: string): string => id.split(':')[1] ?? '';

/**
 * Plan the fold of a delta into a contract holding `present`, every scenario it has. Folding is
 * idempotent: a case already there with the same content is skipped, so a correction applied by
 * hand and carried into the next move is not folded twice. A case whose title is there with
 * different content is a clash, and the fold refuses (R-69).
 */
export const planFold = (delta: Delta, present: readonly Scenario[] = []): FoldPlan => {
  const append: Requirement[] = [];
  const supersede: { slug: string; by: string }[] = [];
  const addedIds: CheckId[] = [];
  const modifiedIds: CheckId[] = [];
  const removedIds: CheckId[] = [];
  const presentIds: CheckId[] = [];
  const clashes: DeltaProblem[] = [];

  for (const req of [...delta.added, ...delta.modified]) {
    const fresh: Scenario[] = [];
    for (const s of req.scenarios) {
      const there = present.find((p) => p.slug === s.slug);
      if (there === undefined) {
        fresh.push(s);
      } else if (sameCase(there, s)) {
        presentIds.push(s.id);
        // Marking the reading it replaces is idempotent, and a hand edit may have left it out.
        if (s.supersedes !== '') supersede.push({ slug: slugOf(s.supersedes), by: s.id });
      } else {
        clashes.push({ id: s.id, message: clashMessage });
      }
    }
    // A requirement whose every case is already there was folded before: nothing to append.
    if (req.scenarios.length > 0 && fresh.length === 0) continue;
    append.push({ ...req, scenarios: fresh });
    for (const s of fresh) {
      if (s.supersedes === '') {
        addedIds.push(s.id);
      } else {
        modifiedIds.push(s.id);
        supersede.push({ slug: slugOf(s.supersedes), by: s.id });
      }
    }
  }

  for (const r of delta.removed) {
    removedIds.push(r.id);
    supersede.push({ slug: slugOf(r.id), by: `removed: ${r.why}` });
  }

  return { append, supersede, addedIds, modifiedIds, removedIds, presentIds, clashes };
};
