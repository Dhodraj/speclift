# ADR-0005: Stay agnostic to both languages, and read the target only through the signed mandate's checks

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-09-25 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

SpecLift presumes nothing about the source or target language. Its templates and commands name no language, and the engineer declares the target's conventions. The one exception is the target mandate, a signed section of the architecture document. SpecLift reads it, derives rules from it, and runs text checks on the target for the languages it supports. For any other language it prints each check's command for a verifier. A port can be any language to any language, but an engineer's decisions about the target must not rest on a builder's word.

## 1. Context and problem

SpecLift is written in TypeScript. What it ports can be any language to any language, and the two facts blurred. The framework's own comment style went into templates that ship to other ports. There it means nothing for a Kotlin, Python or C# target.

The deeper point is that the framework has conventions and so does every port. They are different documents with different owners. The framework's job is to carry the port's conventions, not to hold an opinion about them.

The opposite failure followed. In an earlier port run, the engineer decided the target's architecture style, its error model and its type style. None of it reached the target. The builder chose its own layering and error handling. SpecLift embedded the architecture as prose in every brief and checked it only for unanswered markers. Whether the target met the engineer's decisions was left to the builder's report and to a verifier reading prose.

So two needs pull apart. SpecLift must stay usable on any language pair. It must also check that the target meets what the engineer decided.

## 2. Decision: agnostic everywhere, except one signed section it reads and checks

### 2.1 Goals

- **Bound type:** result-bound: a target that breaks a signed mandate rule, in a checked language, cannot close a move.
- No shipped template or command names a language, comment dialect, file extension, package manager or tool.
- The port's declaration overrides the framework's guidance wherever both speak (R-84).
- **Non-goals:** checking a language SpecLift has no checks for, and judging target code beyond the mandate's rules. The mandate's fields, the rules derived from them and how the language field is read are method rules (R-36, R-37, R-62).

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | The decisions an engineer cares most about fit a short list of fields: style, layers, allowed dependencies, error model, types, language, stack and target state. | A decision outside the list stays prose, and nothing checks it. |
| A2 | Text checks find most breaks of those rules in real code. | A heuristic rule passes broken code (section 4.2). |
| A3 | Most targets will be in one language for some time, so one checked language covers the first ports. | Ports in other languages get printed commands and nothing that proves a verifier ran them (section 4.1). |
| A4 | A token scan of the shipped text catches a named language. | An assumption only one family of languages can satisfy passes the scan (section 4.4). |

### 2.3 Options

#### Option 1: Agnostic templates and commands, plus a signed mandate SpecLift reads and checks (chosen)

The engineer declares target conventions as rules in the port. The architecture document carries a required section, the target mandate, signed by a named person. SpecLift reads that section and nothing else of the target's design. From it, SpecLift derives rules with stable identities, briefs them, and has them calibrated. It runs their text checks on the target for each language in one table of checked languages, which holds TypeScript alone today. For any other language, it derives and briefs the rules, warns that it did not run them, and prints each one's command.

| Criterion | Assessment |
|:---|:---|
| Cost | One checker per supported language. One section of one document is parsed, and the rest stays prose. |
| Security | Neutral. The checks read target files as text and never run them. |
| Coverage | The engineer's structural decisions are checked on every move, in a checked language. |
| Reach | Any language pair can still run the method. |

**Steelman:** Staying agnostic keeps SpecLift usable on any language pair. Reading only one named section keeps that promise, since the engineer names the language there and nowhere else. The mandate turns the decisions an engineer cares most about into rules a check proves on every move. A builder that cannot meet the mandate stops instead of quietly choosing its own design. The framework never gives way on the engineer's decisions, and never imposes its own.

#### Option 2: The framework's own conventions apply to the ported output

The templates carry this repository's comment, type and error conventions to every port.

| Criterion | Assessment |
|:---|:---|
| Cost | Lowest. One set of conventions, already written. |
| Security | Neutral. |
| Fit | Wrong for any target in another language, and overrides the engineer. |

**Steelman:** The framework's conventions are tested and coherent. Applying them gives every port a consistent shape with no work from the engineer, and keeps agents from annotating their own output at length.

**Why it lost:** It contradicts the goal that the port's declaration wins. A convention for one language means nothing in another, and the engineer, not the framework, owns the target.

#### Option 3: Never read the target at all

Carry every target decision as prose in the brief and trust the builder and verifier.

| Criterion | Assessment |
|:---|:---|
| Cost | None to build. |
| Security | Neutral. |
| Coverage | None. An engineer's decision reaches the target only if the builder chooses to follow it. |

**Steelman:** Reading the target means parsing a language, which breaks agnosticism. Declared additions and attestations already make the builder state what it did. A verifier can read the architecture and check by hand.

