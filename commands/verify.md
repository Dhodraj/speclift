---
description: Check one contract against the calibrated, tuned checks. On failure, grow the specification and revert.
argument-hint: <contract-id or move directory>
---

# Verify

Three checks. A contract closes when **all three** pass, never when one does.

| Check | Question | Answer |
|---|---|---|
| Guard | Did it break a structural rule, including a rule the target mandate implies? | Yes or no |
| Conformance | Did it follow the shape the architecture requires? | Yes or no |
| Behaviour | Does it still do what the source did? | Case by case |

You did not build this. If you did, stop and say so: nothing marks its own work
as passing, and that includes a peer's work. Two models reviewing each other
share their blind spots, so a reviewer finds plausible exactly what the builder
got wrong.

## The cases you are allowed to see

```
speclift checks list --contract <id> --partition tuned --calibration calibrated
```

That is the set. Three things follow and all three matter.

**Uncalibrated checks are not in it.** A check that has never been tried against
the source cannot tell a defect in the port from a defect in itself. If any
remain, run `/speclift:calibrate` first. `speclift validate` will refuse to let the
contract close either way.

**Rejected checks are not in it.** Those were broken detectors.

**Held-back checks are not in it, and asking for them throws.** They are opened
once, at the gate, and the opening is recorded. A port corrected until its whole
set passes has been fitted to the set, and the closest technical precedent here
is automated program repair, where most patches that pass the tests are wrong.
The held-back partition is the only defence against that, and peeking destroys
it. While it is sealed its rows are kept in `speclift/checks.sealed.md` and its calibration
lines in `speclift/calibration-log.sealed.md`: never open either file. To count or filter
checks, ask `speclift checks list` or `speclift status`, not the files. While the seal is shut
`speclift checks list` never shows a held-back row, whatever you filter on, and
`speclift checks calibrate` refuses one. On a port whose `project.md` says the held-back partition
is not used, nothing is held back and every check is in the tuned set: `speclift status` says which.

## The source paths

The contract lists the paths through the source for it, and an agent wrote that list, so
it can miss one. On every move, read the source for this contract yourself, from its entry
point to every way out, against the list:

```
speclift contract paths <id>
```

It prints each path, where it is and whether a case covers it. It names no case, so it
shows nothing that is held back. For every branch, loop, exit, error path or call into a
dependency you find in the code that the list does not hold, record it:

```
speclift contract path <id> --where <file>:<lines> --what "<what the path is, in one line>"
```

A path recorded this way blocks the next `speclift validate --stage declare`, and the close of
this move, until it has a case or a reason. Give it one of three:

- a case. Write what the source does on that path in the move's `behaviour-delta.md`, under
  `ADDED Requirements`, with `- **PATHS** <P-n>` on the scenario, and compare the target
  against it like any other case. If the target disagrees, that is a counterexample;
- an existing case, when one already covers the path and did not name it:
  `speclift contract path <id> <P-n> --case <case>`;
- a reason and the name of the person who decided it, when nothing can reach the path or see
  what it does, not even a reading of its lines:
  `speclift contract path <id> <P-n> --not-covered "<what stops a case being recorded>" --who <name>`.
  That nothing was captured is not such a reason: a capture set is a sample.

Say in the outcome how many paths the list missed, and name each. None is an answer only
if you read the source.

## Comparing

Work from each check's WHEN and THEN, exactly as written. Compare on the fields
the **Acceptance** section of `project.md` declared, and only those. Do not widen
the comparison because something else looks off, and do not narrow it because
something keeps failing. Both are the bar moving after the results arrived.

The wire, not the return value. Status, headers, the exact body, the exact error
text, ordering, and whether anything was written or aborted.

Do not compare on a raw duration. Use a band, or two correct runs disagree
forever.

## Against the real thing

A check run against a test double shows the code agrees with the double. A real move once
passed verification that way and wrote every date wrongly, because the double handed back text
the real driver never produces.

So where the source was captured (`speclift/captures/`), also run the target the way the
architecture's section 6 says to run it for a check, with its real dependencies, send it each
captured request, and compare what it answers with what the source answered. Record each
difference as one of three: the target is wrong (a counterexample), the environment differs
(say how, and record it with `speclift confidence differs --what <case or contract> --how "..."`,
which lowers what those behaviours are worth), or the target answers at a confidence item the
builder recorded (name the item). If
you cannot run the target for real, say so in the outcome; a pass against a double is a weaker
claim and has to read as one.

## Asking the source

Run `speclift status`. If it prints a probe allowance that names this contract, a question you
have about what the source does, which the allowance can answer, is answered by a probe:
where a case and the target disagree and the case was only read from the code, where a
builder's question is still open, where a confidence item names a probe as what would raise
it.

