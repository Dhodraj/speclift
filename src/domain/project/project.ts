/**
 * The declared half of the specification: what is acceptable, decided before any result from the
 * target is seen.
 */
import type { ContractId, SubstrateId } from '../shared/index.ts';
import type { OracleClass } from '../oracle/index.ts';
import type { Disposition } from '../contract/index.ts';
import { isPlaceholder, isReason, notAPerson } from '../shared/index.ts';

export type SourceRef = {
  readonly path: string;
  readonly pinnedAt: string;
  readonly frozenAt: string;
  readonly runnable: boolean;
  readonly oracleClass: OracleClass;
  /**
   * Why the class is what it is. Required below class 1, so a later reader can tell
   * "we could not" from "we chose not to".
   */
  readonly oracleReason: string;
};

export type Invariant = {
  readonly id: string;
  readonly statement: string;
  /** How anyone would tell. Prose is allowed and is labelled as unchecked. */
  readonly howChecked: string;
  /**
   * A pattern matching recorded behaviour this rule forbids, if any. Declared by whoever writes
   * the rule, because they know what it rules out.
   */
  readonly forbids: string;
};

/** A rule nobody can evaluate is prose, and prose guards nothing. */
export const isEvaluable = (i: Invariant): boolean =>
  i.howChecked !== '' && !/^\s*(no|none|manual|prose)\b/i.test(i.howChecked);

export type Substrate = {
  readonly id: SubstrateId;
  readonly name: string;
  /** Why it cannot be independently reverted. Required. */
  readonly reason: string;
  readonly version: number;
};

/** Behaviour that must not be preserved, declared before any result is seen. */
export type DeclaredBreak = {
  readonly id: string;
  readonly contract: ContractId;
  readonly what: string;
  readonly why: string;
  readonly expect: string;
  /** Invariant ids this break resolves. A break that resolves nothing names none. */
  readonly addresses: readonly string[];
  /**
   * Fidelity floor ids this break knowingly breaches.
   *
   * The framework cannot detect a breach. Declaring one is what makes the floor
   * load-bearing rather than decorative.
   */
  readonly breaches: readonly string[];
  /**
   * Check ids whose behaviour this break says must not be preserved.
   *
   * Named rather than inferred. A conflict is found by matching a scenario's wording
   * against an invariant's pattern, which catches the cases worded like the pattern and
   * misses the rest. A conflict found for some of the checks a break covers is worse than
   * none: it produces a brief that tells an agent to
   * preserve behaviour and to break it, in the same document.
   *
   * A check named here is not part of the behaviour bar. Its outcome is to differ in the
   * way `expect` describes.
   */
  readonly covers: readonly string[];
  /** Who decided it: a person, or `delegated: <policy>` (R-86). Empty when unsigned. */
  readonly signed: string;
};

export type ScopeEntry = {
  readonly id: ContractId;
  /** A bare id is a list, not a decision. */
  readonly reason: string;
  /**
   * Which done-means criteria survive leaving this behind, cited as `DM-n`, or the
   * words `no criterion`. A scope that is internally coherent can still defeat the
   * reason the port was started.
   */
  readonly survives: readonly string[];
  /** Contracts that replaced this one, when it was split rather than dropped. */
  readonly replacedBy: readonly ContractId[];
  /**
   * Who decided it, as written after `decided by`. Blank when nobody is named. Leaving a
   * behaviour out of the port is a person's decision (R-10).
   */
  readonly decidedBy: string;
};

/**
 * What the engineer wants done next, in order.
 *
 * Three at most, deliberately. A ranking built on an inventory that is still wrong is
 * harder to correct than no ranking, and the inventory is a guess until a few contracts
 * have been through the loop.
 */
export type Priority = {
  readonly position: number;
  readonly contract: ContractId;
  readonly why: string;
};

export const MAX_PRIORITIES = 3;

/** One numbered criterion of done, so a scope decision can cite it. */
export type DoneCriterion = {
  readonly id: string;
  readonly statement: string;
};

/**
 * A named place a step may be inserted later.
 *
 * The third kind of evolution is the one that cannot be retrofitted, because
 * retrofitting a slot means touching every caller. So a slot is declared, guarded by
 * an invariant, and proven by inserting something into it.
 */
