---
description: Mine contracts, seams and substrate from the source system. Produces contract stubs, not a plan.
argument-hint: [area or path to start from]
---

# Characterize

You are finding out what the source actually is. You are not designing the
target and you are not deciding what moves. Both come later, and doing either
now contaminates this.

Run `speclift contract list` first to see what already exists. Add to it. Do not
start again.

## Work from the outside in

Start from what a caller can observe, then work inward. Do not start by reading
the source tree, because the source tree will hand you its own decomposition
and you will write it down as though it were intent.

A thing with no external observer is an implementation detail. It does not get
a contract document.

## Five ways the source leaks into what you write down

Name them as you go. Each one produces a plausible document that is wrong.

- **Boundary.** You will inventory what is easy to name, not what is true.
- **Granularity.** Your contracts will be the size of the source's files,
  because that is the grain you read them at.
- **Coupling.** Two things that share state get written as one, or one gets
  split into two that can never actually be separated.
- **Vocabulary.** The source's names become the target's names. If the source
  called something a report because a model emitted that word, the target grows
  a report concept nobody needed.
- **Omission.** Behaviour with no name in the source gets no entry: timeouts,
  retry semantics, ordering, idempotency, partial-failure shape, the exact text
  of an error somebody's script parses. This is the dangerous one. These are
  precisely the behaviours people depend on and nobody writes down.

## Three units, and one of them is usually missing

**Contract.** A named boundary with a defined input and output, verifiable on
its own and revertible on its own. This is the unit of work.

**Capability.** What the product promises someone outside it. It decides what
is worth doing, not what moves. A capability has no edges, so you cannot cut
along one.

**Capability is optional here.** On a legacy service the callers are often not
available, and there may be nothing that tells you what business promise an
operation serves. Say so and carry on with contracts. Do not invent capabilities
to fill the section, and do not block on discovering them.

**Substrate.** Shared, and not independently revertible. Money and rounding,
identity, time and timezone handling, the error taxonomy, a password or token
transform, the meaning layer. It is not a capability, because nothing outside
observes it directly, and it is not an ordinary contract, because everything
depends on it.

Substrate is the unit that is hardest to find and the one that hurts most when
missed: a single substrate defect surfaces as a dozen unrelated contract
failures, and treating it as a dozen counterexamples teaches the wrong lesson a
dozen times.

## Classify every seam

- **clean** a boundary already exists in the code. Cut straight into contracts.
- **introducible** the behaviour is spread across shared code, but an
  abstraction can be added that moves no behaviour.
- **none** two things share state and can never be separated. This is an
  escalation. A person groups them or defers them. Record that, do not solve it.

Frozen means no **behaviour** change, not no code change. Adding an abstraction
that leaves behaviour untouched is allowed, and a comparison is what proves
nothing moved.

One warning on `introducible`: introducing a seam inside shared code touches
everything else that uses that code, and the comparison that is supposed to
prove nothing moved is weakest exactly there. If you cannot name what else
would have to be compared, the seam is `none`, not `introducible`.

## Ask what a person wants to write

Some of this is not an agent's to write, and the engineer decides which. Business
rules are the usual case: a refusal policy, a rounding rule, a pricing table, an
entitlement check. They read as ordinary code and an invented one is indistinguishable
from a real one afterwards.

Where you suspect that, say so and propose a **gap**. A gap names what belongs there,
why a person owns the rule, and where in the source to work from. The builder still
builds it complete, on the most likely behaviour, and records it as a confidence item;
the gap is what keeps that item scored low until the person who owns the rule confirms
it. The source reference is not optional: a gap with nowhere to look sends the builder
and that person hunting, which is the work the gap existed to save.

The engineer's answer settles it. If they say a region is theirs, it is theirs, and
nothing later reopens that.

## What to produce

For each contract you find, run:

```
speclift contract add <id> --name "<name>" --operation "<operation>"
```

Then fill its **Boundary** section, and list its source paths as the next section
says. Leave recorded behaviour to `/speclift:observe`. Leave the seam decision in if you
are confident and mark it open if you are not.

## List the paths through the source

One scenario per contract is not a measure of anything. A port can reach its gate
with a handful of checks where a careful run of the same source would record many
more. So each contract lists the paths through the source for it, every case
names the paths it covers, and what is left over is refused or carries a reason.

Once a contract's boundary is written, read the source for it from its entry point to
every way out, in order, and list each path you pass:

```
speclift contract path <id> --where <file>:<lines> --what "<what the path is, in one line>"
```

Where the source is one file, `<file>` is that file's name,
or its path as written from the port's directory.

| A path is | Look for |
|---|---|
| a branch taken, and the same branch not taken | each side of every condition, and every arm of a choice among several, the default included |
| a loop that runs no times, and one that runs many | an empty input, an empty result, a list of one and of several |
| an exit | every return, and every place the answer is written or the request is ended |
| an error or catch path | every handler, and every call that can fail where nothing catches it |
| a call into a dependency | the database, a library nobody holds the source of, the clock, a file, another service |

