/**
 * A wire surface one contract is reachable on.
 *
 * A contract is one boundary, and a boundary can be published several ways at once.
 * A boundary can be published several ways at once, and a surface nobody declared is a
 * surface nobody checks.
 */

export type Binding = {
  readonly id: string;
  /** How a caller reaches it. */
  readonly protocol: string;
  /** Whether the published interface documents it. */
  readonly published: boolean;
  /** Which observed fields decide agreement on this surface. */
  readonly compare: readonly string[];
  readonly note: string;
};

export type BindingProblem = {
  readonly id: string;
  readonly message: string;
};

/**
 * What is wrong with a contract's bindings. `checked` says whether the contract's behaviour is
 * verified against anything: a surface of one that stays or is deleted has nothing to check it
 * against, so it is not asked for a scenario (R-13).
 */
export const bindingProblems = (
  bindings: readonly Binding[],
  coveredIds: ReadonlySet<string>,
  checked = true,
): readonly BindingProblem[] => {
  const out: BindingProblem[] = [];
  const seen = new Set<string>();

  for (const b of bindings) {
    if (b.id === '') {
      out.push({ id: '(unnamed)', message: 'binding has no id' });
      continue;
    }
    if (seen.has(b.id)) out.push({ id: b.id, message: 'duplicate binding id' });
    seen.add(b.id);

    if (b.protocol === '') out.push({ id: b.id, message: 'protocol is required' });
    if (b.compare.length === 0) {
      out.push({
        id: b.id,
        message:
          'no fields decide agreement on this surface. Two surfaces can differ in what ' +
          'is worth comparing, which is why each declares its own',
      });
    }
    if (!b.published && b.note === '') {
      out.push({
        id: b.id,
        message:
          'an undocumented surface needs a note. Nobody generated a client from it, so ' +
          'whether it has callers at all is the first thing a reader will ask',
      });
    }
    if (checked && !coveredIds.has(b.id)) {
      out.push({
        id: b.id,
        message: 'no scenario covers this surface, so nothing checks it',
      });
    }
  }
  return out;
};

/** A scenario naming no binding covers every one of them. */
export const coveredBy = (
  bindings: readonly Binding[],
  scenarioBindings: readonly (readonly string[])[],
): ReadonlySet<string> => {
  const covered = new Set<string>();
  for (const named of scenarioBindings) {
    if (named.length === 0) {
      for (const b of bindings) covered.add(b.id);
      continue;
    }
    for (const id of named) covered.add(id);
  }
  return covered;
};
