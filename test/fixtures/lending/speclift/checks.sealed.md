# Sealed checks

> Machine written. The held-back rows of the ledger, kept out of `checks.md` while the
> partition is sealed, so that reading or searching the ledger does not show what is held
> back. **Do not open this file before the gate.** `speclift checks open` merges these rows
> back into `checks.md`.

## Ledger

| check | contract | source | provenance | partition | calibration | note | calibrated against |
|---|---|---|---|---|---|---|---|
| due_date:a-book-falls-due-after-21-days | due_date | - | read | held-out | calibrated |  | vebd7220d21 |
| due_date:a-loan-near-a-month-end-may-fall-due-in-the-next-month | due_date | - | read | held-out | rejected | asserts nothing a run could contradict | vebd7220d21 |
| due_date:an-item-type-with-no-lending-rule | due_date | - | read | held-out | calibrated |  | vebd7220d21 |
| due_date:the-item-type-is-matched-exactly | due_date | - | read | held-out | calibrated |  | vebd7220d21 |
| fine_amount:a-changed-due-date-shows-on-the-next-call | fine_amount | - | read | held-out | calibrated |  | vebd7220d21 |
| fine_amount:loan-already-paid | fine_amount | - | read | held-out | calibrated |  | vebd7220d21 |
| fine_amount:the-fine-is-read-from-the-loans-table | fine_amount | - | read | held-out | calibrated |  | vebd7220d21 |
| loan_history:a-history-is-written-as-csv-lines | loan_history | - | read | held-out | calibrated |  | vebd7220d21 |
