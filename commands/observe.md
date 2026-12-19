---
description: Record what the source does as requirements and scenarios. Every scenario becomes a check.
argument-hint: <contract-id>
---

# Observe

Fill in `## Recorded behaviour` and `## Unnamed behaviour` in
`speclift/contracts/<id>.md`.

This is the half of the specification that is mined rather than written. It says
what the source **does**. It never says what the target should look like.

## The grain

Every case is a requirement with at least one scenario, and **every scenario is
a check**. `speclift checks sync` gives each one a row in the ledger with a
calibration state and a partition.

```
### Requirement: Fine_Amount refuses a loan whose fine is already paid

The system SHALL return the exact string "Loan already paid." and nothing else.

#### Scenario: loan already paid

- **PROVENANCE** read
- **PATHS** P-5
- **WHEN** Fine_Amount is called for an overdue loan whose paid flag is set
- **THEN** the response body is exactly `Loan already paid.` with no trailing newline
- **WHO** any caller. The answer does not depend on the identity of the caller
- **WHERE** any instance. The row is read from the one schema the service connects to
- **WHY** unknown. The flag exists and no comment or ticket says what it was for
```

A requirement with no scenario is a sentence, and a sentence cannot be checked
against anything. A scenario with no WHEN and THEN is a sentence with a heading.
`speclift validate` refuses both.

Scenario names must be unique inside a contract, because the check id is
`<contract>:<scenario-slug>` and a check id has to be stable.

## Every case names its paths

`/speclift:characterize` listed the paths through the source for this contract. Print them:

```
speclift contract paths <id>
```

**Every case names the paths it covers**, by id, with a `PATHS` label: `- **PATHS** P-2, P-5`.
Work down the list and record a case for each path: the branch taken and the branch not
taken are two paths and need a case each, and so are the loop that runs no times and the
one that runs many. One case may cover several paths, and a path may have several cases.

`speclift validate --stage declare` refuses a listed path that no live case names. A case that
was rejected as a broken detector covers nothing, and neither does one that was superseded.
A case that names a path the list does not hold is refused too: a case that fits no listed
path has found one the list missed, so list it first with
`speclift contract path <id> --where <file>:<lines> --what "..."`.

Where nothing was captured for a path in the source, record a case read from its lines,
with `--provenance read`: the file and lines exist, so one can always be read. A capture set is a sample. That an input is not in it is no reason to leave a path without a
case, and no reason for a break: what a sample lacks still happens.

Where no case can be recorded at all, because nothing can reach the path or see what it
does, a person decides that it goes without one. Ask the engineer, and record it with their
name: a path with no case is left out of what is built, since the brief carries cases and
never paths.

```
speclift contract path <id> <P-n> --not-covered "<what stops a case being recorded>" --who <name>
```

A path whose place is `platform: ...` is something the hosting platform answers, such as a
generated page. Record its case from the capture the path cites, as `observed` or `probed`
with the capture as `EVIDENCE`. Where nobody captured it, record it as `read`, from the
platform's documentation kept as a file in the port, with its lines as `EVIDENCE`. Where only a
person states it (`stated by`), there is nothing to record a case from, and `speclift` refuses a
case that names it: mark it not covered, with the person who decided that. Once it is captured,
withdraw it, list it again with `--evidence "capture <file>"`, and record its case from the
capture.

The reason is shown to whoever decides the gate, beside the path, in `speclift status` and in
the evidence pack. Do not mark a path not covered because a case for it would be weak: a
case read from the code, with its lines as `EVIDENCE`, is a case.

## Eight labels

WHEN and THEN are the case. WHO, WHERE and WHY are the ones an observation loses
most often, and losing them is what makes a recorded case impossible to reproduce
a year later.

| Label | Write | Leave out when |
|---|---|---|
| **WHEN** | The input and the state it arrives in | Never. `speclift validate` refuses a scenario with no WHEN |
| **THEN** | The observed answer, exactly | Never. Same refusal |
| **WHO** | Which caller, identity or role the answer depends on | The answer does not depend on one |
| **WHERE** | Which host, database, schema or environment it depends on | The answer is the same everywhere |
| **WHY** | The reason the behaviour exists | Never leave it out. Write `unknown` |
| **SOURCE** | Which discovery source this came from | The provenance is `read`. The source is then the code, which `read` already says |
| **EVIDENCE** | Where the case was seen: a capture file, `<file>:<lines>` in the source, a log entry | Never, for a case recorded with `speclift contract case` |
| **PATHS** | The source paths the case covers, by id, such as `P-2, P-5` | Never. A case covers at least the path it was written for |

WHO and WHERE are optional on purpose. A case that says `WHO any caller` when it
means it is useful. A case that repeats the same WHO on forty scenarios because
the field was required is noise, and noise in the behaviour record is what makes
the record stop being read.

### SOURCE, and why an observation has to name one

`PROVENANCE` says what kind of evidence this is. `SOURCE` says which evidence it
was, and the two are not the same question.

