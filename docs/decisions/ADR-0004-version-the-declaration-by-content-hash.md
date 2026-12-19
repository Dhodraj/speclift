# ADR-0004: Version the declaration by a content hash of what a move is built against

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-09-25 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

The declaration's version is a SHA-256 hash over the four documents a move is built against. They are the project document without its priority list, the architecture, the mappings and the discovery record. Each part is labelled before hashing. A content hash cannot be forgotten the way a hand-kept number can, and an approved declaration that can change silently was never approved.

## 1. Context and problem

An engineer approves a declaration, work starts, and later they remember a constraint they never wrote down. With no mechanism for that, two bad routes remain. One is a quiet edit to the declaration. The other is to restate the constraint in a later conversation and hope it sticks.

Both cause the failure that stops agent-run work. An agent attempts a contract, fails on the unstated constraint, tries another approach, and fails again from another angle. Each lap looks like progress because the approach is new. The declaration the agent builds from disagrees with the intent it is judged against, and nothing in the record says so.

A quiet edit is worse. The calibrate-then-seal sequence depends on the bar being fixed before any result is seen. Every calibrated check, closed move and amendment stores the version it was made against, so the version is the anchor for all of them.

A move is built against more than the project document. Every brief embeds the architecture and carries the mappings its cases depend on, and a fence comes from the discovery record. A version over the project document alone left a change to those three invisible to a closed move.

## 2. Decision: a labelled content hash over four documents

### 2.1 Goals

- **Bound type:** result-bound: any edit to what a move is built against changes the version. An edit with no amendment is reported at declare and refused at gate.
- Each calibration and closed move can be placed against the version it was made under.
- Changing the order of the work does not count as changing the declaration.
- **Non-goals:** the amendment log's rules (R-31), what a version change asks to be confirmed (R-33) and the priority list's rules (R-34). Those are method rules. Contract documents are outside the version (section 4.1).

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | The four documents are everything a move's bar depends on that a person writes. | An edit elsewhere could move the bar with no amendment. |
| A2 | Ten hex characters of the hash are enough to tell versions apart within one port. | Two versions could share a short form. With 40 bits, a clash among a few hundred versions is very unlikely (Inferred, from the birthday bound). |
| A3 | People edit the four documents seldom enough that an amendment per edit is acceptable. | Amendment fatigue could push people to edit around the version. |

### 2.3 Options

#### Option 1: Hash the project document without its priority list, plus the architecture, mappings and discovery record (chosen)

Each part is prefixed with its document name, and the parts are joined before hashing. The version is the letter v and the first ten hex characters of the SHA-256 hash.

| Criterion | Assessment |
|:---|:---|
| Cost | One amendment per edit to any of the four documents. Changing the order of the priority list costs none. |
| Security | A silent edit is detected wherever the version is compared. The hash is for change detection, not tamper-proofing against someone who also rewrites the log. |
| Coverage | Covers everything a brief is built from that a person writes. |

**Steelman:** The thing to protect against is someone changing what a move is built against without saying so. A content hash detects that by construction, because nobody has to remember to update it. Labelling each part means moving text between documents still changes the version. Leaving out the priority list keeps the version about what a move is built against, so ordering the work never forces a fake amendment.

#### Option 2: A version number someone increments

A person or command bumps a counter on each approved change.

| Criterion | Assessment |
|:---|:---|
| Cost | Cheap, and readable at a glance. |
| Security | Weak. A silent edit leaves the number unchanged. |

**Steelman:** A number is easy to read, sort and cite. "Version 4" means something to a person, and a hash does not. Tools everywhere use incrementing versions.

**Why it lost:** The failure is someone editing without saying so. A manual number is exactly what that same person also forgets. It records the history people remember to record, not the content.

#### Option 3: Hash the project document alone

The first version of this decision.

| Criterion | Assessment |
|:---|:---|
| Cost | Fewest amendments. |
| Security | Partial. Edits to the architecture, mappings or discovery record go unseen. |

**Steelman:** The project document is what everything else is judged against: the scope, the rules, the acceptance. Starting there covers the most important text with the least friction.

**Why it lost:** A move is also built against the other three documents. A change to any of them left a closed move closed against a moved bar, and no amendment was asked for. Including the priority list also forced amendments that only changed the order of the work.

