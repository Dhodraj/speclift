# How the flow works

A port, start to finish, in the order it happens. Diagrams for the shape, tables for
the behaviour. The framework is SpecLift: it lifts the specification out of the running
system, with how each part of it is known, and shifts the code onto it. A port's record is the
folder `speclift/`.

This document is how to use the framework.

The method was developed on two ports that are not public. The framework's own tests run against
an invented port in `test/fixtures/lending/`.

## The one-sentence version

The specification is mined from the running system rather than written up front, it
grows every time an attempt fails, and every claim in it is either checked or marked
as unchecked.

## Who does what

Three actors, and the whole design depends on not confusing them.

```mermaid
flowchart TB
    P["PERSON<br/>decides"] --> A["AGENT<br/>reasons and builds"]
    A --> C["CLI<br/>scaffolds, validates, refuses"]
    C -. "refusals and open questions" .-> P
    C -. "the next thing to do" .-> A
```

| Actor | Does | Never does |
|---|---|---|
| Person | The target mandate, scope, structural rules, acceptance, what may be sent to the source, declared breaks, mappings, the gate | Nothing is required of them that a tool could answer |
| Agent | Mines contracts, records behaviour, calibrates, builds complete code, records each point it built on the most likely behaviour, verifies | Decide what correct means, or leave a point it could not settle unrecorded |
| CLI | Scaffolds files, derives state from them, refuses while a decision is open | Reason. It has no model of the source |

The CLI never chooses a default. On a port every default is a behaviour change
nobody reviewed, so it refuses instead and says what it needs.

## The four stages

A rule comes into force at one stage and stays in force at every later one. This is
what lets you assess a source before you have any idea what the target looks like.

```mermaid
flowchart LR
    A["ASSESS<br/>what is the source"] --> D["DECLARE<br/>what is correct"]
    D --> P["PORT<br/>build it"]
    P --> G["GATE<br/>decide once"]
```

| Stage | Answers | Cannot pass while |
|---|---|---|
| `assess` | What is the source, what can be read, what cannot | The source identity is unstated or contradicted, a dependency has no ceiling, the mandate is missing |
| `declare` | What correct means, and what may deliberately differ | A conflict is unresolved, an accepted mapping is unsigned, a rule is uncalibrated, the declaration was edited silently, a contract whose behaviour is verified lists no source path, a listed path has neither a live case naming it nor a reason, a case names a path that is not listed, a path names a file or lines that are not in the source, a platform path gives no evidence that the behaviour exists, is stated by someone who is not a named person or without saying how they know, or is named by a case when only a person's statement shows it, a case was recorded from a probe with no probe allowance that stands or on a contract the allowance does not name, a probe allowance lacks its address, its limits, its contracts or the name of the person who approved it or is approved under a delegation, or the target mandate is missing, has a field left open, does not name its language as the first word of that field, names allowed dependencies that cannot be read as packages, or is not signed by a person; a declared break is not signed by a person, a path is marked not covered with no person named as deciding it, or the declaration says the held-back partition is not used with no named person, under a delegation, with no reason, or after the partition was sealed |
| `port` | Is the work being done under the declaration | The target architecture still has an open decision, a move has no brief, an insertion point is unproven, no baseline was taken on the source and no named person declared that none was taken, the target holds a gap marker, a `confidence: C-n` tag and the recorded items disagree, the target breaks a rule the target mandate implies, or a substrate the contract depends on is not ported. A move does not start, or close, while a `declare` error bears on its contract, and does not close over an uncalibrated check of its contract, a case on its bar that its brief did not show, a gap marker, a confidence tag and the recorded items disagreeing, a declared gap with no confidence item, a broken rule of the target mandate, an attestation in its tasks that is missing, reworded or unticked, or, when the target must run in staging, without a passing smoke run on the target it leaves |
| `gate` | Is the port ready to decide | Validation refuses while a case waits on an undecided mapping, a closed move has an uncalibrated check or measured nothing, a structural rule was never tried against the target, an insertion point was never inserted into, missed its target or was proven beside a stub, a kind with a baseline has no target measure, something was calibrated or closed against a declaration or a bar that has changed since, the seal was opened while a move is open, a case a break covers has no result (or, once the seal is open, a held-back case has none), a builder's question is open, a completion test failed with no closed question to account for it, or, when the target mandate says the target runs in staging, the final target does not document what that requires in `STAGING.md` or has no passing smoke run on the target as it stands. `speclift status` and `speclift checks open` also refuse while a moving contract is not closed, a move used its whole budget unreviewed, the partition was never sealed on a port that holds cases back, or a check is uncalibrated. A completion test measured and failed, a regression, an unsealed partition and an unmeasured rebuild are reported, not refused |

```bash
speclift validate --stage assess    # the cheapest refusal, run it first
speclift validate --stage gate --strict
```

