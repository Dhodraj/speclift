---
description: Run one capability from assignment to gate, stopping at every decision that is not yours.
argument-hint: <capability-or-contract-id>
---

# Run

Somebody assigned you a capability. This is the loop that takes it to the gate.

You are not being asked to decide what a correct port is. The declaration decides
that, a person approved it, and your job is to do the work it describes and stop
at every point where the next answer is not yours to give.

## The one rule that makes this safe

**Stop, do not guess.** Every command below can refuse, and a refusal is
information, not an obstacle. When a refusal names a decision, report it and
wait. When you cannot tell whether a decision is yours, it is not.

This is about decisions in the record, not about building. Where a brief leaves the
source's behaviour unsettled, the builder does not stop: it builds the most likely
behaviour and records it as a confidence item, scored from its evidence, so the guess is
visible and worth exactly what it rests on. `speclift confidence` shows every one.

Guessing has a specific failure here and it is the reason this command exists. An
agent that fills in an unstated constraint will fail verification against the
real one, try a different approach, fail again, and circle without finishing. The
lap looks like progress every time because the approach is new. Stopping once is
cheaper than circling four times.

## Before you start

```bash
speclift validate --stage assess
speclift unknowns
```

`assess` has to be clean. If the source identity is `contradicted`, stop and say
so: there is no port to do until the deployed source is located, and nothing you
build on it means anything.

Read `speclift unknowns` and decide which entries block your capability. An entry
that blocks a contract you are not touching is not your problem today. An entry
that blocks yours is a stop.

```bash
speclift amendments
```

If the declaration does not match the recorded version, stop. Somebody edited
`project.md`, `architecture.md`, `mappings.md` or `discovery.md` and no amendment says what
changed. Do not reconcile it yourself. Changing the order of the priority list is not a change to the
declaration.

## Which contract

```bash
speclift next
```

That is the engineer's ordering, with the reason it is in that position. Use it.
If you were assigned a capability rather than a contract, the record does not say which
contracts serve it. Ask the person who assigned it to name them. `speclift next` still
decides the order among them.

If `speclift next` says nothing is prioritised, ask for a priority. Do not pick.

When the next contract waits for a substrate that is not ported, `speclift next` names the
substrate instead and says what it needs. `speclift move new <substrate>` when it has no move;
work in its open move and archive it when one is open; ask a person when its move
escalated; and when the declaration does not port it, ask the engineer to add it as a
contract under Moves or list it under Stays.

## The loop, once per contract

### 1. Is the behaviour recorded

```bash
speclift checks list --contract <id>
```

Empty, or short of what the contract document says? Run `/speclift:observe <id>`
first, then `speclift checks sync`. An unrecorded contract cannot be verified against
anything.

### 2. Is it calibrated, and sealed if this port holds cases back

```bash
speclift validate --stage declare
speclift status
```

Uncalibrated checks refuse the seal, and an unsealed partition refuses the gate.
When `project.md` says the held-back partition is not used, there is nothing to seal:
`speclift status` reads `held back: not used`, every case is in the tuned partition, and
`speclift checks seal` and `speclift checks open` refuse. That is a person's decision, recorded with
their name and reason. Skip the seal, and at the gate skip the opening.
Calibration is `/speclift:calibrate`, and it runs against the frozen source. If the
source is oracle class 3, say so in the record: a check that was reasoned about
rather than run is not the same evidence and the pack has to show which it was.

### 3. Propose the move

```bash
speclift move new <id>
/speclift:move <id>
```

The brief names the seams, the disposition, the checks in force and the mappings
the contract depends on. If a mapping it needs is undecided or unsigned, that is
a stop. `speclift mappings` says which.

A contract has one open move at a time: `speclift move new` refuses a second and names
the open one. When the record changes under an open move, an amendment or a case
recorded since, `speclift move brief <id> --write` writes its brief again at the same
attempt. A failed attempt is followed by `speclift move next <move>`, never by a new
move.

### 4. Build it

```bash
/speclift:implement
```

Where the target is in a git repository, commit it before the first build of the port and after
each move closes, and put a failed attempt back with git. Where the target is not in git, copy the
target before the first build, with `speclift target snapshot start`. A failed attempt is then
put back with `speclift target restore`, not by deleting the directory. Once a move has been
archived, the archive's own copy is what is restored.

Under the move rule: one contract, and the checks in the tuned partition are the
bar. The held-out partition, where the port has one, is sealed and you do not read it. If you find
yourself wanting to, that is the signal that the tuned set is too weak, which is
a finding worth reporting rather than a rule worth bending.

### 5. Verify

```bash
/speclift:verify
```