`read` needs no source: the source is the code, and saying `read` says so. But
`observed` does not identify itself. Captured traffic, a query log, a screen
recording of somebody using the feature, and a closed support ticket are all
observations of the real system, and they are not worth the same. A scenario that
claims `observed` without naming which one cannot be placed, so `speclift validate`
refuses it at `declare`.

```
- **PROVENANCE** observed
- **SOURCE** support-history
```

Run `speclift discovery ladder` for the twenty rows (nineteen named sources plus `other`) and what each may claim. Use
`other` and say what it was if none fits, rather than picking a near miss.

**Two ceilings apply and the stricter one wins.** The source sets one: a
specification may not produce an `observed`, whatever it says, because nobody
watched anything. The oracle class sets the other: on a class 3 source nothing is
`observed` at all, because the source was only ever read. If you hold a recording
of the system running, that contract is class 2, and the declaration should say so.

### WHY is the dangerous one

Asking why of an accident produces a fluent, confident reason. The reason then
gets preserved as if it were a requirement, and the port faithfully reproduces
somebody's guess. This is the single largest risk in the method.

So `unknown` is a real answer and a better one than a guess. Write it whenever
nobody actually knows. What is refused is a placeholder: `n/a`, `none`, `tbd` and
`?` all read as answered and are not.

Write the reason only when you have the evidence for it, and say where the
evidence is:

```
- **WHY** callers depend on the trailing full stop. Two of the three callers compare
  the answer with a literal that has it (desk-screen:41, web-page:88)
```

## Provenance is never inferred

- `observed` the source was run, and this is what it did
- `probed` the source was run with something it did not expect
- `read` this was read out of the code

A `read` scenario is a claim about the code. It is not an observation of the
system and it must never pass as one. `speclift validate` refuses `observed` on a
contract whose oracle class says nothing was run.

If the oracle class is 3, every scenario you write is `read`. Write them anyway.
Weak evidence declared as weak is useful. Weak evidence presented as strong is
the one thing this framework will not carry.

## What may be sent, and that it is sent

Run `speclift status` before sending anything. It prints the probe allowance: the address, what
may be sent, what never may, the contracts it names and who approved it.

- **No allowance, or one that does not stand: send nothing.** Record what you can by
  reading, marked `read`. `speclift validate` accepts no case recorded from a probe without one,
  and `speclift contract case --provenance probed` refuses.
- **With an allowance, nothing outside it is ever sent.** Not a different address, not an
  operation or an argument it does not allow, not a request it says is never sent, however
  useful the answer would be. If the question needs more than the allowance gives, say so:
  widening it is the engineer's decision, and an amendment.
- **Inside it, ask.** The allowance is a bound on what may be sent, not a list of requests
  somebody already made. A question about the source that it can answer is answered by
  sending the probe, not by reading the code and guessing, and not by leaving the question
  open. A port treated what it was allowed as a closed list and sent far fewer requests than
  an earlier run of the same source, and lost its best evidence.

Save each answer whole, status line, headers and body, as a file under `speclift/captures/`,
and name that file as the case's `EVIDENCE`. A case recorded from a probe is `probed`, with
`SOURCE probe`, on a contract the allowance names.

## A probe is only as good as the answer before it

Send probes one at a time, and save each answer whole, headers included. When a probe gets no
answer, or an answer nobody predicted, check the service with a request whose answer you
already know before trusting the next one. An answer given while a service recovers is not
its behaviour. A request that hangs can be followed by an empty body. Recorded as a case, it
is wrong, and the case has to be superseded when the ordinary answer returns.

Before recording something surprising, ask it again. One surprising answer is a lead, and two
alike are a case.

## AFFECTS, and why it matters more than it looks

When a case constrains contracts other than the one you are writing in, say so:

```
- **AFFECTS** due_date, fine_amount
```

`speclift checks sync` fans that out into one check per affected contract, and
`speclift register` prints them. That is the unnamed-behaviour register, computed
rather than maintained.

Use it for anything that is not really about one operation: a lock that writes, a
timeout, an ordering guarantee, a shared rounding rule, a fixed retry count. On
a legacy service these are the behaviours that get lost, and they get lost
precisely because they were written down in one place as though they belonged
there.

A case whose fix changes code several operations share is one of these. Say the request
reader becomes stricter for every operation that reads a number: either the case names every
contract whose operations reach that code, with `AFFECTS`, so each closed one is moved again
and checked against it, or, when the behaviour is the platform's own reading of a request,
before any operation runs, it is a `platform:` path of the contract that owns that surface. A
case that names neither changes closed contracts on the wire, and nothing in the record says
so: a closed contract is checked against its own bar, not against code another move changed.

## DEFERRED TO, when a case needs another contract built

Substrate moves first, and some of what it does can only be seen through an
operation that moves later: a key it computes is only found again by the lookup
that uses it. A case like that cannot be met by the substrate's move, and a
verifier asked to judge it has only stand-ins for the operation that is not built.

Name the contract whose move builds what the case needs:

```
- **DEFERRED TO** card_check
```

