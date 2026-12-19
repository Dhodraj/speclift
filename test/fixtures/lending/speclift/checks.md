# Checks

> Machine written. One row per scenario in `contracts/`, plus one row for each
> other contract a scenario says it affects.
>
> A check earns the right to fail something by holding against the frozen
> source first. One that fails there is a broken detector and is rejected, not
> recorded as a finding about the port.
>
> The partition is assigned by hashing the check id against the salt below. It
> is not a choice, and it cannot be revisited after a result is seen.

## Seal

- held-out fraction: 0.25
- salt: lending-1
- sealed at: 2026-12-19T10:28:13.809Z
- held-out count: 8
- digest: sha256:0aac961b9470b7e1

## Openings

_Never opened._

## Rule calibration

> One row per structural rule, tried against the code already in the target.
> A rule the existing code breaks is either wrong, or a bar new code is held to
> and old code is not. Both are decisions, so both carry a reason.

| rule | verdict | note |
|---|---|---|
| INV-1 | vacuous | there is no target code yet, so nothing violates it. Recalibrate once the target has code. |
| INV-2 | vacuous | there is no target code yet, so nothing violates it. Recalibrate once the target has code. |
| INV-3 | vacuous | there is no target code yet, so nothing violates it. Recalibrate once the target has code. |
| INV-4 | vacuous | there is no target code yet, so nothing violates it. Recalibrate once the target has code. |
| TM-LAYERS | holds |  |
| TM-IO | holds |  |
| TM-PORTS | holds |  |
| TM-THROW | holds |  |
| TM-RESULT | holds |  |
| TM-TYPES | holds |  |
| TM-DEPS | holds |  |

## Ledger

| check | contract | source | provenance | partition | calibration | note | calibrated against |
|---|---|---|---|---|---|---|---|
| card_check:a-check-of-ten-is-written-as-x | card_check | - | read | tuned | calibrated |  | vebd7220d21 |
| card_check:an-empty-string | card_check | - | read | tuned | calibrated |  | vebd7220d21 |
| card_check:failure-at-the-boundary | card_check | - | read | tuned | calibrated |  | vebd7220d21 |
| card_check:first-digit-weighs-10 | card_check | - | read | tuned | calibrated | orphaned | vebd7220d21 |
| card_check:letters-in-a-card-number | card_check | - | read | tuned | rejected | the THEN records that what the runtime does with a letter was not established | vebd7220d21 |
| card_check:no-input-at-all | card_check | - | read | tuned | calibrated |  | vebd7220d21 |
| card_check:the-weight-of-each-position | card_check | - | read | tuned | calibrated |  | vebd7220d21 |
| due_date:a-dvd-is-due-after-7-days | due_date | - | probed | tuned | calibrated |  | vebd7220d21 |
| due_date:a-fault-in-the-helper-library-reaches-the-caller | due_date | - | read | tuned | rejected | the THEN records that what the helper library raises was not established | vebd7220d21 |
| due_date:a-loan-never-returned-is-written-with-an-empty-return-date | due_date | loan_history | read | tuned | calibrated |  | vebd7220d21 |
| due_date:an-unknown-item-type-answers-with-a-success | due_date | - | probed | tuned | calibrated |  | vebd7220d21 |
| due_date:the-item-type-is-bound-as-a-parameter | due_date | - | read | tuned | calibrated |  | vebd7220d21 |
| fine_amount:a-database-error-is-the-answer | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 |
| fine_amount:a-fine-never-exceeds-the-replacement-cost | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 |
| fine_amount:commented-out-desk-code | fine_amount | - | read | tuned | rejected | this is a structural rule about the target, not a behaviour of the source. It is INV-3 | vebd7220d21 |
| fine_amount:loan-not-yet-due | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 |
| fine_amount:no-such-loan | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 |
| fine_amount:returned-the-day-after-the-due-date | fine_amount | - | read | tuned | calibrated |  | vebd7220d21 |
| loan_history:a-loan-never-returned-is-written-with-an-empty-return-date | loan_history | - | read | tuned | calibrated |  | vebd7220d21 |
| loan_history:a-member-who-never-borrowed-answers-nothing | loan_history | - | read | tuned | calibrated |  | vebd7220d21 |
| loan_history:a-members-history-runs-its-fixed-statement | loan_history | - | read | tuned | calibrated |  | vebd7220d21 |
| loan_history:a-title-holding-a-comma-is-not-quoted | loan_history | - | read | tuned | calibrated |  | vebd7220d21 |
| loan_history:row-order-follows-the-database | loan_history | - | read | tuned | rejected | asserts nothing a run could contradict | vebd7220d21 |
