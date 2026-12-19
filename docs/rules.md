# SpecLift rules

This file lists every rule the `speclift` CLI and the agent commands hold. Rules are grouped by stage: assess, declare, port and gate, then the rules that cut across all four. Each rule says what is required, refused or computed, and why. The architecture decisions are in `decisions/`; a rule here cites one only where it depends on it. A rule changes only with a reason recorded in the commit that changes it.

## assess

### R-01: Reconcile the published interface against the source surface before anything else

Sort every operation into three buckets: in both, published only, and source only. Both sums must close: in both plus published only equals the published count, and in both plus source only equals the source count. A reconciliation that does not close was estimated, and `speclift validate --stage assess` refuses it.

**Why:** the port assumes the code in hand is the code that runs. An interface that lists far more operations than the repository implements shows that assumption is false. Every contract read from that code would then describe a system nobody runs.

### R-02: A person gives the source identity verdict

The verdict is `confirmed`, `assumed` or `contradicted`. `confirmed` needs evidence, such as a build hash that matches the deployed binary. `assumed` needs a note saying what was looked for and not found. `contradicted` stops the port at assess and caps the oracle class at 3. The CLI states what the numbers fit and refuses a verdict they contradict, unless the evidence says why the gap is expected.

**Why:** `confirmed` with no evidence is `assumed` with more confidence. A contradicted source means no observation can be worth more than a reading, because the thing that runs may not be the thing being ported.

### R-03: Declare the oracle class, and give a reason below class 1

The oracle class says how the source can be interrogated. Class 1 runs on demand, class 2 has recordings, and class 3 can only be read. A class below 1 carries its reason. A probe allowance never changes the class.

**Why:** a later reader must tell "we could not" from "we chose not to". The class grades the evidence about the source. The allowance says what the port may do. Mixing the two makes the grades meaningless.

### R-04: Give each immovable dependency a disposition and an oracle ceiling

Each dependency that cannot move has a disposition: moves, stays, pinned or rewritten. It also has an oracle ceiling for every contract that touches it: the strongest class that contract may claim.

**Why:** nobody can observe through a dependency nobody can read. Without a ceiling, a contract could claim evidence that its dependency makes impossible.

### R-05: No discovery source is refused, and every source is graded

Nineteen named sources plus `other` are admitted. Each carries a coverage ceiling and a provenance ceiling. Only `caller-source` and `published-interface` reach `complete` coverage, because only they are closed sets that can be counted. `speclift discovery ladder` prints every source with both ceilings, from the same data the validator enforces. A test suite is a source: its inputs are discovery and its assertions are scenarios that must be calibrated.

**Why:** a closed list built from a few examples keeps meeting sources it has no place for. Strength and coverage are different axes. A stronger source is not stronger at everything, and a log holds only what someone chose to log.

### R-06: A source's oracle requirement is enforced on attempts, contracts and scenarios

Traffic as a source is refused on class 3. A probe needs class 1, or a standing probe allowance that names the contract (R-18). The check runs on discovery attempts, on contracts and on scenarios. A contract that holds a probed case on class 3 is refused, because a source that was probed was not only read.

**Why:** you cannot discover a contract from traffic you do not have. The declared class is what is wrong when a probed case sits on class 3.

### R-07: An attempt that found nothing and claims no bound is recorded

A discovery attempt with no findings and no coverage claim is accepted and kept in the record.

**Why:** a refusal here would push people to invent a finding. A recorded empty attempt shows the source was tried.

### R-08: `speclift unknowns` lists every open question in one report

The report shows, for each question, where it lives, what is unknown and what it blocks. It reads these:

- an unstated or contradicted source identity
- an oracle class below 1
- a dependency with no pinned version
- an unsigned accepted mapping, or a mapping with no decided target construct
- a discovery whose best coverage is speculative
- every reserved gap and every baseline not yet taken
- every open question from a builder (R-58)

**Why:** refusals that arrive one at a time make a port look nearly finished for a long time. The list lets the team work the unknowns in order of consequence, not in the order the validator reached them.

## declare

### R-09: Done-means is numbered criteria

Done-means is a list of numbered criteria. Anything that does not move cites a criterion, or says `no criterion` outright.

**Why:** a scope can be coherent and still defeat the reason the port started. Numbered criteria make that visible.

### R-10: A Stays or Deleted entry names the person who decided it

Each entry ends `Decided by <name>`, in a sentence of its own. An agent proposes the entry and never writes it. With no decision, the behaviour moves, which is the standing policy: what the source was seen to do is kept. Recut lists the old contract under Deleted as replaced, with the name of the person who approved it. An entry's id ends at a colon.

**Why:** a Stays or Deleted entry takes behaviour out of the port with no check behind it. Only a person may do that.

### R-11: A mapping per source-dependency construct

A mapping records what a construct does in the source dependency, what preserves it in the target, and the hazard. It also holds an assumption classed `testable` or `accepted`. An unclassified assumption is refused. An accepted assumption needs a signature. A gap may name the mappings it depends on.

**Why:** a mapping says a behaviour must be preserved and gives the translation. A break says the opposite. The two need separate shapes. A testable claim is about data and becomes an assertion. An accepted claim is about the application, and no query can contradict it, so it needs a name.

### R-12: The fidelity floor states what must survive

The floor states, as correctness and not as mechanism, what must survive the port. A break names the floor entries it breaches.

**Why:** the CLI does not choose a representation, so it cannot refuse one. Naming the floor entries is what makes the floor bind instead of decorate.

### R-13: Each surface declares its protocol, publication and agreement

In the Bindings section, each surface declares its protocol, whether it is published, and what decides agreement. A surface with no scenario is refused. An unpublished surface needs a note. The section is optional: a contract without it has one implicit surface. Surfaces of contracts that stay or are deleted are not checked.

**Why:** one boundary can be published several ways at once. Whether an undocumented surface has callers is the first question a reader asks.

### R-14: A break lists every check it excuses, and a person signs it

A break lists in `covers` every check it excuses. `speclift validate --stage declare` refuses a conflict that resolves to a break whose `covers` does not list it, and refuses a `covers` entry that is not a check. Breaks apply across contracts: a case reaches a brief through `AFFECTS`, and a break declared on another contract still governs it. A break is signed by a named person.

**Why:** pattern matching finds some conflicts and misses the rest. Making the person name each check turns the match into a cross-check. A break departs from what the source was seen to do, so an agent may propose one and only a person decides it.

### R-15: Fences decide what happens to a shape nobody found

`allow-list` needs better than speculative coverage. `refuse` needs complete coverage. `record-and-pass` is always allowed and needs a review point.

