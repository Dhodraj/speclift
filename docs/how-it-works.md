# How it works

Plain language, seven pictures, no prior reading needed.

> **This describes the method. The framework is narrower.** Read
> [`how-the-flow-works.md`](how-the-flow-works.md) for what the tool in `src/`
> actually does, stage by stage.
>
> Three differences worth knowing before you read the pictures. **Source identity
> comes first:** before anything is frozen, the published interface is reconciled
> against the source you hold, and a contradiction stops the port at `assess`. **A
> capability is optional:** a contract is the unit of work, and a service whose
> callers you do not hold has no discoverable capabilities, so the loops can be
> entered at a contract. **Cutover is refused:** the pictures show it because the
> method includes it, and the framework will not automate it, because it has no
> idea what your traffic looks like.

If you only look at one picture, look at this one. Everything below it is the
same story, one piece at a time.

![The whole process on one page](../diagrams/migration-process/master-the-whole-process.svg)

The specification sits across the top because everything depends on it. The
work sits underneath. Two arrows carry the idea: the specification **drives**
every step downward, and every failure **grows** it on the way back.

---

## 1. What this actually is

It is spec-driven development. You write down what the software must do, and
that written-down thing is what every piece of work is checked against. The
spec is the durable artefact. The code is derived from it.

One thing here is not like the usual version.

![Normal spec-driven development compared with this one](../diagrams/migration-process/0-spec-driven.svg)

In the usual version, people write the spec first, and then build. You cannot
do that here, because the spec you need is already inside a running system that
nobody wrote down. So the spec has to be **mined** from that system rather than
authored, and it **grows on every failure** rather than being finished up front.

That gives one rule worth remembering: a failed attempt is never wasted,
because it always makes the spec bigger. The spec is the main thing this work
produces. The ported code is the easier half.

---

## 2. The shape of the whole thing

![Setup once, then three nested loops, then the gate](../diagrams/migration-process/1-the-shape.svg)

Setup runs once. Then three loops, one inside another. Then a gate that is not
a loop at all, because you go through it once and cannot come back.

The loops are nested, not side by side. That matters:

- Nothing in Loop 2 starts until Loop 1 chose it.
- Nothing in Loop 3 runs except on a change Loop 2 made.
- Nothing reaches the gate until every loop has finished.

They run at different speeds. Loop 3 takes seconds. Loop 2 takes hours or days.
Loop 1 runs once per capability.

---

## 3. Capability, contract, and seam

These three words carry most of the method, so it is worth being exact.

A **capability** is something the product promises a person. "Renew a loan for a member."
"Tell a member what they owe." It is written in the language of the user.

A **contract** is a named boundary in the code, with a defined input and a
defined output, that can be checked on its own and undone on its own.

The difference is the whole problem. Think of a house. "Hot water in the
bathroom" is a capability. The pipe joint you can actually shut off and replace
without touching the rest of the house is a contract. You cannot replace a
capability, because it has no edges. You can only replace a contract.

**One capability holds many contracts.** That is why Loop 1 picks a capability
and Loop 2 works on contracts.

### The seam

A **seam** is the place you can cut. Characterization sorts every capability
into one of three classes:

- **Clean seam**: a boundary already exists in the code. Cut straight into
  contracts.
- **Seam introducible**: the behaviour is spread across shared code, but an
  abstraction can be added that moves no behaviour. Add it first, prove nothing
  moved, then cut.
- **No seam**: two capabilities share state and can never be separated. This
  is an escalation. A person either groups them into one larger contract or
  defers them.

This is the answer to "can a contract always be cut from a capability?" No. Do
not assume it can. This failure is a **coupling leak**:
one capability gets split into two that can never actually be separated.

### What "frozen" means

Because of the middle class, frozen cannot mean "no code changes". It means
**no behaviour changes**. Adding an abstraction layer that leaves behaviour
untouched is allowed, and the parity test is the instrument that proves nothing
moved. Under the stricter reading the method would fail on most capabilities.

---

## 4. Loop 1, the capability loop

![The capability loop](../diagrams/migration-process/2-loop-1-capability.svg)

**What starts it:** the last capability finished. Not a date, not a weekly
meeting. A week carries no information. A capability closing does.

**What it owns:** choosing what gets built, and deciding whether to keep going.

Each time round it asks three questions:

1. Is the gap closing, and how fast?
2. Is the frozen code still what the business wants, or has the business moved
   on while it sat there?
3. Which capability is next, and how does it split into contracts?

It picks **one capability at a time**. That looks slow and it is deliberate. A
ranking built on a wrong inventory is harder to correct than no ranking at all,
and the inventory is a guess until a few capabilities have actually been
through the loop.

The output is a **contract set**: the capability cut into contracts, in
dependency order. Whatever the others sit on closes first. Everything
independent runs at the same time.

