# SpecLift: the whole method

A method for moving a working codebase to a new architecture using agents,
where the specification is **mined from the running system** rather than
written up front, and **grows on every failed attempt**.

Lift and shift moves the code and hopes the behaviour comes with it. SpecLift lifts the
specification out of the running system first, then shifts the code onto it. Every statement
in that specification carries how it is known: seen in a capture, read from the code, or
decided by a named person, and it is never claimed above what that evidence supports. A port's
record, the folder `speclift/`, is that knowledge with its evidence. The command is `speclift`.

It is spec-driven development with one property that changes everything: you
cannot write the spec first, because the spec you need is already inside a
system nobody documented.

Start here: **[`docs/how-the-flow-works.md`](how-the-flow-works.md)**. The whole
flow with diagrams. Then [`docs/how-it-works.md`](how-it-works.md). Plain language,
seven pictures, no prior reading needed.

![The whole process on one page](../diagrams/migration-process/master-the-whole-process.svg)

---

## What is in here

```text
speclift/
├── src/
│   ├── domain/        the model and its rules. Pure: imports nothing from node:
│   ├── application/   use cases, orchestrating the domain through port interfaces
│   ├── adapters/      filesystem, clock, hash, markdown codec, templates
│   └── cli/           arguments, rendering, exit codes
├── commands/      the agent commands. This is where the method lives. Its README lists
│                  every command, agent and CLI, in the order a port uses them
├── templates/     the artefacts the commands fill in
├── docs/          the method, the rules, the conventions, the decisions
├── diagrams/      every picture, and the generators that produce them
├── tools/         the two checks that gate a change
└── test/          domain, adapters and application, mirroring src/, and the fixture
                   port they run against
```

A layer may depend on the layer below it and on nothing else, and `domain/`
imports nothing from `node:`. That single rule is the hexagon, and it is a test
rather than a convention nobody runs:

```bash
pnpm check     # typecheck, strict
pnpm purity    # domain imports nothing from node:, and src declares no interface
pnpm test      # 917 tests, none of which touch a disk in the domain layer
```

Why it is shaped this way, and which parts of DDD are deliberately refused, is in
[`docs/conventions.md`](conventions.md), the rules in [`docs/rules.md`](rules.md) and the
records in [`docs/decisions/`](decisions/README.md). The prompts an orchestrating agent sends
to a builder and a verifier are in [`docs/delegation/builder.md`](delegation/builder.md) and
[`docs/delegation/verifier.md`](delegation/verifier.md).

## Quick start

```bash
pnpm install && pnpm build

cd /path/to/the/port
node /path/to/speclift/dist/cli/main.js init --source ../legacy --agent claude
```

The package ships `commands/`, `templates/` and `dist/`. Their illustrations use the invented
`lending` names, the build drops source comments, and a test holds both.

That writes `speclift/project.md` with its decisions left open, and installs the
commands into your agent. The app's target is the repository's root unless `--target` names a
subtree: `src/` and the app's manifest sit beside `speclift/`, and whatever else is at the root
and is not the app, such as `docs` or `bin`, is listed under `## Target` with `- ignore:`. The
record, the source, version control, the `speclift` package when it is
pinned inside, the agent command directories and `node_modules` are left out without being
listed. `speclift init` refuses to write the record into a copy of the framework: keep the framework
in a folder of another name, such as `.framework/`. A target in a git
repository takes no snapshots and reverts with git; where there is no git, a restore puts back the
app alone and says what it put back. The commands are a copy: after the package changes, `speclift` says on
every command which installed ones are not the ones it ships, and `speclift agents install` puts
them level. Answer the decisions, then:

```bash
speclift validate    # refuses while any decision is open
speclift status      # derived from the files, never from a field
```

Then work in your agent:

| Command | What it does |
|---|---|
| `/speclift:characterize` | Mine contracts, seams and substrate from the source |
| `/speclift:declare` | Scope, structural rules, acceptance, declared breaks |
| `/speclift:observe` | Record what the source does, as scenarios, with provenance |
| `/speclift:calibrate` | Try every check against the frozen source, and every rule against the target's existing code |
| `/speclift:move` | Propose one contract's move |
| `/speclift:implement` | Build it, under the move rule |
| `/speclift:verify` | Check it, and grow the specification on failure |
| `/speclift:recut` | The boundary was wrong. Re-cut without losing what was learned |
| `/speclift:evidence` | Assemble the pack for the gate |
| `/speclift:run` | Run one capability from assignment to gate, and stop at each decision that is not the agent's |
| `/speclift:rebuild` | Run the rebuild test: a fresh agent rebuilds a closed contract from its brief alone, in an isolated directory. A run that was not isolated is recorded as such and not counted |

The CLI scaffolds, validates and reports. It does not port anything and it does
not judge a result, because neither is a thing a rule can do. The commands are
the framework.

## Agnostic to the target

The framework is TypeScript. **What it ports is any language to any language.**
Nothing in `templates/` or `commands/` names a language, a doc-comment dialect, a
file extension, a package manager or a tool, and a test enforces it.

That is why the engineer declares everything about the target. Its architecture style, its
error model, its type conventions, its stack and the state it must reach are the target
mandate, a signed section of the port's own target architecture. Its other invariants, how a
test is written there, how much commenting is wanted: each is a structural rule in the port's
own `project.md`. The framework carries all of it rather than having an opinion about it.