Pass: tick the lines under **The operator attests** in the move's `tasks.md` that are true,
as they are written. Then `speclift archive <move-dir>` works out what it can for itself, the
checks calibrated, no gap marker, the confidence tags matched, the declared gaps recorded, the
target mandate's rules and the smoke run, and refuses while one does not hold. It refuses too
while an attestation is missing, reworded or unticked, and names the line: never reword one
and never tick them by script. When it closes, it folds the behaviour delta into truth, brings
the ledger level itself, and, where the target is not in git, copies the target to
`speclift/snapshots/<move-dir>/`, and you go
back to `speclift next`. `<move-dir>` is the move's name, `004-<contract>`, or its path under
`speclift/moves/`.

Fail: the specification grows. `speclift counterexample <id> --title ... --when ...
--then ...` records what the attempt got wrong, and `speclift move next <move-dir>`
starts the next attempt rebuilt from clean. The counterexample is always in the
tuned partition, because it is now a known case.

**Three failed attempts on one contract is a stop, not a fourth attempt.** Either
the contract boundary is wrong, which is `/speclift:recut`, or the declaration is
missing a constraint, which is the engineer's amendment to make. Both are reports.
Neither is yours to decide.

## When the engineer changes their mind

They will. A constraint gets remembered after approval, and the right response is
an amendment, not a quiet edit:

```bash
speclift amend change --who NAME --what "..." --why "..." --invalidates nothing
speclift amend withdrawal --who NAME --what "..." --why "..." --invalidates "SC-x-0001, SC-x-0004"
```

`--invalidates` is required: the checks, contracts or moves the change takes back, or
`nothing`. Then `speclift amendments` lists what was calibrated against an older declaration
and named since. Recalibrate what it names. Do not recalibrate what it does not: a check
calibrated against an older declaration may still hold, and only a person can say.

You do not write amendments on your own behalf. You can draft the `--what` and
`--why` and ask for the decision.

A check or a closed move can carry a version the declaration was at that no amendment ever
recorded, because files were edited without one. `speclift amend` only appends, so that version
can be placed only by putting the files back as they were and amending to it now. The
amendments that really came after it then sit before it in the log, and nothing checks them
against it. So before anybody does that, read the `invalidated` cell of every amendment
recorded since that version was in force: if one names the contract, the move or the check,
move the contract again instead. Moving it again is always the safe route.

**Where the engineer has delegated a class of decision to you under a policy**, such as
"keep observed behaviour where nobody knows the business rule", sign what you decide as
delegated, never with the engineer's name:

```bash
speclift amend change --delegated "keep observed behaviour" --who agent --what "..." --why "..." --invalidates nothing
speclift questions accept Q-7 --why "..." --delegated "keep observed behaviour"
```

In `mappings.md` and `project.md` the same is `delegated: <policy>` in the signature. The pack
counts delegated decisions apart from a person's, and the person deciding the gate needs to
see which is which.

## At the gate

```bash
speclift validate --stage gate --strict
speclift evidence
```

`speclift evidence` assembles the pack: what was claimed, what was checked, what was
observed rather than proved, and what is still unknown. It opens with whether the port is
ready to decide and what the decision does not rest on; say both, separately. The gate is a person's
decision made once, and your job is to make it possible to make honestly.

Before the gate, run the rebuild test on one closed contract with `/speclift:rebuild <contract>`. A
fresh agent rebuilds it from its brief alone, and the questions it asks are the `rebuilding`
measure. The gate warns while nothing was rebuilt.

`speclift checks open --who NAME` unseals the held-out partition, and it is recorded.
Never run it to make a verification pass, and never on a port whose declaration says the
partition is not used: there the gate is decided without a held-back measure, and the pack
says who decided that.

## Delegating, and running headless

You may hand a move's building or verifying to another agent. In a headless run, where no
person is watching the session:

- **Run every delegated agent in the foreground, and wait for it.** A background agent is
  ended when your turn ends, so one you started in the background and did not wait for is
  stopped partway, with nothing written and nothing reported.
- **Do not end your turn to ask a question nobody can answer.** Nobody is there to answer it,
  and ending the turn ends every agent still running. Record the question where the record
  keeps it, such as `speclift/questions.md` or the move's report, and go on with what it does
  not block. If it blocks everything, stop with the report below.

## What you never do

- Decide a mapping, a fidelity floor or a declared break
- Sign an accepted assumption, or any decision, with a person's name. What you decide under a
  delegated policy is signed `delegated: <policy>`
- Open the sealed partition, or read it
- Seal or open a partition the port's declaration says is not used
- Edit `project.md`
- Invent a provenance, a coverage level or a WHY
- Attempt a contract whose blocking unknown is still open
- Touch anything outside `speclift/` and the target path in the declaration

## Report, every time you stop

Four lines, in this order:

1. Where you got to, by contract id and stage
2. What stopped you, quoting the refusal
3. Whose decision it is
4. What you would do next once it is answered
