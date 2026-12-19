# ADR-0006: Put the app at the repository root with the record beside it, bounded by one rule

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-10-02 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

By default, a port's target is the repository root, with the record folder beside the app. One bounds rule says what lies inside the target and is not the app. The scan, snapshots, restores and the mandate's printed commands all use it, and it locates every path by where it really lands on disk. An app repository should have its normal shape during a port, not only after cutover. Separate exclusion lists drifted apart and let the scan, the copy and the checks disagree.

## 1. Context and problem

The engineer wanted an app repository's normal shape during a port. The app's code and manifest sit at the root, with the record beside it. Every earlier port passed a subtree as the target, so no port used the root.

With the target at the root, three readers went wrong in different ways. A restore moved the pinned tool, the agent commands and the docs aside, then copied the snapshot over them. The scan for gap markers read the docs as target code, so a document that mentioned a gap marker became a port-stage error. The mandate's printed commands searched the whole repository, the record and installed packages included. Each reader kept its own list of what to leave out, and the lists differed.

Review rounds on a real disk then found that comparing paths by spelling fails. A root written through a link, or in another letter case on a disk that ignores case, was taken for another place. A snapshot then copied the record into itself. A link inside the target could carry the scan into the source or the record, or out of the repository and round in a loop.

## 2. Decision: the root by default, one bounds rule by real path

### 2.1 Goals

- **Bound type:** result-bound: the scan, snapshots, restores and printed commands agree on every path shape the review rounds found.
- A new port's target is the repository root unless the engineer names a subtree.
- The record, the source, the pinned tool and the agent command folders are never read as target code and never reverted.
- The app's own dot-named files at the root are the app's.
- **Non-goals:** how a failed attempt is reverted (ADR-0007). Four method rules hold the detail: R-42, R-93, R-94 and R-64.

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | Most app repositories keep their code under a few top-level folders the mandate names. | A sprawling root makes the ignore list long. |
| A2 | Asking the disk for each path's real location is fast enough on real repositories. | The view slows commands on large targets (section 4.2). |
| A3 | The scan may skip dot names at any depth without missing app code. | Code in a dot-named folder goes unchecked (section 4.1). |
| A4 | The review rounds found the path shapes that matter. | A new shape could still split the readers. The check that a mandate path read nothing guards the outcome. |

### 2.3 Options

#### Option 1: Root by default, one bounds rule, paths by real location (chosen)

Initialising a port sets the target to the repository root, and a flag names a subtree instead. One rule lists what lies in the target and is not the app. It covers the record folder, the source, a pinned copy of this package and the agent command folders. It also covers the version control folder, installed packages and the names the engineer lists to ignore. Each is located by its real path in the disk's spelling, and a path counts as left out by its spelling or where it lands. A path that holds the target is never left out.

The scan reads regular files only, follows no link and skips dot names.

| Criterion | Assessment |
|:---|:---|
| Cost | A real-path lookup per entry. The view took about 1.2 s on 20,000 files against 0.83 s before these changes (Reported, by the fourth reviewer). |
| Security | The scan never leaves the target through a link, so it cannot read files outside the repository or loop. |
| Consistency | Every reader uses one rule, so they cannot disagree. |

**Steelman:** One rule is the only design in which the scan, the copy and the checks cannot disagree, because there is nothing to disagree with. Locating paths by where they land is the only comparison that survives links and letter case. Every review round broke a spelling-based check with an unplanned path shape. The root default gives the engineer the repository shape the app will have after cutover, so nothing moves at the end.

#### Option 2: A subtree as the default target

New ports put the app in a target subfolder, as every earlier port did.

| Criterion | Assessment |
|:---|:---|
| Cost | Lowest. Exercised by every earlier port. |
| Security | Neutral. The record and tools sit outside the target. |
| Shape | The repository has a different shape during the port than after cutover. |

**Steelman:** A subtree keeps the app and everything else apart by construction. Nothing at the root can be mistaken for target code, and the bounds problem mostly disappears. It is the layout every earlier port used, so it carries no new risk.

**Why it lost:** The engineer's goal is the app's normal shape during the port. A subtree forces a move at cutover, and the same bounds rule is still needed for a source or record inside the target.

#### Option 3: Each reader keeps its own exclusion list

| Criterion | Assessment |
|:---|:---|
| Cost | No shared code. |
| Security | Weaker. A reader that misses an exclusion reads or reverts the wrong files. |
| Consistency | The lists drift. They already differed. |

**Steelman:** Each reader has different needs. A restore must keep links, while the scan must not follow them. Separate lists let each reader be exactly right for its job, with no shared rule that bends to fit all.

**Why it lost:** The lists already differed. A document became a port-stage error, and a restore reverted the pinned tool. The readers' real differences, such as how links are copied, sit on top of one shared answer to "what is not the app".

#### Option 4: A field naming the source directory

