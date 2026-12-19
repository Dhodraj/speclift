# ADR-0003: Keep each port's record as Markdown files, read and written only through one codec

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-09-25 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

A port's record is a folder of Markdown files beside the app. One codec in the adapters layer reads and writes it, and nothing above that layer knows the format. Every part of the record a command can check is written by a command, never by hand. People review the record, so it must stay readable, and a hand edit skips every check the codec and the use cases make.

## 1. Context and problem

The record is the product. It holds the declaration, the contracts and their scenarios, the ledger of checks, the calibration log, the amendments, the results and the evidence pack. An engineer reads and approves it, and a reviewer follows its citations. A record nobody opens has no value.

Two failures shaped this decision.

- The format leaked into the rules. The first build parsed Markdown in the ledger, the validator and the brief assembler. A change to how a scenario is written went through six files instead of one (Reported, by the first record of this choice).
- Hand edits skipped the checks. Where the CLI had no command for a write, agents edited the files or wrote scripts to do it. A case written by hand can reuse a title, which is a check's identity. A result written by hand can be recorded for a held-back case nobody may run. An addition written by hand can leave out whether a caller can reach it.

The held-back partition adds a third need. While it is sealed, nobody building the port may see its cases. A file that everyone reads and searches cannot also hold them.

## 2. Decision: one stored format, one codec, writes through commands

### 2.1 Goals

- **Bound type:** result-bound: every write to the governed record goes through a command that refuses what the codec would refuse.
- A change to the record's format touches the codec and the templates, not the rules.
- While the partition is sealed, no file that people routinely read or search holds a held-back case.
- Results a person records survive every regeneration of the evidence pack.
- **Non-goals:** the declared documents (the project, architecture, mappings, discovery and configuration documents) stay a person's writing. Their integrity comes from the version (ADR-0004), not from a command. The method rules for what each command refuses are R-92 and R-75.

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | A record fits in memory and is read whole by each command. | A very large port would need indexed storage. |
| A2 | One command writes to a record at a time. | Two writers at once could lose an update, because Markdown files have no locking. |
| A3 | People review the record in a text editor or on a code host. | If nobody reads it, a binary store would be cheaper and safer. |
| A4 | An agent follows an instruction not to open a named file. | The sealed file is an instruction, not a lock (section 4.1). |

### 2.3 Options

#### Option 1: Markdown under the record folder, one codec in the adapters, writes through commands (chosen)

The codec decodes text into domain values and encodes them back. It is pure, but it sits in the adapters because it handles representation, not porting rules. Commands write cases, results, additions, amendments, confidence items, questions, staging runs and snapshots. While the partition is sealed and unopened, the held-back ledger rows and their calibration log lines live in separate sealed files. One store splits them on every write and joins them on every read. Results live in their own file under the evidence folder, which the evidence pack reads and never overwrites.

| Criterion | Assessment |
|:---|:---|
| Cost | One codec to maintain (ADR-0002). A command for every kind of write. |
| Security | No server, no credentials, no network. The sealed files keep held-back cases out of routine reads. |
| Reviewability | Every file is plain text that diffs well in version control. |
| Integrity | A command refuses a duplicate title, a result for a sealed case, or an addition with no reachability answer. |

**Steelman:** The record is evidence a person must read and sign off, so it must be in a format a person reads. Markdown diffs in version control, renders on every code host and needs no tool to open. Putting the format behind one codec keeps the rules free of it, so the scenario grain can change in one place. Routing every write through a command turns each invariant into a refusal at write time, instead of a surprise at the gate.

#### Option 2: Markdown parsing spread through the domain

The first build: each part parses the sections it needs.

| Criterion | Assessment |
|:---|:---|
| Cost | Low at first. Each format change touches every parser. |
| Security | Neutral. |
| Testability | A format bug looks like a rule bug. |

**Steelman:** Each part reads exactly what it needs, with no codec layer in between. For a small tool, a separate codec is indirection with one caller per section.

**Why it lost:** The scenario format changed once and touched six files (Reported). A rule bug and a format bug became indistinguishable, which defeats the goal of a format change that leaves the rules alone.

#### Option 3: Hand edits to the record files

Commands write some files. People and agents edit the rest directly.

| Criterion | Assessment |
|:---|:---|
| Cost | Fewest commands. |
| Security | Weaker. A hand edit can record a result for a sealed case. |
| Integrity | Nothing checks a hand edit until the gate, if at all. |

**Steelman:** Markdown exists to be edited by hand. A command for every write is friction, and a careful engineer can keep a table consistent. The validator runs at each stage anyway, so it catches most hand errors before the gate.

**Why it lost:** The validator checks state, not history. It cannot tell a result recorded for a case nobody ran from a real one. When a command was missing, agents wrote their own scripts to fill the gap, which is the failure this goal removes.

#### Option 4: A second stored format such as JSON

Store the record as JSON, and render Markdown for people.

