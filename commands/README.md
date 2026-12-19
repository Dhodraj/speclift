# The commands

SpecLift has two kinds of command.

- **Agent commands**, `/speclift:<name>`, are instructions an agent follows. They read the
  source, record what it does and build the target. You run them in your agent. Every other
  file in this folder is one of them, and `speclift agents install` copies them into a port.
- **CLI commands**, `speclift <name>`, write the record, check it and report on it. They port
  nothing and judge nothing. A person runs them, or an agent runs them while it follows an
  agent command.

A CLI command that prints a list also takes `--json`. `speclift help` prints every option.

## The order

| Step | Stage | What you run |
|---|---|---|
| 1. Set up the port | | `speclift init` |
| 2. Say what the source is | `assess` | Fill in `project.md` and the target mandate in `architecture.md`, then `speclift validate --stage assess` |
| 3. Find the contracts | | `/speclift:characterize` |
| 4. Decide what is correct | `declare` | `/speclift:declare`, then `speclift validate --stage declare` and `speclift amend initial` |
| 5. Record what the source does | | `/speclift:observe` |
| 6. Build the ledger | | `speclift checks sync` |
| 7. Try each check on the source | | `/speclift:calibrate` |
| 8. Freeze the held-back checks | | `speclift checks seal` |
| 9. Start a move | `port` | `speclift next`, `speclift move new <contract>`, `/speclift:move` |
| 10. Build one contract | `port` | `/speclift:implement` |
| 11. Check it | `port` | `/speclift:verify` |
| 12. Close the move | `port` | `speclift archive <move>`, then step 9 for the next contract |
| 13. Decide | `gate` | `/speclift:evidence`, then a person decides |

`assess`, `declare`, `port` and `gate` are the four stages of validation, not commands. A rule
that comes into force at one stage stays in force at every later one. `/speclift:run` drives
steps 9 to 12 for one capability or contract.

## Agent commands

| Command | What it does | When |
|---|---|---|
| `/speclift:characterize [area]` | Reads the source from what a caller can see, and finds the contracts, the substrate they share and the seam of each. Adds each contract and lists its paths through the source. Writes no behaviour | After `assess` is clean |
| `/speclift:declare [section]` | Helps a person write `project.md` and the target mandate: the oracle class, what may be sent to the source, scope, whether cases are held back, structural rules, acceptance, declared breaks and substrate. A person approves it | After characterize, and again when a decision changes |
| `/speclift:observe <contract>` | Records what the source does as requirements and scenarios, each with its provenance and evidence. Every scenario becomes a check | After declare, for each contract that moves |
| `/speclift:calibrate [contract]` | Tries each check against the frozen source and records whether it holds. Tries each structural rule against the code already in the target | After `speclift checks sync` |
| `/speclift:move <contract>` | Starts one contract's move and fills in its plan and tasks | When `speclift next` names the contract |
| `/speclift:implement <contract or move>` | Builds that one contract in the target from its brief. Structure changes, behaviour does not | After the move starts, and after each failed attempt |
| `/speclift:verify <contract or move>` | Checks the target against the cases the brief shows. On a failure it grows the specification and starts again from clean | After implement |
| `/speclift:recut <contract>` | Splits or merges a contract whose boundary was wrong, without losing what was learned | When a move shows the boundary was wrong |
| `/speclift:evidence` | Assembles the evidence pack for the gate, and opens the held-back checks once, on the record, when the port holds any back | When every contract that moves has closed |
| `/speclift:rebuild <contract>` | A fresh agent rebuilds one closed contract from its brief alone, in an isolated folder. Its questions are counted | After a contract closes, to test whether its brief is enough |
| `/speclift:run <capability or contract>` | Drives the loop from move to archive, and stops at every decision that is not the agent's | Instead of running steps 9 to 12 by hand |

## CLI commands

### Setting up