A separate setting says where the app's code lives.

| Criterion | Assessment |
|:---|:---|
| Cost | One more field to fill and keep true. |
| Security | Neutral. |

**Steelman:** An explicit field removes guesswork. The scan reads only that folder, and nothing at the root can confuse it.

**Why it lost:** The target mandate already names where the code lives, layer by layer, and its checks read those paths. A second field would be one more place to disagree.

#### Option 5: Leave out every dot name at the root

| Criterion | Assessment |
|:---|:---|
| Cost | Simplest rule for the pinned tool and agent folders. |
| Security | Neutral. |
| Correctness | The app's own dot files at the root are never snapshotted or restored. |

**Steelman:** The pinned tool, the agent commands and editor settings all start with a dot. One rule catches them all, and the engineer lists nothing.

**Why it lost:** It also caught the app's own ignore files, version pins and workflow folder, which a restore then failed to put back. Naming the tool's own folders, and leaving every other dot name to the app, is exact.

#### Option 6: Compare paths by spelling

| Criterion | Assessment |
|:---|:---|
| Cost | Cheapest. No disk lookups. |
| Security | Weaker. A link or a letter-case difference carries the record or source into the target. |

**Steelman:** Spelling comparison is fast and predictable, and it needs no disk access. Most users never write a root through a link.

**Why it lost:** Review found a root written through a link that copied the record into itself until the path was too long. It also found a source in another letter case that the scan read as target code. Both are silent and destructive.

#### Option 7: Follow links in the scan

| Criterion | Assessment |
|:---|:---|
| Cost | Neutral. |
| Security | Weaker. A link can lead the scan out of the repository, or round in a loop until memory runs out. |

**Steelman:** A link inside the app is part of the app as the app sees it. Following links reads the code the runtime would load.

**Why it lost:** A link to a layer let the scan read that layer's files under another name, so the layer's check passed with nothing read. A link to the root sent the scan round until it ran out of memory. Reading what a link lands on under its own name, and nothing outside the target, gives the same coverage safely.

### 2.4 Outcome

**Chosen:** Option 1, the repository root by default, with one bounds rule that locates every path by where it lands.

### 2.5 Reasoning

An app at the root with tooling beside it is the standard repository shape. The deviation is that the record and tools share the root with the app, which the one bounds rule pays for. The cost is a real-path lookup per entry, about 1.2 s on 20,000 files (Reported). The security gain is that no reader leaves the target, loops, or reverts the record, the source or the tool.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | The repository has its final shape from the first move. |
| Positive | A path shape no review met is still caught: a mandate path that holds files and had none read is an error at port and refuses archive. |
| Trade-off | The engineer lists build output and other non-app names under ignore. |
| Trade-off | A subtree target does not read a link that lands outside it. |
| Risk | Dot-named code is not scanned (section 4.1). The view costs time on large targets (section 4.2). |

## 3. Implementation plan

1. Done: initialising a port sets the target to the repository root unless a subtree is named. Read the code on 2026-12-19.
2. Done: one bounds rule in the application layer serves the scan, snapshots, restores and the mandate's printed commands. Read the code on 2026-12-19.
3. Done: real paths come from the disk in its own spelling, and the scan follows no link and reads regular files only. Read the code on 2026-12-19.
4. Done: a mandate path that holds files and had none read is an error at port, and `speclift archive` refuses on it. After a move closes, a mandate path with no code read is a warning. Read the code on 2026-12-19.

## 4. Loose points and accepted risks

### 4.1 The scan skips dot names at any depth

- **Assumption:** A3, app code seldom lives in a dot-named folder.
- **Risk:** the app's dot-named files are snapshotted and restored but are not in the target's hash. A change to them does not make a smoke run look stale. Dot-named code inside a layer is not read. A warning names it when it is code in the mandate's language.
- **Resolution:** accepted. Revisit if a target keeps code in a dot-named folder.

### 4.2 The view costs time on large targets

- **Assumption:** A2, real repositories are small enough.
- **Risk:** about 1.2 s on 20,000 files, against 0.83 s before the real-path changes (Reported, by the fourth reviewer).
- **Resolution:** measure on the first large target. Cache real paths per command if it matters.

### 4.3 The last fixes to the bounds have no review

- **Assumption:** the tests that fail without each fix are enough.
- **Risk:** the fixes after the fourth review round were not read by a reviewer.
- **Resolution:** **Open.** Review the bounds rule before a port with an unusual layout relies on it.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| ADR-0007 | Revert a failed attempt with git, and snapshot only a target outside git | ADR |
| R-42 | `ignore` entries are plain names at the target's top | Method rule |
| R-64 | A mandate path that read nothing is refused, and one that later reads nothing warns | Method rule |
| R-93 | What lies in the target and is not it | Method rule |
| R-94 | A snapshot is written under `partial-` with a manifest, then renamed | Method rule |
