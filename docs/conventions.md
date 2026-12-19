# Code conventions

> How this codebase is written, and why each rule is here. A convention with no
> reason is a preference, and a preference loses the first argument it meets.
>
> Decisions that shaped these rules are in [`decisions/`](decisions/). A change
> that contradicts an accepted record needs a new record, not code.

**Evidence marks.** `[established]` a known pattern or verified against a source.
`[inferred]` follows from our requirements. `[spike]` needs an experiment.

---

## 1. Four layers, and the direction of every arrow

```text
cli/            reads arguments, renders output, sets the exit code
application/    use cases. Orchestrates domain through ports. No I/O of its own
domain/         the model and its rules. Pure. No fs, no clock, no process
adapters/       the imperative shell: filesystem, clock, hash, markdown, templates
```

**A layer may depend on the layer below it and on nothing else.** `domain`
depends on nothing. `application` depends on `domain` and on the **port
interfaces** it declares, never on an adapter. `adapters` implement those
interfaces and depend on `domain` types. `cli` wires an adapter to a use case.

The one rule that keeps this honest: **`domain/` imports nothing from
`node:`**. If a domain file needs the time or a hash, it takes it as an
argument. That is the whole of the hexagon, and it is checkable with a grep
rather than believed.

*Why.* Everything interesting here is a rule about contracts, checks and
partitions. Rules are worth testing without a filesystem, and they are worth
reading without one.

## 2. What we take from DDD, and what we refuse

Taken:

- **Ubiquitous language.** The words in the code are the words in the method:
  contract, scenario, check, calibration, partition, seal, substrate, seam,
  disposition, oracle class. No synonyms, no translation layer, no `DataManager`.
- **Invariants live with the thing they constrain.** A `Calibration` cannot be
  an arbitrary string. A held-back partition cannot be read while sealed.
- **Value objects over raw strings.** A `ContractId` is not a `string`.

Refused, each for a stated reason `[inferred]`:

| Refused | Why |
|---|---|
| Aggregate roots and entity identity | Nothing here has a lifecycle independent of the file it lives in |
| Repository interfaces per aggregate | One `FileStore` port serves everything. Five repositories over the same directory is ceremony |
| Domain events | Nothing subscribes. An event bus with one publisher and no subscriber is a function call with extra steps |
| CQRS | There is one reader and one writer, in one process |
| Anaemic-model warnings applied to read models | A parsed markdown section is data. Giving it methods would not make it a domain object |

This is the YAGNI half of the brief doing its job. The patterns are available if
a need arrives, and a record will say so when one does.

## 3. Failure is a value, not an exception

**Every function that can fail for a domain reason returns
`Result<T, PortError>`.**

```ts
const seal = (ledger: Ledger, now: Timestamp): Result<Seal, PortError> => ...
```

`throw` is reserved for programmer error: a broken invariant that no input could
cause. Those are bugs, and a bug should not be catchable.

**Nothing throws across a layer boundary.** An adapter that calls `readFileSync`
catches and returns `err({ kind: 'io', ... })`. The CLI is the only place a
`Result` turns into an exit code.

**Async is handled the same way.** No floating promises, no `catch` that
swallows, no `async` function that can reject. If it can fail, it returns
`Promise<Result<T, PortError>>`.

*Why.* A refusal is this framework's main output. A refusal thrown as an
exception is a refusal that can be caught and ignored, and the whole design rests
on refusals being hard to ignore.

## 4. Types

**Type aliases throughout. No `interface` declarations.** Enforced by
`pnpm purity`.

```ts
export type CheckRow = {           // a product: all of these, together
  readonly id: CheckId;
  readonly calibration: Calibration;
};

export type Calibration =          // a sum: exactly one of these
  | 'uncalibrated'
  | 'calibrated'
  | 'rejected';

export type PortError =            // a discriminated sum
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'io'; readonly path: string; readonly cause: string };

export type BriefDeps = ViewDeps & {   // extension is intersection
  readonly templates: TemplateStore;
};
```

One keyword, because a product is a record and a sum is a union and both are
types. Splitting the idea across two keywords made it look like a language detail.

A type alias also cannot be reopened by a later declaration with the same name,
which an `interface` can. For types that are this framework's contract, not being
extensible from outside is the property we want.

**Exhaustiveness is checked.** Every switch over a sum ends in a `never` branch,
so adding a variant breaks the build at every place that has to care.

**Everything is `readonly`.** Fields, arrays, tuples. A domain value is never
mutated in place; a change produces a new value. See section 6.

**Branded ids.** `ContractId`, `CheckId`, `MoveId` are branded strings, so a
contract id cannot be passed where a check id belongs.

