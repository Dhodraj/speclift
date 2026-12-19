---
description: Write the declared half of the specification. Scope, structural rules, acceptance, declared breaks. A person approves it.
argument-hint: [nothing, or a section to work on]
---

# Declare

This produces `speclift/project.md`: what is acceptable, decided **before any
result from the target is seen**.

That ordering is the whole point. A bar chosen after looking at the output is
not a bar, it is a description of what you got. You are helping a person make
these decisions. You are not making them.

Run `speclift validate` when you are done. It refuses while any decision is open.

## The oracle class, first

Everything else is worth whatever this is worth.

| Class | The oracle is | What you can do | What you cannot |
|---|---|---|---|
| 1 | The source, run on demand | Probe with new inputs, replay, re-verify | |
| 2 | A recording of what it did | Compare against what was captured | Ask it a new question, except inside a declared probe allowance |
| 3 | A reading of the code | State a claim | Call it an observation |

Ask directly: **can the source be run off-production against arbitrary inputs,
cheaply and safely?** Not "is there a staging environment". If the answer is
no, class 1 is unavailable and probing is unavailable with it.

Check for the trap: a read that writes. A lock function called inside a select,
an access check that stamps a row, an audit trail. If re-running the source
mutates state, class 1 is off the table even when the source runs.

If class 1 is plausible but blocked by something small, say what it would take
and how long. Making the source runnable is often the highest-value first task
in the whole port.

## What may be sent to the source

A source that answers is not always a source you may ask anything. Production answers, and
may only be sent what somebody has agreed to. A staging copy answers, and must not be
written to. Neither is class 1, and neither is a closed recording.

`project.md` says, under `## Probe allowance`, what may be sent: the one address, exactly
what may be sent, what never may, the contracts a probed case may be recorded for, and who
approved it. **Only a named person approves it.** A probe touches a running system, so ask
the engineer, write down what they allow in their words, and leave `approved by` for their
name. `speclift validate --stage declare` refuses a delegated signature there, a missing
address, limit, contract or name, and a contract that is not one. `TBD`, `n/a` and `none` are
not a name. Name only contracts that exist: an allowance that names anything else is refused
whole, and no probed case is accepted under it. To allow probing, take the `- allowed: no`
line out; left beside the allowance it is two answers and nothing may be sent.

The allowance is a bound, not a list of requests already made. Inside it a new question may
be asked at any time, by whoever needs the answer. A port classed such a source as a
recording, treated the requests it had been allowed as a closed list, and sent far fewer
than an earlier run of the same source, which got its best evidence from them.

The oracle class stays what the source is. An allowance on a source that cannot be run on
demand does not make it class 1: say class 2, since what comes back is kept as a recording,
and declare the allowance. With no allowance nothing is sent, and `speclift validate` accepts
no case recorded from a probe, on any class.

## Scope, stays and deleted first

Write **Stays** and **Deleted** before **Moves**. They are shorter, they are
higher value, and they do not get written at all if Moves is written first.

Push on both:

- What is stable, rarely changed, and cheapest to wrap and leave alone?
- What would nobody notice if it disappeared? The most valuable outcome of a
  port is often deleting something and finding out nobody missed it.

An empty deleted list in a system of real size is a list nobody tried to write.

Propose what stays and what is deleted to the engineer. Do not write either entry yourself.
A behaviour in either list is checked against nothing and needs no contract document, so
the entry alone takes it out of the port. Each entry ends `Decided by <name>.`, the name of
the person who decided it, and `speclift validate --stage declare` refuses one with no name, a
word that names nobody, an agent, or a delegation. The words are read where they begin a
sentence or a clause, after punctuation: "to be decided by the engineer" is a proposal and
names nobody, and so is a name with `(proposed)` or `awaiting` beside it. Write a proposal
in your reply to the engineer and not in `project.md`. Write each entry as the id, then the
reason, then the criterion, then `Decided by <name>.` When the engineer has not decided, the behaviour
moves: what the source was seen to do is kept. A port's agent deleted the source's
generated help page in one step, under an id no contract held.

## The target mandate

The engineer's decisions about the target go in the target architecture's
`## The target mandate` section, one named field each: the architecture style and its
layers, which layer may depend on which, where the ports live, the error model and what may
still throw, the type conventions, the language, the stack, the allowed dependencies, and the
state the target must reach, such as staging, with what staging means.

Ask for each one. Do not answer one from the source, from what is usual, or from what you
would build: a builder handed an unanswered field chooses it, and the choice reaches the
target unreviewed. You may **propose** the section, drafted from what the engineer said. Leave
`signed` for the engineer to fill in with their name. `speclift validate --stage declare` refuses
a mandate that is missing, has a field left open, or is signed by a delegation, and no move
starts until it passes.

