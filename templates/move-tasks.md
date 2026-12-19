# Tasks: {{contract}}

> What this move needs before it closes. What the framework can work out for itself, it works
> out when the move is archived, and none of that is a box. The boxes that are left are the
> builder's own steps, and statements only a person or an agent can make.

## Worked out at archive

_Not boxes, and nothing to tick. `speclift archive` works each of these out from the record and
the target, and refuses the move while one does not hold, saying which._

- Every scenario of the contract is in the ledger, and no decision that bears on the contract
  is open. `speclift validate --stage declare` says which
- No check of the contract is uncalibrated. `speclift checks list --contract <id>` says which. The
  held-back rows are not in `checks.md` while the partition is sealed: they are kept apart in
  `speclift/checks.sealed.md`, which nobody opens before the gate
- Every case on the contract's bar is in this move's brief. A check calibrated while the move
  is open joins the bar after the brief was written: `speclift move brief <id> --write` shows it
- The target holds no placeholder that fails and no gap marker
- Every `confidence: C-n` tag in the target names a recorded item, and every recorded item is
  tagged. `speclift validate --stage port` says which
- Every declared gap below has a confidence item that names it
- The target breaks no rule the target mandate implies. `speclift mandate` says where
- Where the target mandate says the target runs in staging, the latest smoke run passed on the
  target as it stands. `speclift staging` says so
- Every substrate the contract depends on that moves has its own move archived. `speclift move new`
  refuses before that, and `speclift next` proposes the substrate first

## Declared gaps, built and recorded

_Generated from the contract's declared gaps. Each is built on the most likely behaviour,
recorded as a confidence item naming the gap with `speclift confidence add --gap <id>`, and tagged
where it is built. A person who owns the rule confirms it later. These are not boxes: the
archive looks for the item._

{{gaps}}

## Building

_The builder's own steps, one box per thing that can be finished. Progress is read from these
boxes, and the move does not close while one is open._

- [ ] [NEEDS DECISION: the steps, one per finishable thing]

## Attestations

_Each line is a statement. Whoever its heading names ticks it when they can say it is true,
and not before. The wording is the framework's: `speclift archive` refuses a move in which one of
these lines is missing, reworded or unticked, and names the line. Do not tick one for somebody
else, and do not tick them by script._

_The operator is whoever runs the move's commands: a person, or the agent driving `/speclift:run`.
The builder is the agent that built from the brief, and the verifier the one that checked it._

### The operator attests

- [ ] The unnamed-behaviour section of the contract has been filled in, or is empty because
      somebody looked and found nothing

### The builder attests

- [ ] Every structural rule that applies and every declared break for this contract was read
      before anything was built
- [ ] The diff contains no rename, tidying, reformatting or dead-code removal that was not
      asked for, and no other contract was changed
- [ ] Comments follow the target's declared convention, on declarations only, with no essay
      and no commentary restating the code
- [ ] What the target holds that no contract asked for is declared, each in its place: a file
      or a value, such as an entry point, a manifest, a test double or a stub proving an
      insertion point, with `speclift additions add`; a behaviour the target adds that the source
      never had, such as the path of a health endpoint, with
      `speclift confidence add --concerns target`
- [ ] Every point built on the most likely behaviour, because the brief did not settle it, is
      a confidence item recorded with `speclift confidence add` and tagged where it is built
- [ ] Anything learned about the source is in `behaviour-delta.md`, not appended raw

### The verifier attests

- [ ] The source for this contract was read against `speclift contract paths`, and every path the
      list missed is recorded
- [ ] Every counterexample in the contract document is covered
- [ ] Every declared break shows the difference it declared