| Command | What it does |
|---|---|
| `speclift init [--name N] [--source PATH] [--target PATH] [--agent claude]` | Writes `project.md`, `architecture.md`, `config.md`, `mappings.md` and `discovery.md` under `speclift/`, with every decision left open. Installs the agent commands for Claude Code, or for the agents `--agent` names. The target is the repository's root unless `--target` names a folder |
| `speclift agents` | Lists the agents SpecLift can install commands for, and where each keeps them |
| `speclift agents install [--agent ID]` | Copies the agent commands into the port. Every other CLI command warns while the copy is not the one this version ships |
| `speclift help` | Prints every command and option |

### Any time

| Command | What it does |
|---|---|
| `speclift status` | Where the port stands, worked out from the files. Also prints the probe allowance: where probes may be sent, what may and may never be sent, and who approved it |
| `speclift validate [--stage S] [--strict]` | Checks the record up to a stage, `assess`, `declare`, `port` or `gate`, and names the earliest stage that fails. `--strict` turns warnings into errors |
| `speclift unknowns` | Every open question in the record, in one place |
| `speclift next` | The highest priority contract with no move yet, or the substrate it waits for. The order comes from `## Priority` in `project.md` |
| `speclift amend initial\|change\|withdrawal --what W --why Y --who NAME --invalidates "a, b"\|nothing` | Records a change to the approved declaration: `project.md` without its priority list, `architecture.md`, `mappings.md` and `discovery.md`. Names the checks, contracts or moves the change takes back. `initial` records the first approved version |
| `speclift amendments` | The version history of the declaration, and whether the files still match it |

### Finding the contracts

| Command | What it does |
|---|---|
| `speclift contract add <id> [--name N] [--operation OP]` | Adds a contract document |
| `speclift contract list` | Each contract, with its seam, oracle class and how many requirements it holds |
| `speclift contract path <contract> --where <file>:<lines> --what W` | Lists one path through the source: a branch, a loop, an exit, an error path or a call into a dependency. Prints its id, `P-n` |
| `speclift contract path <contract> --where "platform: <what>" --what W --evidence E` | Lists something the hosting platform answers that no source file holds, with the evidence that it exists |
| `speclift contract path <contract> <P-n> --not-covered REASON --who NAME` | Says why no case covers a path. Only a person decides this |
| `speclift contract path <contract> <P-n> --case <case>` | Names a listed path on a case already recorded |
| `speclift contract path <contract> <P-n> --withdraw REASON` | Takes a path off the list. Its row and id stay, with the reason |
| `speclift contract paths [<contract>]` | Each listed path, and whether a case covers it |
| `speclift discovery` | What is known about each open endpoint |
| `speclift discovery ladder` | Every kind of source a case can come from, and the strongest claim each may make |

### Declaring what is correct

| Command | What it does |
|---|---|
| `speclift mandate` | The engineer's target mandate, each rule it implies, and every place the target breaks one |
| `speclift mappings` | Each construct the target substitutes for one in the source, with its hazard and its assumption |
| `speclift rules sync` | Gives each structural rule a row, including the rules the target mandate implies |
| `speclift rules list` | Each structural rule, how it was calibrated, and why |
| `speclift rules calibrate <ID> --holds\|--vacuous\|--higher-bar "why"\|--amended "why"` | Records how a rule fared against the code already in the target |
| `speclift conflicts` | Each recorded case that a structural rule forbids, and how it was settled, such as by a declared break |

### Recording what the source does

| Command | What it does |
|---|---|
| `speclift contract case <contract> --requirement R --title T --provenance P --evidence E --when W --then T2` | Records one case between moves, through the codec. Refused while a move is open on the contract: a case found then goes in the move's behaviour delta |
| `speclift register` | The unnamed behaviour of every contract, side by side |

### The ledger and calibration

