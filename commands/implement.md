---
description: Build one contract in the target, under the move rule. Structure changes, behaviour does not.
argument-hint: <contract-id or move directory>
---

# Implement

Read `speclift/moves/<NNN>-<contract>/brief.md` and build exactly that.

## The rule, and it is the one you will break

**Move the behaviour unchanged. Propose improvements separately. Change nothing
that is not in this instruction.**

This is written out because an agent asked to port into a new structure tidies
as it goes, every time. Cleaning up reads as helpful and nothing in the request
forbids it. The result is a contract where a port defect cannot be told from a
deliberate improvement, and nobody untangles it afterwards.

Concretely, in this diff:

- no rename that was not asked for, including a rename that is obviously better
- no reformatting, no rearranging, no dead-code removal that was not asked for
- no error message reworded, including one with a typo or a space before a comma
- no signature changed to something cleaner
- no field renamed to something clearer
- no library swapped for a better one
- no other contract touched, at all

Keep every name a caller or a check can see: operations, parameters, published
types. Renaming one is a behaviour change, however much clearer the new name is.

If something in the source is wrong, **say so and keep it**. Propose it
separately. That is a deviation, and a deviation is a decision somebody records,
not something that happens while you are in there.

## The target mandate comes first

The brief opens with **the target mandate**: the engineer's architecture style and layers,
error model, type conventions, stack and allowed dependencies, and the state the target must
reach. It is signed by a person and it is not negotiable. Build to every line of it. The rules
it implies, each with an id starting `TM-`, are checked on the target itself, so a report that
says they hold is not what decides it.

If you cannot meet a line of it, because a case, a mapping or the architecture needs something
it rules out, that is a contradiction: stop the whole move, say which line and which part of
the brief, and build nothing further. Do not pick a different style, error model or dependency
because it seems better or because it is what you would usually do.

When the mandate says the target runs in staging, the brief lists what that requires under it.
Build it from the first move on, not at the end: a start command, configuration from the
environment only with a refusal at startup naming anything missing or invalid, a health
endpoint, structured logs, graceful shutdown, and a smoke test that starts the real service
against a real database, sends it real requests, checks the answers and stops it. Document each
in `STAGING.md` at the target's root, as the brief says. Every move is verified by running that
smoke test, and a move does not close without a passing run.

## Where the brief does not settle the behaviour

What you build is complete code. Never leave a placeholder that fails when it is reached, a
`TODO` that stands in for behaviour, or a marker saying the work is unfinished. `speclift validate`
refuses a target holding a gap marker, and `speclift archive` will not close the move.

Where the brief leaves behaviour undecided or unrecorded, build the most likely behaviour, by
the port's policy: what the source observably does, and where nothing is observed, the closest
reading of the source and its platform. That covers an undecided mapping, a region whose rule a
person owns, and anything a caller, an operator or a check could observe that no case settles.

**Before you build on a guess, see whether the source can be asked.** Run `speclift status`. If
it prints a probe allowance that names this contract, and the question is one the allowance
can answer, the question is answered by a probe, not by the most likely behaviour:

- send exactly what the allowance allows, to the address it names, and nothing outside it:
  no other address, no operation or argument it does not allow, nothing it says is never sent;
- save the answer whole, status line, headers and body, as a file under `speclift/captures/`;
- if the answer surprises you, ask the same thing again before you rely on it. An answer
  given once while a service recovers is not its behaviour;
- write what the source answered in the move's `behaviour-delta.md`, under
  `ADDED Requirements`, as a case with `PROVENANCE probed`, `SOURCE probe` and the saved file
  as `EVIDENCE`, and build to it.

Where there is no allowance, or the allowance cannot answer the question, send nothing, and
build the most likely behaviour as below.

Each such point is a **confidence item**. Record it as you build it:

```
speclift confidence add --contract fine_amount --where <file>:<line> \
  --what "East counts closing days only from the date in the table" \
  --basis read --action "the owner of the branch calendar confirms the start date" \
  [--gap closing-days]
```

