# CLAUDE.md

Instructions for an agent working in this repository. Read
[README.md](README.md) for what the project is, and [docs/guide.md](docs/guide.md) for
the whole method and where the documents live.

## What this repository is

SpecLift, a porting framework: spec-driven porting of a legacy codebase, where the
specification is mined from the running system rather than written, and grows on
every failed attempt. TypeScript, four layers, zero runtime dependencies, Node 22.6
or later, `node:test`. Markdown is the only storage format.

`src/` and `commands/` are the framework. The tests run against
`test/fixtures/lending/`, an invented port built with the framework's own commands.

`docs/decisions/` holds the architecture decision records. They are the authority. A
document that disagrees with an accepted record is stale, and the record wins.

## Decisions

- Architecture goes in `docs/decisions/`: the layers, the runtime, the record format,
  the hash, the target boundary, the app layout, revert, the name. See the index in
  [decisions/README.md](docs/decisions/README.md).
- Method rules go in `docs/rules.md`, as R-01 to R-98. A rule changes with its reason,
  in the same commit.
- Code conventions go in `docs/conventions.md`.

A change that contradicts an accepted record needs a new record, not code. The new
record supersedes the old one, says what changed and on what evidence, and lists the
old choice as a rejected option. An accepted record's decision does not change. Its implementation plan, measured
figures and open points are kept true to the code.

Mark every claim: established (a known pattern, or verified against a primary
source), inferred (follows from the requirements, not verified), or spike (needs an
experiment before anyone relies on it).

## Stale documents

A change that affects a document or a diagram updates it in the same piece of work.
After any change to behaviour, a refusal, the command surface, an artefact format
or a count, search for what the change made wrong and fix every hit: `README.md`,
`docs/guide.md`, `docs/how-the-flow-works.md` and its diagrams, `templates/`,
`commands/`, the decision index, and anything quoting a number. Regenerate the
diagrams with `diagrams/render-all.sh`, and the README images with
`python3 diagrams/hero/build.py`.

## Working rules

- `docs/how-the-flow-works.md` is the current description of the flow. Four stages:
  `assess`, `declare`, `port`, `gate`. Use those names everywhere.
- The oracle class, the coverage ceiling and the provenance ceiling are what every
  claim is worth. Never state a claim above its ceiling.
- Diagrams cover structure. How a run behaves is in tables. If a diagram and a
  document disagree, the document wins.
- Keep real systems out. Test data uses the invented `lending` names.
- Plain language. No em dashes, including in diagrams.

## Checks

```bash
pnpm test && pnpm check && pnpm purity
```

Use `pnpm`, never `npm`. Search with `rg`.

## Commits

A commit message is one line: an action verb, then what changed.
