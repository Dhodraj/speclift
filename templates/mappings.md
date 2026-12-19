# Dependency mappings

> One entry per construct in the source dependency, and what preserves it in the
> target dependency.
>
> A declared break is the wrong shape for this. A break says a behaviour must not be
> preserved. A mapping says it must be preserved, and here is the translation that
> preserves it.
>
> This is the class that goes wrong quietly. Nothing fails: numbers shift and trust
> erodes over weeks.

## Mappings

### MAP-1

- construct: [NEEDS DECISION: the construct in the source dependency]
- from: [NEEDS DECISION: what it does there]
- to: [NEEDS DECISION: what preserves it in the target dependency]
- hazard: [NEEDS DECISION: how this goes wrong quietly if the mapping is wrong]
- assumption: [NEEDS DECISION: testable, meaning a query could contradict it, or accepted, meaning none could]
- claim: [NEEDS DECISION: required when testable. The assertion to run]
- signature: [NEEDS DECISION: required when accepted. No query can falsify it, so whoever signs is the only thing standing behind it. A person's name, or `delegated: <policy>` when it was decided under a policy a person set, which the pack counts apart]
- affects: [NEEDS DECISION: contract ids whose recorded behaviour depends on this, or none]

_An unclassified assumption is a refusal. Deciding whether a claim is about data or
about the application is the work, and skipping it is how a silent difference ships._

_Delete this file if nothing is being substituted._