That records a point about **the source**: what it does where the record did not settle it. A
point about something **the target adds**, which the source never had, is recorded with
`--concerns target` and who must confirm it:

```
speclift confidence add --contract fine_amount --where <file>:<line> \
  --what "the health endpoint is GET /healthz and answers 200 with {\"status\":\"ok\"}" \
  --basis default --action "confirm the path and the body the monitoring needs" \
  --concerns target --confirm-by "whoever wires the monitoring in staging"
```

What running in staging requires is the usual case: the health endpoint's path, the shape of a
log line, the text of a startup refusal. The source had none of them, so such a point says
nothing about fidelity and is in no score. It is listed apart, for the person named to confirm.
Do not record a point about the source's behaviour this way to keep it out of a score: an
unsettled answer, status or error text a caller of the source could have seen concerns the
source.

`--basis` is `read` (the closest reading of the source), `platform` (how the source's runtime,
library or driver behaves) or `default` (a choice with no evidence). `--action` is what an
engineer could do to raise it: a probe to send, a caller's code to read, a person to ask. The
command prints the item's id; put it in a short comment at that point, in the target's own
idiom, as `confidence: C-3`. `speclift validate` checks that every tag names a recorded item and
every recorded item is tagged.

If you remove a point you recorded, because you rebuilt that part or an earlier attempt of this
move was reverted, retire its item with `speclift confidence retire C-3 --why "..."`. Do not leave
it untagged and do not edit `speclift/confidence.md` by hand.

The framework scores each item that concerns the source from its basis, and never from your estimate. Do not argue a
choice up in a comment. The report is where an engineer reads what it rests on.

## The report at the target's root

`speclift confidence` writes `CONFIDENCE.md` at the target's root, and writes it again every time it
runs. It is the framework's file, in the framework's layout, and the brief says it is not yours:
do not edit it, reformat it or delete it. From the first move, leave it out of the target's
formatter, its linter and any other check of the target's own that reads every file, in whatever
way the target's tools allow. If nothing leaves it out, the target's own format check fails on this file
once the port reaches its gate.

Run `speclift confidence`, then the target's own verify command, before you stop. The verify command
has to pass with the report there. The report is not part of what a smoke run is tied to, so
writing it takes no smoke run back; the setting that leaves it out is part of the target, like
any other file of its own.

## Declared gaps

If the brief has a **Who writes this** section naming gaps, a person owns the rule in each
region. Build it complete like any other undecided point, on the most likely behaviour, and
record it with `--gap <id>`. It is scored low until that person confirms it with
`speclift confidence confirm`, so a rule an agent chose never reads as one its owner decided.

Do not widen a gap to cover something you found hard, and do not leave it unbuilt.

## Comments in what you write

Follow the **target's** convention, whatever the target language is: a doc comment on
a declaration, one or two sentences, saying what it is and the one fact that stops a
misreading. Every language has that form and it is the only form you use.

Nothing more. No module-level essays. No commentary restating the code. No note
explaining why you made a choice the brief already told you to make. A comment you
wrote about code you wrote is not evidence of anything, and it reads as confidence
rather than as a record.

If `project.md` declares a rule about comments, that rule wins over this paragraph.
The target's conventions are the port's to set, not this framework's.

Where a reason matters, put it in your reply so a person can decide where it
belongs.

## Dead code you are meant to delete

Commented-out code in the source is usually not carried over. Deleting it is
correct. Deleting it **silently** is not: say in your reply exactly what you
dropped and why, so it is a recorded decision rather than a difference somebody
finds in six months.

Never reinstate logic from a comment. It was commented out for a reason nobody
wrote down.

## Declared breaks

If the brief lists one, you must produce the difference it describes. A declared
break that comes out matching the old behaviour is a failure, not a pass.

Everything not listed as a break is preserved exactly, including the parts that
look like defects.

## Substrate

If the brief lists substrate, use the ported, pinned version. Do not change it.
A change to substrate is a version bump and a re-check of every dependent, and
it is somebody else's decision.

## What the target gains

