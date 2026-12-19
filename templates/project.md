# Port: {{name}}

> The declared half of the specification. A person writes this and approves it.
> The framework never edits it. Recording a deviation is an amendment to this
> file, and that cost is the point: it makes a deviation deliberate rather than
> incidental.
>
> Everything here is decided **before** any result from the target is seen. A
> bar chosen after looking at the output is not a bar, it is a description of
> what you got.

## Source

- path: {{source}}
- pinned at: [NEEDS DECISION: the commit, tag or build the port is checked against]
- frozen: [NEEDS DECISION: the date the source stopped changing]
- runnable: [NEEDS DECISION: can it be run off-production against arbitrary inputs, safely? yes or no]
- oracle class: [NEEDS DECISION: 1 runnable source, 2 recorded observation, or 3 read source]
- oracle class reason: [NEEDS DECISION: why it is not class 1. Required below 1, so a later reader can tell "we could not" from "we chose not to"]

**On the oracle class.** It decides how much every claim in the evidence is
worth, so it is declared here rather than assumed.

| Class | The oracle is | What you can do | What you cannot |
|---|---|---|---|
| 1 | The source, run on demand | Probe it with new inputs, replay, re-verify | |
| 2 | A recording of what it did | Compare against what was captured | Ask it a new question, except inside a probe allowance declared below |
| 3 | A reading of the code | State a claim | Call it an observation |

Frozen means the code stopped changing. It does not mean the system was
switched off. A frozen source that still serves users keeps producing real
examples right up to cutover, and a capture taken once in month one is testing
a system nobody uses by month nine.

## Probe allowance

Whether the port may send the source requests it chose, and within what limits. A probe
touches a running system, so what may be sent is declared here before anything is sent, and
only a named person approves it. A delegated signature is refused.

- allowed: no

_To allow probing, replace the line above with these five:_

_`- address: <the one address probes are sent to>`_

_`- may send: <exactly what may be sent: the operations, the methods, the limits on their arguments>`_

_`- never send: <what may never be sent>`_

_`- contracts: <the contracts a probed case may be recorded for, comma separated>`_

_`- approved by: <the name of the person who approved it>`_

_With an allowance, a question a builder or a verifier has about the source that the
allowance can answer is answered by sending the probe and saving the answer whole, and
nothing outside the allowance is ever sent. It is a bound on what may be sent, not a list of
requests already made: within it, new questions may be asked. Without one, nothing is sent,
and `speclift validate` accepts no case recorded from a probe. The oracle class above stays what
the source is: an allowance on a source that cannot be run on demand does not make it class 1._

## Target

- path: {{target}}
- ignore: none
- architecture: [NEEDS DECISION: path to the target architecture document]

_`path` is where the app is. `.`, the default, is this repository's root: the app's `src/` and
its manifest sit beside `speclift/`. Nothing inside the target that is not the app is read,
copied or restored: the record, the declared source, the `speclift`
package when it is pinned inside, the agent command directories, version control and
`node_modules`. The app's own dot
files, such as `.gitignore`, stay the app's, though the scan for gap markers and the mandate's
rules skips every name starting with `.`. Under `ignore`, list the other names at the top of
the target that are not the app, comma separated, such as `docs, bin, dist`: plain names, and
never a folder the target mandate says holds the app's code. A subtree such as `target` works
too, and then nothing beside it needs listing._

The architecture is the one input this framework does not contain. Every brief
and every structural rule below is derived from it. Without one there is
nothing to generate and nothing to check conformance against.

## Why, and what done means

[NEEDS DECISION: what forces this port, in one paragraph]

Done means, as numbered criteria a scope decision can cite.

### DM-1

- statement: [NEEDS DECISION: something measurable]

_If the driver is evolvability rather than a blocked feature, done is the three
measures in `speclift/evolvability.md`, taken on the source **before anything moves**
and on the target at the gate. The baseline cannot be taken afterwards._

_A port with no completion test runs until people get tired of it._

## Source identity

_Whether the code you hold is the code that is deployed._

_Every other question in this document assumes this one is settled, and on a real legacy
service it frequently is not. A repository can be a branch, an older deployment, or a
different service with a similar name, and nothing about reading it would tell you._

_Count the operations the published interface declares, count what the source
implements, and reconcile the two. Three buckets, each meaning something different._