#### Option 4: Hash every record file, contracts included

| Criterion | Assessment |
|:---|:---|
| Cost | Very high. Every case recorded would need an amendment. |
| Security | Strongest detection. Any change anywhere is seen. |

**Steelman:** Who decided a path goes without a case lives in a contract document. Covering contracts with the version closes that gap and every gap like it. One rule, "any change is an amendment", is simpler to explain than a list of covered files.

**Why it lost:** Contracts grow on every failed attempt, which is the method working as intended. An amendment per recorded case would bury the real declaration changes in noise and invite people to stop reading amendments. Contract writes already go through commands that check them (ADR-0003).

#### Option 5: Do nothing

No version. The declaration is whatever the files say now.

| Criterion | Assessment |
|:---|:---|
| Cost | None. |
| Security | None. Silent edits go unseen. |

**Steelman:** The record is in version control, so history is already kept. A reviewer who wants to know what changed can read the diff.

**Why it lost:** Version control shows a change only to someone who looks. Calibrations and closed moves need a value to compare against when a command runs. Drift is then reported before a result is trusted.

### 2.4 Outcome

**Chosen:** Option 1, a labelled content hash over the four documents, with the priority list left out.

### 2.5 Reasoning

Content addressing is the standard way to detect change without trusting anyone to report it. The deviation from version control alone is that SpecLift compares versions inside its own commands, so drift is caught before a result counts. The cost is an amendment per edit to the four documents, set against fewer amendments for the priority list. The security gain is that no edit to a move's bar goes unreported, short of someone also rewriting the amendment log.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | Deciding a mapping, answering a marker in the architecture or recording a discovery attempt is an amendment, and says what it takes back. |
| Positive | Changing the order of the work changes no version. |
| Trade-off | People who edit the four documents often record more amendments. |
| Trade-off | Archiving a move rewrites citations in the record but leaves the four documents alone, because rewriting them would change the version. |
| Risk | Some decisions live outside the version (section 4.1). A version placed after the fact is not checked (section 4.2). |

## 3. Implementation plan

1. Done: the codec computes the version from the four labelled texts, with the priority section removed. Read the code on 2026-12-19.
2. Done: every calibrated check records the version it was calibrated against, and every closed move records the version it closed against. Read the code on 2026-12-19.
3. Done: a version that differs from the last amendment is a warning at declare and an error at gate. Read the code on 2026-12-19.

## 4. Loose points and accepted risks

### 4.1 Who decided a path goes uncovered is outside the version

- **Assumption:** the decider's name is printed beside the reason in status, the listing, the gate and the evidence pack. That is enough for a reviewer to catch a wrong name.
- **Risk:** that decision lives in a contract document, which the version does not cover. An edit to it, or an agent passing another person's name, leaves no amendment.
- **Resolution:** accepted. Covering contracts would make every case an amendment (Option 4). A replaced decider is announced by the command.

### 4.2 A version placed after the fact is not checked

- **Assumption:** people follow the stated practice in R-98. Before placing a version after the fact, they read what each later amendment invalidated, and move the contract again if one names it.
- **Risk:** a check or closed move can carry a version no amendment recorded. The takeback checks look only at amendments after the first one recording that version, so earlier ones are never checked against it. An agent that skips the practice gets no refusal.
- **Resolution:** accepted as a stated limit. Moving the contract again is always the safe route.

### 4.3 Rewriting a brief does not wait for an amendment

- **Assumption:** validation reports the unrecorded edit separately, and someone reads it.
- **Risk:** rewriting a move's brief succeeds while the declaration has an edit no amendment records. The brief can then carry text the version does not stand behind.
- **Resolution:** **Open.** Refuse the brief rewrite while the version is stale, or record the accepted risk in R-98.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0003 | Keep each port's record as Markdown files, read and written only through one codec | ADR |
| R-31 | The amendment log is append-only and names what each change takes back | Method rule |
| R-33 | A calibration is asked to be confirmed when a later amendment touches it | Method rule |
| R-34 | At most three prioritised moving contracts | Method rule |
| R-98 | Two limits stand, with the practice that covers them | Method rule |