Write `language` with the language's name as its first word, then anything else about it, such
as a mode or a version. The first word picks which checks the framework runs on the target.
`declare` refuses a field that does not open with a name, and one that names a language the
framework has checks for anywhere but first, since read any other way those checks would be
skipped.

Write `allowed dependencies` with each package's specifier in backticks, exactly as the target
imports or pins it, and say the rest in words: what each is for, where it may be used, how it is
pinned. Only the backticked specifiers are read as packages. A specifier with a version allows
that version; one without allows any. `declare` refuses a field it cannot tell the packages of.
When the target is checked, a bare import is read through the target's own import map or
package manifest first, for the package and version it stands for.

Each field the mandate answers becomes a rule the guard checks, with an id starting `TM-`.
Run `speclift rules sync` once it is signed, and calibrate each rule against the code already in
the target, like any other structural rule. `speclift mandate` shows each rule, its check
command, and where the target breaks it.

## Whether cases are held back

`project.md` says, under `## Held-back partition`, whether the port holds cases back. It does
unless the section says `- used: no`. Going without it removes the only measure of whether the
build was fitted to the cases it was shown, so it is the engineer's decision and never yours:
ask, and do not propose it. When the engineer decides it, they write their name under `signed`
and the reason under `why`. `speclift validate --stage declare` refuses a delegated signature there,
a missing name or reason, `TBD` or `n/a` in place of either, and the decision itself once
anything has been sealed. It is decided once, before the first move: changed back later, the
cases of every contract that has had a move stay tuned, because a brief has shown them.

## Structural rules

From the target architecture, not from your judgement. Each is true or false,
never a score. Each says **how anyone would tell**.

A rule nobody can evaluate is prose, and prose guards nothing. If no rule can
be evaluated, the guard is empty and the whole thing degrades into an agent
porting code and somebody comparing outputs, which is the thing this exists to
improve on. Say so rather than writing rules that sound good.

If the target architecture does not exist, stop and say so. It is the one input
this framework does not contain.

## Acceptance

Name the observed fields that decide agreement, per kind of contract. Status?
Body? Headers? Error text, exactly? Ordering? Timing band?

The wire, not the return value. A service can set a header, choose a status
code, write a body directly and abort, and none of that is in what the function
returned.

A comparison that checks only successful responses is testing the half of the
system nobody depends on.

For behaviour that legitimately varies between two runs: declare it as varying
and say what will be held about it instead. There is no settled way to measure
how far one non-deterministic answer is from another, and a number invented here
would be decoration.

## Declared breaks

Behaviour that must **not** be preserved, written down now.

Go looking. Injection built by string concatenation, a homemade cipher, a
credential in a response, a stack trace on the wire, an authorisation check that
can be skipped. Under behaviour continuity a faithful port reproduces every one
of them.

Declaring a break now means the checker expects a difference. Discovering it
later and calling it a decision means the bar moved after the results arrived,
which is the failure this whole ordering exists to prevent.

Each break needs: the contract, what, why, and **what difference to expect and
on which inputs**. A break with no expected difference is not a break.

**A break is a person's decision.** It departs from what the source was seen to do,
the opposite of the default you work under, so you may propose one and only a named
person signs it, with `- signed: <name>`. `speclift validate --stage declare` refuses a
break that is unsigned, signed under a delegation, or signed by an agent. A capture set is a sample. That an input is not in it is no reason to declare a break: what a sample lacks still happens.

## Substrate

List anything shared that cannot be independently reverted, with the reason.
Substrate is ported before its dependents, and its changes are a version bump
and a re-check, never a local fix.

Port each substrate as a contract of the same id: `speclift contract add <id>`, and
list it under **Moves** so its move goes first, or under **Stays** when the source
keeps it. `speclift validate --stage declare` refuses a substrate with no contract
document in no scope list, since nothing would port it, and substrate that goes
round, and `speclift move new` refuses a dependent while its substrate is not ported.

## Done means

Push for something measurable. If the driver is evolvability, get the numbers
for the source **now**, because they can only be taken before you start.

A port with no completion test runs until people get tired of it.

If the baseline was never taken and the port already moved, the number is gone. Only the
engineer declares that, under `## Evolvability baseline` in `project.md`. It takes `- taken: no`,
their name under `signed`, the reason under `why`, and the completion test that stands instead
under `instead`. Ask, and do not propose it. `speclift validate --stage declare` refuses a
delegated signature, a missing name, reason or `instead`, and the declaration itself while the
port holds a baseline. Each of those refusals names no contract, so it bears on every contract:
no move starts or closes while it stands.

## Do not

- Do not answer a decision yourself and present it as settled. Propose, and mark
  it as needing the person's answer.
- Do not soften a refusal from `speclift validate` by filling in a plausible value.