`speclift checks sync` puts the case on that contract's bar and takes it off this
one's. The brief for this contract says how many cases wait and for which
contract; the brief for the other shows them among the cases recorded elsewhere.
`speclift contract case --deferred-to` records one between moves. The contract named
must move and have a document of its own, or `speclift validate` refuses at `declare`.

## Capture what the answer depended on

A source that reads the calendar gives a different answer tomorrow. A recorded
answer with no record of its clock cannot be compared against anything.

Put it in the WHEN: the clock, the caller address, the state version, the
identity, any lock or sequence the call consumed. If an answer depends on the day
of the month, the month, the time of day or the machine it ran on, **say so in a
scenario of its own and mark it AFFECTS**. That is not a detail. It means replay
does not reproduce, and it changes what any comparison can ever prove.

## Look hardest at what goes wrong

Cases made of successful requests teach the port nothing about what the source
does when things fail, and that is precisely where the behaviours people quietly
depend on live.

## Unnamed behaviour, found on purpose

The highest-value section here and the one with no automatic source. You do not
find these by reading. You find them by sending the source something it did not
expect.

**Write each one as a requirement with a scenario**, under `## Unnamed behaviour`, exactly as
a recorded case is written:

```
### Requirement: An unknown item type is answered with a date

The system SHALL answer an item type with no lending period with a success.

#### Scenario: an unknown item type answers with a success

- **PROVENANCE** probed
- **SOURCE** probe
- **EVIDENCE** captures/probe/unknown-item-type.http
- **WHEN** Due_Date is called on the staging copy with an item type that does not exist
- **THEN** the call succeeds and the answer is exactly `1900-01-01`
- **WHY** unknown
```

Only that form is read. It becomes a check, it is counted, and it reaches a brief. **A bullet
or a paragraph of prose under that heading is read as nothing**: it is not a case, nothing
checks it, no builder sees it, and `speclift validate` warns that the section has text it does not
read. What you could not probe is recorded the same way, from the code, with `PROVENANCE read`
and the lines as `EVIDENCE`. What is only context, and no behaviour of the source, belongs in
your reply and not in the contract.

**Probing needs a declared probe allowance.** `speclift status` shows it. Without one,
say so and fill in what you can by reading, marked `read`. With one, each probe below
is sent only when the allowance covers it.

**A probe that may write is refused** unless the allowance says that kind of request
may be sent. Do not run anything in the second group on your own reading of it: ask.

Read-only probes:

| Probe | What it is looking for |
|---|---|
| missing field | What happens when a caller omits an argument |
| empty string | Empty and absent are usually different, and rarely written down |
| whitespace | A trailing space in an argument, and in the answer |
| type confusion | A word where a number is expected |
| zero | The boundary nobody tests |
| negative | A negative where a count is expected |
| huge number | A value past the column width |
| oversized | An argument longer than any column |
| non-ascii | Character length semantics differ between engines |
| null byte | Truncates in some layers and not others |

Probes that may write, and need permission:

| Probe | What it is looking for |
|---|---|
| quote | A quote in an argument. Finds injection, and finds the fault wording |
| duplicate | The same call twice. Is the second the same as the first |
| concurrent | Two identical calls at once. Idempotency under a race |

Record the exact answer in the THEN. Exact means the wording, the punctuation,
the trailing space, the status code, the header, whether the body was written
directly, whether the connection was aborted.

A probe that produced the same answer everywhere found nothing. A probe that
produced several different answers found a behaviour nobody wrote down, and that
is the scenario worth having.

## A case found after the contract is written

Between moves, record it with the command rather than by editing the contract:

```
speclift contract case <contract> --requirement "<an existing requirement, or a new one>" \
  [--statement "The system SHALL ..."] [--unnamed] \
  --title "<a short name>" --provenance read --evidence "<file>:<lines>" --paths P-2,P-5 \
  --when "..." --then "..." [--who ...] [--where ...] [--why ...] [--affects a,b]
```

It refuses a title the contract already holds, a case with no evidence, a `read` case whose
evidence is not `<file>:<lines>`, an observation with no `--source`, and a `--paths` id the
contract does not list. To name a path on a case the contract already holds, without
recording a new one: `speclift contract path <contract> <P-n> --case <case>`. A new requirement
needs `--statement`. While a move is open on the contract it refuses: a case found during a
move goes in that move's `behaviour-delta.md` under ADDED Requirements.

## Finish

```
speclift checks sync
speclift contract paths <id>
speclift validate
```

Then say, in your reply:

1. How many scenarios you added, and how many of each provenance, and how many of the
   contract's listed paths now have a case. Name each path left uncovered, with its reason.
2. Which ones you marked AFFECTS, and what they constrain.
3. Which behaviours appear in no comment, no test and no document. Name them.
   These are the ones the port would otherwise lose.
4. Anything you could not determine, and what it would take to determine it.

## Do not

- Do not mark something observed that you read.
- Do not run a write probe without asking.
- Do not edit a scenario that is already in the ledger. A correction is a
  behaviour delta on a move, so it can be reviewed.
- Do not tidy the source while looking at it.
- Do not summarise an error message. Quote it.
