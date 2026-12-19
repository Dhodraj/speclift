# Move {{number}}: {{contract}}

Attempt {{attempt}} of 3.

## The target mandate

{{mandate}}

{{context}}
{{rules}}
## The rule

{{move_rule}}

## When to stop

There is one stop. Everything else is built, complete.

**Stop the whole move** when two parts of this brief contradict each other, a case cannot be
satisfied as it is written, or the target mandate at the top cannot be met. Say which lines,
build nothing further, and report. Picking one side of a contradiction is a decision this brief
did not give you, and the mandate is never the side that gives way.

**Build the most likely behaviour** wherever this brief leaves behaviour undecided or
unrecorded: an undecided mapping, a region whose rule a person owns, or anything a caller, an
operator or a check could observe that no case, mapping or capture here settles. The most
likely behaviour is what the source observably does, and where nothing is observed, the
closest reading of the source and its platform. Never leave a placeholder that fails when it
is reached, and never a marker saying the work is unfinished. What you build is complete code.

Each such point is a **confidence item**. Put a short comment at it, in the target's own
idiom, holding `confidence: ` and the item's id, such as `confidence: C-3`. Number the items
`C-1`, `C-2` and so on, in order, unless the instructions you work under give each one its
id. List every item in your report under `## Confidence items`: where it is, as file and line,
what you built, what you based it on (`read` for the closest reading of the source, `platform`
for how its runtime, library or driver behaves, `default` for a choice with no evidence), and
what would confirm it.

Say of each item what it concerns. Most concern **the source**: what it does at a point the
record did not settle. Some concern **the target**: something the target adds that the source
never had, such as the path of a health endpoint or the shape of a log line that running as a
service requires. For those, name who must confirm the choice. They are reported apart, since
they say nothing about how faithful the port is.

A case whose expected result depends on an undecided point is built on the most likely
behaviour like everything else, and reported with the confidence item it depends on.

**One file at the target's root is not yours.** A report named `CONFIDENCE.md` is written there
by the tooling that governs this port, in its own layout, and written again whenever it runs. Do
not edit it, reformat it or delete it. From the first move, leave it out of the target's
formatter, its linter and any other check of the target's own that reads every file, by
whatever means those tools have. The target's verify command has to pass with that file there.

**Decide what nobody can observe.** Where this brief is silent on something no caller, no
operator and no check can tell apart, such as a file name, a helper's shape, an internal
type or where a module sits within its layer, choose, and list the choice in your report.
Ask in your report, and build the point as a confidence item meanwhile,
only where the answer changes what a caller receives, what an operator sees or has to
configure, or what a check measures.

## Who writes this

{{authorship}}

## What this contract is

{{boundary}}

## The rest of the service

{{scope}}

_Only this contract is yours to build. An operation that stays is still served by the source,
and the architecture says what the target answers for it. One that is deleted is not served at all. One that
moves is moved by its own brief, and until it is, the architecture says what the target
answers for it._

## The target this is built into

{{architecture}}

_This is the architecture the conformance check below is measured against. It says
what each part owns and must never own, and a result that works and puts something
in the wrong part fails conformance._

{{captured}}

## Mappings these cases depend on

{{mappings}}

## What the source does

{{held_back}}

A case describes the source, in the source's terms. Where it names something the source
used that the target replaces, a dependency or a construct a mapping above translates, it
is checked against what that mapping says the target uses instead. A case that names a
source construct no mapping above accounts for cannot be satisfied as written: stop the
whole move and say which.

A case is checked by a test. A test may supply what the target ships without, such as a
configuration row a mapping says is data rather than code, and nothing the case itself does
not state.

{{behaviour}}

## Counterexamples so far

{{counterexamples}}

## Substrate this depends on

{{substrate}}

_Shared, and not independently revertible. Do not change any of it while moving
this contract. A change here is a version bump and a re-check of every
dependent, not a local fix._

## Structural rules that will be checked

{{invariants}}

## Declared breaks

{{breaks}}

## Checks a break excuses

{{covered}}

## Done means

All three checks pass, not one and not two.

- **Guard.** No structural rule broken.
- **Conformance.** The result follows the shape the architecture above requires.
- **Behaviour.** It still does what the source did on every case above **except
  the ones a break excuses**, including every counterexample.

You do not mark your own work as passing. Build, then stop.

If three attempts are spent, the work is reverted and a person decides whether
the boundary, the shape, or the specification was wrong.

## Terms this brief uses

- **Scenario**, or **check**: a recorded case of what the source does. Each one is checked
  against what you build.
- **WHEN** and **THEN**: the input and the state it arrives in, and the answer the source
  gives, exactly.
- **PROVENANCE**: how a case was established. `read` means from the source's code, never
  run. `observed` means from the source running. `probed` means from inputs sent to the
  running source on purpose. `counterexample` means an earlier attempt got it wrong.
- **SOURCE**: which kind of evidence an observed case came from.
- **WHO**, **WHERE**, **WHY**: the caller the answer depends on, the host or environment it
  depends on, and why the behaviour exists if anybody knows. `unknown` is a real answer.
- **MAPPINGS**: the mappings, listed above, that a case depends on. The list above also holds every mapping declared against this contract, and every mapping a structural rule names, whether or not a case names it.
- **AFFECTS**: other operations the same case constrains, each named by its contract id: the
  operation's name in lower case, words joined by `_`, so `due_date` is
  `Due_Date`.
- **BINDINGS**: the wire surfaces a case applies to, such as one protocol of several. None
  listed means all of them.
- **ATTEMPT**: on a counterexample, which earlier attempt got it wrong.
- **Oracle class**: how far the recorded behaviour could be established. 1 means the source
  was run, 2 means recordings of it running exist, 3 means only its code was read. The
  higher the number, the more likely a recorded case is wrong at the edges.
- **Seam**: whether this operation can be moved on its own. `clean` means it can.
  `introducible` means a boundary has to be added first.
- **Substrate**: something several operations share, which cannot be changed for one of
  them alone.
- **Held-back cases**: cases a port may keep out of its briefs on purpose, and use at the end
  to check that the build was not fitted to the cases it was shown. "What the source does" says
  whether this port keeps any.
- **Target mandate**: the engineer's decisions about the target, at the top of this brief:
  its architecture style and layers, its error model, its type conventions, its stack and
  dependencies, and the state it must reach. Signed by a person and not negotiable.
- **Structural rules**: rules about the shape of the code, each true or false, checked on
  what you build. Each has an id such as `INV-1`. Those whose id starts `TM-` follow from the
  target mandate, and the target is read for each of them.
- **Declared break**: a behaviour of the source the target must not reproduce, decided
  before any result was seen.
- **Confidence item**: a point where this brief did not settle the behaviour, so you built
  the most likely one, marked it in the code and listed it in your report.
- **The gate**: the final decision on the whole port, taken once.