Target conventions are not a separate list from the architecture's invariants,
because both are checked by the same gate and split into two lists only one of them
gets read.

## The artefacts, and why they are separate files

Each is governed differently. Putting the declared half and the recorded half in
one file leaves you choosing between approving every counterexample and letting
the acceptance bar be edited after the results arrive.

| | Written by | Changes | Holds |
|---|---|---|---|
| `speclift/project.md` | A person, approved | An amendment is a decision | Scope, structural rules, acceptance, whether cases are held back, what may be sent to the source, declared breaks, substrate |
| `speclift/contracts/*.md` | Agents | Append only. A correction supersedes, never replaces | What the source does, as requirements and scenarios, and the paths through the source each contract lists, written by `speclift contract path` |
| `speclift/checks.md` | The tool | The ledger. One row per scenario | Calibration, partition, the seal |
| `speclift/checks.sealed.md` | The tool | The held-back rows, kept apart while sealed. Nobody opens it before the gate | What the gate measures |
| `speclift/calibration-log.sealed.md` | The tool | The calibration log's lines for held-back checks, kept apart while sealed and merged back when opened | How the held-back checks were calibrated |
| `speclift/config.md` | A person | Freely. It cannot cause a refusal | Context and per-artefact rules |
| `speclift/mappings.md` | A person | An amendment is a decision | One entry per substituted construct, with its hazard and its assumption |
| `speclift/evolvability.md` | The tool | Append only. A baseline once | The completion test, measured on the source and on the target. A port may declare it took no baseline, in `project.md` |
| `speclift/discovery.md` | A person | An amendment is a decision | What was tried on each open endpoint, what it yielded, and the fence |
| `speclift/evidence/pack.md` | Derived | Recomputed, never stored as truth | How you know the port held |
| `speclift/confidence.md` | The tool, from what a builder records | Append only, except a confirmation, a resolving case, or what an item concerns | Each point built on the most likely behaviour, whether it concerns the source or something the target adds, and the evidence a score reads |
| `speclift/staging.md` | The tool, from `speclift staging record` | Append only | Each smoke run of the real service: when, the result, the command, the evidence, and the target it ran against |
| `speclift/questions.md` | The tool, then a person | Every question a builder asked that the record did not answer, open until answered or accepted | Whether the record is enough to build from |
| `speclift/evidence/results.md` | A person, with `speclift results record` | One row per case the gate is decided on, kept when the pack is recomputed | What each case showed |
| `speclift/snapshots/` | The tool | A copy of the target taken by `speclift archive` as each move closes, only for a target outside git. `speclift target restore <move>` puts one back. A target in a git repository has none and reverts with git | The target as each move left it |