What the target holds that no contract asked for is declared, each in its place: a file or a
value, such as an entry point, a manifest, a test double or a stub proving an insertion point,
with `speclift additions add`; a behaviour the target adds that the source never had, such as the
path of a health endpoint, with `speclift confidence add --concerns target`. The move's tasks ask
you to attest to exactly that, in those words.

```
speclift additions add --what "<the file or value>" --kind scaffolding --why "..." --reachable no --move <contract>
speclift confidence add --contract <contract> --where <file>:<line> --what "..." --basis default \
  --action "..." --concerns target --confirm-by "<who must confirm it>"
```

`--reachable` is said outright. Something a caller can reach that no contract and no part of
the target architecture describes is a capability, and `speclift validate` refuses it. What a
caller can reach and the target architecture specifies is declared there, and is neither of
the two above.

## Work through the tasks

`tasks.md` has three kinds of line, and only two of them are yours.

- **Worked out at archive.** Not boxes. `speclift archive` computes each one from the record and
  the target, and refuses the move while one does not hold: the checks in the ledger and
  calibrated, no gap marker, every confidence tag matched to a recorded item, every declared
  gap recorded, the target mandate's rules, every substrate ported, a passing smoke run. There
  is nothing to tick,
  and ticking would prove nothing. Make them true.
- **Building.** Your own steps, one box per thing that can be finished. Tick each as you
  finish it. Progress is read from these boxes, so an unticked box means not done, and a
  ticked box you are not sure about is worse than an unticked one.
- **Attestations.** Statements in the framework's words, under a heading for the operator,
  one for the builder and one for the verifier. Tick a line under **The builder attests**
  when you can say it is true, and not before. Do not tick the operator's or the verifier's.

**Never reword an attestation, and never tick boxes by script.** `speclift archive` looks for
each line as the template has it, under its own heading, and refuses a move in which one is
missing, reworded or unticked, naming the line. If a line is not true, leave it unticked and
say why in your reply: that is a finding, and rewording it until it can be ticked hides it.

## When you have finished building

Stop. Do not run the comparison and do not declare it correct.

**You do not mark your own work as passing.** Two models reviewing each other
share their blind spots: a reviewer finds plausible exactly what the builder got
wrong, because both find it plausible. Checking is `/speclift:verify`, and it works
from the calibrated checks rather than from your reasoning about them.

If while building you discover the source does something other than what the
brief says, that is not a licence to build what you found. Write it in the move's
`behaviour-delta.md` under `MODIFIED Requirements` with `SUPERSEDES`, say so in
your reply, and build to the brief. A recording corrected without review is how a
record quietly becomes fiction.

## Your reply

Write it under these headings, in this order, and save it as
`speclift/moves/<NNN>-<contract>/reports/MOVE-REPORT.md` too, since the verifier imports its
questions from there:

- `## What I changed, as structure`
- `## What I deleted, and why`
- `## What looks wrong and I left alone`, with where it is
- `## Confidence items`, by id: where, what you built, the basis, and what would raise it
- `## What in the brief I could not satisfy`
- `## Questions the brief did not answer`

The last heading is required in every reply, even when the answer is `none`: then write
`none` under it. `speclift questions import` refuses a report without it, because a missing list
cannot be told from an empty one.

Under it, write every question whose answer a caller, an operator or a check could observe, as
a numbered list, one question per item, with what you assumed. An item may run over several
lines; indent the lines after the first, and the whole item is recorded. If a question is
already in `speclift/questions.md`, end it with its id in parentheses, such as `(Q-12)`, and it
is not recorded again.

Never open `speclift/checks.sealed.md` or `speclift/calibration-log.sealed.md`. They hold the
held-back cases, which nobody reads before the gate. Ask `speclift checks list` or `speclift status`
for anything about the checks; neither shows a held-back case while the seal is shut.

**Build from the brief, and only the brief, for behaviour.** Do not open
`speclift/contracts/*.md`: a contract document records every case, including the held-back
ones, and the brief is the part of it you are allowed to know. Where the brief leaves
something undecided, build the most likely behaviour and record it as a confidence item; do
not look for the answer in the contract. A correction to recorded behaviour still goes in the
move's `behaviour-delta.md`.