/** One kind of evolution, and how many places the engineer accepts it costing. */
export type EvolvabilityTarget = {
  readonly kind: string;
  readonly places: number;
  /** Required when the number is looser than the default, so the choice is not silent. */
  readonly why: string;
  /** Who set it: a person, or `delegated: <policy>` (R-86). Empty when unsigned. */
  readonly signed: string;
};

export type InsertionPoint = {
  readonly id: string;
  /** What may be inserted here. */
  readonly what: string;
  /** Where it goes. */
  readonly where: string;
  /** What must not change when something is inserted. */
  readonly unchanged: string;
  /** The invariant that guards it. */
  readonly guardedBy: string;
};

/**
 * What must survive the move, stated as correctness rather than mechanism.
 *
 * The framework does not pick a representation, so it cannot refuse a pairing on its
 * own. What it can hold is the floor, and a refusal when a declared break breaches
 * one without saying so.
 */
export type FidelityFloor = {
  readonly id: string;
  readonly statement: string;
  readonly note: string;
};

/** Where a dependency goes, when it cannot simply be read and moved. */
export type DependencyDisposition = 'moves' | 'stays' | 'pinned' | 'rewritten';

export const DEPENDENCY_DISPOSITIONS: readonly DependencyDisposition[] = [
  'moves',
  'stays',
  'pinned',
  'rewritten',
];

export const isDependencyDisposition = (value: string): value is DependencyDisposition =>
  (DEPENDENCY_DISPOSITIONS as readonly string[]).includes(value);

/**
 * Something the source needs that cannot be read: a binary, a stored procedure, an
 * absent assembly, a licensed component.
 *
 * `ceiling` is the strongest oracle class any contract touching it may claim. A
 * dependency nobody can read cannot be observed through.
 */
export type ImmovableDependency = {
  readonly id: string;
  readonly what: string;
  readonly disposition: DependencyDisposition | '';
  readonly version: string;
  readonly ceiling: OracleClass;
};

/** The section of `project.md` that says whether the port holds cases back. */
export const HELD_BACK_HEADING = 'Held-back partition';

/**
 * Whether the port holds cases back (R-29). The held-back partition is the only measure of
 * whether a build was fitted to the cases it was shown, so going without it is a person's
 * decision, by name, with the reason. A port that says nothing uses it.
 */
export type HeldBackUse =
  | { readonly kind: 'used' }
  /** `signed` and `why` as written. Validation refuses a blank or a delegated signature. */
  | { readonly kind: 'not-used'; readonly signed: string; readonly why: string }
  /** `used` is written and is neither yes nor no. Read as used, and refused at `declare`. */
  | { readonly kind: 'unreadable'; readonly text: string };

/** What is wrong with the declaration of whether cases are held back, each as a sentence. */
export const heldBackProblems = (use: HeldBackUse): readonly string[] => {
  switch (use.kind) {
    case 'used':
      return [];
    case 'unreadable':
      return [`'${use.text}' is neither yes nor no. Write \`- used: yes\`, or \`- used: no\` with who decided and why`];
    case 'not-used': {
      const who = notAPerson(use.signed);
      const lead =
        'Going without the held-back partition removes the only measure of whether the build was fitted to its ' +
        'checks, so only a named person decides it';
      return [
        ...(who === 'nobody'
          ? [`says the partition is not used and names nobody. ${lead}: write \`- signed: <name>\``]
          : who === 'delegated'
            ? [`is signed under a delegation. ${lead}, never an agent under a policy`]
            : []),
        ...(!isReason(use.why)
          ? ['says the partition is not used and gives no reason. Write `- why:`, so whoever decides the gate can weigh it']
          : []),
      ];
    }
    default: {
      const never: never = use;
      return never;
    }
  }
};

/**
 * Who decided a port goes without the held-back partition, and why, for every place that says
 * so: the refusals to seal and open, the status, the gate and the pack. Undefined when it is used.
 */
export const decidedNotToHoldBack = (
  p: Project,
  ledger: { readonly seal: { readonly sealedAt: string } },
): { readonly who: string; readonly why: string } | undefined =>
  // Over a set already sealed the declaration is refused at `declare`, and a refused decision
  // takes no effect: the port still holds its cases back (R-89).
  p.heldBack.kind === 'not-used' && heldBackProblems(p.heldBack).length === 0 && ledger.seal.sealedAt === ''
    ? { who: p.heldBack.signed.trim(), why: p.heldBack.why.trim().replace(/\.$/, '') }
    : undefined;

/** The section of `project.md` that says whether the evolvability baseline was taken. */
export const BASELINE_HEADING = 'Evolvability baseline';