**Why:** an allow-list built on speculation refuses callers nobody saw. A refuse fence built on a sample removes what nobody could list. `record-and-pass` keeps everything working and records it, so the port finishes the discovery. Without a review point the fence is permanent and the record is a log nobody reads.

### R-16: A scenario names the source its evidence came from

`read` needs no source. `observed` and `probed` name one, and `speclift validate --stage declare` refuses them without it. A claim above the source's ceiling or the oracle class is refused, and the stricter of the two wins.

A counterexample is admissible from anywhere. A misspelt source is reported, not dropped. A test that was read gives `read`. A test run green against the frozen source gives `observed`.

**Why:** `observed` and `probed` do not identify themselves, so without a source the ceilings were documentation and not rules. A specification never produces an observation, because nobody watched anything. A test is a claim about the source, not an observation of it, until it runs.

### R-17: An observation carries WHEN and THEN, with WHO, WHERE and WHY optional

WHO and WHERE are optional because not every answer depends on one. WHY accepts `unknown`. A placeholder WHY such as `n/a`, `none`, `tbd` or `?` is refused.

**Why:** asking why of an accident produces a confident reason, and the reason is then preserved as if it were a requirement. Refusing placeholders makes "I do not know" cheaper to write than an invented reason.

### R-18: A probed case falls inside a standing probe allowance

The allowance is a section of `project.md`. It holds the address, what may be sent, what may never be sent, and the contracts a probed case may be recorded for. It also names the person who approved it.

`speclift validate --stage declare` refuses an allowance with a missing field or a delegated approval. With no standing allowance, no probed case is accepted on any class. `speclift contract case` refuses one before writing it, and a case in an open move's delta is held to the same. A port with no allowance says `- allowed: no`.

**Why:** a probe touches a running system. An agent that approves its own requests to production has nobody behind them. The CLI cannot compare a case's request with the allowance in words. It checks that an allowance stands and names the contract.

### R-19: Rejecting a case cannot empty a requirement

A requirement whose every live case is rejected is an error under Recorded behaviour and a warning under Unnamed behaviour. A case superseded in the open move's delta is not live. An escalated move's delta does not count.

**Why:** recorded behaviour is what the target must do, so losing it refuses. Unnamed behaviour is a register of hazards, where a case rejected as not a check can rightly leave nothing. A correction made during a move must clear the error before the move closes.

### R-20: Prose under Unnamed behaviour is never parsed into cases

The CLI reports prose there as N unread items, quotes the first, and shows the form to use with `speclift contract case --unnamed`. Only `none`, alone or followed by punctuation and its reason, declares the section empty. Template leftovers do not count as items: an all-italic paragraph, a fenced example, a comment, an empty bullet.

**Why:** a case needs a WHEN and a THEN precise enough to run. Turning prose into cases would be the framework inventing them. A bullet that opens with `none` must not hide the text after it.

### R-21: A verified contract lists its source paths, and each case names its paths

A path row has an id (`P-n`), a location as `<file>:<lines>` in the declared source, and a one-line description. Each case names the paths it covers. `speclift validate --stage declare` refuses four things. They are a moving contract with no paths, a path with no case and no reason, an unlisted path on a case, and a file or lines that are not in the source. Cases in the move's delta count.

**Why:** the only earlier rule was that a contract has at least one scenario. That says nothing about how much of the source was covered. A path is a branch, a loop, an exit, an error path or a call into a dependency.

### R-22: A path can be withdrawn with a reason

`speclift contract path <contract> <P-n> --withdraw REASON` keeps the row and its id and takes the path out of every count and every case. Status, the gate and the pack show it beside the uncovered paths. A withdrawn path named again on a case is refused.

**Why:** a path listed in error must be removable, and the removal must be as visible as leaving a path uncovered.

### R-23: A path left without a case names the person who decided it

`speclift contract path <contract> <P-n> --not-covered REASON --who NAME` writes the name in a `decided by` column. The command refuses without a person, and `declare` refuses a not-covered row with no person on a verified contract. Absence from the captures is no reason. A path in the source names a file and lines that exist, so a case can always be read from them.

**Why:** an agent that marks a path "never captured" is quietly narrowing the port. Only a person may decide that behaviour goes without a case.

### R-24: A platform path carries evidence, ranked

A path whose location is `platform: <provider>` covers what the hosting platform answers and no source file holds, such as a generated help page. Its evidence is `capture <file>`, `documented <where>`, or `stated by <person>: <how they know>`, ranked in that order. A stated path takes no case, only a not-covered reason decided by a person. An agent never states one. Once a stated path is captured, it is withdrawn and listed again with the capture.

**Why:** a source answers more than its operations. Dropping a platform behaviour must take a break or a deletion, as dropping any behaviour does. A statement has nothing to record a case from, so it is the weakest evidence and needs a person behind it.

### R-25: A source declared as one file holds only itself

A path names that file by its name or by its path from the port's directory. A calibration's `read <file>:<lines>` finds it the same way. Its lines are checked as for any source file. A file of any other name is refused, and the refusal says how a one-file source is named. A service description file lists operations, messages and faults as paths of the source, not of the platform.

**Why:** a port whose source is a single description file would otherwise have every path refused as "not a file in the declared source".

### R-26: A calibration accept records its method and what was compared

`speclift checks calibrate <id> --accept --method M --note "what was compared"` takes `run`, `capture <file>` or `read <file>:<lines>`. `verify` is kept for a counterexample, which the verify step calibrates. A `read` case calibrates only by `read`.

Bulk calibration, `--from <file.md>`, takes a table of check, method and note, applies the same rules to each row, and is all or nothing. Every bulk run is recorded as a batch. At declare, a missing method warns and a method that cannot calibrate the case's provenance is an error. A rejection needs its reason.

**Why:** the ledger could not tell a check somebody tried from a check somebody agreed with. Reading the code again, at lines someone can open, is the only trial a read case has. Bulk calibration is allowed but must always show as bulk.

### R-27: Cited evidence exists when it is recorded

The file a method names must be found in the port. Every line range must start at line 1 or later, must not run backwards, and must end at or before the file's last line. The check runs when the calibration is recorded, and for every row of a bulk file. `run` and `verify` name no file. Rows already in a ledger are not re-read.

**Why:** the method is a claim specific enough for a reviewer to check, but the CLI could not tell whether the evidence was there. Refusing over evidence that was there when cited would be a new refusal on old work.

### R-28: The held-back draw is made within each requirement

The draw uses a hash of the salt and the check id, so it is reproducible and cannot be chosen after a result is seen. The only case of a requirement is never held back. At least one case of every requirement stays tuned. Where the draw would hold back all of them, the one with the highest draw goes tuned.

Counterexamples and rows added after the seal are tuned. A case a brief has shown is never held back, and the sync says how many it kept. An existing seal is not redrawn. `speclift validate --stage declare` warns when a sealed ledger holds a requirement back whole, and says to record one more case for it.