---

## 5. Loop 2, the contract loop

![The contract loop](../diagrams/migration-process/3-loop-2-contract.svg)

**What starts it:** Loop 1 handed it one contract.

**What it owns:** building that contract, and proving it.

The path is short. The contract, its observed behaviour and the matching
template get assembled into one markdown brief. An agent reads the brief and
builds. Three checks run. If all three pass, the contract closes.

**Many of these run at once.** Contracts are independent by construction, not
by luck: a fix is not allowed to change another contract. If it needs to, that
is an escalation rather than a bigger fix.

**Three attempts, then it stops.** Attempts one and two rebuild from clean, and
the counterexample joins the spec permanently. After the third, the work is
reverted and a person looks at it. An agent that keeps trying produces a patch
that fits the test and nothing else.

---

## 6. Loop 3, the guard

![The guard loop](../diagrams/migration-process/4-loop-3-guard.svg)

**What starts it:** any change at all.

**What it owns:** a fixed list of rules that are true or false.

Examples: only the loans module writes to the loans table, and the web layer never builds SQL.

The guard never scores anything and never gives an opinion. It accepts or it
rejects. That is why it can run in seconds and needs nobody watching it.

---

## 7. The life of one contract

![One contract from chosen to closed](../diagrams/migration-process/5-life-of-a-contract.svg)

A straight line, with three ways off it: rebuilt, escalated to a person, or
closed. Whichever happens, the spec ends up bigger than it was.

---

## 8. The checks, and the two parity tests

Three checks run on every candidate, and a contract closes only when **all
three** have passed. Not any one of them.

| Check | Question | Answer shape | Speed |
|---|---|---|---|
| **Guard** | Did it break a structural rule? | Yes or no | Seconds |
| **Conformance** | Did it follow the template? | Yes or no | Fast |
| **Behaviour** | Does it still do the same thing? | A score inside a band | Slow |

Only the behaviour check is scored, because behaviour is not binary.

### Tuned and held out

The parity test is split in two, and the split is the point.

- **Parity Test: Tuned** grows constantly. Every counterexample found during a
  failure joins it and never leaves.
- **Parity Test: Held Out** is a reserved slice that is **never tuned against**
  and is opened once, at the gate.

Without the held-out slice you would be marking your own homework. Test only
against what you have been correcting against, and you end up matching the
test rather than the behaviour. Studying the exact exam paper gets you a good
mark and teaches you nothing.

### Calibrate before you trust

Every check runs against the **Source Code** first, before it is ever pointed
at the new code. A check that fails on the code it was derived from is a broken
detector, not a finding. This costs almost nothing and it is the difference
between a real failure and a false one.

---

## 9. Where the templates and the gap rate come from

This is the part that looks circular at first. You need templates to build, but
templates come from knowing what a good build looks like, which you only learn
by building.

It is not circular, because **the thing you bootstrap is the check, never the
builder**. Every system that starts from nothing works this way. A chess engine
that learns from self-play starts with the rules, not with example games. A
synthesiser that generates programs from counterexamples starts with a
verifier, not with a seed program. Manufacturing qualifies the gauge before it
trusts the measurement.

So calibration does three things, all automatic, none by hand:

1. **Characterization.** Agents read the Source Code and the recorded evidence,
   and produce the capability list, the seam class of each capability, and the
   behaviours nobody wrote down. Evidence means whichever sources you have, not
   captured traffic specifically: `speclift discovery ladder` lists twenty rows (nineteen named sources plus `other`), and
   seventeen of them need nothing running.
2. **Template generation.** Agents derive the templates from the target
   architecture, which is a document you already wrote. Templates restate
   something that exists. Nobody authors them.
3. **Detector calibration.** Every check runs against the Source Code, as
   above.

### The gap rate

The gap rate is contracts closing per capability, and how fast.

**It does not exist on day one, and that is fine.** A rate needs at least two
measurements. Zero closed contracts gives you no rate, and reading that as zero
would make a cold start look identical to a stall.

So the rate is **undefined** until three contracts have closed, and undefined
is not zero. The denominator does not wait on it: characterization counts the
seams, which gives you contracts per capability before anything is built.

At the gate, the rate has to have reached zero **by arriving, not by stalling**,
and those look the same on a chart if you only track the gap.

---

## Where a person is needed

Four places, and these are meant to be the only four.

| | When | What they decide |
|---|---|---|
| **1** | A capability closed | Which contract is next |
| **2** | A new check is proposed | Whether to accept it, because a check is a change to the spec |
| **3** | Three attempts spent, or a capability cannot be cut | Re-cut the contracts, group them, or defer |
| **4** | Everything has closed | Whether to go through the gate |

Everything else runs without asking.