/**
 * Whether the port took its evolvability baseline on the source (R-41). The baseline can
 * only be taken before anything moves, so a port that reached the gate without one cannot take
 * it now. Declaring that it was not taken is a person's decision, by name, with the reason and
 * with what the port's completion test is instead. A port that says nothing is expected to have
 * one.
 */
export type BaselineTaken =
  | { readonly kind: 'taken' }
  /** `signed`, `why` and `instead` as written. Validation refuses a blank or a delegated signature. */
  | {
      readonly kind: 'not-taken';
      readonly signed: string;
      readonly why: string;
      readonly instead: string;
    }
  /** `taken` is written and is neither yes nor no. Read as taken, and refused at `declare`. */
  | { readonly kind: 'unreadable'; readonly text: string };

/** What is wrong with the declaration that the baseline was not taken, each as a sentence. */
export const baselineProblems = (use: BaselineTaken): readonly string[] => {
  switch (use.kind) {
    case 'taken':
      return [];
    case 'unreadable':
      return [`'${use.text}' is neither yes nor no. Write \`- taken: yes\`, or \`- taken: no\` with who decided, why, and what the completion test is instead`];
    case 'not-taken': {
      const who = notAPerson(use.signed);
      const lead =
        'A port driven by evolvability with no baseline has no completion test of its own, so only a named ' +
        'person decides it';
      return [
        ...(who === 'nobody'
          ? [`says the baseline was not taken and names nobody. ${lead}: write \`- signed: <name>\``]
          : who === 'delegated'
            ? [`is signed under a delegation. ${lead}, never an agent under a policy`]
            : []),
        ...(!isReason(use.why)
          ? ['says the baseline was not taken and gives no reason. Write `- why:`, so whoever decides the gate can weigh it']
          : []),
        ...(!isReason(use.instead)
          ? ['says the baseline was not taken and does not say what the completion test is instead. Write `- instead:`: a port with no completion test runs until people get tired of it']
          : []),
      ];
    }
    default: {
      const never: never = use;
      return never;
    }
  }
};

/**
 * Who decided the port goes without its baseline, why, and what the completion test is instead,
 * for every place that says so: the status, the gate, the pack and `speclift evolvability`.
 * Undefined when a baseline is expected.
 */
export const declaredNoBaseline = (
  p: Project,
  evolvability: { readonly measures: readonly { readonly on: 'source' | 'target' }[] },
): { readonly who: string; readonly why: string; readonly instead: string } | undefined =>
  // A baseline the port actually holds refuses the declaration at `declare`, and a refused
  // decision takes no effect: the port has its baseline and is measured against it.
  p.evolvabilityBaseline.kind === 'not-taken' &&
  baselineProblems(p.evolvabilityBaseline).length === 0 &&
  !evolvability.measures.some((m) => m.on === 'source')
    ? {
        who: p.evolvabilityBaseline.signed.trim(),
        why: p.evolvabilityBaseline.why.trim().replace(/\.$/, ''),
        instead: p.evolvabilityBaseline.instead.trim().replace(/\.$/, ''),
      }
    : undefined;

/** The section of `project.md` that says what may be sent to the source. */
export const PROBE_HEADING = 'Probe allowance';

/**
 * What may be sent to a source that answers and may only be asked within limits (R-18): the
 * address, exactly what may be sent and what never may, the contracts a probed case may be
 * recorded for, and the person who approved it. A port that declares none sends nothing.
 */
export type ProbeAllowance =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'declared';
      readonly address: string;
      readonly maySend: string;
      readonly neverSend: string;
      /** The contracts the allowance names, as written. */
      readonly contracts: readonly string[];
      /** Who approved it, as written. Validation refuses a blank or a delegated signature. */
      readonly approvedBy: string;
    }
  /** The section cannot be read one way: `allowed` is no beside an allowance, or is neither yes nor no. */
  | { readonly kind: 'unreadable'; readonly problem: string };

/**
 * What is wrong with a declared probe allowance, each as a sentence. None declared has no
 * problem. `known` holds the contracts that exist: an allowance that names anything else is
 * refused whole, so it does not stand for the contracts it names correctly either (R-89).
 */