**Why:** a draw made check by check can hold back every case of a requirement, which leaves the builder with no statement of that behaviour. Redrawing a seal would put cases the builder has seen into the held-back set and spend it. A weaker seal is still a valid measurement of what it holds.

### R-29: A port goes without the held-back partition only by a named person's decision

`project.md` has a `Held-back partition` section with `- used: yes` as the default. `- used: no` needs a named person under `signed` and a reason under `why`, made before any seal. A delegated signature is refused.

Under `no`, nothing is drawn. `speclift checks seal` and `speclift checks open` refuse and say who decided. Status, the gate and the pack say that no held-back measure exists. A declaration that `declare` refuses has no effect: the partition stays in use.

**Why:** the partition is the only measure of whether a build was fitted to the cases it was shown. An agent deciding to drop it would be removing the check on its own work. Dropping it over a set already sealed would need every closed move made again.

### R-30: A case that waits for a decision or a contract is off its own bar

`BLOCKED BY MAP-n` takes a case off every bar while the mapping is undecided. `DEFERRED TO <contract>` puts the case on that moving contract's bar instead of its own, and recording it leaves the recording contract with no row. Each target must exist. A deferral must land on another moving contract, and a deferral that names its own contract is refused. `speclift contract case --deferred-to` records one between moves.

**Why:** a case that needs an undecided mapping cannot be met. A case that needs an operation no move has built can only pass against a test double. The label is given and not derived from `AFFECTS`, because only the person recording it knows whether its own move can meet it.

### R-31: The amendment log is append-only and names what each change takes back

The first entry is `initial`, the chain of versions is unbroken, and each entry has a reason and a signer. Each `change` or `withdrawal` says what it invalidated: check, contract or move ids, or `nothing` or `none`. An empty list is refused, and `nothing` cannot sit beside a name. A name that is not a check, contract or move in the port is refused. The command is `speclift amend initial|change|withdrawal`.

**Why:** a change to an approved declaration with no reason is indistinguishable from someone quietly moving the bar. A typo must not invalidate nothing without notice. Taking a decision back without naming the consequences is how the same ground is reworked from a different angle and never finishes. The version is a content hash (ADR-0004).

### R-32: A declaration edited with no amendment is reported at declare and refused at gate

The declaration version is a hash of `project.md` without its Priority section, plus `architecture.md`, `mappings.md` and `discovery.md`, each labelled with its file name. A change to any of the four counts as a change to the declaration. When the current hash does not match the last recorded version, `speclift validate --stage declare` reports a silent edit and the gate refuses.

**Why:** a move is built against all four documents, not only `project.md`. A version number somebody increments is what a person who edits without saying so would also forget.

### R-33: A calibration is asked to be confirmed when a later amendment touches it

A calibration is stale when an amendment made after it names its check or its contract, or does not say what it invalidated. A calibration with no recorded version is held against every amendment after the initial one that names it or its contract. An orphaned row is never asked. Nothing is invalidated automatically.

**Why:** a check calibrated against an older declaration may still hold, and only a person can say. The CLI refuses to let it pass unnoticed and does not throw it away.

### R-34: At most three prioritised moving contracts

`project.md` orders the work under Priority, with a reason for each position. Changing the order of the list is not an amendment. `speclift next` returns the lowest unstarted position, never cycles, and follows the substrate chain (R-35). An exhausted list is reported as empty.

**Why:** a list of twenty is a backlog, and a backlog is not an ordering. An agent that finishes the list must be told it is empty, not sent round again. The person's order decides which contract is next. The tool adds only what that contract waits for.

### R-35: Substrate is ported as a contract of the same id

A substrate entry with a reason, no contract document and no scope listing is refused at declare, and so is a cycle of substrates. A `depends on` field takes contract ids only, comma separated, or `none`. A substrate counts as not ported in five states. It has no move yet, its move is open, or its move escalated. Or an amendment took its closure back, or no scope list holds it. `speclift next` reports which of these it is waiting for.

**Why:** a dependent built before its substrate changes the substrate inside a move that is not its own. The refusal says what remedy fits each of the five states.

### R-36: The target mandate is a required, consistent section of `architecture.md`, signed by a named person

The section `## The target mandate` is a list of fields: `signed`, `style`, `layers`, `may depend on`, `ports`, `error model`, `result type`, `throw helper`, `may still throw`, `type conventions`, `language`, `stack`, `allowed dependencies`, `target state`, `staging means`. `speclift validate --stage declare` refuses a missing section, a blank field, and a field left as `[NEEDS DECISION]`. It also refuses a delegated signature and an inconsistent answer, such as a hexagonal style without `domain`, `application` and `adapters` layers. A declare error bears on every contract, so no move starts until it is answered.

**Why:** a decision the engineer made about the target never reached the target, because nothing carried it. The mandate lives in the architecture because that is the document written for the builder and embedded in every brief. An agent may propose it, and only a person signs it.

### R-37: The mandate's language is read from its first word

The first word, compared without case and with backticks and punctuation dropped, is the language. `ts` reads as `typescript`. A short name counts anywhere in the field, and a version written against a name is not part of it. A field that opens with no name, or names a checked language anywhere but first, is refused. Another language named first is accepted: its rules are derived and calibrated, and validation warns that it did not run them.

**Why:** `strict TypeScript` read by its first word is a language called `strict`, and every check would be skipped without anyone deciding that. The checked languages are one table, so recognition and checks cannot disagree.

### R-38: Allowed dependencies are specifiers

The field holds specifiers in backticks, a plain comma list with one specifier per entry, or `none`. A specifier is `[registry:]name[@version]`. A specifier with no version allows any version. An entry of several plain words is refused. A dependency joined to another by `and` or `or` without backticks is refused.

**Why:** a word read as a package by mistake would allow it, and a package not read would be refused wherever it is imported. The CLI guesses at neither.

### R-39: Mandate path fields hold only the path

`ports`, `throw helper` and each layer's directory are refused at declare when anything else is written there, including a trailing full stop.

**Why:** the text goes into the brief and into the commands that check the rule, where extra words break them.

### R-40: Evolvability is measured, with a baseline taken once per kind

`speclift evolvability record` takes a baseline once per baseline kind (`adding`, `extending`, `inserting`) on the source, before anything moves. `rebuilding` has no baseline, and a source measure of it is refused. The engineer declares the places allowed per kind in `project.md` and signs them. A kind nobody declared takes the default and warns that the framework chose it. A number looser than the default needs a reason. Insertion points are declared: what may be inserted, where, what must not change, and the rule that guards it.

