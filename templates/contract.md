# Contract: {{name}}

> The recorded half of the specification. The framework and its agents write
> this. It only grows: nothing is edited away and nothing is deleted. A reading
> that turns out to be wrong is **superseded**, keeping its place and gaining a
> marker, because what somebody believed the source did and when they stopped
> believing it is evidence about the port rather than clutter.
>
> This document says what the source **does**. It never says what the target
> should look like. The architecture supplies the shape.

## Boundary

- operation: {{operation}}
- seam: [NEEDS DECISION: clean, introducible, or none]
- oracle class: [NEEDS DECISION: 1, 2 or 3, and never stronger than the source's]
- depends on substrate: none
- discovered from: read
- depends on: none
- inputs: [NEEDS DECISION]
- outputs: [NEEDS DECISION: what is observed. The wire, not the return value: a status code, a header, a body written directly, an abort. A checker built on return values sees a string and misses the contract.]

_`depends on` and `depends on substrate` take ids only, comma separated, as `project.md`
declares them: `DEP-1, DEP-2`, or `none`. Anything more about a dependency goes in a paragraph
here, below the list, where nothing reads it as an id._

**On the seam.** Clean means a boundary already exists in the code. Introducible
means the behaviour is spread across shared code but an abstraction can be added
that moves no behaviour. None means two things share state and can never be
separated, which is an escalation rather than a smaller problem.

Frozen means no **behaviour** change, not no code change.

## Authorship

- written by: agent

_`agent` means an agent builds all of it from the brief, with no region whose rule a
person owns. `agent-with-gaps` and `human` declare regions whose rule a person owns. The
target is still complete code: the builder implements the most likely behaviour in each
region and records it as a confidence item, scored low until that person confirms it or
replaces it._

_Whatever is declared here is what happens. A declared gap is never left as a placeholder
that fails, and it is never passed off as behaviour the record established._

_Delete the block below when an agent writes all of it._

### Gap: [NEEDS DECISION: a short id, unique in this contract]

- what: [NEEDS DECISION: what belongs here]
- why: [NEEDS DECISION: why a person owns this rule rather than an agent]
- source: [NEEDS DECISION: where in the source to work from, comma separated. At least one]
- mappings: none

_The source reference is required. A gap with nowhere to look sends the builder and the
person who confirms it hunting, which is the work the gap existed to save._

## Bindings

_The wire surfaces this one boundary is reachable on._

_A contract is one boundary, and a boundary can be published several ways at once. A
surface nobody declared is a surface nobody checks, and the undocumented ones are
exactly the ones that get lost._

_Delete this section when there is only one surface and it is the obvious one._

_Each surface of a contract that moves or is superseded needs a scenario that covers it. A
contract that stays or is deleted is checked against nothing, so its surfaces are listed and
not asked for one._

### Binding: [NEEDS DECISION: a short id]

- protocol: [NEEDS DECISION: how a caller reaches it]
- published: [NEEDS DECISION: yes or no. Does the published interface document it]
- compare: [NEEDS DECISION: which observed fields decide agreement on this surface]
- note: [required when published is no. Whether it has callers at all is the first thing a reader will ask]

## Source paths

> Written by `speclift contract path`, never by hand. One row per path through the source for this
> contract: a branch taken or not taken, a loop with none or many, an exit, an error or catch
> path, a call into a dependency. `where` is `<file>:<lines>` in the source, the file's own name
> when the source is one file. What the hosting platform answers and no source file holds is a
> path too: `where` is `platform: <what provides it>`, and `evidence` is `capture <file>`,
> `documented <where the platform says so>` or `stated by <person>: <how they know>`. A scenario
> names the paths it covers with `PATHS`, never a stated one. `speclift validate` refuses a path no
> live case names, unless `not covered` says why none does and `decided by` names the person who
> decided it.

| id | where | what | evidence | not covered |
|---|---|---|---|---|

## Recorded behaviour

Every case is a requirement with at least one scenario, and **every scenario is
a check**. The ledger in `speclift/checks.md` carries one row each, with its
calibration and its partition.

A requirement with no scenario is a sentence, and a sentence cannot be checked
against anything. A scenario with no WHEN and THEN is a sentence with a heading.

Provenance is never inferred:

- `observed` the source was run, and this is what it did
- `probed` the source was run with something it did not expect
- `read` this was read out of the code. A claim about the code, not an
  observation of the system, and it must never pass as one
- `counterexample` a failed attempt found it

Use `PATHS` to name the source paths a case covers, by their ids in the section above,
such as `P-1, P-4`. It is how the cases are checked against the code: a listed path no live
case names is refused, unless the list says why none does.

Use `BINDINGS` to restrict a case to some surfaces. A case naming none covers all of
them.

Use `MAPPINGS` when a case depends on how a dependency construct was translated.

Use `BLOCKED BY` when a case cannot be met until a mapping is decided: its THEN
needs the side nobody has chosen. It stays off the bar until the mapping is
decided, and the gate refuses while it waits.

Use `AFFECTS` when a case constrains other contracts too. That is how a
behaviour nobody named stops being one contract's private note, and it is what
`speclift register` reads.

Use `DEFERRED TO` when a case cannot be met until another contract is moved: it
needs an operation that contract builds. The case is then a check on that
contract's bar and not on this one's, so a contract moved first, such as
substrate, is not judged against stand-ins for what is not built yet.

### Requirement: [NEEDS DECISION: what the source does, as one SHALL statement]

The system SHALL [NEEDS DECISION].

#### Scenario: [NEEDS DECISION: a short name, unique in this contract]

- **PROVENANCE** read
- **SOURCE** [only for `observed` or `probed`. Which of the twenty discovery sources this came from. Delete the line when the provenance is `read`, because the source is the code]
- **EVIDENCE** [where the case was seen, so it can be found again: a capture file, `<file>:<lines>` in the source, a log entry]
- **PATHS** [the ids of the source paths this case covers, such as `P-1, P-4`]
- **WHEN** [NEEDS DECISION: the trigger, precisely enough to run]
- **THEN** [NEEDS DECISION: the observed answer, exactly. Wording, punctuation, trailing spaces, status code, headers]
- **WHO** [optional. Which caller, identity or role the answer depends on. Delete the line when it depends on none]
- **WHERE** [optional. Which host, database, schema or environment it depends on. Delete the line when the answer is the same everywhere]
- **WHY** [the reason the behaviour exists, or `unknown`. A guess written here gets preserved as if it were a requirement, so `unknown` is the better answer whenever nobody knows]

## Unnamed behaviour

_Timeouts, retry semantics, ordering guarantees, idempotency, partial-failure
shapes, and the exact wording of an error something downstream parses._

_None of this appears in a specification and all of it is depended on. It is the
highest-value section here and the one with no automatic source, so it is found
by sending the source something it did not expect and writing down what came
back._

_An empty section is an answer only if somebody looked. A missing one is not._

_Write each one the way a recorded case is written, as a requirement with a scenario, in the
form below. Only that form is read: it becomes a check, it is counted, and it reaches a brief.
A bullet or a paragraph of prose here is read as nothing, and `speclift validate` warns that it was
not read._

```text
### Requirement: <what the source does, as one statement>

The system SHALL <the behaviour>.

#### Scenario: <a short name, unique in this contract>

- **PROVENANCE** read
- **EVIDENCE** <file>:<lines>
- **WHEN** <the trigger, precisely enough to run>
- **THEN** <the observed answer, exactly>
- **WHY** unknown
```

## Counterexamples

_Append only, and written by `speclift counterexample`. Each was found by a failed
attempt and is part of the specification permanently. They are not hints: every
future attempt and every later contract is checked against them._

_Always in the tuned partition. A case the port has already been corrected
against cannot measure whether the port generalises._

## Decisions

### Deviations

_Somewhere the target does something different on purpose. Recorded at the
moment it is made, or in six months it is indistinguishable from a defect and
somebody will fix it back._

-

### Preserved under protest

_A behaviour reproduced deliberately that somebody believes is a defect._

_Calibrating a check against the source proves the check agrees with the source,
including where the source is wrong. Without this list every check becomes a
silent vote to keep current behaviour._

-