**Why it lost:** It was tried, and the engineer's decisions did not reach the target. A builder's report and a verifier reading prose are the evidence the mandate replaces. One section read by SpecLift is the smallest change that makes those decisions checkable.

#### Option 4: Put the mandate in the project document

| Criterion | Assessment |
|:---|:---|
| Cost | The same parsing cost, in another document. |
| Security | Neutral. |
| Fit | The project document holds what is acceptable about the source's behaviour, not the target's design. |

**Steelman:** The project document already holds structural rules and is checked. One home for every rule is easier to find than two.

**Why it lost:** The mandate is about the target, in the target's terms, and read by the builder. The architecture document is the one written for the builder and embedded in every brief. It is also inside the declaration's version (ADR-0004), so a mandate change is an amendment.

#### Option 5: Parse a syntax tree

Check the mandate rules on a parsed tree of the target.

| Criterion | Assessment |
|:---|:---|
| Cost | One parser per language, each a runtime dependency. |
| Security | A parser runs on untrusted code and adds a supply chain. |
| Accuracy | Sees path aliases, run-time paths and real types. |

**Steelman:** A tree makes no mistake about comments, strings or which function can fail. A heuristic that passes a broken target reports false confidence, which is the harm SpecLift exists to prevent.

**Why it lost:** It needs a runtime dependency per language (against ADR-0002). A verifier also cannot repeat a tree check by hand, while each text check prints the command that repeats it.

### 2.4 Outcome

**Chosen:** Option 1, agnostic templates and commands, plus a signed mandate that SpecLift reads and checks for each language in its table.

### 2.5 Reasoning

Carrying the user's conventions rather than imposing the tool's is the standard stance for a general tool. The deviation is reading one section of the target's design. The gain justifies it, because without it the engineer's decisions did not reach the target. The cost is one text checker per language and a parser for one section. The security trade-off is small: the checks read target files and never run them.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | The engineer's structural decisions lead every brief and are checked at port and at archive. |
| Positive | A port in any language pair can run the method. |
| Trade-off | Shipped text is written in no language's terms, so some of it is less concrete. |
| Trade-off | A port without a complete, signed mandate cannot start a move. |
| Risk | Only one language is checked (section 4.1). One rule is a heuristic (section 4.2). |

## 3. Implementation plan

1. Done: a test scans every shipped template and command for language, dialect, extension, package manager and tool names. Read the code on 2026-12-19.
2. Done: validation at declare refuses a missing, blank, inconsistent or delegated mandate. Read the code on 2026-12-19.
3. Done: the mandate's rules are derived, briefed and calibrated for every language. Their text checks run at port and at archive for each language in the table of checked languages, which holds TypeScript alone. Read the code on 2026-12-19.
4. Done: for a language not in the table, validation warns once per rule that it did not run. The mandate command prints each rule's command. Read the code on 2026-12-19.
5. **Open:** nothing records that a verifier ran the printed commands for an unchecked language. Add an attestation, or a recorded run, before a target in such a language closes a move.

## 4. Loose points and accepted risks

### 4.1 Only one language is checked

- **Assumption:** A3, the first ports target the one checked language.
- **Risk:** for any other language, no rule is computed at archive or anywhere else, and nothing attests that a verifier ran the commands.
- **Resolution:** add a language to the table when a port needs it. Close step 5 before the first such port closes a move.

### 4.2 The result-type rule is a heuristic

- **Assumption:** a function that is asynchronous, awaits, catches or builds a failure is one that can fail.
- **Risk:** a function that fails only through a call with another name is missed. One target is one measurement, so the rates of false and missed reports are not known.
- **Resolution:** accepted and stated in the rule's text. Revisit on the first missed function.

### 4.3 `TM-PORTS` holds on a missing ports file

- **Assumption:** a missing ports file means the ports path is not built yet.
- **Risk:** this is a known defect. `TM-PORTS` reads `holds` on a ports file that is missing. A missing file should fail the rule, and does not yet ([R-62](../rules.md#r-62-mandate-rules-are-derived-briefed-calibrated-and-checked-at-port)).
- **Resolution:** not fixed. After a move closes, a warning names a layer or ports path with no code the scan read, and covers part of the gap.

### 4.4 The agnostic test is a token scan

- **Assumption:** a named language is the common way a shipped text stops being agnostic.
- **Risk:** a rule only one family of languages can satisfy passes the scan.
- **Resolution:** review catches what the scan cannot. A longer word list would not.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0002 | Use only the Node standard library at run time | ADR |
| ADR-0004 | Version the declaration by a content hash of what a move is built against | ADR |
| R-36 | The target mandate is a required, consistent section of `architecture.md`, signed by a named person | Method rule |
| R-37 | The mandate's language is read from its first word | Method rule |
| R-62 | Mandate rules are derived, briefed, calibrated and checked at port | Method rule |
| R-84 | Refuse on a missing decision, never on a present one | Method rule |