One entry per path, not one per operation and not one per line. A helper the operation
calls is followed when only this contract uses it. One that several contracts share is
substrate or a contract of its own, and its paths are listed there.

`--where` is the file and the lines, written as the source has them, so that a reviewer
can open each entry. The command gives the path its id, `P-1`, `P-2` and so on, and
refuses a file that is not in the declared source or lines the file does not have.

**The list is checked.** `speclift validate --stage declare` refuses a moving contract that
lists no path, a path no live case names, a case that names a path the list does not
hold, and a path whose file or lines are not in the source. `/speclift:observe` records the
cases. Where no case can be recorded for a path, say why as you list it, or afterwards:

```
speclift contract path <id> --where <file>:<lines> --what "..." --not-covered "<what stops a case being recorded>" --who <name>
speclift contract path <id> <P-n> --not-covered "<what stops a case being recorded>" --who <name>
```

A path listed in error, twice or on the wrong contract, is withdrawn with the reason. So is a
stated platform path once it is captured, before you list it again with the capture:

```
speclift contract path <id> <P-n> --withdraw "<why it is not a path of this contract>"
```

Its row and id stay, and the gate lists it with the reason. Do not withdraw a path because no
case can be recorded for it: that is what `--not-covered` is for.

Whoever decides the gate reads that reason, in `speclift status` and in the evidence pack.
A path is in the source, so it is behaviour: "out of scope" and "not needed" are not
reasons. A reason says what stops anybody seeing what the path does. A capture set is a sample. That an input is not in it is no reason to leave a path without a
case, and no reason for a break: what a sample lacks still happens.
A path in the source can always get a case read from its lines. Going without a case is a
person's decision, named with `--who`, because a path with no case is left out of what is
built: the brief carries cases and never paths.

`speclift contract paths <id>` prints the list with what covers each entry.

### What the platform answers is a path too

Some of what a caller gets is in no source file, because the platform that hosts the
service produces it: a generated help or index page on the service address, a generated
service description, what the protocol layer answers to a malformed request, an unknown
operation, a wrong method or an unsupported version, the shape of an error raised before
any of the source runs, the headers the host adds. A port deleted its source's
generated help page, a bare GET on the service address, by calling it "not an operation".
No contract owned it, so nothing recorded that it was gone.

So list what the platform answers beyond the operations, as paths of whichever contract
owns the surface a caller reaches it on. Where several operations share one address, that
is the contract that owns the transport, or the first one the declaration moves. Its place
is the platform and what provides it, and it carries the evidence that the behaviour
exists:

```
speclift contract path <id> --where "platform: <what provides it>" --what "<what the caller gets>" \
  --evidence "capture <file>"
speclift contract path <id> --where "platform: <what provides it>" --what "<what the caller gets>" \
  --evidence "documented <where the platform's own documentation says so>"
speclift contract path <id> --where "platform: <what provides it>" --what "<what the caller gets>" \
  --evidence "stated by <person>: <how they know>"
```

`capture <file>` names a saved answer in the port. `documented ...` is for behaviour
nobody captured, and says where the platform describes it. `stated by ...` is for behaviour
nobody captured and nothing documents, when a person knows the platform does it: the
engineer, say, who has seen the host answer that page. Only a person states it, never you,
and they say how they know. One of the three is required: the path is in no file, so
something has to show the platform does this. Prefer a capture whenever you may send a
request, then the documentation; a statement is the weakest of the three, and no case can be
recorded for a stated path until it is captured.

A platform path is a path like any other. It needs a case naming it, and that case is
then a check on the contract. A stated one is the exception: `speclift` refuses a case that names
it, so it goes not covered with the person who decided that, until it is captured and listed
again. The target may differ from it only under a declared break,
with its reason, and the behaviour goes away only with a contract the declaration deletes.
"Not an operation" is not a decision about it, and neither is leaving it off the list.

**What the list does not prove.** You write it, so you can miss a path, and nothing
here can tell that you did. The check makes the list something a reviewer can hold
against the code. It does not make it complete. The verifier of each move reads the
source again and records what the list missed, so list what is there, not what is easy
to cover.

While you are here, note anything that looks like it crosses contracts: a shared
clock, a lock, a rounding rule, a fixed retry count, an error taxonomy. Those
become scenarios marked `AFFECTS`, and they are the behaviours a port loses.

Then write, in your reply and not in a file:

1. The contract list, with a seam class each.
2. Anything you believe is substrate, and why it cannot be reverted on its own.
3. The three you would do first, and why. **Only three.** Do not rank the whole
   list. It will be wrong the first few times, and a ranking built on a wrong
   inventory is harder to correct than no ranking at all.
4. Everything you could not determine, said plainly as unknown. A confidently
   stated intent for something that was an accident is worse than a blank.
5. Anything you would propose as a gap whose rule a person owns, with the source
   reference you would put beside it.

## Do not

- Do not write anything into `speclift/project.md`. Scope is a person's decision.
- Do not record behaviour yet. A source path says where the code goes, not what it
  answers.
- Do not propose a target shape.
- Do not tidy, rename or fix anything in the source.
