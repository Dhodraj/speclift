---
description: The boundary was wrong. Re-cut a contract without losing what was learned.
argument-hint: <contract-id>
---

# Re-cut

Three attempts are spent, or the shape of the failures says the line was drawn
in the wrong place.

This is not a failure of the port. A first cut is a guess made before anything
had been built, and being wrong about it is the normal case. What is not allowed
is losing what the guess taught you.

## First, is it actually the boundary?

Three things can be wrong, and they look the same from inside a failed attempt.

- **The specification.** The recorded behaviour is incomplete or wrong, and the
  builder was right. Look for disagreements that are all about one thing nobody
  wrote down. Fix the contract document, not the boundary.
- **The shape.** The architecture demanded something the contract cannot do
  cleanly. Fix the architecture, and expect that to touch more than this.
- **The boundary.** The contract owns something it should not, or depends on
  something invisible across the line.

The tell for a boundary problem: the failures cluster around one thing that
keeps crossing the line. A time source. A lock. A shared transform. A
transaction that cannot be split without changing failure semantics.

Say which of the three it is, and why, before cutting anything.

## Nothing gets lost

Every observation and every counterexample belonging to the old contract is
either **re-homed** to one of the new contracts, or **released with a reason**.

There is no third option. An observation that quietly stops applying is the
thing this whole record exists to prevent, and an escalation that ends in an
undefined state is where a method stops being followed: the person in the seat
invents something and does not write it down.

Produce the accounting explicitly:

```
seq / entry              goes to              or released because
------------------------------------------------------------------
timeout returns partial  new-contract-a
error text on bad code   new-contract-b
row-lock side effect                          belonged to substrate, now pinned
```

## Then

1. Amend `speclift/project.md`: the new contracts go in the **Moves** list, and the
   old one goes from **Moves** to **Deleted**, as `replaced by <the new ids>`. A
   contract in no scope list is refused. A new boundary is a change to what is
   acceptable, so it is an amendment a person approves, not a side effect: the
   Deleted entry ends `Decided by <name>.`, the name of the person who approved
   the re-cut, and `speclift validate --stage declare` refuses it without one. Like
   every entry that does not move, it also cites the done-means criterion that
   survives, as `DM-n`, or says `no criterion`.
2. `speclift contract add` each new contract.
3. Copy every re-homed scenario across, keeping its provenance exactly. Its check
   id changes with its contract, so run `speclift checks sync` afterwards and expect
   the old rows to be marked orphaned rather than deleted.

   Source paths are numbered within one contract, so a `P-n` copied across names
   a different path on the new contract, or none. List each path the re-homed
   scenarios name again on the new contract, with `speclift contract path`, and write
   the ids it gives on the copied scenarios' `PATHS`, with
   `speclift contract path <contract> <P-n> --case <case>`. `speclift validate --stage
   declare` refuses a `PATHS` label that names a path the contract does not list,
   and cannot tell when it names the wrong one.
4. Record the released ones and their reasons in the old contract document under
   **Decisions**, then leave that document in place. It is history now. A deleted
   contract declares no gap: move each `### Gap` under **Authorship** to the new
   contract that takes the rule, and take it out of the old document.
5. Add a line under `## Human touches` in the old move's `evidence.md`.
6. `speclift move new` for each new contract.

## Check the neighbours

Any contract that was built against the old boundary is now unverified, whatever
its state says. List them. They go back in the queue.

## Do not

- Do not re-cut to make a failing check pass. That is the check doing its job.
- Do not split a contract into pieces that still share state. That is a seam of
  `none`, and it escalates to a person rather than getting cut smaller.
