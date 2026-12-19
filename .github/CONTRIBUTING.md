# Contributing

Thank you for helping. This file says what a change needs before it can merge.

## What belongs here

A change must fix a failure seen on a port. That is a wrong refusal, a claim the
CLI let through, or a step that an agent command got wrong. Describe that failure
in the issue or pull request: what the record held, what `speclift` or the agent
did, and what it should have done. An idea with no observed failure stays open as
a discussion, not a change.

## How the repository is laid out

- `src/` has four layers: `domain`, `application`, `adapters` and `cli`. A layer
  depends only on the layer below it. `domain/` imports nothing from `node:`.
- `commands/` holds the agent commands. `templates/` holds the artefacts they
  fill in.
- `docs/decisions/` holds the numbered decision records. They are the authority.
- `test/` mirrors `src/`. The tests run against `test/fixtures/lending/`, an
  invented port.

## Before you open a pull request

1. Run the checks. Each must pass:

   ```bash
   pnpm install
   pnpm test
   pnpm check
   pnpm purity
   python3 tools/prose-audit.py
   python3 tools/svg-audit.py
   ```

2. If the change contradicts an accepted decision record, add a new numbered
   record that supersedes it. An accepted record's decision does not change. Keep its
   implementation plan, measured figures and open points true to the code.
3. Update every document, diagram and count that the change makes wrong:
   `README.md`, `docs/guide.md`, `docs/how-the-flow-works.md`, `templates/`
   and `commands/`. Regenerate the diagrams with `diagrams/render-all.sh`.
4. Keep real systems out. Test data uses the invented `lending` names. Do not
   add a customer's code, captures, hosts or names.
5. Fill in the pull request checklist.

## Style

- Use plain English, short sentences and active voice. Do not use em dashes.
- Use `pnpm`, not `npm`, in commands.

## Licence

By contributing, you agree that your work is licensed under the MIT licence in
[LICENSE](../LICENSE).
