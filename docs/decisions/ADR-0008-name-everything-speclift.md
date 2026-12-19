# ADR-0008: Name the framework, package, CLI, agent commands and record folder `speclift`

| | |
|:---|:---|
| **Status** | Accepted |
| **Date** | 2026-10-02 |
| **Decision maker** | Dhodraj Sundaram |
| **Authored** | Dhodraj Sundaram |
| **Reviewed** | Dhodraj Sundaram |

The framework is SpecLift. Its repository, package, command and agent commands are all named `speclift`. So is the folder that holds each port's record, with no setting to change it. The first public release keeps no old name. One plain name is easy to remember, clashes with no common folder, and says what the framework does.

## 1. Context and problem

A port's record lived in a folder named `porting`, the package was `porting-framework`, and the command was `port`. The engineer wanted one standard name before the first public release. It had to be meaningful, easy to remember, and clash with no technical folder or folder in anyone's code.

The old names had a second problem. `port` is also the name of the third stage of the method, so validating the port stage read as one word used for two things.

The record folder name is hard to change later. Every port's record, its citations, the shipped templates and the agent commands name it. The package name matters too. SpecLift uses it to recognise a copy of itself pinned inside a target and leave it out of the scan.

## 2. Decision: one name for every surface

### 2.1 Goals

- **Bound type:** delivery-bound: the first public release names the framework, repository, package, command, agent commands and record folder `speclift`, and reads no old name.
- The name clashes with no existing project in the same space and no common folder name.
- The command a person types matches the package and the framework.
- **Non-goals:** the stage names. `assess`, `declare`, `port` and `gate` stay, and `port` now names only the third stage. The rules for initialising a port and for stale agent commands are R-97 and R-95.

### 2.2 Assumptions

| # | Assumption | Risk if wrong |
|:--|:---|:---|
| A1 | The first public release has no users with records in an old folder or a copy pinned under the old package name. | Such a user's record would not be found. The owner's own ports pin an earlier version. |
| A2 | No other package that a target depends on is named `speclift`. | That package, at the top of a target, would be left out of the scan as a pinned copy of SpecLift (section 4.2). |
| A3 | The name search on 2026-10-02 found the clashes that matter. | A project of the same name could appear later. |

### 2.3 Options

#### Option 1: `speclift` everywhere, with no setting (chosen)

The framework, repository, package, binary and agent commands are all `speclift`. Agent commands are invoked as `/speclift:verify` or `/speclift-verify`, depending on the agent. Initialising a port writes the record to a `speclift` folder beside the app. A copy of this package pinned in a target is recognised by its package name, `speclift`, and left out of the target.

| Criterion | Assessment |
|:---|:---|
| Cost | One rename across code, templates, commands and documents. No compatibility code. |
| Security | Neutral. |
| Clarity | One word for the tool everywhere. `port` names only the stage. |
| Clash | No folder matches and no project of that name in the search (Reported, by the name search of 2026-10-02). |

**Steelman:** SpecLift says what the framework does. It lifts the specification out of the running system, with how each part of it is known, and shifts the code onto it. That is the reverse of lift and shift, which moves the code and hopes the behaviour comes with it. One name on every surface means a person who sees the folder, the package or the command knows they belong together. With no users yet, every compatibility path is code that serves nobody.

#### Option 2: Keep `porting`, `port` and `porting-framework`

| Criterion | Assessment |
|:---|:---|
| Cost | None. |
| Security | Neutral. |
| Clarity | The command and the third stage share one word. The folder name is generic. |

**Steelman:** The names work and every existing record uses them. Renaming touches every template, command and document, and risks stale references. "Porting" says plainly what the folder holds.

**Why it lost:** `porting` is a generic word likely to clash with a folder in someone's code. The command `port` collides with the stage name. With no public users yet, the rename costs least now.

#### Option 3: Keep `port` as a second command name

| Criterion | Assessment |
|:---|:---|
| Cost | One more binary entry. |
| Security | Neutral. |
| Clarity | Two names for one tool, and `port` still collides with the stage. |

**Steelman:** Scripts and notes that call `port` keep working, and people with the old name in muscle memory are not broken.

**Why it lost:** It keeps the collision with the stage name, and the old instructions that name it stay alive. A1 holds, so nobody outside the owner's own ports relies on it.

#### Option 4: Another name

Candidates were Plumb, Understudy, Warrant, Respec and LegacySpec.

| Criterion | Assessment |
|:---|:---|
| Cost | The same rename cost. |
| Security | Neutral. |
| Clash | Plumb, Understudy, Warrant and Respec are existing projects, two of them in the same space (Reported, by the name search of 2026-10-02). LegacySpec had no clash. |

**Steelman:** Each says something true. Plumb and Warrant suggest checking and guarantees. Understudy suggests a stand-in that learns the part. LegacySpec says exactly what is mined.

**Why it lost:** Four clash with existing projects. LegacySpec was free, but it names the input, not what the framework does with it. SpecLift names the action and the contrast with lift and shift.

#### Option 5: A configurable record folder

A setting names the folder, with `speclift` as the default.

| Criterion | Assessment |
|:---|:---|
| Cost | A setting to read before the record can be found, and a test for every name. |
| Security | Neutral. |
| Clarity | Each port could differ. Instructions and agent commands could not name the folder. |

**Steelman:** A team whose code already has a `speclift` folder, or that wants the record somewhere else, could choose. Configurability avoids a forced clash.

**Why it lost:** The goal is one standard name a person recognises in any repository. The shipped instructions and agent commands must name the folder, and a setting would make them wrong for every port that changed it. The name search found no clash to avoid.

### 2.4 Outcome

**Chosen:** Option 1, `speclift` for the framework, repository, package, command, agent commands and record folder, with no setting and no old name.

### 2.5 Reasoning

A tool named the same on every surface is the standard practice. The decision follows it and adds no deviation. The cost is a one-time rename before release, when it is cheapest. Dropping the old names removes code that would serve no public user. Security is not affected.

### 2.6 Consequences

| Type | Detail |
|:---|:---|
| Positive | The folder, package, command and agent commands are recognisable as one tool. |
| Positive | `port` means only the third stage. |
| Trade-off | The repository clones into a folder with the same name as a port's record (section 4.1). |
| Risk | Another package named `speclift` in a target would be left out as a pinned copy (section 4.2). |

## 3. Implementation plan

1. Done: the package and its binary are named `speclift`, and the help opens with it. Read the package manifest on 2026-12-19.
2. Done: initialising a port writes the record to a `speclift` folder beside the app. Read the code on 2026-12-19.
3. Done: the agent commands install under the `speclift` name for each supported agent. Read the code on 2026-12-19.
4. Done: the code knows only the `speclift` record folder and the `speclift` package name. It reads no record from the old folder and recognises no pinned copy under the old package name.

## 4. Loose points and accepted risks

### 4.1 A clone of the repository has the record folder's name

- **Assumption:** a person who clones SpecLift into an app's root might then initialise a port there.
- **Risk:** the clone's folder name is the record folder's name, so a port could write its record into the clone.
- **Resolution:** initialising a port refuses to write into a folder whose package manifest names this package. It says to keep the framework in a folder with another name.

### 4.2 Another package named `speclift`

- **Assumption:** A2.
- **Risk:** a different package named `speclift` at the top of a target would be left out of the scan as a pinned copy.
- **Resolution:** accepted. Revisit if such a package appears in a target.

## Records named here

| ID | Title | Kind |
|:---|:---|:---|
| R-95 | Every command warns about stale agent commands | Method rule |
| R-97 | `speclift init` writes `speclift/`, targets `.`, and refuses to write into a package clone | Method rule |
