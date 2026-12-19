---
description: Assemble the evidence pack for the gate. Opens the held-back partition, once, on the record, when the port uses one.
---

# Evidence

One decision, taken once: whether to cut over. Everything the port did exists to
make this defensible.

Moving the code is the part anyone can do now. What nobody hands you is a
defensible answer to **how do you know it still does what it did**. That answer is
the product. The ported code is a by-product.

## Before assembling

```
speclift evidence
speclift validate --stage gate --strict
speclift status
```

`speclift evidence` writes `speclift/evidence/results.md` with one row for each case a declared
break covers. Run those cases against the target and record `held` or `did-not-hold` for
each, with `speclift results record <case> --outcome held --note "what was run and seen"`: the
gate refuses while one is blank, whether or not the seal is open. The command refuses a
held-back case while the seal is shut. A held-back case
is not in the file yet and must not be.

Then validation and status clean, and every moving contract closed. That is necessary and
not sufficient. On a port that holds cases back, `speclift checks open` refuses until
`speclift status` lists nothing as blocking, so this is enforced rather than advised. `--strict` leaves a fence's warnings as warnings
until the fence's review comes, since a fence records traffic the target has not served yet.

The pack and `speclift validate --stage gate` report two things apart: whether the port is
**ready to decide**, and **what the decision does not rest on**, such as a rebuild never
measured or a fence never read. Ready is not the same as complete. Report the second list
in full; do not summarise it away.

If `speclift status` reports uncalibrated checks, stop. A contract that closed against
checks nobody tried on the source has not been checked, it has been agreed with.

## Lead with what the evidence is worth

The weakest oracle class behind any claim goes first, not in a footnote. Evidence
is only as strong as its weakest input.

A pack may declare weak evidence. It may not present something read from code as
something observed. If a large share of this port was read rather than run, say so
in the first line somebody reads.

The pack's `## Confidence` section says the same thing per behaviour: every case, mapping,
declared break and confidence item scored from its evidence, the port's score, the operations
below 60 and the breaks no person has signed, which `declare` also refuses (R-14, R-23). `speclift confidence` prints it and writes
`CONFIDENCE.md` at the target's root. Report the scores as computed. Never restate one as
higher, and never estimate one: a score is read off the record, and what raises it is new
evidence, listed beside it.

`CONFIDENCE.md` is written in the framework's layout, and the target's formatter and linter are
set to leave it out. After `speclift confidence`, run the target's own verify command once more and
report what it said: it has to pass with the report there.

The scores are over the source's behaviour only. What the target adds that the source never had,
such as a health endpoint's path, is listed apart under `What the target adds`, counted, with who
must confirm each and whether a person has. Report that list as it is: an addition nobody has
confirmed is a decision still owed, and it is not a lower score.

## Open the held-back partition, if this port uses one

**Check first.** `speclift status` prints a `held back:` line. When it reads `held back: not used`,
a person decided this port does not use the held-back partition, and `project.md` says who and
why under `## Held-back partition`. Skip this section. Do not seal or open it: `speclift checks seal`
and `speclift checks open` both refuse, and the refusal is the engineer's decision, not a fault to
work round. No case was held back, so every case was already on a bar. The pack says that no
held-back measure exists and who decided that; report it in those words, and do not present the
tuned cases as an independent measure.

When the port does use it: now, and once.

```
speclift checks seal        # only if it was never sealed. Say so if that is the case
speclift checks open --who "<name>"
speclift checks list --partition held-out
```

The opening is written into `speclift/checks.md` with a name and a timestamp. If
the ledger shows an earlier opening, **report that instead of a number**: a set
opened during the build is just another tuned set, and the pack has to say so
rather than present it as the one independent measurement.

Run those cases. `speclift evidence` writes `speclift/evidence/results.md` with one row per
case the gate is decided on, and keeps what is already recorded there. For a held-back
case record `holds`, `fails` or `blocked`; for a case a declared break covers, `held` or
`did-not-hold`, each with `speclift results record`. A held-back case a break covers is recorded
once, as held back. Before the
seal is opened neither file names a held-back case or asks for its result: never record a
result for a case you did not run. Then run
`speclift evidence` again: the pack reads the results, and the gate refuses while any case
has none. A failure is reported, not refused, because deciding on it is the gate.
**Fix nothing in response.** A fix at this point converts the one honest measurement into
another tuned one.

A held-back set that was never sealed measures nothing either. Say which happened: opened
once, opened before, never sealed, or not used by a person's decision.

## Report the cost, not just the result

- **Closure rate**, not the gap. A gap says where the port is. The rate says
  whether it will arrive, and it is the only one that tells nearly finished from
  stalled on a plateau. Undefined until three closures, and undefined is not zero.
- **Human touches per closed contract**, counted over every move, escalated ones included.
  The contracts table counts each contract's moves, attempts and escalations the same way,
  and its `scenarios` column counts live scenarios, not checks. If touches did not fall as the port went on,
  the framework is not working, whatever the agreement number says.
- **Rejected checks.** How many detectors turned out to be broken. A rejection
  rate of zero across a whole port means calibration was not really done.

## The four lists that get skipped

**Declared breaks, and whether each held.** A break that did not produce its
difference is a failure carried into the gate.

**Preserved under protest.** Behaviour reproduced on purpose that somebody thinks
is wrong. Whoever decides the cutover should see what they are inheriting.

**Contracts that used the whole budget.** Passed on the last attempt available.
Not a failure. A thing to look at.

**Superseded readings.** Every scenario in the contract documents marked
SUPERSEDED BY. That is the list of things the port believed about the source and
then stopped believing, and it is the best available measure of how well the
source was understood at the start.

## Assemble

```
speclift evidence
```

Fill in the open decisions in `speclift/evidence/pack.md` from what you found, and
say in your reply:

1. What the held-back cases showed, or that the port holds none back and who decided that.
2. What you would want a person to look at before deciding.
3. What this pack cannot tell them, and why.

The third is the honest one. Say it plainly.

## Do not

- Do not recommend the cutover. Nothing blocking is not the same as a
  recommendation, and the decision is not yours.
- Do not open the held-back partition early to see how it is going.
- Do not seal or open it at all on a port whose `project.md` says it is not used.
- Do not fix anything in response to what it showed.