| Command | What it does |
|---|---|
| `speclift checks sync` | Gives every scenario a row in `checks.md`. Each starts uncalibrated and is drawn into the tuned or the held-back partition |
| `speclift checks list [--contract X] [--partition P] [--calibration C]` | The checks, filtered |
| `speclift checks calibrate <id> --accept --method M --note N` | Records that a check holds on the source, and how that was tried: `run`, `capture <file>` or `read <file>:<lines>` |
| `speclift checks calibrate <id> --reject "reason"` | Records that a check is wrong. A rejected check is on no bar |
| `speclift checks calibrate --from <file>` | Calibrates many checks from a table. One row refused refuses them all |
| `speclift checks seal` | Freezes the held-back partition. Nobody reads it before the gate |

### Moves

| Command | What it does |
|---|---|
| `speclift move new <contract>` | Starts the contract's move: its brief, plan, tasks, evidence and behaviour delta. Refused while a substrate it depends on has not closed, and while a decision on it is open |
| `speclift move brief <contract> [--write]` | Prints the brief as the record stands. `--write` puts it in the open move when the record changed under it |
| `speclift move list` | Every move, with its state, attempt, tasks done and human touches |
| `speclift move next <move>` | Starts the next attempt, rebuilt from clean |
| `speclift counterexample <contract> --title T --when W --then T2` | Records a case the target got wrong. It joins the specification for good, so every later attempt is held to it |
| `speclift confidence add --contract X --where <file>:<line> --what W --basis B --action A` | Records a point built on the most likely behaviour, and prints the id to tag the code with |
| `speclift confidence list` | The confidence items builders recorded |
| `speclift confidence concerns <C-n> source\|target` | Says whether an item is about the source's behaviour or something the target adds |
| `speclift confidence retire <C-n> --why Y` | Its point is gone from the target. Kept with the reason, and not scored |
| `speclift confidence resolve <C-n> --by <case>` | A case recorded since stands for the item |
| `speclift additions` | What the target holds that no contract asked for |
| `speclift additions add --what W --kind K --why Y --reachable yes\|no` | Records one such addition. One a caller can reach is refused at `port` |
| `speclift questions` | What builders asked that the record did not answer |
| `speclift questions import <report> --from W` | Reads the questions from a builder's report |
| `speclift questions add "<question>" --from W` | Records one question |
| `speclift questions answer <id> --where W` | Answers it from a place in the record |
| `speclift questions accept <id> --why Y (--who NAME \| --delegated POLICY)` | Leaves it unanswered, with the reason and who decided. A signer is required: the CLI refuses an unsigned acceptance |
| `speclift questions beyond <id> --endpoint E --why Y` | Leaves it to an open endpoint's fence |
| `speclift staging` | When the mandate says the target runs in staging: what that requires, and every smoke run |
| `speclift staging record --command C --result passed\|failed --evidence <file>` | Records one smoke run of the real service against the target as it stands |
| `speclift archive <move>` | Closes the move. First it works out what it can and refuses while one does not hold, then it folds the behaviour delta into the contract |
| `speclift target` | Lists the snapshots of the target |
| `speclift target snapshot [<name>]` | Copies the target, for a target outside git |
| `speclift target restore <name>` | Puts a snapshot back. What the target held is moved aside, not deleted |

### The gate

| Command | What it does |
|---|---|
| `speclift evidence` | Writes the evidence pack, and a results file with a row for each case the gate asks a result for |
| `speclift checks open --who NAME` | Opens the held-back partition, once, on the record |
| `speclift results` | What each case the gate is decided on showed |
| `speclift results record <case> --outcome O --note N [--break BRK-n]` | Records one result. A case a break covers takes one result for each break |
| `speclift confidence` | Scores every behaviour of the source from its evidence, and writes `CONFIDENCE.md` at the target's root |
| `speclift confidence confirm <C-n> --who NAME` | A person confirms how a declared gap was built, or something the target adds |
| `speclift confidence ran <MAP-n> --note N` | Records that a mapping's testable claim was run |
| `speclift confidence differs --what "a, b" --how H` | Records where verification differs from production |
| `speclift evolvability` | The completion test, measured on the source and on the target. Says who declared no baseline was taken, when a person did |
| `speclift evolvability record --kind K --on source\|target --what W --places N` | Records one measurement |
