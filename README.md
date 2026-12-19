# SpecLift

![Lift the spec, then shift the code. Six steps around the spec, each named with the principle it applies: mine, calibrate, seal, move one contract, verify and the gate](diagrams/hero/speclift-loop.svg)

Move a legacy system to a new architecture with AI agents, against a spec mined
from the system itself.

Nobody wrote down what the old system does. It is in the code, in the traffic,
and in the heads of people who left. A migration that starts from a written spec
ports what somebody remembers. SpecLift lifts the spec out of the running system
first, then moves the code onto it one contract at a time. Every failed attempt
makes the spec bigger.

Agents do the work. The `speclift` CLI refuses every claim that the evidence does
not support.

## Lift and shift, side by side

![Lift and shift moves the code and loses the behaviour nobody wrote down. SpecLift lifts the spec out first, then moves the code onto it one contract at a time](diagrams/hero/lift-and-shift.svg)

In my experience, when an agent gets a migration wrong, people do not blame the
code it wrote. They blame the principle it broke: it graded its own work, it
guessed, or it changed behaviour while it moved structure. None of these
principles is new. The rules below make the CLI refuse an agent that breaks one.

## Eight rules

| Without the rule | The rule | Held by |
|---|---|---|
| The spec says what somebody believes the system does | **The spec is mined, not written.** Every statement says how it is known: seen in a capture, read in the code, or decided by a named person | [`/speclift:characterize`](commands/characterize.md), [`/speclift:observe`](commands/observe.md) |
| A reading of the code is reported as observed behaviour | **A claim is never worth more than its evidence.** The CLI refuses a contract that claims stronger evidence than its source allows | `speclift validate`, [oracle classes](docs/guide.md#oracle-classes) |
| The team ports a copy that is not the deployed code | **Source identity comes first.** If the published interface contradicts the source, `assess` refuses, and there is no port to plan | `speclift validate --stage assess` |
| The agent writes the code, then the tests that pass it | **Some checks are sealed.** A hash of each check id picks them, the builder never sees them, and nobody opens them before the gate | `speclift/checks.sealed.md`, [`/speclift:evidence`](commands/evidence.md) |
| A check passes because it can never fail | **Every check runs against the frozen source first.** A check that cannot tell right from wrong is rejected as a broken detector | [`/speclift:calibrate`](commands/calibrate.md) |
| The agent is "95% sure" | **Confidence is computed from evidence.** Each behaviour scores 0 to 100 from what the record holds, never from an estimate | `speclift confidence` |
| Green tests mean done | **Done is measured.** Count the places that change to add, extend or insert, on the source and on the target | `speclift evolvability` |
| Someone tests against production to see what happens | **A live source gets only what a named person allowed.** A case recorded from a probe outside it is refused | [probe allowance](docs/guide.md#oracle-classes) |

Inside the loop, a person decides in four places: which contract is next, whether
to accept a new check, an escalation, and the gate. Setting up a port also needs a
person: the signed target mandate, the probe allowance and each open mapping.
`speclift status` counts every touch, per closed contract.

## See it refuse

The tests run against `lending`, an invented VB.NET library lending service in
[`test/fixtures/lending/`](test/fixtures/lending/). Its record is complete
enough to argue with: 4 contracts, 30 live checks, 8 of them sealed. To see the
output below, run it on a copy of `test/fixtures/lending` in a temp folder. [Quick start](#quick-start) shows how to run `speclift`.
Ask for the gate:

```text
$ speclift validate --stage gate
...
warn   evolvability.md
        'rebuilding' measured 4 on the target and the declared target is 3. The completion test is that comparison, and it failed. Whoever decides the gate should see this first
...
ERROR  evidence/results.md#due_date:an-unknown-item-type-answers-with-a-success
        no result recorded for break BRK-2's case 'due_date:an-unknown-item-type-answers-with-a-success'
...
ERROR  questions.md
        1 question(s) builders asked are still open, starting with Q-3 from evolvability rebuilding: due_date rebuilt with 4 questions against the declared 3. Answer each in the record, or accept leaving it with a reason
$ echo $?
1
```

`speclift confidence` scores the same port at 30, from its weakest operation, and
says how to raise each item:

```text
$ speclift confidence
...
port score 30, from its weakest operation, card_check
...
card_check            30  8 behaviour(s)  95 0% | 85 0% | 70 0% | 60 63% | 45 25% | 30 13%
   30  mapping MAP-3: `CShort` of a card number segment above 32767
       lowered by: undecided, so the builder built the most likely behaviour with no decision behind it
       to raise it: decide MAP-3: a person writes its target side in mappings.md
...
```

The fixture stays blocked at the gate on purpose, so the rules always have
something to refuse.

## The commands

The method lives in eleven agent commands. The CLI scaffolds, validates and
reports. It does not port code, and it does not judge a result.

| Command | What it does |
|---|---|
| `/speclift:characterize` | Mine contracts, seams and dependencies from the source |
| `/speclift:declare` | Agree scope, structural rules, acceptance and declared breaks |
| `/speclift:observe` | Record what the source does, as scenarios with provenance |
| `/speclift:calibrate` | Try every check against the frozen source |
| `/speclift:move` | Propose the move of one contract |
| `/speclift:implement` | Build it under the move rule |
| `/speclift:verify` | Check it, and grow the spec when it fails |
| `/speclift:recut` | Cut a wrong boundary again without losing what was learned |
| `/speclift:evidence` | Assemble the evidence pack for the gate |
| `/speclift:rebuild` | A fresh agent rebuilds a closed contract from its brief alone |
| `/speclift:run` | Run one capability from assignment to gate, and stop at each decision that is not the agent's |

Each command, and the CLI step it calls, is in [`commands/README.md`](commands/README.md).

## Quick start

Node 22.6 or later.

```bash
pnpm add -g speclift        # or: npm install -g speclift

cd /path/to/your/port
speclift init --source ../legacy --agent claude
```

`--agent` takes `claude`, `cursor`, `copilot` or `agents`, and can be given more than
once. `agents` writes the commands to `.agents/commands/speclift/` for any other agent.

`init` writes `speclift/project.md` with its decisions open, and installs the
commands into Claude Code. Answer the decisions, then:

```bash
speclift validate    # refuses while any decision is open
speclift status      # computed from the files, never from a field
```

SpecLift ports any language to any language. Nothing in `templates/` or
`commands/` names a language, and a test makes sure of it. It needs one input it
cannot contain: your **target architecture**, with a mandate signed by a person.
[What it must state](docs/guide.md#what-this-framework-needs-from-you).

## Read more

- [How the flow works](docs/how-the-flow-works.md): the whole flow, with diagrams.
- [How it works](docs/how-it-works.md): plain language, seven pictures, no prior reading.
- [The whole method](docs/guide.md): every artefact, rule and refusal.
- [8 architecture decisions](docs/decisions/README.md) and [98 method rules](docs/rules.md): each choice, with its reason.

## Limits

- No port has passed the gate yet. The method was built against two
  ports, which are not in this repository. One was ported contract by contract
  without passing the gate, and `assess` refused the other.
- The agent commands are instructions. The CLI checks the record that they write,
  but it cannot see the work that an agent skips.
- The mandate's structural checks run only for TypeScript targets. For other
  target languages, the CLI prints each check's command for a person to run.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING](.github/CONTRIBUTING.md)
first. To report a security problem, follow [SECURITY](.github/SECURITY.md) and do
not open a public issue.

Before a pull request, run:

```bash
pnpm test && pnpm check && pnpm purity
python3 tools/prose-audit.py && python3 tools/svg-audit.py
```

## Licence

MIT, see [LICENSE](LICENSE).