- Send exactly what the allowance allows, to the address it names. **Nothing outside the
  allowance is ever sent**, whatever it would settle.
- Save each answer whole, status line, headers and body, as a file under `speclift/captures/`.
- Ask a surprising answer again before you rely on it. One surprising answer is a lead, and
  two alike are a case.
- Record what the source answered: a correction or a new case in the move's
  `behaviour-delta.md`, as `PROVENANCE probed`, `SOURCE probe`, with the saved file as
  `EVIDENCE`. A confidence item it settles is resolved with `speclift confidence resolve` once the
  case is in the contract.

With no allowance, or one that does not name this contract, send nothing to the source.

## The target mandate

Run `speclift mandate`. It lists each rule the engineer's target mandate implies (`TM-LAYERS`,
`TM-IO`, `TM-PORTS`, `TM-THROW`, `TM-RESULT`, `TM-TYPES`, `TM-DEPS`, as the mandate calls for
them), the command that checks each, and every place the target breaks one. A move whose target
breaks one **fails the guard**, whatever the builder reported. `speclift validate --stage port`
refuses the same places. Where it says a rule was not run, because the framework does not
implement checks for the target's language, run the rule's command yourself and record what it
found.

## Running in staging

When the target mandate's target state is `staging`, **run the smoke test on every move**, as the
last check, whatever the cases showed. Starting the real service for it, and stopping it
afterwards, is allowed and expected: it is the one check nothing else stands in for.

1. Run `speclift staging`. It lists what running in staging requires (`ST-START`, `ST-CONFIG`,
   `ST-HEALTH`, `ST-LOGS`, `ST-SHUTDOWN`, `ST-SMOKE`), each from `STAGING.md` at the target's
   root, and says which are missing. A missing one fails the move.
2. Run the command `STAGING.md` names under `- smoke:`, from the target, as documented. It
   starts the real service as a process against a real database, sends it real requests, checks
   the answers, and stops it; it also starts it once with a required variable missing and checks
   that it refuses, naming the variable. Keep everything it prints in a file, such as
   `speclift/moves/<NNN>-<contract>/smoke.log`.
3. Make sure the service is stopped, and that nothing you started is still running.
4. Record the run, passed or failed:

```
speclift staging record --command "<the smoke command>" --result passed|failed \
  --evidence speclift/moves/<NNN>-<contract>/smoke.log
```

A failed smoke run fails the move. `speclift archive` refuses to close a move without a passing run
recorded against the target as it stands, so a change to the target after the run means running
it again. If the database the smoke test used is not the real one, say so in the evidence and
record it with `speclift confidence differs`.

## A complete target

The target is complete code. Run `speclift validate --stage port` before anything else: it refuses
a gap marker anywhere in the target (a `TODO(GAP ...)` or an `UNDECIDED:` placeholder), a
`confidence: C-n` tag that names no recorded item, and a recorded item tagged nowhere. **A move
whose target holds a gap marker fails**, whatever its cases show: record the outcome as
`failed`, and the next attempt builds the most likely behaviour there and records it as a
confidence item. `speclift archive` refuses it too.

## The target's own checks, with the report there

Run `speclift confidence`, then the target's own verify command, the one the architecture's section
6 names. `speclift confidence` writes `CONFIDENCE.md` at the target's root, in the framework's
layout. That is the framework's file and writing it is not a change to the target: the target's
content hash leaves it out, so it takes no smoke run back. A verify command that fails on that
file fails the move: the builder is told to leave it out of the target's formatter, its linter
and any other check of its own that reads every file, and the next attempt does that. Do not
reformat the file to make the check pass.

## Declared breaks

A case selected by a declared break must **differ**. If it matches, that is a
failure: the break was declared before any result was seen and it was not
honoured.

## What you attest

The move's `tasks.md` has a heading **The verifier attests**, with statements in the
framework's words. Tick each one when you can say it is true, and not before. Leave the
builder's and the operator's lines alone.

Do not reword a line, and do not tick boxes by script. `speclift archive` looks for each
attestation as the tasks template has it, under its own heading, and refuses a move in which
one is missing, reworded or unticked, naming the line. A line you cannot tick is a finding:
leave it open and say why in the outcome.

Nothing else in that file is yours to tick. What is listed under **Worked out at archive**
is computed by `speclift archive` from the record and the target, whatever anybody ticked: the
checks in the ledger and calibrated, every case on the bar in the move's brief, no gap marker,
every confidence tag matched, every declared gap recorded, the target mandate's rules, every
substrate the contract depends on ported, and a passing smoke run on the target as it stands.

Calibrate a contract's checks before `speclift move new`, so its brief shows the whole bar. A check
you calibrate while the move is open joins the bar after the brief was written, and the move was
not built to it: run `speclift move brief <id> --write`, verify against the brief it writes, and only
then archive. Calibrated after the archive, it leaves the closed move short of its bar, and the
contract has to move again.