**Why:** when a port is driven by adaptability, done is those measures taken before and after. A bar moved without a reason is a bar nobody can review. The CLI asks for the measurement and does not prescribe how to get it.

### R-41: A port may declare it took no baseline

`project.md` has an `Evolvability baseline` section with `- taken: yes` as the default. `- taken: no` needs a named person under `signed`, a `why`, and an `instead` that names the completion test used instead. A delegated signature is refused. The declaration is refused where a baseline exists. Under it, recording a source measure is refused and says who declared it. A slot nobody inserted into is still refused at the gate, and a target measure is still accepted.

**Why:** a port that drops evolvability and names no replacement has no completion test. The decision removes the port's own measure, so only a person may take it. Validation stays silent under it, because `--strict` would turn a warning into a permanent refusal. Status, the gate, the pack and `speclift evolvability` carry the decision instead.

### R-42: `ignore` entries are plain names at the target's top

An `ignore` entry is one name at the top of the target: letters, digits, `.`, `_`, `-`. A nested path, a path that climbs out, and a folder the mandate names as holding code are refused. A listed name that is not there warns. An entry is matched once, the same way for every use. It matches as written, or by case only where the disk finds the name by the given spelling.

**Why:** the rule applies to whole entries at the top, and a nested one would read as covered when it is not.

### R-43: A move does not start while a declare error bears on its contract

An error on a mapping bears on the contracts the mapping affects, or on every contract if it names none. An error in a contract document or on a check bears on that contract. Anything else, such as a project declaration or the amendment log, bears on all. `speclift move new` refuses on any of them.

**Why:** the move command tells an agent to validate first and not to work around a refusal, and nothing enforced it. Refusing every move on every open decision would make refusals noise.

## port

### R-44: A contract has one open move at a time

`speclift move new` refuses while the contract has a move that is open and not escalated, and names it. `speclift move brief <contract> --write` writes the open move's brief again, at the attempt it is on, from the record as it stands.

**Why:** a second move splits the attempts, the budget and the delta between two directories, and status follows only the later one.

**Not yet:** `speclift move new` on a contract whose first move is closed still creates a second move. That is right when an amendment took the closure back and wrong otherwise, and status then shows the contract as planned. Nothing tells the two apart, and no command retires a move made by mistake. Also, `speclift move brief --write` writes past an edit that no amendment records.

### R-45: `speclift move new` refuses while a substrate it depends on is not ported

The refusal names the substrate and its state, using the five states in R-35. A substrate the scope lists under Stays, Superseded or Deleted waits for nothing. `speclift archive` computes the same check.

**Why:** substrate ported inside a dependent's move is changed by a move that was not its own.

### R-46: A move has a budget of three attempts, then escalates

After three attempts the move escalates and stays open as evidence. `speclift move new` on the same contract starts a new move with a fresh budget. It carries the escalated move's behaviour delta into the new move. It empties the delta in the escalated move and notes which move holds it. A move with a blocked case on its bar cannot pass. A counterexample that contradicts an undecided point is a reason to escalate.

**Why:** what the first builder learned from the source must not be lost when the move stops. Emptying the escalated delta stops the same correction from being folded twice.

### R-47: The next attempt unticks every box in the move's tasks

`speclift move next <move-dir>` starts the next attempt from a clean brief and clears every box, including the attestations. The command says it did so.

**Why:** the builder's steps and every attestation were true of the attempt that failed. An attestation is of one attempt.

### R-48: The builder builds from the brief alone

The builder never opens the contract documents, `checks.md`, or a sealed file. Where the brief leaves something undecided, the builder does not look for the answer in the contract. Questions about the checks go through `speclift checks list` and `speclift status`.

**Why:** a builder that read the contract built the exact refusal messages of cases that were held back. The sealed ledger is kept in its own file so that reading or searching `checks.md` does not show held-back cases (ADR-0003).

### R-49: The brief shows exactly the bar

Cases in `must` are shown. Cases in `mustDiffer` are shown with every covering break's expect, and the target must meet every one. Borrowed and deferred cases are shown with where they came from.

Held-back cases are counted and never named. Blocked cases are named, with what they wait on, without their wording. A requirement whose every case is held back is dropped whole. The brief says how many cases are held back and nothing else about them.

**Why:** printing a requirement's statement with no case under it leaks the case it was hiding. A bar with a silent hole in it is the failure this rule exists to remove. A case that two breaks cover must show both breaks, or the builder meets only the last one declared.

### R-50: The brief carries the mandate, then the architecture, then the mappings

The mandate comes first, marked as the engineer's, signed, and not negotiable, with the rules it implies. The architecture follows with its headings pushed down two levels and written for the builder. `speclift validate --stage port` warns when the architecture names the framework's own files or commands. Then come every mapping that a case on the bar names, in either direction, and every mapping whose `affects` names the contract. No other mapping appears. Where no architecture is found, the brief says to stop.

**Why:** a brief is everything a builder is allowed to know. Before this, it did not say what the builder was building into. A mapping that names neither side is not this move's decision.

### R-51: The brief carries the scope and the captures its contract needs

The brief lists the declared scope under "The rest of the service". It lists each contract that moves, stays, is deleted or is superseded, and marks substrate as not a published operation. A captured answer goes in whole when a case the brief shows names it, or when a heading in the architecture names the contract's id. Other captures are listed by name and status line, with an instruction to stop and ask if building the contract needs one byte for byte.

**Why:** putting every named capture in every brief made each brief huge, mostly with the same pages repeated. A heading names who a page is for, which needs nothing new in the record.

### R-52: The brief speaks to a stranger

The brief defines every term it uses in a glossary and says the oracle class in plain words. It drops `SUPERSEDES`, `SUPERSEDED BY`, `EVIDENCE`, `PATHS` and source paths.

**Why:** the builder cannot see the checks or the files those labels point at, and has no use for them. The brief is the builder's only input, so every label that appears in it must be defined in it.

### R-53: A case is read in the source's terms through the brief's mappings

Where a case names something the source used and the target replaces, the builder checks it against what the mapping says the target uses. A case that names a source construct no mapping accounts for cannot be satisfied as written, and stops the whole move. A test may supply data the target ships without, such as a configuration row a mapping says is data. It supplies nothing the case does not state.

**Why:** the mappings are put in the brief so the builder does not decide them. They also say how the cases are read.

### R-54: There is one stop

The builder stops the whole move on a contradiction, an unsatisfiable case, or an unmet mandate, and says which lines. Everywhere else it builds the most likely behaviour and never leaves a placeholder that fails. Where nobody can tell the difference, such as a file name or a helper's shape, the builder chooses and lists the choice in its report. It asks only where the answer changes what a caller receives, what an operator sees or configures, or what a check measures. The mandate is never the side that gives way.

