# ADR-0001: Structure the CLI as four layers around a pure domain

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-09-25 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

The CLI has four layers: command line, application, domain and adapters. Dependencies point inward only, and the domain imports nothing from the Node runtime. The porting rules carry real invariants, so they must be testable without a disk, and the dependency direction must be visible and checked.

## 1. Context and problem

SpecLift decides whether a port is trustworthy. Contracts, scenarios, calibration verdicts, partitions, seals, oracle classes and attempt budgets are rules with invariants. A wrong rule produces a port that reports false confidence. Those rules must be testable as pure functions.

The first build mixed concerns. The ledger parsed its own table, the validator parsed contract text again, and the brief assembler pulled sections out by name. A change to how a scenario is written went through several unrelated parts.

The same brief asked for structure (domain-driven design, hexagonal and layered architecture, separation of business logic) and for restraint (YAGNI, KISS, simplicity first). Both pulls are right. The layer count settles where each file goes, so it must be stated once rather than argued again for each new file.

## 2. Decision: four layers, one direction

### 2.1 Goals

- **Bound type:** result-bound: the domain layer imports nothing from the Node runtime, and an automated check fails the build when it does.
- The porting rules run in tests with no file system.
- A new capability arrives as a use case and, where needed, an adapter, and changes no existing use case.
- **Non-goals:** the rules for how code inside a layer is written (types, errors, comments). Those are code conventions and live in the conventions file.

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | The domain holds real rules, not a thin pass-through. | Layers would be ceremony around nothing, and a flat layout would be cheaper. |
| A2 | One person, or a small group, maintains the code. | A large team might want module ownership boundaries that four layers do not give. |

### 2.3 Options

#### Option 1: Four layers with inward dependencies (chosen)

The command line layer parses arguments, renders output and sets exit codes. The application layer runs use cases through port types. The domain holds the model and its rules. Adapters hold the file system, clock, hash, the Markdown codec and templates. From domain-driven design, take only the shared vocabulary, invariants kept next to what they constrain, and value objects for identifiers.

| Criterion | Assessment |
|:---|:---|
| Cost | More files than a flat layout: about 35 against 15 when decided (Reported, by the first record of this choice). The code is now 20,855 lines in 119 files (Measured, line and file count of the source on 2026-12-19). |
| Security | Neutral. The pure domain cannot reach the disk or the network, so a rule bug cannot write files. |
| Testability | The partition, calibration state and seal are tested as pure functions. |
| Checkability | One rule, "the domain imports nothing from the runtime", is a test and a script rather than a hope. |

**Steelman:** The domain is where false confidence comes from, so it is the part that must be easiest to test and hardest to corrupt. Four layers is the smallest structure that makes the dependency direction a fact a machine checks. Each new command becomes a use case plus, at most, an adapter, which is the same evolvability property SpecLift asks of every port it measures.

#### Option 2: Full domain-driven design

Aggregate roots, a repository per aggregate, domain events and command-query separation.

| Criterion | Assessment |
|:---|:---|
| Cost | High. Each aggregate gains a repository and event plumbing on a codebase of about 3,600 lines when decided (Reported). |
| Security | Neutral. |
| Fit | The record is a set of Markdown files read whole and written by commands. Nothing needs events or a separate read model. |

**Steelman:** The method's vocabulary is rich, and full domain-driven design gives each concept a home with clear consistency boundaries. Domain events would make every state change auditable, which suits a tool whose output is evidence. Starting with the full pattern avoids a later migration when the model grows.

**Why it lost:** The goals ask for testable rules and a visible direction, not for consistency boundaries between concurrent writers. One command runs at a time over a whole record, so aggregates and events add files and indirection that guard against nothing this system does.

#### Option 3: Flat modules, no layers

About 15 modules side by side, each importing what it needs.

| Criterion | Assessment |
|:---|:---|
| Cost | Lowest file count (Reported, about 15). |
| Security | Weaker. Any module may reach the disk, including rule code. |
| Checkability | Nothing to check. The direction lives in reviewers' heads. |

**Steelman:** YAGNI and KISS favour it. Fewer files, no port types, no wiring, and every function is one jump from its caller. A small tool should not carry the shape of an enterprise service.

**Why it lost:** The dependency direction becomes invisible, and the rules end up depending on the format and the disk again, which is the first build's failure. A1 holds: the domain is not thin.

#### Option 4: A fifth layer

For example a separate presentation or service layer between the command line and the application.

| Criterion | Assessment |
|:---|:---|
| Cost | One more hop between a command and a rule. |
| Security | Neutral. |

**Steelman:** Rendering and orchestration could each get a layer of their own, which would keep the command line thin and make output formats swappable.

**Why it lost:** Three layers of indirection between a command and a rule is the failure this structure is closest to. No goal needs the extra layer. A fifth layer needs a new record that names the goal it serves.

#### Option 5: Do nothing

Keep the first build, with Markdown parsing inside the ledger, the validator and the brief assembler.

| Criterion | Assessment |
|:---|:---|
| Cost | None now. Every change of format touches several unrelated parts. |
| Security | Weaker. Rule code reads files directly. |

**Steelman:** It works, and it ships. Refactoring a working tool before it has users spends effort that could go into the method itself.

**Why it lost:** One change to the scenario format went through six files instead of one (Reported, by the record of the codec choice). Rule bugs and format bugs were indistinguishable, which defeats the goal of testable rules.

### 2.4 Outcome

**Chosen:** Option 1, four layers with inward dependencies.

### 2.5 Reasoning

Layered and hexagonal structures are the standard answer when a domain holds real rules and the hosts around it vary. The choice deviates from the standard only in what it leaves out. It drops the domain-driven design machinery that protects concurrent consistency, which this system does not need. The cost is about twice the file count of a flat layout. The gain is a pure, checked domain, and the security benefit that rule code cannot touch the disk.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | The domain runs in tests with no file system. A new capability adds a use case and touches no existing one. |
| Positive | The Markdown format lives behind the adapter boundary (ADR-0003), so a format change does not reach the rules. |
| Trade-off | More files, and port types between the application and the adapters. |

## 3. Implementation plan

1. Done: the source has four top-level layers. Read the code on 2026-12-19.
2. Done: a test fails when a domain file imports from the runtime or from another layer. It also fails when the application imports an adapter. A script in the check suite repeats the runtime rule for the domain.
3. Done: the purity test catches an import, re-export or dynamic import of any runtime module, with or without the `node:` prefix, in either quote style. The `pnpm purity` script catches the `node:` prefix in either quote style. The layer check catches an inner-layer import at any depth. Measured 2026-12-19: one sample of each form was caught.

## 4. Loose points and accepted risks

None open.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0003 | Keep each port's record as Markdown files, read and written only through one codec | ADR |