**Strict mode, with the flags that matter turned on:** `strict`,
`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
`noImplicitOverride`, `verbatimModuleSyntax`. `any` does not appear. `unknown`
plus a narrowing function does.

**Shared types live in a dedicated file** inside the module that owns them, and
reach other modules through the barrel.

## 5. Barrel exports, scoped

One `index.ts` per module boundary. `domain/check/index.ts`, not a single
`src/index.ts`.

*Why scoped.* A repository-wide barrel in a Node CLI creates import cycles
between layers and hides the dependency direction that section 1 exists to make
visible `[established]`.

A barrel re-exports. It never contains logic.

## 6. Purity, and where the impurity is allowed to live

**`domain/` is pure.** Same input, same output, no observation of the outside
world, no mutation of anything it did not create.

Concretely:

- No `Date.now()`. A function that needs the time takes a `Timestamp`.
- No `crypto`. A function that needs a digest takes a `Hasher`.
- No `process`, no `fs`, no `console`.
- No mutation of an argument. Build a new value and return it.
- No shared mutable module state. No caches, no singletons, no `let` at module
  scope.

**Local mutation inside a function is fine** when it is invisible from outside:
pushing into an array you just created is not a side effect. Purity is about the
boundary, not about avoiding loops.

*Why.* The three things this framework must get right are a deterministic
partition, an honest calibration state and a seal that cannot be quietly
bypassed. All three are pure functions of their inputs, and making them pure is
what makes them testable and hard to fool.

## 7. SOLID, as it applies here

- **Single responsibility.** One use case per file in `application/use-cases/`.
- **Open and closed.** New behaviour arrives as a new use case or a new adapter,
  not as a flag inside an existing one.
- **Liskov.** Any `FileStore` must be substitutable, which is what lets the tests
  run without touching a disk.
- **Interface segregation.** Four narrow ports rather than one wide `Environment`.
  A use case that needs only the clock takes only the clock.
- **Dependency inversion.** `application` declares the interfaces; `adapters`
  implement them. This is section 1 restated, and it is the only one of the five
  that would change the file layout if removed.

## 8. DRY, and where duplication is preferred

DRY applies to **rules**, not to shapes. One place decides whether a contract may
close. One place assigns a partition.

Two shapes that look alike and change for different reasons stay separate. A
`CheckRow` and a `ContractRow` both carry an id and a count, and merging them
would couple the ledger to the status report.

## 9. Sooner, safer, happier

The three in that order, and the ordering is the point.

- **Sooner** means a vertical slice that runs, not a layer that is finished.
- **Safer** means the refusals exist before the feature they guard.
- **Happier** means the next person can find the rule they are looking for. A
  rule in one named file beats the same rule spread across four.

When they conflict, safer wins over sooner, and the conflict is recorded.

## 10. Comments

**TSDoc, and only where it earns its place.**

One or two sentences on a declaration: what it is, and the one fact that stops a
misreading. No module-level essays. No commentary that restates the code. A single
`//` line where a choice would otherwise look arbitrary is fine; a run of them is
prose and belongs in `docs/`.

**The reasoning lives in `docs/` and in the records.** Written once, and a reader
who wants it knows where to look. Three copies of the same argument is three things
to keep true.

`tools/prose-audit.py` reads comments out of source files, so a comment is still
prose and still gated. Fewer of them does not mean looser ones.

**This section governs this repository and stops there.** What the ported code must
look like is the engineer's declaration, written as a structural rule in the port's
own `project.md`. See [ADR-0005](decisions/ADR-0005-agnostic-to-languages-target-read-through-mandate.md) and [R-84](rules.md#r-84-refuse-on-a-missing-decision-never-on-a-present-one). The
framework is TypeScript; what it ports is any language to any language, and nothing
in `templates/` or `commands/` names either.

## 10a. The engineer decides

**The framework refuses on a missing decision and never on a present one.** See
[R-84](rules.md#r-84-refuse-on-a-missing-decision-never-on-a-present-one) and [R-85](rules.md#r-85-authorship-is-agent-human-or-agent-with-gaps).

Where something has been declared, the framework carries it out. The one thing it
still refuses is two declarations that cannot both hold, and reporting that is not
overriding either.

The concrete mechanism is **declared authorship and gaps**. A contract says whether
an agent writes all of it, or a person owns the rule in named regions. A gap carries
what belongs there, why a person owns it, and at least one source reference. The target
is still complete code: the builder builds each region on the most likely behaviour and
records it as a confidence item, scored low until that person confirms it
([R-54](rules.md#r-54-there-is-one-stop), [R-55](rules.md#r-55-each-unsettled-point-is-a-confidence-item), [R-56](rules.md#r-56-speclift-validate---stage-port-refuses-a-gap-marker-an-untagged-item-and-an-unknown-tag)).

## 11. Tooling and process

| Rule | Reason |
|---|---|
| `pnpm`, never `npm`. `pnpm dlx` for `npx` | User convention, and a lockfile that two package managers write is a lockfile nobody can read |
| Zero runtime dependencies | [ADR-0002](decisions/ADR-0002-node-standard-library-only-at-run-time.md) |
| `rg` over `grep`, `git grep` when repo-aware | Faster, and repo-aware search finds what a text search misses |
| `pnpm check` and `pnpm test` before a commit | Both are cheap. A broken build found by someone else is expensive |
| `python3 tools/prose-audit.py` gates prose, including source comments | Writing quality is not a separate activity |
| A decision that contradicts an accepted record gets a new record | Writing the code instead is how the contradiction becomes invisible |

## 12. What this codebase does not do

Stated so it does not have to be argued again.

- No dependency injection container. Composition happens in `cli/main.ts`, in
  plain code, where it can be read top to bottom.
- No ORM, no database. The artefacts are markdown files a person reviews.
- No class hierarchies. Functions over data, with `readonly` types.
- No mocking library. A port is an interface; a test supplies an object.
- No code generation.