**Why:** a gap marker that fails if reached turns a missing decision into a broken target. Questions about what nobody can observe inflate the rebuild count and measure nothing.

### R-55: Each unsettled point is a confidence item

`speclift confidence add --contract X --where <file>:<line> --what W --basis read|platform|default --action A` gives the next stable id `C-n`. The target carries a comment `confidence: C-n` at the point. A declared gap is built the same way, with `--gap <id>`, and stays low until a person confirms it with `speclift confidence confirm <C-n> --who NAME`.

An item is resolved by a case with `speclift confidence resolve <C-n> --by <case>`, or retired with `speclift confidence retire <C-n> --why Y` when its point is gone from the target. A retired id is never reused. An item says whether it concerns the source or the target. A target item names who must confirm it.

**Why:** a target is complete code, always. Every place the builder chose a likely behaviour must be findable from the record to the code and back. An item of the target is a choice nobody can grade against the source, so it gets a person, not a score.

### R-56: `speclift validate --stage port` refuses a gap marker, an untagged item and an unknown tag

A line holding a gap marker, a `confidence:` tag that names no recorded item, and a recorded item tagged nowhere are all errors. A tag that names a retired item is refused. Retiring an item that the target still tags is refused. The scan skips the record, dot-named entries, installed packages and the report file at the target's root.

**Why:** the tag and the item are two halves of one link. A marker left in the target is a placeholder that fails, which R-54 forbids.

### R-57: The builder's reply ends with `## Questions the brief did not answer`

The heading is always present. With no questions it says `none`. `speclift questions import <report.md> --from W` refuses a report with no such heading, or one whose heading has neither a numbered list nor `none`, and records nothing. It keeps each item whole: the numbered line, the indented lines after it, and any lines that follow with no blank line between.

**Why:** an import that fails on a reply with no list loses the questions it was meant to keep.

### R-58: Questions live in `questions.md` and are worked to an answer

Each question is `open` until it is answered or accepted. `speclift questions answer <id> --where W` needs a place in the record: a file in the port, a case id, a `MAP-` or `BRK-` id, or `capture <file>`. `speclift questions accept <id> --why Y` needs a signed reason and a signer: `--who NAME` or `--delegated POLICY`. The CLI refuses an unsigned acceptance.

An open question blocks the gate. On an open endpoint with a fence, `speclift questions beyond <id> --endpoint E --why Y` marks a question the fence will answer from real traffic. It blocks nothing, is listed among the unknowns against the fence, and is refused at the gate if the endpoint loses its fence. A question about the operator surface, or about what a recorded case or rule already touches, is never `beyond`.

**Why:** questions that end in a report nothing reads again leave the record wrong. An open question is evidence that the record is not enough to build from. A held-back case is never named in a refusal while the seal is shut.

### R-59: Where the source was captured, verify with real dependencies and replay every capture

The verifier runs the target with its real dependencies and replays each captured request. Each difference is recorded as a counterexample, an environment difference with how it differs, or blocked. A pass against a test double alone is recorded as a weaker claim. The architecture says how to run the target for a check: the command, its settings, and what it must point at.

**Why:** a verification that ran against a double passed a target that the real dependency would have failed.

### R-60: Inside an allowance, answer questions by probe and save each answer whole

`speclift status` prints the allowance before anything is sent. A question about the source that the allowance can answer is answered by a probe, not by a guess. Each answer is saved whole under the record's captures: status line, headers and body. A surprising answer is asked again before it is recorded. After a request that gets no answer, the service is checked with a request whose answer is known. Nothing outside the allowance is sent, and with no allowance nothing is sent.

**Why:** an allowance is a bound, not a list of requests already made. A single surprising answer may be noise, and a service that hangs may have hung for an unrelated reason.

### R-61: Additions are declared by kind, and a caller must not reach one

`speclift additions add` records what the target holds that no contract asked for, as `scaffolding`, `insertion-stub`, `double` or `capability`, with `--reachable yes|no`. Anything a caller can reach is refused at `speclift validate --stage port` unless the architecture specifies it. A capability is refused even out of reach. An insertion records what it went in beside. The CLI cannot find additions by reading the target, so the one who builds one declares it.

**Why:** a capability needs a contract, or it must be put out of reach. Building one here is how a port quietly becomes a rewrite. A stub placed beside a stub measures the wiring and says nothing about a slot that holds something that works. Detection would need the CLI to parse the target's language (ADR-0005).

### R-62: Mandate rules are derived, briefed, calibrated and checked at port

The mandate implies seven rules with stable ids: `TM-LAYERS`, `TM-IO`, `TM-PORTS`, `TM-THROW`, `TM-RESULT`, `TM-TYPES` and `TM-DEPS`. `speclift rules sync` gives each a calibration row and `speclift rules calibrate <ID> --holds | --vacuous | --higher-bar | --amended` records a verdict. Every brief lists them. `speclift validate --stage port` reports every place the target breaks one as an error, whatever its calibration, ten places per rule and the rest counted.

`speclift mandate` prints each rule with its command and exits 1 while any is broken. For a language the CLI does not check, validation warns once per rule, with the command a verifier runs by hand. A target architecture with no evaluable rule is refused. The checks read text, not a syntax tree, and the text of each rule says what it cannot see.

**Why:** the mandate is not negotiable, so its checks do not depend on a verdict. Reading text keeps each check close to what its grep command finds and needs no dependency (ADR-0005).

**Known defect:** `TM-PORTS` reads `holds` on a ports file that is missing. A missing file should fail the rule, and does not.

### R-63: An import is judged as the target resolves it

`TM-DEPS`, `TM-IO` and `TM-LAYERS` read the target's own import map first. That is the `imports` of a `deno.json` or `deno.jsonc` at the root, then the dependency fields of a `package.json` there. The longest matching name wins, and `deno.json` wins over `package.json`.

A name mapped to a path is not a package, and `TM-LAYERS` holds it to the layers. A runtime module is not a package, and `TM-IO` refuses an I/O module in the core. A dependency is allowed when the mandate names it with no version or at the imported version, and refused when it names other versions only. A range in a manifest is not a pinned version.

**Why:** a name mapped to a path read as a package would pass a domain file that imports an adapter through an alias. A mandate that pins a version is met by that version written out, because a range can resolve to a version nobody allowed.

### R-64: A mandate path that read nothing is refused, and one that later reads nothing warns

A mandate path that holds files the scan can read, and had none read, is an error and `speclift archive` refuses on it. It says the path is a link, is listed under `ignore`, is spelled differently from the folder on disk, or lies under a dot-named folder. A path that holds only dot-named entries, `node_modules` or empty folders is not built yet and is not refused. After a move has closed, a mandate path with no code the scan read warns, and an unchecked language falls back to "nothing read". Dot-named code inside a layer warns, naming the entry. A target that is not there after a move has closed warns.