`speclift archive` writes to any of these for one purpose beyond the ones named above. It rewrites
a citation of the move's directory, `speclift/moves/<id>`, to `speclift/archive/<id>`, because the
rename it performs would otherwise break it. That adds no entry, removes none and rewords none, so
it leaves an append-only record append-only. See
[R-70](rules.md#r-70-archive-rewrites-move-citations-and-syncs-the-ledger).

The pack is the unit of value: moving the code is the part anyone can do now,
and what nobody hands you is a defensible answer to how you know it still does
what it did.

## A scenario is a check

The grain is borrowed from OpenSpec. What is added is a lifecycle that greenfield
work has no reason to need.

```markdown
### Requirement: A fine refuses a loan that is already paid

The system SHALL return the exact string "Loan already paid." and nothing else.

#### Scenario: loan already paid

- **PROVENANCE** read
- **WHEN** Fine_Amount is called for an overdue loan whose paid flag is set
- **THEN** the response body is exactly `Loan already paid.`
- **AFFECTS** due_date
```

In greenfield a scenario states intent, and nothing exists to disagree with it.
In a port it asserts what the source **already does**, which means it can be
wrong about the source, which means it has to earn the right to fail anything.

So every scenario gets a row in `speclift/checks.md` carrying:

- **provenance** observed, probed or read. Never inferred, and `speclift validate`
  refuses `observed` on a source that cannot run, and a `probed` case that does not
  fall inside a declared probe allowance.
- **calibration** does it hold against the frozen source? One that fails there is
  a broken detector and is rejected with a reason, not recorded as a finding
  about the port. A contract cannot close with an uncalibrated check. An accept
  records how the check was tried (`run`, `capture <file>`, or `read <file>:<lines>`,
  which a case read from code must use) and what was compared, and the pack counts
  calibration per method, with any bulk calibration listed as one. The file a method names
  has to be in the port, and the lines in the file, or the accept refuses, one at a time or
  in bulk.
- **partition** tuned, or held back. Assigned by hashing the check id against a
  salt set once, so it is reproducible and cannot be chosen after a result is
  seen. Drawn within each requirement: the only case of a requirement is never
  held back, and every requirement keeps at least one tuned case. Sealing refuses while a held-back check is uncalibrated, because
  calibrating one later means opening the partition and spending the only
  independent measurement there is.
- **affects** which other contracts it constrains. `speclift register` fans that out,
  which is the unnamed-behaviour register computed rather than maintained.
- **deferred to** the contract whose move builds what the case needs. The case is then on that
  contract's bar and off its own, so substrate moved first is not judged against stand-ins.

Only that form is read. A bullet or a paragraph of prose under a contract's
`## Unnamed behaviour` is not a case: nothing counts it, checks it or carries it into a brief.
`speclift validate` warns that the section has text it does not read, with the form to write it in,
and does not call such a section empty
([R-20](rules.md#r-20-prose-under-unnamed-behaviour-is-never-parsed-into-cases)).

A case found between moves is recorded with `speclift contract case`, which writes it through the
codec with its provenance and an `EVIDENCE` label saying where it was seen, and syncs the
ledger. Nobody edits a contract by hand. A case found during a move goes in the move's
behaviour delta instead.

**How much of the source the cases cover is measured by paths, not by a count of cases.** A
contract lists the paths through the source for it under `## Source paths`: a branch taken or
not taken, a loop with none or many, an exit, an error or catch path, a call into a dependency,
each with an id and its `<file>:<lines>`. Where the source is one file, `<file>`
is that file's name, such as `Loans.vb`, or its path as written from the port's directory. A scenario names the paths it covers with `PATHS`.

```bash
speclift contract path fine_amount --where Loans.vb:45-47 --what "an exit: the loan is already paid"
speclift contract path fine_amount P-7 --not-covered "the closing-day calendar is a declared gap, and no case records it" --who "the engineer"
speclift contract path fine_amount P-6 --case fine_amount:loan-not-yet-due   # a case already recorded
speclift contract path fine_amount P-9 --withdraw "the same exit as P-6, listed twice"
speclift contract paths fine_amount      # each path, and whether a case covers it
```

A path listed in error, or a stated platform path that has since been captured and is listed
again with the capture, is withdrawn with its reason. Its row and its id stay, it is in no count,
and status, the gate and the pack list it with the reason beside the uncovered paths, so taking
a path off the list is as visible as leaving it uncovered.

**What the hosting platform answers is a path too.** A generated help page, a service
description, the protocol layer's answer to a malformed request: none of it is in a source file,
so a port can drop it without anybody deciding to. Such a path is listed with
`--where "platform: <what provides it>"` and the evidence that it exists, `--evidence "capture
<file>"` or `--evidence "documented <where>"`, on whichever contract owns the surface. Where
nobody captured it and nothing documents it, a person states it: `--evidence "stated by <person>:
<how they know>"`. It then needs a case or a reason like any other, so dropping it takes a
declared break or a declared deletion; a stated one takes only a reason, since nothing in the
port is evidence for a case of it. See
[R-24](rules.md#r-24-a-platform-path-carries-evidence-ranked).

`speclift validate --stage declare` refuses a contract whose behaviour is verified and lists no
path, a path with neither a live case naming it nor a reason, a case naming a path that is not
listed, a path whose file or lines are not in the declared source, a platform path with no
evidence or with a capture that is not in the port, one stated by someone who is not a named
person or without saying how they know, and a case naming a path that only a person's statement
shows. `speclift status`, the
evidence pack and the gate report paths listed, paths with a case, and each path left uncovered
with its reason. No case is named there, so a path covered only by a held-back case reads as
covered while the seal is shut. **An agent writes the list, so it can miss a path.** The measure
makes the list checkable against the code; it does not make it complete, and the verifier of
every move reads the source again for what it missed. See
[R-21](rules.md#r-21-a-verified-contract-lists-its-source-paths-and-each-case-names-its-paths).

Reading the held-back partition throws once sealed. While it is sealed nothing shows a
held-back case or asks for one: `speclift checks list` leaves every held-back row out whatever
the filter, `speclift checks calibrate` refuses one, the gate asks for no result on one even
where a break covers it, and the calibration log, `results.md`, `speclift status` and the pack
do not name one. `speclift checks open --who NAME`
opens it, once, and writes the name and the time into the ledger. It refuses while
anything blocks the gate: every error validation reports through `gate`, and every moving
contract not closed. A closed move stops counting as closed when a later amendment names
its contract, because the bar it closed against has changed.

**A port may go without the held-back partition, and only a named person decides that.**
`project.md` says so under `## Held-back partition`: `- used: no`, the person's name under
`signed`, and the reason under `why`. A delegated signature is refused, because the decision
removes the only measure of whether the build was fitted to its checks. Nothing is then held
back: every case is tuned, on a bar and in a brief. `speclift checks seal` and `speclift checks open`
refuse and say who decided, `speclift status` does not count an unsealed partition as blocking, and
the gate and the pack say plainly that no held-back measure exists and who decided that. A port
that says nothing uses the partition, one already sealed cannot be declared unused afterwards,
and a decision `declare` refuses takes no effect: nothing is redrawn and no held-back case is
shown. That holds for one declared over a sealed set too: status, the gate, the pack, the briefs
and `speclift checks open` all go on treating the port as holding cases back. A word that names
nobody (`TBD`, `n/a`, `none`, `?`) is not a name or a reason, wherever it stands in what is
written, and a delegation or an agent named as itself is refused however it is worded. The same
rule holds every name the record takes: a signature is a person's name or
`delegated: <policy>`, and `speclift confidence confirm`, `speclift amend`, `speclift checks open` and
`speclift confidence retire` refuse a placeholder in place of a name or a reason. On the command
line, every flag that takes a reason (`--why`, `--reject`, `--not-covered`, `--withdraw`,
`--higher-bar`, `--amended`) refuses one too. The `--why` of `speclift contract case` is not one of
them: it is the case's WHY, and `unknown` is a real answer there. A delegation's policy is held
to the same rule, and a note may follow a name: `the engineer, 2026-09-21. No one objected` is
the engineer's. The rule is a list of words, so it cannot catch every non-answer: read the
signatures `speclift status` and the pack print. Changed back to `- used: yes` later, the cases of a contract that has had a move
stay tuned: a brief has shown them, so they cannot be held back, and `speclift checks sync` says how
many it kept. See
[R-29](rules.md#r-29-a-port-goes-without-the-held-back-partition-only-by-a-named-persons-decision),
[R-87](rules.md#r-87-one-rule-says-what-a-named-person-is-and-what-a-reason-is) and [R-89](rules.md#r-89-a-declaration-that-declare-refuses-takes-no-effect-anywhere).

## Corrections supersede, they do not replace

A move carries `behaviour-delta.md` with `ADDED`, `MODIFIED` and `REMOVED`
sections. `speclift archive` folds it into the contract and syncs the ledger itself.

OpenSpec replaces, because there the spec is the only statement of intent there
is. A port supersedes: the corrected reading keeps its place and gains a
`SUPERSEDED BY` marker, and only live scenarios become checks. What somebody
believed the source did, and when they stopped believing it, is exactly what a
cutover decision wants to see.

Folding is idempotent. A case the contract already holds with the same content is skipped, so
a correction applied by hand and carried into the next move is not recorded twice. A case whose
title the contract holds with different content stops the archive before anything is written.

## A move closes on what is computed, and on what is attested

`speclift archive` closes a verified move. **What the framework can work out, it works out then,
and none of it is a box in the move's `tasks.md`:** no open decision bears on the contract and
every scenario is in the ledger, no check of the contract is uncalibrated, the target holds no
gap marker, every `confidence: C-n` tag names a recorded item and every item is tagged, every
declared gap has a confidence item, the target breaks no rule of the target mandate, every
substrate the contract depends on is ported, and, where the target runs in staging, the latest
smoke run passed on the target as it stands. It refuses while one does not hold, saying which.

What is left are the builder's own steps and **attestations**: statements only a person or an
agent can make, in the framework's words, under a heading for the operator, the builder and the
verifier. `speclift archive` looks for each as the tasks template has it, and refuses a move in
which one is missing, reworded or unticked, naming the line. A script can tick every
box, and when the archive refuses on one left open, an agent can reword the box and tick it.
A ticked attestation is still somebody's word. What changed is that the words are fixed, and
that nothing a rule can check is left to a tick. See
[R-67](rules.md#r-67-archive-computes-what-it-can), [R-68](rules.md#r-68-attestations-use-the-templates-words).

## A citation follows the move into the archive

`speclift archive` renames `<record>/moves/<id>` to `<record>/archive/<id>`, so a record that
cited the old path stops resolving the moment the move closes. A port with a long history can hold
thousands of such citations, almost all of them naming moves that are already archived.

The rename rewrites them in the same command. Each `moves/<id>` becomes `archive/<id>`. The
rewrite covers every `.md` directly in the record folder, and every `.md` at any depth under
`contracts/`, `evidence/`, `moves/` and `archive/`. It leaves out `project.md`,
`architecture.md`, `mappings.md` and `discovery.md`, which the declaration's version is computed
from. It leaves out a `.log`, which is a transcript of what a command printed.

The match is whole-segment at both ends, so archiving `030-named-param` leaves
`moves/030-named-param-write` alone. A second run rewrites nothing. A record that cannot be read
or written is a warning, and the move still closes, as the snapshot and the ledger sync already
are. Nothing refuses a dangling citation. See
[R-70](rules.md#r-70-archive-rewrites-move-citations-and-syncs-the-ledger).

## Oracle classes

How the source is observed decides what every claim is worth, so it is declared
rather than assumed.

| Class | The oracle is | What you can do | What you cannot |
|---|---|---|---|
| 1 | The source, run on demand | Probe with new inputs, replay, re-verify | |
| 2 | A recording of what it did | Compare against what was captured | Ask it a new question, except inside a declared probe allowance |
| 3 | A reading of the code | State a claim | Call it an observation |

A pack may declare weak evidence. It may not present something read from code
as something observed, and the CLI refuses a contract that claims to be
observed more strongly than its source allows.

**A source that answers may be sent only what a named person allowed.** Production answers,
and so does a staging copy that must not be written to. Neither can be run on demand against
anything, so neither is class 1, and neither is a closed recording. `project.md` declares a
probe allowance:

```markdown
## Probe allowance

- address: the staging copy of the service
- may send: `Due_Date` with an item type and a date, one request at a time
- never send: a request that writes, locks or changes the schema, any other operation, and anything to production
- contracts: due_date
- approved by: <the name of the person who approved it>
```

Only a named person approves it. A delegated signature is refused, because a probe touches a
running system, and so is a word that names nobody, such as `TBD` or `n/a`. An allowance that
names something that is not a contract is refused whole and stands for no contract, and
`- allowed: no` written beside these lines is two answers, so nothing may be sent until one is
taken out. The allowance is a bound and not a list of requests already made: inside it, a
question a builder or a verifier has about the source is answered by sending the probe, saving
the answer whole, and asking a surprising answer again before relying on it. Nothing outside it
is ever sent. `speclift validate --stage declare` refuses a case recorded from a probe when no
allowance stands, or when its contract is not one the allowance names, which is as far as
validation can check that the case falls inside it. `speclift status` prints the allowance, and the
pack says what was allowed and who approved it. The class stays what the source is: an
allowance adds no class, and lets a source below class 1 be asked within limits. See
[R-18](rules.md#r-18-a-probed-case-falls-inside-a-standing-probe-allowance).

## Five dispositions, not three

What happens to each contract, and what it does to the checks.

| Disposition | Means | Evidence consequence |
|---|---|---|
| **moves** | The target must do what the source did | Its scenarios become checks |
| **stays** | The source keeps serving it | No check. Out of scope, with a reason |
| **deleted** | It goes away and nothing replaces it | No check. Nobody wanted it |
| **superseded** | It goes away because the target already provides it | Checked against the target's mechanism, not against ported code |

Conflating `superseded` with `deleted` either loses a behaviour silently or checks code that does not
exist.

A list is answered by naming what belongs in it, or by one bullet beginning `none`
with the reason nothing does. Blank and deliberately empty are different answers,
and only one of them means somebody looked.

## Evolvability is the completion test, and it is measured

When the driver is that the system cannot adapt rather than a blocked feature, done is
three numbers: how many places change to add something, to extend something, and to
insert a step into a path.

```bash
speclift evolvability record --kind inserting --on source \
  --what "a second payment provider" --places 5 --slot SLOT-1
speclift evolvability
```

A baseline is taken once, because it can only be taken before anything moves. The gate
refuses a kind with a baseline and no target measurement, and refuses an insertion
point nobody inserted into. A port with no baseline at all is refused too. A named
person may declare under `## Evolvability baseline` in `project.md` that none was taken
([R-41](rules.md#r-41-a-port-may-declare-it-took-no-baseline)). The
declaration carries the reason and the completion test that stands instead. Validation then says nothing about the
baseline. The status, the gate's decision, the pack and `speclift evolvability` each say who
decided, why, and what stands instead. The slot keeps its refusal: it is on the
target, and no declaration settles it. A target measurement taken again after the target changed is
recorded as a new row, and the latest one for a kind or a slot is the one `speclift evolvability`
and the gate read; the earlier rows stay as the history.

A row such as **5 places changed on the source to accept a second payment provider, against 1 on the target** is the
clearest statement of why the port exists, and it cannot be written after the move.

## Validation is staged

An input is mandatory for the stage it enables and no earlier.

```bash
speclift validate --stage assess    # the mandate, a pinned source, what cannot be read
speclift validate --stage declare   # scope, rules, acceptance, breaks, the target mandate, source paths
speclift validate --stage port      # briefs, budgets, deltas, the target read for the mandate's rules
speclift validate --stage gate      # calibration, the seal, the awkward list
```

At the gate it reports two things apart: whether the port is ready to decide, and what a
decision would not rest on, such as an unmeasured rebuild, an unopened seal, blank break
results or a fence never read, with the port's confidence score among what it rests on. The pack
opens with both. `--strict` turns warnings into errors,
except a fence's, which stay warnings until the fence's review comes.

Assessment does not need a target architecture. Requiring one first produces an
architecture written to satisfy a validator, when assessment is frequently what
tells you what the architecture has to say. Declaration needs one section of it, the target
mandate, because the rules the mandate implies are calibrated with the other structural rules
before the bar is declared.

## The engineer's target mandate

The engineer's decisions about the target are a named, signed section of the target
architecture, `## The target mandate`: the architecture style and its layers, which layer may
depend on which, where the ports live, the error model and what may still throw, the type
conventions, the language, the stack, the allowed dependencies, and the state the target must
reach, such as running in staging. `speclift validate --stage declare` refuses a port whose mandate
is missing, has a field left open, names its language or its allowed dependencies unclearly, or is
signed by a delegation: an agent may propose it, only a person signs it.

Each answer becomes a rule the guard checks on the target itself, not on a builder's word:

| Rule | Checks |
|---|---|
| `TM-LAYERS` | Each layer imports only from the layers it may depend on |
| `TM-IO` | Only the adapters touch the database, network, clock, environment or console |
| `TM-PORTS` | The ports are types in the application layer |
| `TM-THROW` | No `throw` in the domain or application outside the one named helper |
| `TM-RESULT` | Every exported function there that can fail returns the result type |
| `TM-TYPES` | No `interface` declaration |
| `TM-DEPS` | No package the mandate does not allow, at a version it does not allow |

```bash
speclift mandate     # each rule, the command that checks it, and every place the target breaks it
```

The mandate leads every brief, above the architecture, as the engineer's and not negotiable. A
builder who cannot meet it stops the move as a contradiction. The checks read text, and
TypeScript is the language they are implemented for; for another language each rule is listed
with its command and validation says it did not run it. The language is the first word of the
mandate's `language` field, in any case, so `TypeScript in strict mode` is TypeScript; `declare`
refuses a field that names TypeScript anywhere but first, or opens with no name. See
[ADR-0005](decisions/ADR-0005-agnostic-to-languages-target-read-through-mandate.md), [R-36](rules.md#r-36-the-target-mandate-is-a-required-consistent-section-of-architecturemd-signed-by-a-named-person), [R-62](rules.md#r-62-mandate-rules-are-derived-briefed-calibrated-and-checked-at-port) and
[R-37](rules.md#r-37-the-mandates-language-is-read-from-its-first-word).

The allowed dependencies are the specifiers the field names, each in backticks, such as
`` `npm:left-pad-ish@1.0.0` `` or `` `db-driver` ``; the words round them are the engineer's and are not read as
packages. A specifier with no version allows any version. An import is judged as the target
itself resolves it: a bare name is read through `deno.json`'s `imports`, then `package.json`'s
dependency lists, so `left-pad-ish` mapped to `npm:left-pad-ish@1.0.0` is that package at that version, and a name
mapped to a path is a path, held to the layers. See
[R-38](rules.md#r-38-allowed-dependencies-are-specifiers), [R-63](rules.md#r-63-an-import-is-judged-as-the-target-resolves-it).

**Runs in staging is checked, not claimed.** When the mandate's target state is `staging`, the
target documents in `STAGING.md` at its root one start command, its configuration (environment
only, with a refusal at startup on anything missing or invalid), a health endpoint, structured
logs, graceful shutdown, and a smoke test that starts the real service against a real database,
sends it real requests, checks the answers and stops it. The verifier of every move runs the
smoke test and records it:

```bash
speclift staging record --command "node test/smoke.ts" --result passed --evidence smoke.log
speclift staging     # each requirement, every run, and whether the latest passed on the target as it stands
```

A run records the target's content hash, so any later change takes it back. `speclift archive`
refuses a move without a passing run on the target it leaves, and the gate refuses a final target
without one. See
[R-65](rules.md#r-65-staging-requires-the-six-st-items-in-stagingmd).

## Substituting a dependency

A declared break says a behaviour must **not** be preserved. A **mapping** says it must
be preserved, and here is the translation that preserves it. Opposite claims, so they
are different artefacts.

`speclift/mappings.md` holds one entry per construct, each with a hazard and an
assumption classified **testable** or **accepted**. A testable claim is about data and
becomes an assertion. An accepted claim is about the application, no query can
contradict it, and it needs a name against it. An unclassified assumption is a refusal.

```bash
speclift mappings
```

The dangerous class is the one where nothing fails. Oracle stores `''` as `NULL` and
PostgreSQL does not, so an empty string compares against `NULL` in one and `''` in the
other, and the answer flips silently.

## An endpoint with no contract to state

In the lending fixture, `Loan_History(MemberId)` takes a member id, and a caller may send any id. There is
no contract to write that covers every id, and it is where every caller's request arrives, so leaving it behind defeats the port.

**No source is refused.** Nineteen are named, grouped by how direct the evidence is, and
anything else goes in as `other`, which makes twenty rows in the ladder. Captured traffic, a caller you can replay, the existing
test suite, a query log, the application's own log, monitoring, a probe, a screen
recording, a support call, tickets, documentation, people, commit history, call sites,
strings in a binary, the source, the published interface, the stored data, the schema.

```bash
speclift discovery ladder    # every source, and what each one may claim
speclift discovery
```

**What a source cannot do is claim to be worth more than it is.** Each carries two
ceilings, and they are what the validator enforces:

| Ceiling | Caps |
|---|---|
| Coverage | The most it may claim about having every input shape |
| Provenance | The strongest a scenario from it may declare: `observed`, `probed` or `read` |

A scenario names its source with a `SOURCE` label, and the ceiling is enforced. `read`
needs none, because the source is the code. An observation does: traffic, a query log, a
screen recording and a support ticket are all observations and they are not worth the
same. The oracle class caps the same claim independently, and the stricter wins.

**The two come apart, and confusing them is the commonest mistake here.** Reading call
sites is the weakest evidence. It and the published interface are the only sources that reach `complete` coverage,
because client code and a published interface you hold are closed sets you can count. Captured traffic is the
strongest evidence and is still `sampled`, because callers send other things outside the
capture window. A probe is exact, reproducible and `speculative`, because you chose the
inputs. A screen recording of the feature in use is a real observation of the real system
and covers one session.

**No traffic does not stop the port.** It decides the fence.

**When nothing gives a bound, the fence is the answer.** `record-and-pass` accepts
everything and records everything, so the port becomes the instrument that finishes the
discovery. An `allow-list` needs better than speculative coverage or it refuses callers
nobody saw; `refuse` needs complete coverage or it deletes something nobody could
enumerate.

## Two more things the checker holds

**Rules are calibrated against the target's own code.** A behaviour check earns the
right to fail something by holding against the frozen source. A structural rule
earns it against the code already in the target, and a rule that code already breaks
is either wrong or a bar new code is held to and old code is not. Both are
decisions, so `speclift rules calibrate` records which.

**Contradictions between the source and the rules surface at declare time.** A rule
may declare what it `forbids`. Every match against recorded behaviour is a conflict,
and it has to resolve into a declared break naming the rule, a supersession, a scope
change, or an amendment. It is not a defect, because the source behaves as written,
and not a deviation, because nothing has been built.

```bash
speclift conflicts
```

It catches a conflict an author resolved by hand without noticing, which a later reader would
otherwise meet as a contradiction.

## The engineer decides, and the target is complete

The framework refuses on a **missing** decision and never on a present one. Where
something is declared, it carries it out.

**A ported target never holds a marked gap.** Where the source's behaviour is not
established, the builder implements the most likely behaviour: what the source observably
does, and where nothing is observed, the closest reading of the source and its platform. Each
such point is a **confidence item**, recorded with `speclift confidence add`, given a stable id in
`speclift/confidence.md`, and tagged `confidence: C-n` in the code. `speclift validate` refuses a gap
marker in the target, a tag naming no item, and an item tagged nowhere. The one stop left is a
contradiction in the record. See
[R-54](rules.md#r-54-there-is-one-stop), [R-55](rules.md#r-55-each-unsettled-point-is-a-confidence-item) and [R-56](rules.md#r-56-speclift-validate---stage-port-refuses-a-gap-marker-an-untagged-item-and-an-unknown-tag).

A contract declares who writes it: `agent`, `human`, or `agent-with-gaps`. A gap
names a region whose rule a person owns, why, and at least one source reference, because a
gap with nowhere to look sends people hunting.

```markdown
## Authorship

- written by: agent-with-gaps

### Gap: closing-days

- what: The closing-day calendar. Which days a branch is closed, and so not counted as late.
- why: It is a business rule, not a translation. An agent would produce something
  that compiles and reads as deliberate, and afterwards nobody could tell it from
  the real one.
- source: legacy/lending/Loans.vb, the `closing_days` table
```

The brief tells the builder to build it complete on the most likely behaviour, the tasks
carry a line to record it as a confidence item with `--gap`, and it is scored low until a
person confirms it with `speclift confidence confirm`. The evidence pack reports each gap with the
item that built it and whether its owner confirmed it, so a reviewer can tell a rule its owner
decided from one an agent chose.

## Confidence, computed from evidence

Every behaviour of every moving contract is scored from 0 to 100 from what the record holds
about it, never from an agent's estimate: 95 for a case seen on the live source and matched byte
for byte, then verified, down to 30 for a default with no evidence. A difference between the
verification environment and production takes 10 off, and running a mapping's testable claim
adds 10. A declared break is scored on its replacement and flagged until a person accepts it.

```bash
speclift confidence    # per operation: its score, its tiers, its weakest items and how to raise each
```

It writes `CONFIDENCE.md` at the target's root, the evidence pack carries the same section, and
the gate lists the port's score, the operations below 60 and the breaks no person has signed,
which `declare` also refuses ([R-14](rules.md#r-14-a-break-lists-every-check-it-excuses-and-a-person-signs-it)). Low
confidence is information for the engineers, not an error. The table is in
[R-81](rules.md#r-81-confidence-is-scored-by-the-evidence-weakest-link-and-blocks-nothing).

**The scores are over the source's behaviour only.** A confidence item says what it concerns:
the source, or something the target adds that the source never had, such as the path of a health
endpoint that running in staging requires. An addition says nothing about fidelity, so it is in
no score. Each is listed in its own section, with who must confirm it and whether a person has,
and counted, in `speclift confidence`, `CONFIDENCE.md`, the pack and the gate's list.

```bash
speclift confidence add ... --concerns target --confirm-by "whoever wires staging's monitoring"
speclift confidence concerns C-11 target --confirm-by "..."   # for an item already recorded
speclift confidence confirm C-11 --who NAME
```

An item that says nothing concerns the source. See
[R-55](rules.md#r-55-each-unsettled-point-is-a-confidence-item), [R-81](rules.md#r-81-confidence-is-scored-by-the-evidence-weakest-link-and-blocks-nothing).

**`CONFIDENCE.md` is the framework's file, in the framework's layout.** Every brief tells the
builder it will be at the target's root and to leave it out of the target's formatter, linter
and any other check that reads every file; the verifier runs `speclift confidence` and then the
target's own verify command, and a failure on the report fails the move. Writing it takes no
smoke run back: the target's content hash leaves it out. See
[R-66](rules.md#r-66-the-builder-makes-the-targets-own-tools-skip-confidencemd).

## Nothing is assumed, and the port can be reversed

Four things the framework does not assume. The full flow is in
[`docs/how-the-flow-works.md`](how-the-flow-works.md).

**Is this even the right code.** The published interface is reconciled against the
source surface before anything else, and the arithmetic has to close. A `contradicted`
verdict refuses at `assess`: there is no port to plan until the deployed source is
located. A port that stops here holds a declaration, an amendment log recording the version the
refusal is against, and no contracts, because none can be derived.

```bash
speclift validate --stage assess
```

**Every open question, in one place.** Refusals arriving one at a time make a port
look nearly finished for a long time.

```bash
speclift unknowns
```

**The person orders the work, and the agent does not pick.** At most three contracts,
each with the reason it is in that position. When the next one waits for a substrate that is not
ported, `speclift next` proposes the substrate in its place, and says what it needs: a move, the end
of an open move, a person's decision on an escalated one, or a declaration that ports it.

```bash
speclift next
```

**The declaration can be changed, and the change is visible.** The declaration has a
version: the content hash of everything a move is built against, which is `project.md`
without its priority list, `architecture.md`, `mappings.md` and `discovery.md`. Changing the order of the
priority list changes nothing a move is built against, so it needs no amendment. Every change
is an append-only record. A silent
edit is reported and refused at the gate. Nothing is invalidated automatically, because
a check calibrated against an older declaration may still hold and only a person can
say. The person says it once per change, with `--invalidates`: the checks, contracts or
moves the change takes back, or `nothing`. Only what is named is asked about again.

```bash
speclift amend change --who NAME --what "..." --why "..." --invalidates nothing
speclift amend withdrawal --who NAME --what "..." --why "..." --invalidates "SC-x-0001"
speclift amendments
```

**A signature says whether a person decided.** Wherever the record takes one (an accepted
mapping, an amendment, a question left unanswered, an evolvability target) it is a person's
name or `delegated: <policy>`, for a decision an agent took under a policy a person set.
`speclift status` and the pack count delegated decisions apart and never report one as a
person's. `speclift amend` and `speclift questions accept` take `--delegated POLICY`. A few decisions
take a person's name only, never a delegation: the target mandate, going without the held-back
partition, the probe allowance, what stays or is deleted, a declared break, and a path left
without a case.

This exists for one failure specifically. An agent working against a declaration that
disagrees with the intent it is judged by does not get stuck, it **circles**, and each
lap looks like progress because the approach is new every time.

## One agent, the whole job

```bash
/speclift:run <capability-or-contract-id>
```

Takes an assignment and drives the loop, stopping at every decision that is not the
agent's. The rule that makes it safe is one line: **stop, do not guess.** It is about the
record's decisions: a builder facing an unsettled behaviour builds the most likely one and
records it as a confidence item instead.

### docs

| File | What it is | Length |
|---|---|---|
| [`how-the-flow-works.md`](how-the-flow-works.md) | The whole flow, with diagrams. Read this first | Medium |
| [`how-it-works.md`](how-it-works.md) | Plain language, seven pictures | Short |
| [`conventions.md`](conventions.md) | How this codebase is written, and the reason behind each rule | Medium |
| [`rules.md`](rules.md) | The 98 method rules, R-01 to R-98, each with its reason | Long |
| [`decisions/`](decisions/README.md) | Eight architecture records. A new record supersedes an old one | Short each |

### tools

Both exit non-zero on a finding, so either one can gate a commit.

```bash
python3 tools/prose-audit.py     # writing quality, across md, svg, puml, py, sh
python3 tools/svg-audit.py       # diagram geometry, across every svg
./diagrams/render-all.sh         # regenerate every diagram from source
```

`svg-audit.py` checks six things the eye catches but a coordinate review does
not: connector endpoints that float, diagonal segments, labels sitting on a
connector, labels crossing a card edge, text over text, and text past the
canvas edge.

---

## What this framework needs from you

It has one hard input it does not contain: **the target architecture**. The
templates an agent builds against are generated from it, so without one there
is nothing to generate and nothing to check conformance against.

That document lives with the product you are porting to, not here. It has to
state at minimum:

- the target mandate, signed by a person: the style and its layers, the error model, the type
  conventions, the stack and allowed dependencies, and the state the target must reach
- the layers or tiers, and which may call which
- the structural invariants a guard can check as true or false
- how the three kinds of evolution are supported: adding, extending, and
  inserting into an existing path

The fourth kind, `rebuilding`, is not an architecture property. It asks whether the
record we made is enough to regrow a contract, and it is measured on the target after
one has closed.

---

## Where a person is needed

Four places by design:

1. Which contract is next, once the last one closed
2. Whether to accept a proposed new check, because a check is a change to the
   specification
3. An escalation, after three attempts are spent or a contract turns out not to
   be cuttable
4. The gate

Four is the target, not a claim. Every intervention is recorded as a touch, and
`speclift status` reports **human touches per closed contract**, counted over every move a
contract had, escalated ones included, with its moves, attempts and escalations. If that number does
not fall as the port goes on, the framework is not working, whatever the
agreement number says. Ports are abandoned for organisational reasons far more
often than technical ones, and this is the number that sees it coming.

---

## Status

The method is written and argued. The CLI, the eleven commands and the templates
are built, in four layers with 917 tests. The tests run against `test/fixtures/lending/`,
an invented service built with the framework's own commands: 4 contracts moving, 30 live
checks, 8 held back and sealed, 23 source paths listed, 22 against its invented source file and one the
platform answers, 20 of them with a case and 3 left uncovered with a reason, two open endpoints behind fences, a probe allowance
for its two probed cases, approved by the engineer, a target mandate signed by the engineer, and a small target that meets it, holding two confidence items,
one of them the declared gap. It is clean at `assess` and
`declare` and blocked at the gate, so the rules have something to refuse.

The method was developed on two ports that are not public.