**The gate reports two things separately.** Whether the port is **ready to decide**, which is
the list above being empty, and **what a decision would rest on and what it would not**: a
listed source path no case covers, a rebuild never measured, a seal never opened, a held-back measure a person decided the port goes
without, a break result left blank, a fence never read, a check accepted with no method, and how much the behaviour is worth: the port's confidence score,
the operations below 60, and the breaks no person has signed, which `declare` also refuses ([R-14](rules.md#r-14-a-break-lists-every-check-it-excuses-and-a-person-signs-it), [R-23](rules.md#r-23-a-path-left-without-a-case-names-the-person-who-decided-it))
([R-81](rules.md#r-81-confidence-is-scored-by-the-evidence-weakest-link-and-blocks-nothing)). The pack opens with both, and `speclift validate --stage gate` prints
both. Ready is not the second list being empty. A fence's warnings are expected until the fence's
review comes, so `--strict` leaves them warnings until then: a review that names a date comes on
that date, and a review measured in production traffic cannot come before cutover. See
[R-73](rules.md#r-73-the-gate-reports-ready-and-separately-what-the-decision-rests-on).

## Stage 0: is this even the right code

The first question, and one the framework must ask before anything else.

```mermaid
flowchart LR
    W["published interface<br/>WSDL, OpenAPI, IDL"] --> R{"reconcile<br/>by name"}
    S["source you hold"] --> R
    R --> IB["in both"]
    R --> PO["published only"]
    R --> SO["source only"]
    PO --> V{"verdict"}
    IB --> V
    SO --> V
    V --> CF["confirmed<br/>shown, with evidence"]
    V --> AS["assumed<br/>nothing contradicts it"]
    V --> CT["contradicted<br/>STOP"]
```

`inBoth + publishedOnly` has to equal the published count. If the arithmetic does not
close, the reconciliation was estimated, and an estimate here is the assumption the
whole stage exists to remove.

`contradicted` refuses at `assess`. There is no port to plan until the deployed source
is located. This happens: most of the published operations can be implemented nowhere in the
repository, so the repository is not the deployed system.

See [R-01](rules.md#r-01-reconcile-the-published-interface-against-the-source-surface-before-anything-else), [R-02](rules.md#r-02-a-person-gives-the-source-identity-verdict).

## Stage 0b: how well can the source be interrogated

The **oracle class**. Everything downstream is bounded by it.

| Class | Means | You can |
|---|---|---|
| 1 | Runnable source, arbitrary inputs, off production | Probe, replay callers, prove a check by running it |
| 2 | Recorded observation only | Use what was captured, and nothing else, except inside a declared probe allowance |
| 3 | Read the source | Reason about behaviour, and say so plainly |

A dependency that cannot be read sets a **ceiling**: no contract touching it may claim
a stronger class than the weakest thing it depends on. A source that is only read is class 3.

**A source that answers, and may only be asked within limits, declares a probe allowance.**
Production answers. So does a staging copy that must not be written to. Neither runs on demand
against arbitrary inputs, so neither is class 1, and a port that classed such a source as
"recorded observation" treated the requests it had been allowed as a closed list: it sent far
fewer requests than an earlier run of the same source and lost its best evidence.

No class was added. `project.md` declares, under `## Probe allowance`, the address, exactly what
may be sent, what never may, the contracts a probed case may be recorded for, and the person who
approved it.

| Rule | Why |
|---|---|
| Only a named person approves it. A delegated signature is refused | A probe touches a running system |
| A case recorded from a probe is on a contract the allowance names | That is as far as validation can check that the case falls inside it |
| With no allowance that stands, no probed case is accepted, on any class | Nothing says the request was one anybody agreed to |
| An allowance `declare` refuses takes no effect | It is held to the same rule as every refused decision ([R-89](rules.md#r-89-a-declaration-that-declare-refuses-takes-no-effect-anywhere)) |
| An allowance that names something that is not a contract is refused whole | A partly valid allowance would stand for the contracts it named correctly while `declare` refused it ([R-89](rules.md#r-89-a-declaration-that-declare-refuses-takes-no-effect-anywhere)) |
| `- allowed: no` beside the allowance's lines is two answers, and nothing may be sent | Read as an allowance, it would stand while `declare` refused it ([R-89](rules.md#r-89-a-declaration-that-declare-refuses-takes-no-effect-anywhere)) |
| A word that names nobody, such as `TBD`, `n/a` or `none`, is not a name wherever it stands in what is written, and a delegation or an agent named as itself is refused however it is worded | Each would pass as a named person, and so would `TBD - the engineer to sign` ([R-87](rules.md#r-87-one-rule-says-what-a-named-person-is-and-what-a-reason-is)) |
| Inside it, a builder's or a verifier's question about the source is answered by a probe | The allowance is a bound, not a list of requests already made |
| Each answer is saved whole, and a surprising one is asked again before it is relied on | An answer given once while a service recovers is not its behaviour |
| Nothing outside it is ever sent | Widening it is the engineer's decision, and an amendment |

The discovery ladder says a probe needs oracle class 1. That holds for a discovery attempt, for
`discovered from` and for a scenario, so a `probed` case on a class 2 contract is refused unless
the allowance covers it. A scenario is held to the allowance, and the allowance is also what meets
the ladder's need on a source below class 1. A contract that holds a probed case is still class
1 or 2: a class 3 contract was only ever read. See
[R-18](rules.md#r-18-a-probed-case-falls-inside-a-standing-probe-allowance).

A student can only learn from a teacher it can query.

## The three units

```mermaid
flowchart TB
    CAP["CAPABILITY<br/>optional. A user-facing job"] --> CON["CONTRACT<br/>the unit of work.<br/>One at a time"]
    SUB["SUBSTRATE<br/>shared. Not revertible alone"] -.-> CON
```

| Unit | Is | Why it exists |
|---|---|---|
| Capability | A job a user recognises | Optional, because a service whose callers you do not hold has no discoverable capabilities |
| Contract | One operation or seam, independently revertible | The unit a move owns. Exactly one per move |
| Substrate | Something many contracts share | Reverting it alone is not possible, so it is decided once and first |

Each seam gets one of four **dispositions**:

| Disposition | Means | Its checks are verified against |
|---|---|---|
| `moves` | Behaviour is preserved in the target | The ported code |
| `stays` | It is not being ported, on purpose | Nothing |
| `deleted` | It goes, on purpose | Nothing |
| `superseded` | The target already provides it | The target mechanism |

`stays` is a real answer. The assumption that everything must move is itself a fallacy.

What stays or is deleted is checked against nothing and needs no contract document, so its
scope entry alone takes it out of the port. Each such entry names the person who decided it,
`Decided by <name>.`, and `declare` refuses one with no name, a word that names nobody, or a
delegation. The words are read only where they begin a sentence or a clause, so "to be decided by the
engineer" names nobody. An agent proposes the entry and does not write it; with no decision,
the behaviour moves. See [R-87](rules.md#r-87-one-rule-says-what-a-named-person-is-and-what-a-reason-is), [R-89](rules.md#r-89-a-declaration-that-declare-refuses-takes-no-effect-anywhere).

## The loop, per contract

```mermaid
flowchart TB
    OB["/speclift:observe<br/>record what it does"] --> SY["speclift checks sync<br/>one row per scenario"]
    SY --> CA["/speclift:calibrate<br/>run each check<br/>against the frozen source"]
    CA --> SE["speclift checks seal<br/>freeze the held-out set,<br/>where the port has one"]
    SE --> MV["speclift move new<br/>/speclift:move"]
    MV --> IM["/speclift:implement"]
    IM --> VF["/speclift:verify"]
    VF -->|pass| AR["speclift archive<br/>fold the delta into truth"]
    VF -->|fail| CE["speclift counterexample<br/>the spec grows"]
    CE --> NX["speclift move next<br/>rebuilt from clean"]
    NX --> IM
    AR --> NXT["speclift next"]
    NXT --> OB
```

**The app sits at the repository's root, and the target has bounds.** `speclift init` makes the
repository's root the target unless `--target` names a subtree, so `src/` and the app's manifest
sit beside `speclift/`. One rule says what lies inside the target and is not it, and the scan for
tags and gap markers, a snapshot and a restore (which only a target outside git takes, [ADR-0007](decisions/ADR-0007-revert-with-git-snapshot-only-outside-git.md), [R-94](rules.md#r-94-a-snapshot-is-written-under-partial--with-a-manifest-then-renamed)) all go through it: the record, any other record
folder (a `speclift/` that holds a `project.md`), the declared source wherever it
lies inside, the running `speclift` package when it is pinned inside, the agent command
directories, version control, `node_modules`, and the names listed under `## Target` with
`- ignore:`. The app's own dot files, such as `.gitignore` and `.github/`, stay the app's: a
snapshot copies them. The scan for tags, gap markers and the mandate's rules skips every name
starting with `.`, at any depth. A path the mandate names that holds files and had none of them
read, through a link, an `ignore`, a folder whose name starts with `.` or a spelling that differs
from the folder on disk, is refused, so no rule of it passes on nothing. A layer holding only
`.gitkeep`, empty folders or `node_modules` holds nothing yet and is not refused. Once a
move has closed, a layer or the ports with no code the scan read is warned about, and so is a
target that is not there; the one file that may throw is not, since code that never throws never
writes it ([R-24](rules.md#r-24-a-platform-path-carries-evidence-ranked)). Code is a file of the mandate's language where the framework
checks that language; for any other, the warning is for a path holding nothing the scan reads
([R-75](rules.md#r-75-while-sealed-no-held-back-case-is-shown-changed-or-asked-for)). Code kept under a name starting with `.` inside a layer is warned
about. An entry the scan cannot read is warned about. Paths
are compared by where they land, not how they are spelled. A snapshot is copied under another
name and renamed once whole, with a manifest of what it holds; a restore plans everything before
it moves anything, enters a folder that holds the source rather than skipping it, refuses when it
would put nothing back, and says what it put back. The target mandate's commands search its
layers. A link lands where it points: one at the root that lands in the source or the record is
left out with it, a target that is itself a link is copied as the directory it lands in, and a
restore keeps every link a link. A path that holds the target, such as a source declared as `..`,
is not left out of it, and the scan follows no link: what a link lands on inside the target is read
under its own name. Paths are compared in the disk's own spelling, so a name in another case on a
disk that ignores case is the folder it names. See
[ADR-0006](decisions/ADR-0006-app-at-root-with-one-bounds-rule.md), [R-93](rules.md#r-93-what-lies-in-the-target-and-is-not-it).

**Substrate is ported first, and the tool holds it.** A substrate is ported as a contract of the
same id, with its own move. `speclift move new` refuses a contract while a substrate it depends on
moves and is not archived, `speclift archive` checks it again, and `speclift next` proposes the
substrate first, following a chain down to the substrate that waits for nothing. Not ported
means no move yet, a move still open, an escalated move, or a closure an amendment took back. A
`## Substrate` entry no contract document holds is refused at `declare`, since nothing would port
it, and so is substrate that goes round. See
[R-35](rules.md#r-35-substrate-is-ported-as-a-contract-of-the-same-id), [R-45](rules.md#r-45-speclift-move-new-refuses-while-a-substrate-it-depends-on-is-not-ported).

**A contract has one open move at a time.** `speclift move new` refuses a second while one is
open and not escalated, and names it. When the record changes under an open move, `speclift move
brief <contract> --write` writes its brief again at the attempt it is on. A second move is never the way to a current
brief. See [R-44](rules.md#r-44-a-contract-has-one-open-move-at-a-time).

**The next attempt starts with nothing ticked.** `speclift move next` rebuilds the brief and unticks
every box in the move's tasks, the attestations included: they were true of the attempt that
failed. See [R-47](rules.md#r-47-the-next-attempt-unticks-every-box-in-the-moves-tasks).

### Every scenario is a check

The grain is a requirement with at least one scenario, and each scenario becomes a
ledger row with its own calibration state and partition.

Only that form is read, in `## Unnamed behaviour` as in `## Recorded behaviour`. A port can write its unnamed behaviour as prose bullets, none of which became a case, and each
was told its section was empty. Prose is not turned into checks. `speclift validate` warns
that the section has text the framework does not read as cases, how many items, and the form to
write them in; the contract template and the observe command show that form where they
introduce the section. See
[R-20](rules.md#r-20-prose-under-unnamed-behaviour-is-never-parsed-into-cases).

Nine labels. WHEN and THEN are required. WHO and WHERE are optional because not every
answer depends on one. EVIDENCE says where the case was seen, a capture or `<file>:<lines>`,
and `speclift contract case`, which records a case between moves, requires it. WHY is where the danger is: asking why of an accident produces a
confident reason that then gets preserved as a requirement, so `unknown` is a real
answer and a placeholder is refused.

SOURCE names which discovery source the case came from. `read` needs none, because the
source is the code and `read` already says so. An observation does need one: captured
traffic, a query log, a screen recording and a support ticket are all observations of the
real system and they are not worth the same, so `observed` on its own cannot be placed.

PATHS names the source paths the case covers, by id, and is how the cases are held against
the code.

### How much of the source the cases cover

Until 2026-09-30 the only rule was that a verified contract has at least one scenario. A real
port passed its gate with a small fraction of the checks a more careful run of the same
source had recorded, and nothing said so.

A contract lists the paths through the source for it, under `## Source paths`, written
during `/speclift:characterize` with `speclift contract path`: one entry per branch taken or not taken,
loop with none or many, exit, error or catch path, and call into a dependency, each with an id
(`P-1`, and so on), its `<file>:<lines>` in the source, and one line saying what it is. A source
declared as one file, such as `Loans.vb`, is named by its file name or as written from the port's
directory ([R-25](rules.md#r-25-a-source-declared-as-one-file-holds-only-itself)). A scenario names the paths it covers
with `PATHS`.

| `speclift validate --stage declare` refuses | Because |
|---|---|
| A contract whose behaviour is verified and lists no path | A count of cases says nothing about how much of the source they cover |
| A listed path with no live case naming it and no reason | Every path is behaviour. A case rejected as a broken detector covers nothing, and neither does a superseded one |
| A case naming a path that is not listed | The case found a path the list missed, or names the wrong one |
| A path whose file or lines are not in the declared source | An entry nobody can open cannot be checked against the code |
| A platform path with no evidence, or citing a capture that is not in the port | It is in no source file, so something has to show the platform does it |
| A platform path stated by someone who is not a named person, or without saying how they know | Nothing in the port shows the behaviour, so only a person's word does, and it has to be checkable |
| A case naming a platform path that only a person's statement shows | Nothing in the port is evidence for such a case, so a case read from a note restating the statement would count a person's word as a check |

**What the hosting platform answers is a path too.** A port deleted its source's generated
help page, a bare GET on the service address, by calling it "not an operation": the platform
produces it, no source file holds it, and no contract owned it. `/speclift:characterize` lists
what the platform answers beyond the operations (generated pages, service descriptions, protocol
and error handling) as paths of whichever contract owns the surface. The place is
`platform: <what provides it>`, with the evidence that the behaviour exists: `capture <file>`, a
saved answer in the port, `documented <where>`, where the platform describes it, or, where
neither exists, `stated by <person>: <how they know>`. Such a path needs a case or a reason like
any other, and its case is a check, so the target differs from it only under a declared break and
it goes away only with a declared deletion. A stated path has nothing to record a case from, and
no case may name it, so it goes not covered with the person who decided that; the gate shows it,
with who stated it and how they know. Once captured, it is withdrawn and listed again with the
capture. See [R-24](rules.md#r-24-a-platform-path-carries-evidence-ranked).

A path nothing can reach or observe is marked not covered, with the reason and the name of the
person who decided it: `speclift contract path <contract> <P-n> --not-covered "..." --who <name>`. A
path with no case is left out of what is built, since the brief carries cases and never paths,
so going without one is a person's decision; a path in the source can always get a case read
from its lines, and absence from the captures, which are a sample, is no reason. A declared break
is a person's decision too, never a delegation's. See [R-14](rules.md#r-14-a-break-lists-every-check-it-excuses-and-a-person-signs-it), [R-23](rules.md#r-23-a-path-left-without-a-case-names-the-person-who-decided-it). `speclift status` and the evidence pack
report, per contract and for the port, paths listed, paths with a case, and each path left
uncovered with its reason, and the gate lists every uncovered path among what a decision would
not rest on. None of them names a case, so a path covered only by a held-back case reads as
covered while the seal is shut. A path listed in error, or a stated platform path captured since
and listed again with the capture, is withdrawn with its reason,
`speclift contract path <contract> <P-n> --withdraw "..."`: its row and id stay, it is in no count,
and the same reports list it with the reason ([R-22](rules.md#r-22-a-path-can-be-withdrawn-with-a-reason)). A case in the behaviour delta of a move still open on the
contract counts, since that is where a case found during a move is written.

**What this does not prove.** An agent writes the list, so it can miss a path, and the
framework does not read the source's structure to find out. The measure makes the list
checkable: each entry can be opened, and each is accounted for. It does not make the list
complete. The verifier of every move reads the source again and records any path the list
missed, which then blocks the move's close until it has a case or a reason. See
[R-21](rules.md#r-21-a-verified-contract-lists-its-source-paths-and-each-case-names-its-paths).

### Calibration, and why it runs before anything is built

```mermaid
flowchart LR
    CH["a check"] --> FS["the frozen source"]
    FS --> AC["accepted<br/>the source does this"]
    FS --> RJ["rejected<br/>it does not.<br/>We wrote it wrong"]
    RU["a structural rule"] --> TC["code already in the target"]
    TC --> H["holds"]
    TC --> HB["higher-bar"]
    TC --> AM["amended"]
    TC --> VA["vacuous<br/>no target code yet"]
```

A check that has never been tried against the source is a guess about the source.
Calibration rejects checks that were wrong. Each was a piece of
behaviour that would have been ported wrong, and corrected cases replace them.

**An accept says how the check was tried and what was compared.** `--method` is `run`,
`capture <file>` or `read <file>:<lines>`, and `--note` says what was compared; an accept
without both refuses. A case whose provenance is `read` is calibrated only by reading the
code again at named lines. The evidence a method names has to be there: the file of a `capture`
in the port, and the file and every line of a `read`, or the accept refuses
([R-27](rules.md#r-27-cited-evidence-exists-when-it-is-recorded)). A bulk calibration,
`speclift checks calibrate --from <file>`, carries a method and a note per row, each held to the same,
and the pack lists it as one. The pack counts calibration per
method, and counts apart any check accepted with no method recorded. A run once accepted
hundreds of checks in seconds with no record of how; see
[R-26](rules.md#r-26-a-calibration-accept-records-its-method-and-what-was-compared).

### The sealed partition

A deterministic fraction of checks is held back from salt plus check id, drawn within
each requirement, and nobody reads them until the gate.

| Rule | Why |
|---|---|
| **The bar is computed once, by `barFor`** | Every row for a contract lands in exactly one of `must`, `mustDiffer` or `excluded`. The brief, the gate and anything else that needs to know what a move is measured against reads it rather than working it out. Four defects came from working it out in four places |
| **The brief does not print a held-out case** | It is the document the builder works from. A case it has read cannot measure whether the build generalised, and the whole partition rests on this one rule |
| The brief declares every break that excuses a case in it | Including breaks declared on other contracts. Listing only the contract's own would let a brief excuse a case by BRK-2 and never declare BRK-2 |
| A case two breaks cover shows each break's `expect` | The target meets every one. The bar kept the last break only, so a brief could show one of two. See [R-90](rules.md#r-90-barfor-puts-each-row-in-exactly-one-of-must-mustdiffer-or-excluded) |
| The brief carries a case borrowed through `AFFECTS` | It is on this contract's bar and its wording lives where it was recorded, so without this the builder is measured against a case it cannot read |
| **The draw is made within each requirement** | The only case of a requirement is never held back, and at least one case of every requirement stays tuned. Drawn across the whole port, whole requirements can be held back, so the builder never learns they exist |
| A requirement whose every case is held back is dropped from the brief whole | Its statement names the behaviour precisely enough to build to. A new port never drops one; for an older seal, `declare` warns and one more recorded case closes it |
| **The target mandate leads the brief** | The engineer's architecture style and layers, error model, type conventions, stack, dependencies and target state come first, above the move rule, marked as the engineer's and not negotiable, with the `TM-` rules they imply. A builder who cannot meet it stops the move as a contradiction. Without the mandate none of these decisions reaches the target: the builder chooses its own layering, throws exceptions and declares its own interfaces. See [ADR-0005](decisions/ADR-0005-agnostic-to-languages-target-read-through-mandate.md), [R-36](rules.md#r-36-the-target-mandate-is-a-required-consistent-section-of-architecturemd-signed-by-a-named-person), [R-62](rules.md#r-62-mandate-rules-are-derived-briefed-calibrated-and-checked-at-port) |
| **The brief carries the target architecture** | "Done means" demands conformance to it. Without it in the brief, the first rebuild could not tell the language, the layers or the layout, and conformance could not be aimed at |
| The brief carries every mapping its cases depend on, every mapping declared against its contract, and every mapping a structural rule names, and an undecided one says to build the most likely behaviour and record it | A case that names `MAP-8` and a brief without `MAP-8` leaves the builder to decide what the mapping says, which is the decision. A mapping whose `affects` names the contract is the same decision seen from the other side; without it `MAP-9` missed the brief it was written for |
| The brief drops `SUPERSEDES` and `SUPERSEDED BY` | They name checks the builder cannot see and has no use for |
| **The brief defines one stop** | Stop the whole move on a contradiction in the record. Everywhere else the builder builds the most likely behaviour: what the source observably does, and where nothing is observed, the closest reading of the source and its platform. Until 2026-09-29 there was a second stop, at an undecided point, which left a marked gap that failed if reached. See [R-54](rules.md#r-54-there-is-one-stop), [R-55](rules.md#r-55-each-unsettled-point-is-a-confidence-item), [R-56](rules.md#r-56-speclift-validate---stage-port-refuses-a-gap-marker-an-untagged-item-and-an-unknown-tag) |
| **An open endpoint's rebuild is measured inside its bounds** | On an open endpoint with a fence, a builder's question about an input no recorded case, capture or rule covers is `beyond` the bounded domain: the fence answers it from real traffic, it does not block the gate, and the rebuilding measure does not count it |
| **The brief carries what it tells the builder to copy** | A captured answer is carried whole, with its line endings stated, when a case in the brief names it or the architecture names it in a part the contract owns: under a heading that names the contract's id. Every other capture the architecture names is listed with its status line only. Carrying every capture in every brief made each one 170 to 198 KB. Substrate is marked as not a published operation. See [R-51](rules.md#r-51-the-brief-carries-the-scope-and-the-captures-its-contract-needs) |
| **The brief carries the scope** | Every brief lists what the declaration does with each contract, so a builder can tell a deleted operation from one that stays or is not moved yet. The architecture template also asks for what an operator sees: the log, configuration, unowned requests, headers, connections and permissions |
| **A case that needs another contract built is on that contract's bar** | A case marked `DEFERRED TO` a moving contract is a check on that contract and not on its own, so substrate moved first is not judged against test doubles for operations not built yet. Its own brief counts such cases per contract; the other contract's brief shows them among the cases recorded elsewhere. See [R-30](rules.md#r-30-a-case-that-waits-for-a-decision-or-a-contract-is-off-its-own-bar) |
| **A case that waits on a decision is off the bar** | A case marked `BLOCKED BY` an undecided mapping is not on any bar, the brief names it, and the gate refuses until the mapping is decided. The builder builds the most likely behaviour at that point and records it as a confidence item. Deciding the mapping puts the case back on the bar and takes back the contract's closure |
| **A builder's questions are kept and worked to an answer** | `speclift questions import` records each one, whole; it stays open until the record answers it or a person accepts leaving it, and an open one blocks the gate. A failed completion test needs a closed question of its own. Every builder reply has a `## Questions the brief did not answer` heading, `none` under it when there are none, and the import refuses a report without it. An answer names a place in the record: a file, a case, a mapping, a break or a capture. See [R-57](rules.md#r-57-the-builders-reply-ends-with--questions-the-brief-did-not-answer) |
| **The builder decides what nobody can observe** | It chooses file names, helpers, internal types and layout within a layer, and lists the choices. It asks only where the answer changes what a caller receives, what an operator sees or configures, or what a check measures. The regeneration test counts only those |
| **The target is complete code** | No placeholder that fails, no gap marker. Each point built on the most likely behaviour is a confidence item, recorded with `speclift confidence add`, given a stable id `C-n` in `speclift/confidence.md`, and tagged `confidence: C-n` in the code. `speclift validate --stage port` refuses a gap marker in the target, a tag naming no item, and an item tagged nowhere, and `speclift archive` will not close a move over a marker. A declared gap is built the same way, and stays low until a person confirms it. See [R-54](rules.md#r-54-there-is-one-stop), [R-55](rules.md#r-55-each-unsettled-point-is-a-confidence-item), [R-56](rules.md#r-56-speclift-validate---stage-port-refuses-a-gap-marker-an-untagged-item-and-an-unknown-tag) |
| **The brief says which file at the target's root is not the builder's** | `speclift confidence` writes `CONFIDENCE.md` there, in the framework's layout. The builder leaves it out of the target's formatter, linter and any other check that reads every file, and the verifier runs `speclift confidence` and then the target's own verify command, so a check that fails on the report fails the move. If nothing tells the builder it will be there, the target's format check can fail on it after the gate has passed. The target's content hash leaves the file out, so writing it takes no smoke run back. See [R-66](rules.md#r-66-the-builder-makes-the-targets-own-tools-skip-confidencemd) |
| **A case is read through the mappings in its brief** | A case describes the source in the source's terms. Where it names a construct a mapping replaces, it is checked against the mapping's target side; one no mapping accounts for stops the whole move |
| A test may supply what the target ships without | Configuration a mapping says is data, such as routing rows, and nothing the case does not state. Without this, a case measured against an empty shipped table looked unsatisfiable |
| **The brief defines every term it uses** | A glossary covers each scenario label and each framework term the brief itself uses, such as oracle class, seam and held-back cases |
| The target architecture is written for the builder | It is embedded in every brief, so the framework warns when it names this framework's own files or commands, which the builder cannot open. Its sixth section declares where code and tests go, the test runner, the settings and the one command that verifies them |
| Sealing refuses while a held-out check is uncalibrated | An unattested check proves nothing at the gate |
| A row added after sealing goes to `tuned` | The sealed set is fixed by definition |
| A counterexample is always `tuned` | It is a known case |
| Opening is recorded, with a name | "We opened it to make a test pass" must be visible |
| **A port may declare it took no baseline, and only a named person decides that** | `project.md` says `- taken: no` under `## Evolvability baseline`, with the person's name, the reason, and under `instead` the completion test that stands in the baseline's place; a delegated signature is refused, since the declaration removes the port's own completion test. The "no baseline" error then goes. No warning replaces it, because `--strict` would make one an error again. `speclift status`, the gate's decision, the pack and `speclift evolvability` each say who decided, why, and what stands instead. `speclift evolvability record --on source` refuses while it stands, and the declaration itself is refused while the port holds a baseline, where it takes no effect. A port can close its moving contracts before anyone takes the baseline, with the engineer's decision signed where no rule can read it. The insertion slot keeps its refusal: it is measured on the target, and no declaration settles it. See [R-41](rules.md#r-41-a-port-may-declare-it-took-no-baseline) |
| **A port may go without the partition, and only a named person decides that** | `project.md` says `- used: no` under `## Held-back partition`, with the person's name and the reason; a delegated signature is refused, since it removes the only measure of whether the build was fitted to its checks. Nothing is then held back, `speclift checks seal` and `speclift checks open` refuse and say who decided, and the gate and the pack say that no held-back measure exists and who decided that. A decision `declare` refuses takes no effect: the partition stays in use. An engineer can decide this with nowhere to record it, and the evidence procedure then has the agent seal and open the partition anyway. It cannot be declared once anything is sealed, and one declared then takes no effect anywhere. Changed back to `- used: yes`, the cases of a contract that has had a move stay tuned, because a brief has shown them. See [R-29](rules.md#r-29-a-port-goes-without-the-held-back-partition-only-by-a-named-persons-decision) and [R-87](rules.md#r-87-one-rule-says-what-a-named-person-is-and-what-a-reason-is), [R-89](rules.md#r-89-a-declaration-that-declare-refuses-takes-no-effect-anywhere) |
| When the target must run in staging, every move's verifier runs the smoke test and records it | A mandate can say staging while nothing ever starts the target. `speclift staging record` keeps the command, the result, the evidence and the target's content hash; `speclift archive` refuses a move without a passing run on the target it leaves, and the gate refuses a final target without one or without `STAGING.md` documenting a start command, environment configuration, a health endpoint, structured logs, graceful shutdown and the smoke test. See [R-65](rules.md#r-65-staging-requires-the-six-st-items-in-stagingmd) |
| **A move closes on what is computed, and on what is attested** | A script can tick every box in a move's tasks, and when `speclift archive` refuses on one left open, an agent can reword the box and tick it. What the framework can work out is not a box: at archive it computes that the ledger is level and no decision on the contract is open, that no check of the contract is uncalibrated, that the target holds no gap marker, that the confidence tags and the recorded items agree, that every declared gap has a confidence item, that no rule of the target mandate is broken, and that a smoke run passed on the target as it stands. What is left are the builder's own steps and attestations by the operator, the builder and the verifier, whose words come from the tasks template. The archive refuses a move in which one is missing, reworded or unticked, and names it. See [R-67](rules.md#r-67-archive-computes-what-it-can), [R-68](rules.md#r-68-attestations-use-the-templates-words) |
| Verification replays captured requests against the target run for real | A pass against a test double let every date through wrong. Each difference is the target, the environment, or a stop the brief declares |
| Held-back rows are kept in `checks.sealed.md` while sealed | A verifier searching `checks.md` saw every held-back id, and an id is the case's title. `checks.md` now holds only a count; `speclift checks open` merges the rows back |
| **Nothing shows or asks for a held-back case while sealed** | `speclift checks list` printed every held-back row unless asked for the partition by name, a held-back check could be recalibrated, and the gate asked for results on sealed cases a break covered, so a run recorded "held" for cases it never ran. Now the list leaves them out whatever the filter, calibrating one refuses, no result is asked for, and the calibration log, `results.md`, `speclift status` and the pack do not name one. See [R-75](rules.md#r-75-while-sealed-no-held-back-case-is-shown-changed-or-asked-for) |
| **Opening refuses while anything blocks the gate** | Every validation error through `gate` blocks it, and the pack lists them all. The first dry run opened the seal with six errors outstanding, under a pack that said nothing blocked the gate |
| Results are kept in `evidence/results.md`, written by `speclift results record`, and the gate refuses while one is missing | Typed into the pack, they were lost when it was recomputed. The command refuses a held-back case while sealed, and an outcome that does not fit the case. A failure is reported, not refused. A case a break covers needs its result before the gate passes whether or not the seal is open; a held-back case needs one once it is opened |
| The pack records a result per held-back case, and per case each break covers | One free-text box could not say which case failed. Each evolvability row carries a verdict, and an unsigned accepted mapping says unsigned rather than "signed" and a blank |
| A requirement cannot lose its last case to rejection | An error for recorded behaviour, a warning for unnamed. A port can lose its core transform this way without a rebuild noticing. A case that a scenario in the open move's behaviour delta supersedes is not counted, since the fold marks it superseded when the move closes; without this, a move that corrected a requirement's only case could not be archived. See [R-19](rules.md#r-19-rejecting-a-case-cannot-empty-a-requirement) |
| Folding a delta twice changes nothing | A case already in the contract with the same content is skipped; one whose title is there with different content refuses the archive and writes nothing. A correction applied by hand and folded again once left two scenarios with one title. See [R-69](rules.md#r-69-folding-keeps-one-heading-per-requirement) |
| **A citation follows the move into the archive** | `speclift archive` renames `<record>/moves/<id>` to `<record>/archive/<id>` and rewrites every citation of the old path in the same command. Each `moves/<id>` becomes `archive/<id>`. The rewrite covers every `.md` directly in the record folder, and every `.md` at any depth under `contracts/`, `evidence/`, `moves/` and `archive/`. It leaves out the four documents the declaration's version is computed from, and every `.log`, which is a transcript of what a command printed. The match is whole-segment, so archiving `030-named-param` leaves `moves/030-named-param-write` alone, and a second run rewrites nothing. A record that cannot be written is a warning and the move still closes. A port can hold many such citations, naming moves already archived, so following one lands on nothing. Nothing refuses a dangling citation. See [R-70](rules.md#r-70-archive-rewrites-move-citations-and-syncs-the-ledger) |
| `speclift status` and the pack count every move of a contract | Attempts, escalations and human touches are summed over every move, escalated ones included, since a contract that escalated and moved again read as though it had gone through first time. The pack's column that said `checks` counts scenarios and is named so. See [R-83](rules.md#r-83-attempts-escalations-and-touches-are-counted-over-every-move) |
| A closed move is taken back when its bar grows | A case recorded after closing was never built to |
| A closed move records the declaration it closed against | A later amendment naming its contract takes the closure back. The version covers `project.md` without its priority list, the architecture, the mappings and the discovery record, so a change to any of them is an amendment ([ADR-0004](decisions/ADR-0004-version-the-declaration-by-content-hash.md)) |

The risk of a held-out set drifting from a system that moved is answered by a different decision: the
source is pinned and frozen, so the held-out set cannot drift away from a system that
moved.

### Failure is how the specification grows

This is the part that makes it a specification rather than a test suite. A failed
attempt appends a counterexample, the next attempt starts rebuilt from clean, and the
record is permanently better. Three failures on one contract is a stop, not a fourth
attempt: either the boundary is wrong, which is `/speclift:recut`, or the declaration is
missing a constraint, which is the person's amendment to make.

## When nothing gives you a contract

Some endpoints accept arbitrary input. An endpoint whose behaviour is whatever the caller sends has no
contract to state.

**No source is refused.** Nineteen of them are named, and anything else goes in as `other`: twenty rows in the ladder.
What a source cannot do is claim to be worth more than it is.

```mermaid
flowchart TB
    MW["MACHINE-WITNESSED<br/>traffic, caller-replay, tests,<br/>dependency-log, application-log,<br/>monitoring, probe"] --> PW["PERSON-WITNESSED<br/>screen-recording,<br/>audio-recording,<br/>support-history"]
    PW --> PA["PERSON-ASSERTED<br/>documentation, people,<br/>change-history"]
    PA --> DR["DERIVED<br/>caller-source, embedded, read,<br/>published-interface,<br/>data-forensics, schema-synthesis"]
```

Each one carries two ceilings, and `speclift discovery ladder` prints them:

| Ceiling | Caps |
|---|---|
| Coverage | The most it may claim about having every input shape |
| Provenance | The strongest a scenario taken from it may declare: `observed`, `probed` or `read` |

The provenance ceiling is enforced through the scenario's SOURCE label, and **the oracle
class caps the same claim independently. The stricter of the two wins.** A specification
may never produce an `observed` because nobody watched anything, and on a class 3 source
nothing is `observed` at all because the source was only ever read. A recording of the
system running makes that contract class 2, and the declaration has to say so.

**The two come apart, and confusing them is the commonest mistake here.** Reading call
sites is the weakest evidence. It and the published interface are the only sources that reach
`complete` coverage, because client code and a published interface you hold are closed sets you can count. Captured traffic is the strongest
evidence and is still `sampled`, because callers send other things outside the capture
window. A probe is exact, reproducible and `speculative`, because you chose the inputs.

A screen recording of the feature in use is a real observation of the real system, so it may
claim `observed`. It is one session, so it enumerates almost nothing. Both are true and
neither cancels the other.

**Coverage is the separate and more important axis:** `complete`, `bounded`, `sampled`,
`speculative`. Finding twelve shapes says nothing about whether there are two hundred.

Then a **fence** decides what happens to a shape nobody found:

| Fence | Needs | Means |
|---|---|---|
| `allow-list` | better than speculative | Refuses what nobody saw |
| `refuse` | complete coverage | Removes what could not be enumerated |
| `record-and-pass` | nothing | Everything works, everything is recorded, and the port becomes the instrument that finishes discovery |

Inputs you chose are not discovery. They tell you what the endpoint does with your
input, which you already knew, because you chose it.

## Preserved, or deliberately not

Two opposite claims about the same behaviour, and keeping them apart is the point.

| | Says | Needs |
|---|---|---|
| **Mapping** | This must be preserved, and here is the translation | A classification: `testable` (a query can falsify it) or `accepted` (needs a signature, a person's or a delegation under a named policy) |
| **Declared break** | This must not be preserved | A reason, the conflict it resolves, and **every check it excuses, by name** |
| **Addition** | This is in the target and in no contract | A kind, a reason, and whether a caller can reach it |

**An addition a caller can reach is refused.** Whatever it is called, that is a capability,
and a capability needs a contract. What the target architecture itself specifies, such as the
the protocol's dispatch, fault and interface-description conventions, is declared there and is not an
addition ([R-61](rules.md#r-61-additions-are-declared-by-kind-and-a-caller-must-not-reach-one)). The framework cannot find additions by reading the
target, because it does not parse it, so they are declared by whoever built them and the
kinds that must not exist are refused.

**A break names the checks it covers.** A conflict is found by matching a scenario's
wording against an invariant's pattern, which catches the cases worded like the pattern
and misses the rest. A partial match is worse than none, because the brief then tells an agent to
preserve a behaviour and to break it in the same document, and an agent handed a
contradiction does not stop. It circles.

A covered check is off the behaviour bar. Its correct outcome is to differ in the way the
break's `expect` describes, and the brief lists it separately so nobody tries to make it
pass.

**A signature says whether a person decided.** A person's name, or `delegated: <policy>`
when an agent decided under a policy a person set, such as keeping observed behaviour.
Mappings, amendments (`--delegated`), questions left unanswered and evolvability targets accept
both. A declared break and a path left without a case take a person's name only ([R-14](rules.md#r-14-a-break-lists-every-check-it-excuses-and-a-person-signs-it), [R-23](rules.md#r-23-a-path-left-without-a-case-names-the-person-who-decided-it)), as
the target mandate, the held-back decision, the probe allowance and what stays or is deleted do.
`speclift status` and the pack count delegated decisions apart and never report one as a person's.
See [R-86](rules.md#r-86-a-signature-is-a-persons-name-or-a-delegation-with-its-policy).

An unclassified assumption is a refusal. An accepted assumption with no signature
blocks `declare`, because no query will ever settle it and somebody has to own it.

## When the person changes their mind

They will, after approval, which is exactly when it is most expensive.

```mermaid
flowchart LR
    PM["project.md without its priority,<br/>architecture.md, mappings.md,<br/>discovery.md"] --> V["version = content hash"]
    V --> AM["amendments.md<br/>append only"]
    AM --> ST{"does the hash match<br/>the last recorded 'to'?"}
    ST -->|no| SI["silent edit.<br/>Reported, then refused at the gate"]
    ST -->|yes| OK["what was measured<br/>against an older version?"]
    OK --> RC["confirm it still holds, or redo it"]
```

The version covers everything a move is built against: `project.md` without its priority list,
`architecture.md`, `mappings.md` and `discovery.md`. A change to any of them takes back a closure
the amendment names, the same way. The priority list is left out, since it only orders the work.
A log recorded when the version covered `project.md` alone ends at that file's hash, and the
mismatch says so: record one change with `--invalidates nothing`. See
[ADR-0004](decisions/ADR-0004-version-the-declaration-by-content-hash.md).

Nothing is invalidated automatically. A check calibrated against an older declaration
may still hold and only a person can say. Every change and withdrawal says, with
`--invalidates`, which checks, contracts or moves it takes back, or `nothing`. What it
names has to be confirmed again, and what it does not name is not asked about. What the
framework refuses is letting a named one pass unnoticed.

This exists because of a specific failure: an agent working against a declaration that
disagrees with the intent it is judged by does not get stuck, it **circles**. Each lap
looks like progress because the approach is new every time.

```bash
speclift amend change --who NAME --what "..." --why "..." --invalidates nothing
speclift amend withdrawal --who NAME --what "..." --why "..." --invalidates "SC-x-0001"
speclift amend change --delegated "keep observed behaviour" --what "..." --why "..." --invalidates nothing
speclift amendments
```

See [ADR-0004](decisions/ADR-0004-version-the-declaration-by-content-hash.md), [R-31](rules.md#r-31-the-amendment-log-is-append-only-and-names-what-each-change-takes-back), [R-33](rules.md#r-33-a-calibration-is-asked-to-be-confirmed-when-a-later-amendment-touches-it), [R-34](rules.md#r-34-at-most-three-prioritised-moving-contracts).

## Order, and not guessing

Two commands exist so that an agent never has to invent either answer.

```bash
speclift next        # the person's ordering, with the reason for each position, or the substrate it waits for
speclift unknowns    # every open question in one place, with what each one blocks
```

`Priority` holds at most three contracts. Three, because a list of twenty is a backlog
and a backlog is not an ordering. The list is exhausted rather than cycled, so an agent
that finishes it is told so rather than sent back round.

`speclift unknowns` exists because refusals arriving one at a time make a port look nearly
finished for a long time. A port can report a long list of open questions, and none of
them is new: each was reachable only by hitting the refusal that
mentioned it.

## Are we finished

Two different questions, and the second one is the reason the port is happening.

```mermaid
flowchart TB
    subgraph behaviour["Behaviour preserved"]
        C1["every check calibrated"] --> C2["tuned set passes"]
        C2 --> C3["sealed set opened once,<br/>at the gate"]
    end
    subgraph evolve["Evolvable"]
        E1["adding: 0 places"]
        E2["extending: 1 place"]
        E3["inserting: 1 place,<br/>and a stub went in"]
        E4["rebuilding: 0 questions"]
    end
    behaviour --> G["GATE<br/>one person, once"]
    evolve --> G
```

| Kind | Asks | Default |
|---|---|---|
| `adding` | How many working things must be edited to let a new one in | 0 |
| `extending` | Does the change stay local | 1 |
| `inserting` | How many places change when a step goes in | 1 |
| `rebuilding` | How many questions a person had to answer to rebuild a closed contract from its record alone, not counting those beyond an open endpoint's bounded domain ([R-58](rules.md#r-58-questions-live-in-questionsmd-and-are-worked-to-an-answer)). Run with the `rebuild` command the package ships, `commands/rebuild.md`: a fresh agent, in an isolated directory, given the brief and the prompt and nothing else. A run in which anything else reached the builder is recorded as not isolated and is not counted ([R-79](rules.md#r-79-rebuild-a-closed-contract-from-its-brief-in-an-isolated-environment)) | 0 |

**Those four are defaults, not rules.** The engineer declares what each kind may cost in
`project.md`, because the framework does not know the target and the engineer does. A kind
nobody declared takes the default and warns that the framework chose the number, so a pack
never shows a bar as the engineer's when it was the tool's. A number looser than the default
carries its reason. See
[R-40](rules.md#r-40-evolvability-is-measured-with-a-baseline-taken-once-per-kind).

**The framework asks for the measurement and does not prescribe the experiment.** Inserting
a stub is one way to measure a slot; inserting the real thing when it is built is better. The
measurement records what it went in beside, which is what tells the two apart.

The first three are measured on the source **before anything moves** and compared
against the target afterwards. The baseline can only be taken once, and once building
starts it is gone forever. A port that reached the gate without one says so under
`## Evolvability baseline` in `project.md`, signed by a named person
([R-41](rules.md#r-41-a-port-may-declare-it-took-no-baseline)). It gives the reason
and the completion test that stands instead.

`rebuilding` has no baseline and is the cheapest decisive test in the whole method. Its result is the questions the rebuilding agent asks, against the number declared. See [R-52](rules.md#r-52-the-brief-speaks-to-a-stranger), [R-78](rules.md#r-78-evolvability-at-the-gate), [R-79](rules.md#r-79-rebuild-a-closed-contract-from-its-brief-in-an-isolated-environment) and [R-50](rules.md#r-50-the-brief-carries-the-mandate-then-the-architecture-then-the-mappings). It runs as a separate headless agent in a neutral directory, because anything that can read the project instructions is not testing the record alone. The command says exactly what isolated means: a new directory under the system's temporary directory, with no instruction file in it or in any directory above it, holding only the brief; and a fresh agent started there as a new process, not a sub-agent of the operator's session, with no project or user settings and no memory. An instruction file in a parent directory or the session's own task list can reach the rebuild agent, so a run that was not isolated must not count. The builder's report now lists everything that reached it, and a run that reports anything but the prompt and the brief is recorded as not isolated, with `speclift questions add`, and is not counted. The procedure and the builder's prompt ship with the package as the `rebuild` command, [`commands/rebuild.md`](../commands/rebuild.md), so a port using the package can run it: `speclift move brief` writes the brief into an empty directory, a fresh agent rebuilds from it, and `speclift questions import` and `speclift evolvability record --kind rebuilding` record what it asked. The test is:
delete a closed contract in the target and rebuild it from its document and its ledger.
If it cannot be rebuilt, the record does not hold what we believe it holds, and the
claim that the method carries to the next port is false.

The baseline: inserting a step is counted as places changed on the source,
against places changed on the target.

## The artefacts

One directory, `speclift/`, owning neither the source nor the target. By default it sits beside
the app at the repository's root, inside the target's directory and never part of the target
([ADR-0006](decisions/ADR-0006-app-at-root-with-one-bounds-rule.md), [R-93](rules.md#r-93-what-lies-in-the-target-and-is-not-it)).

| File | Governed | Holds |
|---|---|---|
| `project.md` | Declared. A person writes and approves it | Source, identity, what may be sent to the source, scope, rules, acceptance, whether cases are held back, breaks, priority, insertion points, fidelity floor, dependencies |
| `contracts/*.md` | Recorded. Append only | Boundary, authorship, bindings, source paths, recorded and unnamed behaviour, counterexamples |
| `checks.md` | Derived, then calibrated | Every scenario, its calibration, its partition, the version it was calibrated against, and how it was tried and what was compared |
| `amendments.md` | Append only | Every change to the declaration (`project.md`, `architecture.md`, `mappings.md`, `discovery.md`), and the version chain |
| `mappings.md` | Declared | Every construct that must survive a dependency substitution |
| `discovery.md` | Recorded | Each open endpoint, every attempt, its coverage, its fence |
| `additions.md` | Declared. Whoever built it writes it, with `speclift additions add` | Everything the target holds that no contract asked for, with its kind and whether a caller can reach it |
| `confidence.md` | Recorded. Written by `speclift confidence`, and by `speclift archive` where it rewrites a citation of a move's directory ([R-70](rules.md#r-70-archive-rewrites-move-citations-and-syncs-the-ledger)) | Every confidence item: where it is, what was built, what it rests on, what would raise it, whether it concerns the source or something the target adds and who must confirm that, and for a declared gap or an addition whether a person confirmed it. Also each mapping claim run, and each way verification differed from production |
| `CONFIDENCE.md`, at the target's root | Derived by `speclift confidence` | Every behaviour's score from its evidence, per operation and for the port, with what lowers each and what would raise it, then what the target adds, unscored, with who must confirm each |
| `evolvability.md` | Measured | The completion test, on the source and on the target |
| `architecture.md` | Declared. A person writes it | What the target is, in the target's own terms. The framework reads one section of it, the target mandate: named fields signed by a person, required at `declare`, from which the `TM-` rules are derived and checked on the target ([ADR-0005](decisions/ADR-0005-agnostic-to-languages-target-read-through-mandate.md), [R-36](rules.md#r-36-the-target-mandate-is-a-required-consistent-section-of-architecturemd-signed-by-a-named-person), [R-62](rules.md#r-62-mandate-rules-are-derived-briefed-calibrated-and-checked-at-port)). The first word of its `language` field picks the checks that run ([R-37](rules.md#r-37-the-mandates-language-is-read-from-its-first-word)), and its allowed dependencies are the specifiers it names, judged through the target's own import map ([R-38](rules.md#r-38-allowed-dependencies-are-specifiers), [R-63](rules.md#r-63-an-import-is-judged-as-the-target-resolves-it)). The rest is prose it does not read, because no schema would improve it; what is checked is that its markers were answered, at `port` |
| `config.md` | Declared | Context and per-artefact preferences. **Cannot cause a refusal** |
| `moves/`, `archive/`, `evidence/` | Derived | Briefs, plans, attempts, and the pack for the gate. `speclift archive` moves a move from `moves/` to `archive/` and rewrites the records that cited the old path ([R-70](rules.md#r-70-archive-rewrites-move-citations-and-syncs-the-ledger)) |
| `staging.md` | Recorded. Written by `speclift staging record`, and by `speclift archive` where it rewrites a citation of a move's directory ([R-70](rules.md#r-70-archive-rewrites-move-citations-and-syncs-the-ledger)) | Every smoke run of the real service, with its command, result, evidence file and the content hash of the target it ran against ([R-65](rules.md#r-65-staging-requires-the-six-st-items-in-stagingmd)) |
| `snapshots/` | Taken by `speclift archive`, only where the target is not in git | A copy of the target as each move closed. `speclift target restore <move>` puts one back, moving what the target held aside. A target in a git repository has none: `speclift target snapshot` and `speclift target restore` refuse there and say to use git. Git is judged from where the target lies, not the port. See [ADR-0003](decisions/ADR-0003-markdown-record-through-one-codec.md), [R-92](rules.md#r-92-the-record-is-written-by-commands-and-each-refuses-what-the-codec-would), [ADR-0007](decisions/ADR-0007-revert-with-git-snapshot-only-outside-git.md) and [R-94](rules.md#r-94-a-snapshot-is-written-under-partial--with-a-manifest-then-renamed) |

## One agent, whole job

`/speclift:run` takes a capability assignment and drives everything above, stopping at
every decision that is not the agent's. The rule that makes it safe is one line:
**stop, do not guess.** Guessing here does not fail loudly, it circles. It is about decisions
the record owes, not about building: where a brief leaves the source's behaviour unsettled,
the builder builds the most likely behaviour and records it as a confidence item, so the
choice is visible rather than silent.

## How much each behaviour is worth

Every behaviour a moving contract stands on is scored from 0 to 100 **from its evidence, never
from an agent's estimate**: each live case, each mapping that affects it, each declared break's
replacement, and each confidence item. A case seen on the live source and matched byte for byte
against a capture, then verified, is worth the most; one read from the code and never run is
worth less; platform knowledge less again; a default least. A verification environment recorded
as differing from production lowers a score, and running a mapping's testable claim raises it. A
break is scored on its replacement and flagged until a person signs it, as `declare` requires. The table is data in
one place in the domain, and [R-81](rules.md#r-81-confidence-is-scored-by-the-evidence-weakest-link-and-blocks-nothing)
records it.

```bash
speclift confidence                   # the port, each operation, the weakest behaviours and how to raise each
speclift confidence differs --what "card_check:a-check-of-ten-is-written-as-x" --how "a local database, not production"
speclift confidence ran MAP-1 --note "the host's locale query returned en_US.UTF-8"
```

An operation scores its weakest behaviour and the port its weakest operation. `speclift confidence`
writes `CONFIDENCE.md` at the target's root, the evidence pack carries the same section near its
top, and the gate lists the port's score, the operations below 60 and the breaks needing owner
acceptance among what a decision rests on. **Low confidence is information, not an error.** It
blocks nothing.

**The scores are over the source's behaviour only.** A confidence item says what it concerns:
the source, or something the target adds that the source never had. A health
endpoint's path, a log line's shape or a startup refusal's text can be scored.
The source has none of them, so each would be a default about nothing. Such an item is recorded with `--concerns target` and
who must confirm it, is in no score, and is listed and counted apart in `speclift confidence`,
`CONFIDENCE.md`, the pack and the gate's list: confirmed ones among what a decision rests on,
the rest among what it does not. An item that says nothing concerns the source. See
[R-55](rules.md#r-55-each-unsettled-point-is-a-confidence-item), [R-81](rules.md#r-81-confidence-is-scored-by-the-evidence-weakest-link-and-blocks-nothing).

Until 2026-09-29 this document listed a confidence score among what the framework refuses,
because there is no honest number and a dishonest one gets trusted. That holds for an estimate.
A score read off the record is not one.

## What this framework refuses to do

Not gaps. Decisions, each recorded.

| Refused | Because |
|---|---|
| Cutover and rollback | It has no idea what your traffic looks like |
| Data migration | Different problem, different tool |
| Writing to the target outside a move | A change nobody can attribute is a change nobody reviewed |
| A capability layer over callers you do not hold | It would be invented, and it would look discovered |
| Choosing a default for an open decision | On a port every default is an unreviewed behaviour change |