**Why:** the check is on the outcome, so a path shape no review has met is caught too. An early move may leave a layer unbuilt, so the warning waits until a move has closed.

### R-65: `staging` requires the six ST items in `STAGING.md`

When the mandate's `target state` is `staging`, `STAGING.md` at the target's root has `ST-START`, `ST-CONFIG`, `ST-HEALTH`, `ST-LOGS`, `ST-SHUTDOWN` and `ST-SMOKE`. `speclift staging record --command C --result passed|failed --evidence <file>` records a smoke run with the target's content hash. The evidence file must exist and hold something.

The latest run on the current target decides, so a pass after a failure clears it. Any later change to the target takes a run back. `speclift staging` exits 1 while anything is missing. A mandate that does not name staging refuses `speclift staging record`.

**Why:** a target that came back was never shown running as a service. What a text check can see is checked. What only a running service can show is left to the smoke run, and the table says which is which.

### R-66: The builder makes the target's own tools skip `CONFIDENCE.md`

`speclift confidence` writes `CONFIDENCE.md` at the target's root, in the framework's layout. The builder sets up the target's formatter, linter and any check that reads every file to leave it out, from the first move. The verifier runs `speclift confidence`, then the target's own verify command. A verify command that fails on the report fails the move. The file says so itself in its note.

**Why:** the framework cannot carry the rules of every formatter. The target already has a place where its formatter is told what to skip, and the builder owns it.

### R-67: Archive computes what it can

`speclift archive <move-dir>` refuses while any of these does not hold:

- no declare error bears on the contract
- no check of the contract is uncalibrated
- the target holds no gap marker
- tags match items, and every declared gap has an item
- the mandate's rules hold, where the CLI checks the language
- the smoke run stands, where the target runs in staging
- every substrate is ported
- no bar case lies outside the brief and the delta

For the last one it names how many cases and the first, and says to run `speclift move brief <contract> --write`. Calibrate a contract's checks before `speclift move new`.

**Why:** a box someone ticks is weaker than a fact the CLI can compute. A closed move that was never built to the bar is taken back anyway, so it must not close.

### R-68: Attestations use the template's words

Under the operator, builder and verifier headings, each attestation must appear in the move's tasks with the template's words, however the line is wrapped. A missing, reworded or unticked one is refused, and each wrong one is named. The builder's own steps stay boxes and measure progress only. A retired attestation counts as none. Boxes are never ticked by script.

**Why:** the CLI can tell that a line is absent or changed but not which, so it reports both the same way. An attestation is kept for what only that role can say.

### R-69: Folding keeps one heading per requirement

`speclift archive` receives the delta's new cases under the requirement the contract already has. A restated requirement is added under it, marked as a correction by the move, and the original is kept. A case with the same title and the same content is skipped. A case with the same title and different content refuses the archive, names the case, and writes nothing. Folding twice changes nothing.

**Why:** two readings under one title cannot both be the check, and choosing between them is a person's decision. Applying a correction by hand while a move is escalated must not double it.

### R-70: Archive rewrites move citations and syncs the ledger

`speclift archive` takes a move name or a path, syncs the ledger, and renames `moves/<id>` to `archive/<id>`. It rewrites every whole-segment citation of the old path in the record's markdown, except the four declaration documents and the logs. Appended records such as contracts and the amendment log are in scope: the rewrite adds, removes and rewords no entry. A record that cannot be read or written is a warning, and the move still closes. The sync is a warning if it fails. Nothing refuses a dangling citation.

**Why:** the four declaration documents are what the version hashes, so rewriting one would be a silent edit. A log records what a command printed, and rewriting it would make the record say something it did not.

### R-71: A closed move is taken back when the record moved under it

A closed move is taken back in two cases. A later amendment names its contract or move, or says nothing about what it invalidated. Or its bar holds a case its brief did not show.

The gate refuses, and `speclift validate --stage declare` warns. Archiving records the declaration version the move closed against. A move that closed before versions were recorded is held against every amendment. A case that becomes unblocked puts the case back on the bar, so the contract moves again against the decision.

**Why:** a closed target built to a smaller bar was never built to the bar it now has.

## gate

### R-72: What blocks the gate is one list

The list is the contract blockers plus every validation error reported through `gate`. `speclift status`, the pack and `speclift checks open` read the same list. `speclift checks open` refuses while it is not empty. A port that declared no held-back partition has no unsealed-partition blocker.

**Why:** a gate dry run found that what blocked it was computed in three places that disagreed. Clearing the list first is advice the CLI now enforces.

### R-73: The gate reports "ready", and separately what the decision rests on

The pack opens with both. "Ready to decide" means nothing the framework requires is left undone. The second list says what the decision rests on and what it does not. It names:

- a rebuild or a target completion test never measured
- a seal never sealed, never opened, or opened more than once
- break results or held-back results left blank
- a fence never read
- checks accepted with no recorded method
- a missing or stale smoke run
- confidence, and the decisions that no person signed

A port with no baseline or no held-back partition lists that, with who decided and why. `speclift validate --stage gate` prints both lists and returns them in `--json` as `decision`. The second list blocks nothing.

**Why:** a gate that reported zero errors was reached with every result blank. Deciding without a measure is the person's call, made knowingly.

### R-74: Sealing refuses while a held-out check is uncalibrated or nothing is held out

`speclift checks seal` refuses in either case. `speclift checks open --who NAME` happens once, with a named person, and is recorded. Opened twice, the set measures nothing, and the pack says so.

**Why:** the held-back set protects the port against being fitted to its own test. A second look at it turns it into a tuning set.

### R-75: While sealed, no held-back case is shown, changed or asked for

`speclift checks list` never returns a held-back row, with or without `--json`. `--partition held-out` refuses. `speclift checks calibrate` refuses a held-back check, alone or in a bulk file.

The ledger rows are kept in `checks.sealed.md` and the calibration log's held-back lines in `calibration-log.sealed.md`, and both return in time order when the seal opens. Status and the pack replace a held-back id with "a held-back case". A refusal never names one. A held-back case that names a stated path is not named while the seal is shut. The pack counts the cases a break covers that are held back, without naming them.

**Why:** a protection that covers the brief but not the ledger file, the list command, or the error messages still leaks the cases.

### R-76: Results are written by `speclift results record`

Every break result is required before the gate passes, whether or not the seal is open. After opening, every calibrated held-back case on a moving contract needs a result. Outcomes are `holds`, `fails` or `blocked` for a held-back case, and `held` or `did-not-hold` for a case a break covers.

`speclift results record <case> --outcome O --note N` refuses a case the gate does not ask for, an outcome of the wrong kind, and a result with no note. A missing or wrong-kind outcome refuses at the gate. A failure warns. `speclift evidence` keeps every result already recorded for a case still required.