## Record the outcome

Append to `evidence.md` under the current attempt: outcome, guard, conformance,
behaviour, and calibration. The outcome line starts with one word, `passed`, `failed` or
`escalated`, and any explanation follows it: the framework reads the first word, so
`failed. Verified by…` is a failure.

## If it failed

Three things, in this order. The order matters, because a crash partway should
leave the record holding more knowledge than before, never less.

**One: every disagreement becomes a counterexample.**

```
speclift counterexample <contract> \
  --title "return day" \
  --when "Fine_Amount is called for an unpaid loan returned the day after its due date" \
  --then "the source returns '40'; the target returned '20'" \
  --attempt 2
speclift checks sync
```

It joins the specification permanently, always in the tuned partition, and
nothing removes it. This is the only mechanism here that turns a surprise into
knowledge the port cannot lose.

**Two: if the source turned out to do something other than what was recorded,
that is a behaviour delta, not a counterexample.** Put it in the move's
`behaviour-delta.md` under `MODIFIED Requirements`, with `SUPERSEDES` naming the
check that was wrong. Do not edit the contract document: a correction that nobody
reviewed is how a record quietly becomes fiction.

Tell the two apart by asking who was wrong. The target was wrong: counterexample.
The recording was wrong: delta.

**Three: revert and rebuild from the brief.**

```
speclift move next <NNN>-<contract>
```

Never patch a failed attempt. An agent repairing its own failure compounds the
misunderstanding that produced it. An agent rebuilding from a specification that
now contains the counterexample does not.

Revert the working tree yourself. `speclift move next` rebuilds the brief and unticks every
box in `tasks.md`, since what was ticked was true of the attempt that failed; it does
not touch your code.

The reverted attempt recorded confidence items for points that are gone now. Retire each one,
with the reason, before the next attempt starts:

```
speclift confidence retire C-7 --why "attempt 1 of move 003 failed and was reverted"
```

A retired item is kept in `speclift/confidence.md` with its reason, is in no score, and no tag
may name it. An item left behind is tagged nowhere, and `speclift archive` refuses to close any
move while one is. Never delete a row from that file by hand. Where the target is in a git repository, revert the
failed attempt with git (`git restore` or `git checkout` the target): such a target takes no
snapshots, and `speclift target restore` refuses there. Where the target is not in git, `speclift target restore <move>`
puts back the copy `speclift archive` took when the last move closed, and keeps what it replaced in
`speclift/snapshots/`. With no archived move yet, take one with `speclift target snapshot start`
before the first attempt.

## The builder's questions

Before recording the outcome, import what the builder could not answer:

```
speclift questions import speclift/moves/<NNN>-<contract>/reports/MOVE-REPORT.md --from "move <NNN>"
```

The import keeps each numbered item whole, and refuses a report with no
`## Questions the brief did not answer` heading: ask the builder for the list rather than
recording nothing, since a missing list is not an empty one. `none` under the heading records
nothing.

Each stays open in `speclift/questions.md` until the record answers it or a person accepts
leaving it, and an open one blocks the gate. `speclift questions answer <id> --where W` needs `W`
to start with a place in the record: a file in the port such as `architecture.md section 7`, a
case id, a mapping or break id, or `capture <file>`. A question left with a reason is
`speclift questions accept`, not an answer. Accept one with `--who NAME` when a person
decided, or `--delegated POLICY` when you did under a policy the engineer set; never sign
with the engineer's name.

## The budget

Three attempts, then revert and escalate.

At three the question is not how to fix it. It is which of three things is
wrong: the boundary, the shape, or the specification. Most often it is the
boundary, and then the answer is `/speclift:recut`.

Once a person has decided what escalated it, the contract moves again as a new move with a
fresh budget. `speclift move new` carries the escalated move's `behaviour-delta.md` into it, so
what the failed attempts learned about the source is not lost. If a case in it was also
recorded in the contract meanwhile, the archive skips it when the two say the same thing and
refuses when they differ: settle which reading is right, in the delta, before closing.

A case that waits on an undecided mapping is off the bar, so it is neither passed nor failed
here; the builder built the most likely behaviour at that point and recorded it as a
confidence item. If a counterexample and an undecided point say opposite things about the same
case, that is a contradiction, and escalating is the right outcome.

A contract that passed on the third attempt is flagged even though it passed.
Attempt count predicts a result fitted to its own test, and somebody should look
at it before the gate.

## Human touches

If a person stepped in at any point, add a line under `## Human touches`.

Counted, not asserted. A port that needs a person on every contract is not
working, whatever the agreement number says, and this is the number that says so.
