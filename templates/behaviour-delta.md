# Behaviour delta: {{contract}}

> A reviewable correction to what we recorded about the source.
>
> The contract document is append only, which keeps the record honest and leaves
> one problem: when a reading turns out to be wrong, appending a second reading
> gives you two and no note of which came first. This file is the answer. On
> `speclift archive` it folds into the contract, and nothing is deleted: a corrected
> reading is marked **SUPERSEDED BY** and keeps its place. A case the contract already
> holds with the same content is skipped, and one whose title it holds with different
> content stops the archive, so settle which reading is right before closing.
>
> Borrowed from OpenSpec's ADDED, MODIFIED and REMOVED sections, with one
> difference. OpenSpec replaces, because there the spec is the only statement of
> intent there is. A port supersedes, because the history of what somebody
> believed the source did is exactly what a cutover decision wants to see.
>
> Leave a section empty if it does not apply. Delete the file if nothing changed.

## ADDED Requirements

_Cases nobody had recorded before. Usually what probing found while building._

## MODIFIED Requirements

_A reading that was wrong. Every scenario here needs **SUPERSEDES** naming the
check it replaces, or the record ends up holding both and saying nothing about
which is current._

## REMOVED Requirements

_A reading withdrawn entirely, one per line as `` `<check-id>`: why ``._

_The reason is required. A reading withdrawn without one is indistinguishable
from a reading nobody could make pass, and those two need opposite responses._