**Why:** results typed into the pack were lost when the pack was recomputed. Whether to go through with a failure is a person's decision.

### R-77: The gate refuses an empty bar and a blocked case on a moving contract

An empty bar is refused, not only an all-rejected one. A blocked case on a moving contract is refused until the mapping is decided or a break covers the case.

**Why:** no move was measured against a case that was never on the bar, so the port does not do what the source does there.

### R-78: Evolvability at the gate

A kind with a baseline and no target measure is an error. A slot nobody inserted into is an error. A slot proven beside its own stub is an error. A measured miss, where the target needs more places than declared, is a warning. It is listed first in the pack, under its own heading, and needs a closed question from `speclift evolvability` (R-58). The declared targets are not changed after the results arrive.

**Why:** a measured failure is for the person at the gate, not a reason to refuse for ever. It still cannot be passed over: it is fixed and measured again, or accepted with a reason. Moving the bar after results arrive is what the framework exists to prevent.

### R-79: Rebuild a closed contract from its brief in an isolated environment

The rebuild test counts the questions a builder asks when it rebuilds a closed contract from its brief alone. The target is zero. It counts only observable questions inside the bounds, so a question marked `beyond` (R-58) is left out. Isolated means exactly this:

- a new directory from `mktemp -d`, with no instruction file in it or above it
- only the brief in it, written by `speclift move brief <contract>`
- a new process of the agent's command-line program, with that directory as its working directory
- no project or user settings, and no memory

A run whose confirmation reports anything else is not counted and opens a question that blocks the gate. A builder cannot know what it would have asked without the leak, so its own judgement that the leak made no difference is not accepted. An unrebuilt port warns at the gate.

**Why:** a record that needs a person beside it is not a record. A builder that can read project instructions inherits the answers, and the count then measures the wrong thing. The test is the cheapest decisive check of the whole method, so the engineer may decline it, and the warning makes declining visible.

### R-80: Under `--strict`, a fence warning stays a warning until its review point has come

The two fence warnings are a record-and-pass fence on an endpoint nothing bounded, and one nothing was extracted from. A review that names a date has come on that date. Any other review point cannot come before the cutover. `speclift validate` says how many warnings are expected and why.

**Why:** the gate's own procedure runs `--strict`, which turns every warning into an error. A fence that awaits real traffic would otherwise block the gate that precedes the traffic.

### R-81: Confidence is scored by the evidence, weakest link, and blocks nothing

`SCORE_TABLE` and `MODIFIERS` in `src/domain/confidence/score.ts` are the whole rule:

- 95: seen on the live source and matched byte for byte
- 85: seen on the live source, not compared byte for byte
- 70: read, and run against a stand-in in verification
- 60: read only
- 45: platform knowledge
- 30: a default with no evidence
- modifiers: minus 10 where verification differs from production, plus 10 where a testable claim was run

An operation scores its weakest behaviour. The port scores its weakest operation. Items that concern the target are unscored and listed apart.

A break no person signed is flagged as needing owner acceptance. A probe is advised only under a standing allowance. `speclift confidence` writes `CONFIDENCE.md` and the pack carries the same section. The gate lists the score among what the decision rests on and blocks nothing.

**Why:** an honest number is possible only when it is computed from evidence and not asserted. Low confidence is information for the engineers, not an error. A number for what the target adds would invite the reading that it is graded against the source.

### R-82: The pack states who decided and what was measured

The pack states these:

- unsigned mappings and the evolvability verdict
- break results per case, and held-back results
- who decided each signed decision
- calibration counted per method, with every bulk calibration listed
- paths, with who decided each uncovered one
- the probe allowance and who approved it
- confidence

A delegated decision is counted apart and shown with its policy, never as a person's.

**Why:** a pack that says less than the decision needs lets a reviewer approve what nobody measured.

### R-83: Attempts, escalations and touches are counted over every move

`speclift status` shows each contract's moves, attempts, escalations and touches, counted over every move the contract has had, escalated and archived ones included. The pack's contracts table counts the same way. The column that counts scenarios is named `scenarios`. The current move still decides the contract's state.

**Why:** an escalated move starts a new one with a fresh budget, and counting only the current move hid how much work a contract took.

## cross-cutting

### R-84: Refuse on a missing decision, never on a present one

The CLI refuses where a decision is missing. Where an engineer declared something, it carries it out and substitutes no preference. The one exception is two declarations that cannot both hold, such as oracle class 1 on a source declared as not runnable. The port's declaration overrides the framework's guidance, and target conventions are declared as structural rules in `project.md`. The templates and commands name no language, doc-comment style, file extension, package manager or tool (ADR-0005).

**Why:** a framework that substitutes its own preference for a decision the engineer made cannot be trusted with the next one.

### R-85: Authorship is agent, human or agent-with-gaps

Each contract declares its authorship. A gap names what belongs there, why a person writes it and not an agent, and at least one source reference. The brief carries a gap as an instruction, the move's tasks carry one line per gap, and the pack reports every gap with its reason.

**Why:** a gap with nowhere to look sends a person hunting, which is the work the gap existed to save. The pack lets a reviewer tell a deliberate reservation from something an agent failed at.

### R-86: A signature is a person's name, or a delegation with its policy

A name, or `person: <name>`, is a person's. `delegated: <policy>` or `delegated by <who>: <policy>` was taken under a policy a person set. A delegation that names no policy, or names no one who took it, is refused. Delegations are counted apart, and `speclift status` and the pack show how many decisions a person signed, how many were delegated, and how many are unsigned. Wherever the record takes a signature, it accepts both kinds: mappings, breaks, amendments, accepted questions and evolvability targets.

**Why:** a signature that was free text could not tell a person's decision from an agent's. A mapping signed under a delegation reads "no person signed it".

### R-87: One rule says what a named person is and what a reason is

These name nobody: a blank, a placeholder in angle brackets, `TBD`, `TBC`, `TODO`, `n/a`, `none`, `nobody`, `unknown`, `pending`, `unsigned`, `to be signed by`, `not yet`, `proposed`, `awaiting`, `unassigned`, and a bare `?` or `-`. Words that put a decision off refuse a signature wherever they stand. Words that name nobody refuse it only as the name itself, which is what is written before the first comma, full stop, semicolon or bracket. Any form of "delegate" is a delegation.

An agent named as itself, such as `the agent` or a product name that is the whole name, is not a person. A reason that opens by putting itself off is not one, but a reason may open with `none` or `unknown`. `none` stays an answer where it is one, such as the mandate's allowed dependencies. The rule applies wherever a name or reason is taken: at declare, and in `--who`, `--why`, `--confirm-by`, `--reject`, `--not-covered`, `--withdraw`, `--higher-bar` and `--amended`.