| Criterion | Assessment |
|:---|:---|
| Cost | Two representations to keep in step. |
| Security | Neutral. |
| Reviewability | People review a rendering, not the stored truth. |

**Steelman:** JSON parses without a custom codec, validates against a schema, and is what agents read best. The CLI already prints JSON for agents. Storing it removes a class of codec bugs.

**Why it lost:** A3 holds. People review what is stored, and a rendering can disagree with the truth beneath it. The codec boundary keeps this option open as a later spike, with no rewrite of the rules.

#### Option 5: A database

An embedded or server database holds the record.

| Criterion | Assessment |
|:---|:---|
| Cost | A runtime dependency (against ADR-0002), and a migration path for every schema change. |
| Security | A database file or server to protect. |
| Reviewability | A person needs a tool to read it, and version control cannot diff it. |

**Steelman:** A database gives transactions, locking and queries. A2 would not matter, and counts across a large record would be fast.

**Why it lost:** Nothing in the goals needs concurrency or queries, and A1 holds for the ports seen so far. A reviewer could not read the record without a tool, which removes the reason the record exists.

#### Option 6: One ledger file that also holds the sealed rows

The ledger keeps every row, and the brief and the listing command filter out the held-back ones.

| Criterion | Assessment |
|:---|:---|
| Cost | Lowest. One file, no split and join. |
| Security | Weaker. Anyone who searches the ledger sees the held-back check identities, which are the case titles. |

**Steelman:** One file is simpler, and the filter already exists in every command that shows cases. Splitting files for a rule that commands enforce anyway adds moving parts.

**Why it lost:** An agent searched the ledger to count rejected checks and saw every held-back identity on that contract. A check identity is the case title, so that is most of what the case says. Commands that filter do not stop a search.

#### Option 7: Results typed into the regenerated evidence pack

A person writes each result into the pack.

| Criterion | Assessment |
|:---|:---|
| Cost | No separate file or command. |
| Security | Neutral. |
| Integrity | Regenerating the pack loses every result, and nothing checks that a result was recorded. |

**Steelman:** The pack is where the gate is decided, so results belong next to the evidence they judge. A person reads one document, not two.

**Why it lost:** The pack is derived and recomputed from the record. Anything typed into it is lost on the next run. Results are a person's input, so they need a stored home that regeneration reads.

### 2.4 Outcome

**Chosen:** Option 1. The record is Markdown read through one codec, and commands make every governed write. Sealed rows and results have files of their own.

### 2.5 Reasoning

Markdown in version control is the standard choice for documents people review. The deviation is that a program also reads it as structured data. The codec boundary pays for that. The cost is one codec and a command per kind of write. The security gain is that a sealed case reaches no routine read. An invariant is refused at write time, not found at the gate.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | A format change touches the codec and the templates only. |
| Positive | A command refuses a duplicate title, a result for a sealed case, and an addition with no reachability answer. |
| Positive | Results survive every regeneration of the evidence pack. |
| Trade-off | Every new kind of write needs a command before anyone can make it. |
| Risk | The sealed files rely on an instruction (section 4.1). Contract documents still hold every case (section 4.2). |

## 3. Implementation plan

1. Done: the codec in the adapters layer decodes and encodes every record file. The domain receives parsed values. Read the code on 2026-12-19.
2. Done: commands write cases, results, additions, amendments, confidence items, questions, staging runs and snapshots. Each refuses what the codec would refuse. Read the code on 2026-12-19.
3. Done: one ledger store splits held-back rows and their calibration log lines into sealed files while sealed. It joins them on read and merges them back when the seal is opened. Read the code on 2026-12-19.
4. Done: results are stored in their own file under the evidence folder. Building the evidence pack keeps every recorded result and adds an empty row for each new case. Read the code on 2026-12-19.

## 4. Loose points and accepted risks

### 4.1 The sealed file is an instruction, not a lock

- **Assumption:** agents obey the commands' instruction never to open the sealed files.
- **Risk:** any process can open them. The split keeps held-back cases out of routine reads and searches, and names the one file nobody may open. It does not prevent a deliberate read.
- **Resolution:** accepted. The partition is a discipline SpecLift supports, and the only thing it can enforce is that it never hands the cases over itself.

### 4.2 Contract documents still hold the wording of held-back cases

- **Assumption:** the builder never opens contract documents and builds from the brief alone.
- **Risk:** the contract documents are where cases are written, so they hold every case in both partitions.
- **Resolution:** accepted. The brief never shows a held-back case, and the builder's instructions forbid reading contract documents.

### 4.3 No lock for two writers

- **Assumption:** A2, one writer at a time.
- **Risk:** two commands run at once on one record could lose an update.
- **Resolution:** run one command at a time per record. Revisit if parallel writers become a need.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0002 | Use only the Node standard library at run time | ADR |
| ADR-0004 | Version the declaration by a content hash of what a move is built against | ADR |
| R-75 | While sealed, no held-back case is shown, changed or asked for | Method rule |
| R-92 | The record is written by commands, and each refuses what the codec would | Method rule |