export const probeAllowanceProblems = (allowance: ProbeAllowance, known: ReadonlySet<string>): readonly string[] => {
  switch (allowance.kind) {
    case 'none':
      return [];
    case 'unreadable':
      return [allowance.problem];
    case 'declared': {
      const who = notAPerson(allowance.approvedBy);
      const lead = 'A probe is sent to a running system, so only a named person approves what may be sent';
      return [
        ...(isPlaceholder(allowance.address)
          ? ['does not say where probes are sent. Write `- address:`, the one address the allowance covers']
          : []),
        ...(!isReason(allowance.maySend)
          ? ['does not say what may be sent. Write `- may send:`, exactly: the operations, the methods, the limits on their arguments']
          : []),
        ...(isPlaceholder(allowance.neverSend)
          ? ['does not say what may never be sent. Write `- never send:`, so the limit is stated and not inferred from what is allowed']
          : []),
        ...(allowance.contracts.length === 0
          ? ['names no contract. Write `- contracts:`, the contracts a probed case may be recorded for, comma separated']
          : []),
        ...allowance.contracts
          .filter((id) => !known.has(id))
          .map(
            (id) =>
              `names '${id}', which is not a contract. It names the contracts a probed case may be recorded for, ` +
              'and each has to exist: add the contract first, or take the name out',
          ),
        ...(who === 'nobody'
          ? [`names nobody who approved it. ${lead}: write \`- approved by: <name>\``]
          : who === 'delegated'
            ? [`is approved under a delegation. ${lead}, never an agent under a policy`]
            : []),
      ];
    }
    default: {
      const never: never = allowance;
      return never;
    }
  }
};

/**
 * The probe allowance that stands: declared, complete, and approved by a named person. One that
 * `declare` refuses takes no effect, so nothing may be sent under it (as R-89 has it for
 * every refused decision). Undefined when none stands. `known` holds the contracts that exist.
 */
export const standingAllowance = (
  p: Project,
  known: ReadonlySet<string>,
): Extract<ProbeAllowance, { kind: 'declared' }> | undefined =>
  p.probeAllowance.kind === 'declared' && probeAllowanceProblems(p.probeAllowance, known).length === 0
    ? p.probeAllowance
    : undefined;

/** Whether a probe may be sent for this contract: an allowance stands and names it. */
export const mayProbe = (p: Project, known: ReadonlySet<string>, contract: string): boolean =>
  standingAllowance(p, known)?.contracts.includes(contract) ?? false;

export type Scope = {
  readonly entries: Readonly<Record<Disposition, readonly ScopeEntry[]>>;
  /**
   * Lists declared empty on purpose, with a leading `none`. A blank section and a section that
   * says nothing belongs here are different answers, and only one of them means somebody looked.
   */
  readonly declaredEmpty: readonly Disposition[];
};

export type Project = {
  readonly name: string;
  /**
   * Content hash of the declaration, so anything derived can name what it came from. Read from
   * `project.md` alone this is that file's hash; the read view replaces it with the hash of
   * everything a move is built against (ADR-0004).
   */
  readonly version: string;
  readonly source: SourceRef;
  readonly targetPath: string;
  /**
   * Names at the top of the target that are not the target, as declared under `## Target` with
   * `- ignore:`, such as `docs` or `bin`. Needed when the target is the repository's own root,
   * where the app sits beside things that are not it (ADR-0006). Empty when none is declared.
   */
  readonly targetIgnore: readonly string[];
  readonly architecturePath: string;
  readonly doneMeans: string;
  readonly doneCriteria: readonly DoneCriterion[];
  readonly scope: Scope;
  readonly priorities: readonly Priority[];
  readonly invariants: readonly Invariant[];
  readonly insertionPoints: readonly InsertionPoint[];
  /**
   * What each kind of evolution may cost in this target, and why.
   *
   * Declared, not assumed. The framework has defaults and no standing to enforce them: an
   * architecture where adding a thing costs one edit may be sound, and calling that a
   * failure would be the framework deciding something about the target, which ADR-0005, R-84
   * gives to the engineer. A kind nobody declared takes the default.
   */
  readonly evolvabilityTargets: readonly EvolvabilityTarget[];
  /**
   * Whether the baseline was taken on the source, and when it was not, who decided that, why,
   * and what the completion test is instead (R-41).
   */
  readonly evolvabilityBaseline: BaselineTaken;
  readonly fidelityFloor: readonly FidelityFloor[];
  readonly dependencies: readonly ImmovableDependency[];
  readonly substrate: readonly Substrate[];
  readonly declaredBreaks: readonly DeclaredBreak[];
  readonly acceptance: string;
  /** Whether cases are held back, and when they are not, who decided that and why (R-29). */
  readonly heldBack: HeldBackUse;
  /** What may be sent to the source, and who approved it, when anything may (R-18). */
  readonly probeAllowance: ProbeAllowance;
  /** Whether the code we hold is the code that is deployed. */
  readonly reconciliation: import('../identity/identity.ts').Reconciliation;
};