**Why:** two places that disagree about what a name is let a placeholder through one of them. The `--why` of `speclift contract case` is the case's own WHY, where `unknown` is the answer the instructions ask for.

### R-88: Only a named person may take certain decisions

Only a named person may take these decisions:

- sign the mandate
- skip the held-back partition
- approve a probe allowance
- decide Stays or Deleted
- sign a break
- decide a path goes uncovered
- state a platform behaviour
- declare no baseline
- confirm a gap item or a target item

An agent may propose any of them. A delegation is refused.

**Why:** each of these removes a measure of the agent's own work, or departs from what the source was seen to do. The second goes against the policy an agent works under. A name an agent writes that is not its own cannot be caught, and the record says so.

### R-89: A declaration that declare refuses takes no effect anywhere

Status, the gate, the pack, the briefs, `speclift checks open` and the seal commands all read the same decision. A port declared unused over a sealed set still holds its cases back. A probe allowance that names something that is not a contract stands for no contract. An allowance with `- allowed: no` beside its lines is two answers, and neither is taken.

**Why:** a refused declaration that still acts in one place makes the port behave as if it had been accepted, while declare says it was not.

### R-90: `barFor` puts each row in exactly one of `must`, `mustDiffer` or `excluded`

`barFor` in `src/domain/check/bar.ts` is the only place that decides it. Precedence is fixed: orphaned first, then held-out, then the two calibration states (uncalibrated and rejected), then a covering break. Only a calibrated, tuned, live row reaches a break's excuse or the bar. `mustDiffer` keeps every covering break in declared order, and a break that names a case twice counts once. Rows reach a contract through its own cases, `AFFECTS` and `DEFERRED TO`. A test holds the three buckets total and disjoint.

**Why:** eleven defects in two moves came from the same question answered in several places. One function makes a wrong derivation something that cannot be written.

### R-91: Cited evidence counts only when it lies under the port, the record or the source

Both the name as written and the place it resolves to must be under the port's directory, the record folder or the declared source. This holds whether the name is absolute or climbs out with `..`. The file store follows links, so a link at the root that lands elsewhere is refused. The same holds for a source path's file and for a one-file source.

**Why:** a calibration or a platform path that cites a file outside the port cites evidence nobody can review.

### R-92: The record is written by commands, and each refuses what the codec would

Nothing in the record is written by hand. The commands are `speclift contract case`, `contract path`, `checks calibrate`, `results record`, `additions add`, `confidence add|confirm|concerns|resolve|retire|ran|differs`, `questions import|add|answer|accept|beyond`, `staging record`, `amend`, `evolvability record`, `rules calibrate`, `target snapshot|restore` and `archive` (ADR-0003). `speclift contract case` refuses a title the contract already holds and a case with no `--evidence`.

It also refuses a `read` case whose evidence is not `<file>:<lines>`, and an `observed` or `probed` case with no source. `speclift additions add` refuses an unknown kind, a missing what or why, and a `--reachable` that is not outright `yes` or `no`. A case found during a move goes in the move's delta. Between moves it goes through `speclift contract case`.

**Why:** a port can end up with dozens of helper scripts for what the CLI had no command for. Each could write a record the validator would refuse. Commands that go through the codec refuse what the codec would.

### R-93: What lies in the target and is not it

The target's bounds are one rule, `targetBounds`, used by the scan, snapshot, restore and the mandate commands (ADR-0006). Left out without being listed are the record folder, the declared source, `.git` and `node_modules`. Also left out are a pinned copy of this package and the agent command folders that `speclift agents install` writes. A pinned copy is a folder at the top whose `package.json` names `speclift`. The `ignore` names are left out because they are listed.

Paths are matched by their real path in the disk's own spelling. A path that holds the target is not left out of it. The scan reads regular files only, follows no link, skips every dot-named entry at any depth, and reads a directory once. An entry the scan can neither read nor list is a warning. `CONFIDENCE.md` is skipped at the target's root only.

**Why:** the scan, the hash and the snapshot must agree on what the target is, or a rule passes over files another reader counts. Matching by spelling failed on links and on disks that ignore case. A link that lands in a left-out path would carry its files in.

### R-94: A snapshot is written under `partial-` with a manifest, then renamed

`speclift target snapshot [<name>]` copies the target under `partial-<name>` and renames it once whole, so a failed copy neither uses up the name nor can be restored. A manifest `<name>.md` lists what it copied. Links are copied as links. `speclift target restore <name>` plans everything before it moves anything. It refuses when it would put nothing back.

It never moves an entry that lands on the target or on a folder that holds it. What the target held goes into a `replaced-<time>` folder, not the bin. A partial failure is reported with where the old content is kept, and a second restore recovers. Both commands refuse where the target is in git, and say to use `git restore` or `git checkout` (ADR-0007). `speclift archive` takes a snapshot only for a target outside git.

**Why:** a revert path that can fail halfway and lose the target is worse than none. Nothing is deleted.

### R-95: Every command warns about stale agent commands

Every command except `speclift init` and `speclift agents` compares the installed agent commands with the package's and says on stderr which differ and which are not installed. The warning says to run `speclift agents install`. It warns and does not refuse, and deletes nothing.

**Why:** an agent that follows an old instruction file acts on rules the CLI does not hold.

### R-96: A flag that takes text refuses no value, and refuses another flag as its value

This holds for every command and every flag that takes text. A reason flag also refuses a placeholder (R-87). Replacing a not-covered reason prints the one replaced.

**Why:** a flag that swallows the next flag as its text records a reason that is a flag name.

### R-97: `speclift init` writes `speclift/`, targets `.`, and refuses to write into a package clone

The record folder is `speclift/`, with no setting. The target is the repository's root unless `--target <dir>` names a subtree. `speclift init` refuses to write the record into a folder whose `package.json` names this package. It says to keep the framework in a folder of another name (ADR-0008).

**Why:** the app belongs at the repository root with the record beside it. A record written into the framework's own clone would mix with the framework.

### R-98: Two limits stand, with the practice that covers them

First, placing a version after the fact. Before placing one, read the `invalidated` cell of every amendment recorded since that version was in force. If one names the contract, the move or the check, move the contract again.

Moving it again is always the safe route. Second, a case whose fix changes code that several operations share must do one of two things. It names every contract whose operations reach the code with `AFFECTS`, so each closed one is moved again and checked. Or the behaviour is the platform's own reading of a request, before any operation runs. Then it is a `platform:` path of the contract that owns that surface.

**Why:** the CLI cannot check a closed contract against a change in shared code, or against a version placed after the fact. The practice is stated in the agent commands because the CLI cannot enforce it.