- published operations: [NEEDS DECISION: how many the published interface declares]
- source operations: [NEEDS DECISION: how many the source you hold implements]
- in both: [NEEDS DECISION]
- published only: [NEEDS DECISION: callers can call these and the source cannot answer them]
- source only: [NEEDS DECISION: the source implements these and no caller can reach them here]
- identity: [NEEDS DECISION: confirmed, assumed, or contradicted]
- evidence: [NEEDS DECISION: for confirmed, what confirmed it. For assumed, what you looked for and did not find]
- published only disposition: [NEEDS DECISION: stale repository, another deployment, or withdrawn operations. Required when the count is above zero]
- source only disposition: [NEEDS DECISION: dead, reachable another way, or a partial interface. Required when the count is above zero]

**The framework does not infer the verdict.** It states what the arithmetic is consistent
with and refuses a verdict the arithmetic contradicts unless the evidence says why. A
`contradicted` identity stops the port at `assess`, because every contract derived from
code nobody runs describes a system nobody runs.

## Immovable dependencies

_What the source needs and nobody can read: a binary with no source, logic living in
the database, an absent assembly, a licensed component._

_On a legacy service this is where most of the behaviour lives. Each one forces a
decision before a plan exists, because the alternative is that the first build failure
is the discovery mechanism._

### DEP-1

- what: [NEEDS DECISION: what it is and what behaviour lives inside it]
- disposition: [NEEDS DECISION: moves, stays, pinned, or rewritten]
- version: [NEEDS DECISION: required when pinned, or nothing knows what was pinned]
- ceiling: [NEEDS DECISION: the strongest oracle class a contract touching this may claim. A dependency nobody can read cannot be observed through]

_Delete this block if the source needs nothing that cannot be read, and say so._

## Scope

Write **Stays** and **Deleted** first. They are shorter, they are higher value,
and they do not get written at all if Moves is written first.

A list is answered by naming what belongs in it, or by one bullet beginning
`none` with the reason nothing does. A blank list is not an answer: blank and
deliberately empty are different, and only one of them means somebody looked.

**Anything not moving cites a done-means criterion**, as `DM-n`, or says
`no criterion` and means it. A scope that is internally coherent can still defeat the
reason the port was started, and nothing else here would notice.

**What stays or is deleted names who decided it.** Each entry ends `Decided by <name>.`
Neither is checked against anything, so only a person leaves a behaviour out of the port,
and a delegated decision is refused. An agent proposes the entry and does not write it.

### Stays

_What is deliberately left behind, wrapped or retired. Wrapping a stable,
rarely-changed part and leaving it there is frequently the cheapest correct
answer._

- [NEEDS DECISION: what stays, or a bullet beginning "none" with the reason nothing does]

### Deleted

_What goes away entirely. The most valuable outcome of a port is often deleting
something and finding nobody noticed._

- [NEEDS DECISION: what is deleted, or a bullet beginning "none" with the reason nothing is]

### Superseded

_Behaviour that goes away because **the target already provides it**. Users still
get it, from somewhere else._

_Not the same as deleted, where nobody lost anything, and not the same as stays,
where the source keeps serving it. A superseded behaviour still needs a check, and
the check points at the target's mechanism rather than at ported code. Name that
mechanism beside each entry._

- [NEEDS DECISION: what the target already provides and by what mechanism, or a bullet beginning "none" with the reason]

### Moves

_One line per contract id, matching a file in `speclift/contracts/`._

- [NEEDS DECISION: the contracts that move]

## Priority

_What you want done next, in order. **Three at most.**_

_The limit is the point. A ranking built on an inventory that is still wrong is harder to
correct than no ranking, and the inventory is a guess until a few contracts have been
through the loop. Name the next three, and change the order of this list whenever you like. It orders
the work and says nothing a move is built against, so it is left out of the declaration's
version and changing it needs no amendment._

_`speclift next` reads this and reports the first one with no move yet, or the substrate it waits
for when that substrate is not ported._

- [NEEDS DECISION: the contract id, and why it comes first]

## Structural rules

From the target architecture. Each one is true or false, never a score. A rule
that needs judgement is a badly written rule.

Every rule states how anyone would tell. A rule nobody can evaluate is prose,
and prose guards nothing, so the framework refuses when no rule here says how.

