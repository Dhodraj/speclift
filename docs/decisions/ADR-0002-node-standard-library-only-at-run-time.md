# ADR-0002: Use only the Node standard library at run time

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-09-25 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

SpecLift has no runtime dependencies. It uses the Node standard library for arguments, hashing and files, its own small Markdown codec, and text checks to read a target. SpecLift runs inside other people's repositories against their source, so a small supply chain is worth more than the convenience of packages.

## 1. Context and problem

The CLI needs argument parsing, Markdown handling, hashing and file access. Each has a well-known package. The target mandate checks also need to read the target's code, and a syntax-tree parser or a compiler API is the usual tool for that.

Every runtime package becomes code that runs in the user's repository, next to their source and credentials. It also becomes something to audit, pin and update. The choice must be made before the first release, because removing a dependency later means rewriting the code that leans on it.

## 2. Decision: the standard library and nothing else at run time

### 2.1 Goals

- **Bound type:** result-bound: the published package declares no runtime dependency.
- An install pulls in nothing beyond the package itself.
- The target mandate's checks run with no parser or compiler package.
- **Non-goals:** development tooling. The type checker and the Node type definitions stay as development dependencies. Full CommonMark support is not a goal.

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | The codec reads only files SpecLift wrote, from templates SpecLift ships. | A hand-written file with Markdown the codec does not know would be misread. A package would read it right. |
| A2 | The standard library's argument parser covers the command surface. | A complex flag grammar would need code a package already has. |
| A3 | Text checks are close enough to what a grep finds for a verifier to repeat them. | A target whose structure only a parser sees (path aliases, imports built at run time) passes a check it should fail. |
| A4 | Node 22.6 or later is present wherever SpecLift runs. | An older runtime cannot run the code. |

### 2.3 Options

#### Option 1: Node standard library only (chosen)

The standard library's argument parser, hash and file modules. A purpose-built codec for the Markdown subset the templates use: headings, field lists, bullets, checklists, tables and labelled scenario lines. Text checks for the target mandate, with comments and strings blanked first. Any runtime dependency needs a new record that names what it does that the standard library does not.

| Criterion | Assessment |
|:---|:---|
| Cost | The codec is ours to maintain: 2,106 lines in the adapters' Markdown folder (Measured, line count on 2026-12-19). Two development dependencies (Measured, from the package manifest on 2026-12-19). |
| Security | Smallest supply-chain surface. No third-party code runs in the user's repository. |
| Install | Fast. Nothing to resolve beyond the package. |
| Accuracy | The codec's limits are knowable, because it reads only what SpecLift writes. Text checks miss what only a parser sees. |

**Steelman:** A tool that reads a stranger's source and writes into their repository should bring as little foreign code as possible. Every runtime package is a supply-chain risk the user inherits without choosing it. The standard library has what the CLI needs. The codec only has to round-trip files from SpecLift's own templates, so a full Markdown parser solves a harder problem than the one in hand. Text checks stay close to the grep command a verifier can run by hand, so a check and its manual equivalent agree.

#### Option 2: Well-known packages for arguments and Markdown

An argument parser package and a CommonMark parser.

| Criterion | Assessment |
|:---|:---|
| Cost | Less code to write. Ongoing cost to pin, audit and update. |
| Security | Larger supply chain. Each package and its own dependencies run in the user's repository. |
| Accuracy | A CommonMark parser handles edge cases the codec would get wrong. |

**Steelman:** Packages with large user bases find and fix edge cases early. A CommonMark parser would read a hand-edited record correctly, and a mature argument parser gives help text, validation and subcommands for free. Writing these again is effort taken from the method, which is what makes SpecLift worth using.

**Why it lost:** A1 holds. The record is written only by commands (ADR-0003), so the codec never faces arbitrary Markdown. The supply-chain cost lands on every user, while the accuracy gain covers input the system does not accept.

#### Option 3: A syntax-tree parser or compiler API for the target checks

Parse the target's code into a tree and check layers, input and output, throws and types on the tree.

| Criterion | Assessment |
|:---|:---|
| Cost | One parser per target language, each a runtime dependency. |
| Security | Larger supply chain, and a parser runs on untrusted target code. |
| Accuracy | Sees path aliases, imports built at run time and real types. |

**Steelman:** A tree does not confuse a comment with code or a string with an import. It resolves path aliases and knows which function can fail. Text checks are heuristics, and a heuristic that passes a broken target is worse than no check, because it reports false confidence.

**Why it lost:** Each language would need its own parser, which conflicts with staying agnostic to languages (ADR-0005). A verifier could not repeat a tree check by hand, while a text check prints the grep that repeats it. The limits of the text checks are stated in each rule's own text instead.

#### Option 4: Do nothing

Leave the dependency question open and add packages when a need appears.

| Criterion | Assessment |
|:---|:---|
| Cost | None now. Each later addition is decided ad hoc. |
| Security | Drifts. Nothing stops a convenience package from landing. |

**Steelman:** Deciding in advance is premature. Add a package when a real need shows it pays, and judge it then on its merits.

**Why it lost:** Without a rule, each addition looks small and the supply chain grows one convenience at a time. The goal is a property of the whole package, and only a standing rule protects it.

### 2.4 Outcome

**Chosen:** Option 1, the Node standard library only, with a new record required for any runtime dependency.

### 2.5 Reasoning

Most Node tools take packages, so this is a deviation from the usual practice. The gain that justifies it is security: no third-party code runs inside the user's repository. The cost is a codec and text checks to maintain, and edge cases that are ours to get wrong. The codec's narrow input (A1) and the printed grep for each check (A3) keep that cost bounded.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | No runtime supply chain. Install is the package alone. |
| Positive | Every target check prints a command a verifier can run by hand. |
| Trade-off | A Markdown edge case the codec gets wrong is ours. The codec must be tested directly, because a codec bug looks like a rule bug. |
| Risk | Text checks cannot see a path built at run time, and some import forms (section 4.1). |

## 3. Implementation plan

1. Done: the package manifest declares no runtime dependency and two development dependencies. Read on 2026-12-19.
2. Done: the CLI parses arguments with the standard library, hashes with the standard library and reads Markdown through its own codec. Read the code on 2026-12-19.
3. Done: the target mandate's checks read text with comments and strings blanked. They read static imports, re-exports and require calls. Read the code on 2026-12-19.

## 4. Loose points and accepted risks

### 4.1 Text checks miss what only a parser sees

- **Assumption:** the targets SpecLift ports seldom build import paths at run time or hide layer crossings behind aliases the checks cannot resolve.
- **Risk:** a path built at run time, an import map kept in a separate file, or a compiler's path aliases are not read. A check can then pass a target that breaks the rule.
- **Resolution:** each limit is stated in its rule's text. A target that hits one is the input that reopens Option 3 for that language.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0003 | Keep each port's record as Markdown files, read and written only through one codec | ADR |
| ADR-0005 | Stay agnostic to both languages, and read the target only through the signed mandate's checks | ADR |
