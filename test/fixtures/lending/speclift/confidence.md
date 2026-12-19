# Confidence

> Written by `speclift confidence`, never by hand. Each item is a point where the source's
> behaviour was not established, so the builder implemented the most likely behaviour and
> tagged the code there with the item's id. `concerns` is `source` for such a point, and
> `target` for something the target adds that the source never had, which is in no score and
> is confirmed by the person `to confirm` names. The other two tables are evidence a score reads.

## Items

| id | contract | where | what | basis | action | gap | confirmed | resolved by | concerns | to confirm |
|---|---|---|---|---|---|---|---|---|---|---|
| C-1 | fine_amount | domain/closing-days.ts:1 | Closing days are not counted as late: the days a branch is closed are taken off the late days, up to the number of late days | read | the person who owns the closing-day calendar confirms the days each branch is closed against Loans.vb:73-113 | closing-days | - | - | source | - |
| C-2 | card_check | domain/card-check.ts:4 | A segment above 32767 fails the call with the runtime's overflow error, as CShort does on the source's runtime | platform | send one call with a card number above 32767 to the staging copy and record the answer as a probed case | - | - | - | source | - |

## Retired

_Items whose point is no longer in the target, each with why and when. None is scored._

| id | contract | what | why | on |
|---|---|---|---|---|

## Claims run

| mapping | note |
|---|---|

## Environment differences

| applies to | how |
|---|---|