### INV-1

- statement: [NEEDS DECISION: what must always be true]
- how checked: [NEEDS DECISION: the command, the grep, or the review question. Say "prose" if nothing can evaluate it, and then add a rule that something can]
- forbids: [NEEDS DECISION: a pattern matching recorded source behaviour this rule rules out, or delete this line if it rules out nothing]

**On `forbids`.** It is how a contradiction between the source and this rule
surfaces when the scope is declared rather than on the third failed attempt. You
write it because you know what your rule rules out, and no amount of reading a
scenario would tell the framework.

Every match becomes a conflict, and a conflict has to resolve into one of four
things before the declare stage passes: a declared break naming this rule, a
supersession, a scope change, or an amendment to the rule. A conflict can only be
found where behaviour was recorded, so silence here is silence and not agreement.

**Each rule is also calibrated against the code already in the target.** A
convention that the target's own code breaks is either wrong, or a bar new code is
held to and old code is not. Both are decisions. `speclift rules calibrate` records
which.

**Target conventions belong here too.** Naming, structure, how a test is written, how
much commenting is wanted: they are rules the ported code must satisfy, which is what
this section is. They are not kept separately, because a convention and an invariant
are checked by the same gate and split into two lists only one of them gets read.

**Nothing here assumes a language.** The source and the target can be any pair. Write
each rule in the target's own terms.

### INV-2

- statement: Doc comments appear on declarations only, one or two sentences each. No
  module-level essays, no commentary restating the code.
- how checked: review the diff of any ported unit for a comment block longer than
  three lines, or for a comment that names no declaration.

_An example, and an editable one. Replace it if the target wants something else. The
point of having it here is that the rule travels with the port rather than with the
framework._

## Evolvability targets

_How many places may change for each kind of evolution, in **this** target._

_The framework has defaults and no standing to enforce them. It does not know your
architecture and you do. A kind left out takes the default, and the framework says the
number was its own rather than pretending it was yours._

_A number looser than the default needs a reason, because a bar moved without one is a
bar nobody can review. A number tighter than the default needs none._

_`signed` is optional: a person's name, or `delegated: <policy>` when the number was set
under a policy rather than by a person. The pack never reports a delegated one as yours._

| kind | places | why | signed |
|---|---|---|---|
| adding | [NEEDS DECISION: how many working things may be edited to let a new one in. The default is 0] | | |
| extending | [NEEDS DECISION: how many places a local extension may touch. The default is 1] | | |
| inserting | [NEEDS DECISION: how many places may change when a step goes into a path. The default is 1] | | |
| rebuilding | [NEEDS DECISION: how many questions a person may have to answer to rebuild a closed contract from its record alone. The default is 0] | | |

## Evolvability baseline

Whether the baseline was taken on the source. The baseline is the number this target is
compared against, and it can only be taken before anything moves.

- taken: yes

_A port may reach the gate without one, and then it cannot take it. Only a named person
declares that, with the reason and with the completion test that stands instead. A
delegated signature is refused. Replace the line above with these four:_

_`- taken: no`_

_`- signed: <the name of the person who decided>`_

_`- why: <why no baseline exists, and why none can be taken now>`_

_`- instead: <the completion test this port is measured by instead>`_

## Insertion points

_A named place a step may be inserted later: a second adapter, a fallback, a cache, a
guardrail._

_This is the third kind of evolution, and the only one that **cannot be
retrofitted**, because retrofitting a slot means touching every caller. It exists on
day one or it does not exist._

_Declare it, guard it with a rule, and prove it by inserting something and recording
how many places changed, against the target you set above. A slot nobody inserted into
is a claim._

_The framework asks for the measurement and does not say how to get it. Inserting a
stub is one way. Inserting the real thing when you build it is another, and a better
one: a stub put in beside a stub measures the wiring and says nothing about the slot
holding something that works. The measurement records what it went in beside._

### SLOT-1

- what: [NEEDS DECISION: what may be inserted here]
- where: [NEEDS DECISION: the one contract every call goes through]
- unchanged: [NEEDS DECISION: what must not change when something is inserted]
- guarded by: [NEEDS DECISION: the rule id that keeps callers out of the slot]

_Delete this block if nothing will ever be inserted, and expect to regret it._

