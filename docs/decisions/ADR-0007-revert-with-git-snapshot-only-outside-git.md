# ADR-0007: Revert a failed attempt with git, and snapshot only a target outside git

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-09-29 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

A failed attempt is reverted with git when the target is in a git repository. SpecLift's own snapshot and restore commands serve only a target outside git. Git already reverts with full history. A copy of the whole app at every move puts secrets and build output into the record. The copy code also held most of the bounds defects.

## 1. Context and problem

The method retries a contract up to its attempt budget. Before each new attempt, the target must go back to how it stood when the last move closed. Where the target was not in git, nothing could put it back, and agents wrote their own scripts or deleted the directory.

Snapshot and restore commands filled that gap, and archiving a move took a snapshot every time, in every port. Then the app moved to the repository root (ADR-0006). Every review round after that found blocking defects in snapshot and restore. Most involved links, spellings and the record beside the app.

An independent opinion found two more problems. Every closed move copied the whole app into the record, environment files and build output included unless the engineer listed them to ignore. Nothing kept those copies out of version control, so a port in git could commit them.

For a target in git, git already reverts a failed attempt, with history.

## 2. Decision: git where git holds the target, snapshots elsewhere

### 2.1 Goals

- **Bound type:** result-bound: every target has exactly one revert route, and a target in git gets no copy in the record.
- A failed attempt can always be reverted to the state at the last closed move.
- No secret or build output from the app is copied into the record of a target in git.
- **Non-goals:** the snapshot's own mechanics (R-94) and the attempt budget. What lies inside the target is ADR-0006.

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | Most ports keep their target in a git repository. | Many ports would run on the snapshot path, which has had the most defects. |
| A2 | A version control folder at the target's real location, or above it, means git holds the target. | A target that git ignores is treated as in git (section 4.1). |
| A3 | Disk is cheap enough for one copy of the target per closed move, outside git. | Large targets would fill the disk. The cost was not measured on a large target (Open). |

### 2.3 Options

#### Option 1: Git when the target lands inside a repository, snapshots otherwise (chosen)

A target is in git when a version control folder sits at the directory the target really lands in, or at any directory above it. There, archiving takes no snapshot and says to commit the target. The snapshot and restore commands refuse and say to revert with git. Elsewhere, archiving snapshots the target as each move closes, and the instructions say to take a snapshot before the first build.

| Criterion | Assessment |
|:---|:---|
| Cost | Nothing extra for a target in git. One copy per closed move for a target outside it. |
| Security | No app secrets copied into the record of a target in git. |
| Reliability | The defect-prone copy code runs only where nothing else can revert. |

**Steelman:** Git is the standard, tested revert mechanism, and it already keeps history. Copying the app beside it adds risk and no capability. Keeping snapshots for a target outside git means every port still has a way back. Judging by where the target lands, not where the command runs, is right even when the record and target sit apart.

#### Option 2: Snapshot at every archive, in every port

| Criterion | Assessment |
|:---|:---|
| Cost | One full copy of the target per closed move, everywhere. |
| Security | Weaker. Environment files and build output are copied into the record, and can be committed. |
| Reliability | Every port runs the copy code that review found defects in. |

**Steelman:** One mechanism for every port is simpler to explain and test. A snapshot is SpecLift's own record of the target at each move, independent of how the engineer uses git, and it survives a careless reset.

**Why it lost:** It copies secrets into the record and duplicates what git does better. It also puts the copy code on the path of every port, where every review round found blocking defects.

#### Option 3: No revert mechanism

Leave reverting to the engineer.

| Criterion | Assessment |
|:---|:---|
| Cost | None. |
| Security | Neutral. |
| Reliability | A target outside git has no way back. Agents delete the directory or script their own copies. |

**Steelman:** Reverting is an operations concern. Engineers already use git, and SpecLift should not own a file-copy tool.

**Why it lost:** It was the starting state, and agents filled the gap with scripts and deletions that skipped every check. A target outside git needs a way back that SpecLift supports.

#### Option 4: Judge git from the directory the command runs in

| Criterion | Assessment |
|:---|:---|
| Cost | Same. |
| Security | Neutral. |
| Correctness | A port in git whose target lies outside that repository took no snapshot, and git did not hold the target either. |

**Steelman:** The port's directory is where the engineer works, and it is cheap to check. In the common layout, target and record share one repository, so the answer is the same.

**Why it lost:** In the uncommon layout it gives a target with no way back at all. Judging from where the target lands costs the same and is right in both layouts.

#### Option 5: Restore refuses at the repository root

The engineer's fallback for a blocking defect left in snapshot or restore: refuse to restore a target at the root.

| Criterion | Assessment |
|:---|:---|
| Cost | Low. |
| Security | Safe. No restore can damage the root. |
| Reliability | A target outside git at the root has no way back. |

**Steelman:** If the copy code cannot be trusted at the root, refusing is safer than a restore that moves the record or the tool aside. A refusal is honest, and a broken restore is not.

**Why it lost:** It was not needed. No blocking defect remained in snapshot or restore after the fourth review round, and git now covers most root targets.

### 2.4 Outcome

**Chosen:** Option 1, git when the target lands inside a repository, snapshots only outside one.

### 2.5 Reasoning

Reverting with git is the standard choice. Snapshots are a deviation kept only for a target git does not hold, where nothing else gives a way back. The cost of a copy per closed move falls only on those targets. The security gain is that no app secret reaches the record of a target in git.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | A target in git keeps no copies in the record and reverts with history. |
| Positive | A target outside git can always be restored to the last closed move. |
| Trade-off | Two revert routes, so the instructions name both at the step that reverts. |
| Risk | A target that git ignores is treated as in git (section 4.1). |

## 3. Implementation plan

1. Done: a target is judged to be in git from the directory it really lands in, walking up to the root. Read the code on 2026-12-19.
2. Done: archiving a move takes no snapshot of a target in git and says to commit it. It snapshots a target outside git, and a failed copy is a warning while the move still closes. Read the code on 2026-12-19.
3. Done: the snapshot and restore commands refuse for a target in git and say to revert with git. Read the code on 2026-12-19.
4. Done: the run and verify instructions say to take a snapshot before the first build where the target is not in git. Read on 2026-12-19.

## 4. Loose points and accepted risks

### 4.1 A target git ignores is treated as in git

- **Assumption:** A2, a version control folder above the target means git holds it.
- **Risk:** a target listed in the repository's ignore file is treated as in git. It takes no snapshot, and git does not hold it either, so a failed attempt has no way back.
- **Resolution:** **Open.** Ask git whether it tracks the target, or warn when the target is ignored.

### 4.2 Snapshots stop working once a target enters git

- **Assumption:** a target seldom moves into a git repository partway through a port.
- **Risk:** snapshots taken while the target was outside git cannot be restored once it is inside one, because restore refuses there.
- **Resolution:** accepted. Git holds the target from then on.

### 4.3 Snapshot disk use

- **Assumption:** A3.
- **Risk:** one copy of the whole target per closed move, dependencies included unless listed to ignore. Not measured on a large target (Open).
- **Resolution:** measure on the first large target outside git.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0006 | Put the app at the repository root with the record beside it, bounded by one rule | ADR |
| R-94 | A snapshot is written under `partial-` with a manifest, then renamed | Method rule |
