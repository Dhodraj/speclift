---
description: Propose the move of one contract. Creates the brief, plan and tasks.
argument-hint: <contract-id>
---

# Move

One contract, from chosen to closed. Contracts move one at a time and a move
owns exactly one.

## Before anything

```
speclift checks sync
speclift validate
```

It refuses while a decision is open. `speclift move new` refuses too, while any open
decision bears on the contract: a mapping that affects it, an error in its own
contract or checks, or anything port-wide. `speclift archive` refuses on the same terms, so a
move cannot close on an unfinished declaration either. Do not work around a refusal by filling
in a plausible value.

Check the contract is in the **Moves** list in `speclift/project.md`. If it is
not, stop: what moves is a person's decision, not a side effect of starting
work.

Check its substrate. If this contract depends on substrate that has not been
ported and pinned, that goes first. Every time. A substrate is ported as a
contract of the same id with its own move, and `speclift move new` refuses this
contract while a substrate it depends on moves and its move is not archived.
`speclift next` proposes the substrate first. A substrate no contract document holds
is refused at `declare`: ask the engineer to add it as a contract under Moves, or
list it under Stays.

## Create it

```
speclift move new <contract-id>
```

That writes `brief.md`, `plan.md`, `tasks.md`, `evidence.md` and
`behaviour-delta.md`. The brief is assembled from the declared half and the
recorded half, and it is the only place those two meet. Do not edit the brief. It
is regenerated on every attempt so that a counterexample found on attempt one is
in front of you on attempt two.

A contract has one open move at a time, and `speclift move new` refuses a second. When
the declaration changes under an open move, an amendment or a case recorded since,
write its brief again from the record as it stands:

```
speclift move brief <contract-id> --write
```

The brief carries the **tuned** checks only. The held-back ones are not in it and
will not be until the gate. A port whose `project.md` says the held-back partition is not used
holds none back, and its brief says so.

`tasks.md` lists what `speclift archive` will work out for itself when the move closes, which
are not boxes, then the builder's own steps, and then attestations in the framework's words
for the operator, the builder and the verifier. Write the building steps. Leave the
attestations as they are written: the archive refuses one that is missing, reworded or
unticked.

`behaviour-delta.md` starts empty. It is where a correction to what we recorded
about the source goes, so the correction can be reviewed rather than appended
raw. It folds into the contract on `speclift archive`.

## Fill in the plan

Short enough to read. Answer the open decisions:

- **What changes.** Structure only, one paragraph. If your paragraph describes a
  behaviour change, it belongs in a declared break or a deviation, not here.
- **Risks specific to this contract.** Where would a technically valid result be
  semantically wrong? That is the failure mode that matters here, not a crash.
- **How agreement will be shown.** Which observed cases get replayed or
  compared, against what.
- **What would make this a re-cut rather than a retry.** The most common cause
  of three failed attempts is a contract cut in the wrong place. Noticing that on
  attempt one is far cheaper than on attempt three, so write the signal down now
  while you can still see the boundary clearly.

## Fill in the tasks

Write the steps under **Building**, and only there: one checkbox per thing that can
be finished. Progress is read from these boxes, so split anything whose state you
could not tell at a glance.

Leave the rest of the file as it is. What is under **Worked out at archive** is not a
list of boxes: `speclift archive` works each of those out. The lines under
**Attestations** are the same on every move on purpose. Do not reword, remove or
tick one here: each is ticked by whoever its heading names, when they can say it is
true, and `speclift archive` refuses a move in which one is missing, reworded or
unticked.

## Do not

- Do not start building. That is `/speclift:implement`.
- Do not plan two contracts at once.
- Do not plan a change to another contract. If this one cannot be moved without
  changing another, that is an escalation, not a bigger plan.

Never open `speclift/checks.sealed.md`. It holds the held-back cases, which nobody reads
before the gate. Ask `speclift checks list` or `speclift status` for anything about the checks.