## Fidelity floor

_What must survive the move, stated as **correctness rather than mechanism**._

_The framework does not choose a representation, so it cannot refuse one on its own.
What it holds is the floor, and a refusal when a declared break breaches one without
saying so._

### FF-1

- statement: [NEEDS DECISION: what must survive, without naming how]
- note: [optional]

_Delete this block if nothing needs stating, which is rare._

## Acceptance

What counts as agreement between the source and the target, stated before any
result is seen.

[NEEDS DECISION: for each kind of contract, which observed fields decide
agreement. Status and body? Headers? Error text? Ordering? Timing band? Name
them. A comparison that checks only successful responses is testing the half of
the system nobody depends on.]

Behaviour that varies legitimately between two runs is **not scored here**.
There is no settled way to measure how far one non-deterministic answer is from
another, and a framework that pretended otherwise would be decorating a guess.
Declare such a contract as varying, and hold decisions about it instead.

## Held-back partition

Whether this port holds cases back. A held-back case is kept out of every brief, sealed,
and opened once at the gate. It is the only measure of whether the build was fitted to the
cases it was shown.

- used: yes

_A port may go without one, and only a named person decides that, with the reason. A
delegated signature is refused. Replace the line above with these three:_

_`- used: no`_

_`- signed: <the name of the person who decided>`_

_`- why: <why this port goes without the measure>`_

_Nothing is then held back, sealed or opened, every case is in a brief, and the gate and the
evidence pack say that no held-back measure exists and who decided that. Decide it before
anything is sealed: a sealed set cannot be declared unused afterwards._

## Declared breaks

Behaviour that must **not** be preserved, declared before the port starts.

Without this, a security fix looks like a parity failure, and the bar moves
after the first numbers arrive. The checker expects a difference here.
Reproducing the old behaviour is a failure, not a pass.

### BRK-1

- contract: [NEEDS DECISION: which contract]
- what: [NEEDS DECISION: the behaviour that must not survive]
- why: [NEEDS DECISION: why it must not]
- expect: [NEEDS DECISION: the difference you expect to see, and on which inputs]
- addresses: [NEEDS DECISION: the rule ids this break resolves, comma separated, or none]
- breaches: [NEEDS DECISION: the fidelity floor ids this knowingly breaches, or none. The framework cannot detect a breach, so declaring one is what makes the floor load-bearing]
- covers: [NEEDS DECISION: every check id whose behaviour this break says must not be preserved, or none when the break is structural only. Named rather than left to the pattern match: a check the pattern excuses and the declaration does not name is still on the behaviour bar, and the brief then says preserve it and break it in the same document]
- signed: [NEEDS DECISION: the name of the person who decided the break. Only a person signs one, never a delegation]

_Delete this block if nothing is being broken on purpose. Leaving it unanswered
stops the port._

_`signed` names the person who decided the break. Only a person signs one: a break departs
from what the source was seen to do, so an agent may propose it and never sign it, and
`delegated: <policy>` is refused here. That an input is not in the captures is no reason for a
break: a capture is a sample._

## Substrate

Shared, and not independently revertible. Money and rounding, identity, time,
the error taxonomy, a password hash, the meaning layer.

Substrate is ported **before** any contract that depends on it. Its changes are
a version bump and a re-check of every dependent, never a local fix, because a
single substrate defect otherwise surfaces as a dozen unrelated contract
failures and teaches the wrong lesson a dozen times.

Each substrate is ported as a contract of the same id: `speclift contract add <id>`,
listed under **Moves**, so its own move goes first. `speclift move new` refuses a
contract whose substrate moves and is not archived yet. A substrate the source
keeps is listed under **Stays** instead. A substrate with neither is refused at `declare`,
since nothing would port it.

### `{{substrate_example}}`

- why: [NEEDS DECISION: why it cannot be independently reverted]
- version: 1

_Delete this block if there is none, and say so here._

## Working rules

_How this port runs. These belong to the framework, not to the target, and they are
the same whatever the two languages are._

- One contract per move. One owner per move. No agent marks its own work, or a
  peer's work, as passing.
- Three attempts, then revert to clean and escalate.
- Rebuild from the brief, never patch a failed attempt.
- A fix may not change another contract. When it needs to, that is an escalation.