/**
 * Whether the port holds cases back. Only a `used: no` that stands says it does not: one signed
 * by a named person, with a reason. A decision `declare` refuses takes no effect, so writing
 * `used: no` under a delegation redraws nothing and shows no held-back case to anyone.
 */
export const holdsCasesBack = (p: Project, ledger: { readonly seal: { readonly sealedAt: string } }): boolean =>
  decidedNotToHoldBack(p, ledger) === undefined;

export const entriesIn = (scope: Scope, d: Disposition): readonly ScopeEntry[] =>
  scope.entries[d];

export const idsIn = (scope: Scope, d: Disposition): readonly ContractId[] =>
  scope.entries[d].map((e) => e.id);

export const isAnswered = (scope: Scope, d: Disposition): boolean =>
  scope.entries[d].length > 0 || scope.declaredEmpty.includes(d);

export const dispositionOf = (scope: Scope, id: ContractId): Disposition | undefined => {
  for (const d of ['moves', 'stays', 'deleted', 'superseded'] as const) {
    if (scope.entries[d].some((e) => e.id === id)) return d;
  }
  return undefined;
};

export const declaredIds = (scope: Scope): ReadonlySet<ContractId> =>
  new Set([
    ...idsIn(scope, 'moves'),
    ...idsIn(scope, 'stays'),
    ...idsIn(scope, 'deleted'),
    ...idsIn(scope, 'superseded'),
  ]);

export const breaksFor = (p: Project, id: ContractId): readonly DeclaredBreak[] =>
  p.declaredBreaks.filter((b) => b.contract === id);

export const substrateFor = (
  p: Project,
  ids: readonly SubstrateId[],
): readonly Substrate[] => p.substrate.filter((s) => ids.includes(s.id));

/** The admission check on the target architecture. */
export const hasEvaluableInvariant = (p: Project): boolean =>
  p.invariants.some(isEvaluable);

/** The next contract to work on: the highest priority with no move yet. */
export const nextUp = (
  p: Project,
  started: ReadonlySet<string>,
): Priority | undefined =>
  [...p.priorities]
    .sort((a, b) => a.position - b.position)
    .find((entry) => !started.has(entry.contract));

export const criterionIds = (p: Project): ReadonlySet<string> =>
  new Set(p.doneCriteria.map((c) => c.id));

export const dependencyById = (
  p: Project,
  id: string,
): ImmovableDependency | undefined => p.dependencies.find((d) => d.id === id);

/**
 * The strongest class a contract may claim, given what it depends on.
 *
 * Evidence is only as strong as its weakest input, and a dependency nobody can read
 * is the weakest input there is.
 */
/** The declared targets as a map, for the evolvability functions. */
export const declaredTargets = (p: Project): Readonly<Record<string, number>> =>
  Object.fromEntries(p.evolvabilityTargets.map((t) => [t.kind, t.places]));

export const ceilingFor = (
  p: Project,
  dependencyIds: readonly string[],
): OracleClass | undefined => {
  const ceilings = dependencyIds
    .map((id) => dependencyById(p, id))
    .filter((d): d is ImmovableDependency => d !== undefined)
    .map((d) => d.ceiling);
  return ceilings.length === 0 ? undefined : (Math.max(...ceilings) as OracleClass);
};

/**
 * What is wrong with the declared `ignore` list, each as a sentence. An entry is one name at the
 * top of the target: the exclusion is applied to whole entries there, so a nested path, or one
 * that climbs out, would be read as covered when it is not (ADR-0006).
 */
export const targetIgnoreProblems = (ignore: readonly string[]): readonly string[] =>
  ignore.flatMap((entry) =>
    // Letters, digits, `.`, `_` and `-` only: a pattern, a quote or a separator would be read
    // one way here and another way wherever the name is used (ADR-0006, R-93).
    /^[\w.-]+$/.test(entry) && entry !== '.' && entry !== '..'
      ? []
      : [`'${entry}' is not a name at the top of the target. List each top-level directory or file the app does not own, such as docs or bin`],
  );

