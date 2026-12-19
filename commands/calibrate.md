---
description: Try every check against the frozen source before it is trusted against the target.
argument-hint: [contract-id, or nothing for all uncalibrated]
---

# Calibrate

Run the checks against the **source**, not the target, and record what happened.

This is the cheapest high-value step in the whole method and the one most often
skipped, because it feels like testing the thing you already have.

## Why it exists

A check that fails on the source is a **broken detector**, not a finding about
the port. Without this step the first weeks of a port are spent arguing whether a
failure belongs to the target or to the test, and that argument has no resolution
procedure. With it the argument cannot arise: a check earned its place by holding
on known-good input.

The idea is borrowed from immune negative selection, where detectors that bind to
the body's own tissue are destroyed during maturation, before they ever meet a
pathogen. The system pays a large cost up front so that later alarms mean
something.

## What to do

```
speclift checks list --calibration uncalibrated
```

For each one, take its WHEN and THEN from the contract document and establish
whether the source actually does that.

- Oracle class 1: run it. This is what class 1 is for.
- Class 2: find it in the recording. Where `speclift status` shows a probe allowance that names
  the contract and the check is inside it, send the request again and compare the answer
  with the saved one. Nothing outside the allowance is ever sent.
- Class 3: read the code again, carefully, as a separate act from the reading
  that produced the scenario. A check derived from a misreading is confirmed by
  the same misreading, so say plainly that this is what you did and that it is
  weak.

Then record the verdict, with how you tried it and what you compared:

```
speclift checks calibrate <check-id> --accept --method run --note "the body and the status, both exact"
speclift checks calibrate <check-id> --accept --method "capture <file>" --note "the envelope body"
speclift checks calibrate <check-id> --accept --method "read <file>:41-51" --note "the branch taken when discontinued is N"
speclift checks calibrate <check-id> --reject "the source returns an empty DataTable here, not an error"
```

An accept refuses without `--method` and `--note`. The method is `run`, `capture <file>`
or `read <file>:<lines>`. **A case whose provenance is `read` takes `read <file>:<lines>`
and nothing else**: the only way to try a case read from code is to read the code again,
at lines a reviewer can open. Both are kept on the ledger row, shown by
`speclift checks list`, and counted per method in the evidence pack.

**The evidence a method names has to be there.** For `capture <file>` the file must be in the
port. For `read <file>:<lines>` the file must be in the port and every line named must be in
the file. The command refuses otherwise, for one check or in bulk. Write the file as it lies
under the port's directory, under `speclift/`, where captures are kept, or under the source.
A file outside all three is not the port's evidence, by an absolute name or by `..`.

A rejection needs a reason. A detector thrown away without one comes back.

Many checks at once go in a file with one row per check, each with its own method and
note:

```
| check | method | note |
|---|---|---|
| fine_amount:loan-not-yet-due | read <file>:42-44 | the branch taken when the loan came back on its due date |
| due_date:an-unknown-item-type-answers-with-a-success | run | the body, byte for byte |
```

```
speclift checks calibrate --from calibration.md
```

It is all or nothing, and the pack lists it as a bulk calibration with every check it
accepted. One row naming a file or lines that are not there refuses the whole file. Use it for checks you actually tried, one by one, and wrote down as you went.
A file that gives every row the same method and note is a vote, and the pack will show it.

## The uncomfortable half

A check that **passes** here proves only that it agrees with the source,
**including where the source is wrong**. Calibration cannot tell you a behaviour
is correct. It can only tell you the check describes the source faithfully.

So while you are here, watch for cases where the faithful answer is a defect. Put
those under **Preserved under protest** in the contract document. Without that
list every check becomes a silent vote to keep current behaviour, and nothing
ever surfaces the ones that should not have survived.

## What to report

1. How many accepted, by which method, how many rejected, and each rejection with its
   reason.
2. Any check you could not calibrate, and why.
3. Anything that calibrated cleanly and should not have, for the protest list.

A rejection rate of zero across a whole contract is worth a second look. Either
the reading was unusually good, or nothing was really tried.

## Do not

- Do not calibrate against the target. That is verification, and it is later.
- Do not accept a check without trying it. The method you record is a claim a
  reviewer can repeat.
- Do not accept a check you could not actually establish. Leave it uncalibrated
  and say so: `speclift validate` will refuse to let the contract close, which is
  the correct outcome.
- Do not edit a scenario to make it calibrate. If the scenario is wrong, that is
  a behaviour delta on the move.

## The other half: the target's own rules

A behaviour check earns trust against the frozen source. A **structural rule** earns
it against the code already in the target.

```
speclift rules sync
speclift rules list
```

For each uncalibrated rule, check whether the code already in the target satisfies
it. Four outcomes and they are not interchangeable:

```
speclift rules calibrate INV-1 --holds
speclift rules calibrate INV-4 --vacuous
speclift rules calibrate INV-2 --higher-bar "the legacy IO module opens a connection directly in four places"
speclift rules calibrate INV-3 --amended "the rule said no direct access anywhere; the adapter layer is where direct access belongs"
```

- **holds** the existing target code satisfies it. The rule is live.
- **vacuous** there is no target code yet for the rule to hold or break against, as on a port
  before its first move. It says nothing about the rule, so calibrate it again with
  `speclift rules sync` once a move has closed and the target has code: the gate warns while a
  rule is still vacuous then.
- **higher-bar** the existing code violates it, and new code is held to it anyway.
  Legitimate, and it has to be recorded, because it is a claim about the old code as
  much as the new one. It appears in the evidence pack.
- **amended** it failed because the rule was wrong. Change the rule in
  `project.md`, then `speclift rules sync` returns it to uncalibrated so it gets tried
  again against the rule it now is.

A rule nobody tried against the target cannot fail the port with any meaning, so the
gate refuses while one is uncalibrated. A stated convention the target's own code
does not follow is fiction, and fiction in the guard is worse than an empty guard
because it looks like coverage.

## What to report

Add to the earlier list:

4. Each rule, its verdict, and for every `higher-bar` what the existing code does.
5. Any rule you amended, and what it got wrong.
