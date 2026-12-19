# Target architecture: {{name}}

> The one hard input this framework does not contain. It is not a design and it
> is not a component diagram. It is a set of claims about what each part is
> responsible for and what must always be true, written so that a proposed
> change can be judged non-conformant against it.
>
> If a diagram and this document disagree, this document wins.
>
> **Written for whoever builds the target.** Every brief embeds this document verbatim,
> and the builder reads it with nothing else. Say everything in the target's own terms. Do
> not name this framework's files or commands: the builder cannot open them, and the
> framework warns when this document does.

**Captured answers.** Where this document says to serve a captured answer byte for byte,
name the capture by file, and put it under a heading that names the contract whose builder
serves it, such as `### The help page, for <contract-id>`. A heading may name several. That
contract's brief carries the capture whole; every other brief lists it by name and status line
only.

## The target mandate

> The engineer's decisions about the target. Every field is required before the bar is
> declared, and the section is signed by a person: an agent may propose it, and only a person
> signs it. Every brief carries it first, as the engineer's and not negotiable, and the rules it
> implies are checked on the target rather than taken on trust. A builder who cannot meet a line
> of it stops the move and says which.
>
> Answer each field in the target's own terms. For a hexagonal style name the layers `domain`,
> `application` and `adapters`. For a result error model name the result type, the one file
> that may throw, and what may throw there.

- signed: [NEEDS DECISION: the name of the person who decided this. Not a delegation]
- style: [NEEDS DECISION: the architecture style, such as hexagonal: a domain, an application
  layer holding the ports, and adapters, which alone touch the outside]
- layers: [NEEDS DECISION: each layer and its directory, as `<name> at <path>`, separated by
  `;`, such as domain at `domain/`; application at `application/`; adapters at `adapters/`]
- may depend on: [NEEDS DECISION: which layer may import from which, as `<layer> on <a>, <b>`
  or `<layer> on nothing`, separated by `;`, such as domain on nothing; application on domain;
  adapters on application, domain]
- ports: [NEEDS DECISION: for a hexagonal style, the path of the ports file, inside the
  application layer. The path and nothing else on the line: it is written into the brief and
  into the command that checks the rule]
- error model: [NEEDS DECISION: how failure is expressed, such as result: every expected
  failure is returned as `Result<T, E>`, never thrown]
- result type: [NEEDS DECISION: for a result model, the type every function that can fail
  returns, such as `Result<T, E>`]
- throw helper: [NEEDS DECISION: for a result model, the path of the one file that may throw,
  and nothing else on the line]
- may still throw: [NEEDS DECISION: for a result model, what may still throw there, such as an
  invariant that cannot happen]
- type conventions: [NEEDS DECISION: how types are declared, such as type aliases for products
  and sums, an exhaustive `never` check over every sum, and no interface]
- language: [NEEDS DECISION: the language of the target, its name as the first word, then
  anything else about it, such as a mode or a version. The first word picks the checks that run
  on the target]
- stack: [NEEDS DECISION: the runtime, its version, and any framework or tool the target is
  built on]
- allowed dependencies: [NEEDS DECISION: the packages the target may import, each one's
  specifier in backticks, with its version where one is pinned, and anything else about it in
  words; or none. A specifier with no version allows any version. Nothing else may be added
  without asking]
- target state: [NEEDS DECISION: the state the target must reach, such as staging: it runs as a
  service there]
- staging means: [NEEDS DECISION: for a staging state, what staging is: where the service runs
  and what it is pointed at. Leave out for any other state]

## 1. Layers, and which may call which

[NEEDS DECISION: the layers or tiers, and the call direction between them. A
layer may call the layer below it and nothing else, or say what rule replaces
that one.]

| Layer | Holds | What it is for |
|---|---|---|
| | | |

## 2. What each part owns, and must never own

The second column is the useful one. A responsibility with nothing it is
forbidden to do is a label, not a boundary.

| Part | Owns | Must never own |
|---|---|---|
| | | |

## 3. The rules that must never break

Everything above is arrangement. These are the architecture. Each is true or
false. Each says how it would be told, because six sentences in a document
govern nothing when agents write the code.

1. [NEEDS DECISION: the first rule, and how anyone would tell]

## 4. How the system is meant to grow

Evolution is a property the architecture either has or does not have. It sorts
into three kinds that demand different things, and the third is the only one
that cannot be retrofitted.

**Adding something new.** How many working things have to be edited to let the
new one in? Target zero. Demands isolation.

**Extending something that exists.** Can it be extended without reading all of
it and without a rewrite? Target a local change. Demands that the thing was
built open, which is a property of each part rather than of the architecture.

**Inserting into a path.** A fallback, a cheap first pass, a guardrail, a
router, a cache. Can a new step go in front of an existing one without touching
either? Target one place changes. Demands an **adapter slot**: one contract,
identical either side.

An adapter slot has to exist before the things that use it. Retrofitting one
means touching every caller, and with agents writing the code there will be
many callers with many habits by then. It also collapses work: once a path is a
slot, fallback, routing, caching and guardrails stop being four features and
become four adapters in a slot that already exists.

- named insertion points, and therefore required: [NEEDS DECISION]
- candidates, not yet required: [NEEDS DECISION: leave these as candidates until
  somebody names the specific step they want to insert. A slot nobody asked for
  is speculative generality wearing a pattern's name.]

## 5. What stays stable while everything else changes

- [NEEDS DECISION: the responsibilities, the ownership lines, the call
  direction and the rules. Not the folders, not the technology, not the code
  layout.]

## 6. How code and tests are laid out

What a builder needs to put a file in the right place and have it accepted, and
would otherwise guess.

- where source files live, and how they are named: [NEEDS DECISION]
- how types are declared, beyond the target mandate's type conventions: [NEEDS DECISION:
  anything the mandate leaves to this document, or none]
- where tests live, and how a test file is named: [NEEDS DECISION]
- the test runner and assertion library, and whether a test may use anything the
  code may not: [NEEDS DECISION]
- the formatting, linting and compiler settings, and the one command that runs all of
  them with the tests: [NEEDS DECISION]. They leave out a file the builder did not write: a
  report named `CONFIDENCE.md` is written at the target's root by the tooling that governs the
  port, in its own layout, and the command has to pass with it there
- the dependencies: the target mandate names those allowed. Where each may be used, if not
  everywhere: [NEEDS DECISION]
- how to run the target for a check, with its real dependencies rather than test doubles:
  the command, the settings it needs, and what it must be pointed at: [NEEDS DECISION]

## 7. What an operator and a caller see outside the operations

Each of these is observable, so a builder who is not told picks one, and the pick becomes
behaviour nobody decided. Write "as the source does" only where the source's behaviour is
recorded.

- the log: where it goes, one line per what, and in which format: [NEEDS DECISION]
- the configuration: its file and shape, what has a default, and whether a missing or
  invalid setting stops the service at startup or fails the call that needs it:
  [NEEDS DECISION]
- requests no operation owns: another path, another method, a query string nobody expects,
  a preflight from an origin that is not allowed. The status and body for each:
  [NEEDS DECISION]
- response headers besides the content type: caching, length, CORS, anything the source
  sends: [NEEDS DECISION]
- connections to each dependency: pooled or per call, how many, and the timeouts:
  [NEEDS DECISION]
- the runtime permissions the service needs, named exactly, and the address it listens
  on: [NEEDS DECISION]

**And this document has to be falsifiable by delivery.** If shipping keeps
being harder than it predicts, the document is wrong, not the team.
