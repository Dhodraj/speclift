# Port: lending

> The test fixture. An invented legacy library lending service, written for the framework's tests:
> no real system stands behind it. Four operations move, one stays and one is deleted. It holds
> one of everything the rules check: a substrate, a contract with a gap a person writes, two
> open endpoints behind fences, a sealed partition, signed and undecided mappings, declared
> breaks that resolve conflicts, and evolvability measures on both sides.
>
> **It is clean at `assess` and at `declare`.** What blocks it is the gate: the rebuild measured
> over its declared target and a builder's question about it is still open, the two declared
> breaks have no result recorded, and the target has no `STAGING.md`.

## Source

- path: legacy/lending
- pinned at: 7b3e1d4
- frozen: 2026-09-20
- runnable: yes, the staging copy of the service, read-only
- oracle class: 1 probe
- oracle class reason: the staging copy answers chosen item types and dates through `Due_Date`, so class 1 holds for `due_date`. The other contracts are outside the probe allowance and stay class 3.

## Probe allowance

- address: the staging copy of the service, `https://lending-staging.example/loans`
- may send: `Due_Date` with an item type and a date, one request at a time
- never send: a request that writes, locks or changes the schema, any other operation, and anything to production
- contracts: due_date
- approved by: the engineer

## Target

- path: ./target
- architecture: speclift/architecture.md

## Why, and what done means

The service holds the lending rules of a library: a member's loan history, when an item falls due
and what a late return costs. A desk application and a web page call it, and it reaches the
database through a helper library nobody has the source of. It cannot take a new step in front of
its database calls without touching every operation.

Done means, as numbered criteria a scope decision can cite.

### DM-1

- statement: Every contract in the Moves list is closed, with its checks calibrated and the held-back partition opened once.

### DM-2

- statement: Inserting a step that times each query changes one place, measured on the source before anything moves and on the target at the gate.

## Source identity

- published operations: 5
- source operations: 5
- in both: 5
- published only: 0
- source only: 0
- identity: confirmed
- evidence: the five operations the desk application and the web page call are the five `Loans.vb` implements, name for name. `Card_Check` is public and called by neither, so it is substrate rather than an operation. The surface is all this confirms: every operation calls DEP-1, which cannot be read, so the bodies behind a confirmed surface are unread.
- published only disposition: not applicable, the count is zero
- source only disposition: not applicable, the count is zero

## Immovable dependencies

### DEP-1

- what: `DbHelper.dll`. Every database call goes through it, and its source is not held, so what it does with a connection or an error is unreadable.
- disposition: rewritten
- version: unknown
- ceiling: 3

## Scope

### Stays

- `renew_loan` the renewal of a loan: it refuses a member who holds 10 loans and otherwise extends the due date by the period of its item type. DM-1. Decided by the engineer.

### Deleted

- `branch_codes` the list of branch codes. No caller is known, and the `closing_days` rows already name every branch. DM-1. Decided by the engineer.

### Superseded

- none. The target exists and was measured, and it provides nothing the source already did. Revisit once the target architecture names an error taxonomy, which would supersede behaviour recorded here.

### Moves

- `loan_history` moves behind a fence. It answers any member id, so the fence records every call and the recorded set becomes the enumeration.
- `card_check` the check character of a library card. Substrate, and it goes first.
- `fine_amount` the overdue fine.
- `due_date` the due date of a loan.

## Priority

- `card_check` it is substrate. `fine_amount` reads the card number through it.
- `due_date` the smallest contract, and the only one the staging copy can answer.
- `fine_amount` the hardest, with a gap a person writes.

## Structural rules

### INV-1

- statement: A late day is a day after the due date. The day an item comes back is never counted as late for being the day it came back.
- how checked: read the late-day count across the target source: it is the number of days between the due date and the return date, with neither end added.
- forbids: counts the return day|return day is counted

### INV-2

- statement: Every database call goes through one adapter.
- how checked: grep for connection and command types outside the adapter directory.

### INV-3

- statement: No commented-out code in ported output.
- how checked: grep for comment lines whose body parses as code.

### INV-4

- statement: A failure is never answered with a success.
- how checked: grep for error answers returned from an operation as a value the caller takes for a result.
- forbids: a success whose

## Evolvability targets

| kind | places | why |
|---|---|---|
| adding | 1 | A new operation is new files and one line in the composition root. |
| extending | 1 | A closing-day rule is one rule in one place once a person writes it. |
| inserting | 1 | The composition root is the one place an adapter is chosen. |
| rebuilding | 3 | Three questions, not zero, because of DEP-1: a rebuild from the record has to ask what the helper library did with a connection, with an error and with a missing value. |

## Insertion points

### SLOT-1

- what: A database adapter.
- where: The one contract every database call goes through.
- unchanged: Every caller of the slot, and every recorded behaviour of every contract that reads.
- guarded by: INV-2

## Fidelity floor

### FF-1

- statement: The exact bytes of every refusal string reach the caller unchanged.
- note: Callers display these.

## Acceptance

Agreement is decided on the returned string, byte for byte. A refusal is compared by its text.
Nothing is declared as varying.

## Declared breaks

### BRK-1

- contract: fine_amount
- what: The return day is counted as a late day, so every late loan is fined one day too many.
- why: A late day is a day after the due date, and a borrower returning the day after the due date is one day late, not two.
- expect: The target counts the days after the due date only. A loan returned the day after its due date is fined `20`, not `40`.
- addresses: INV-1
- breaches: none
- covers: fine_amount:returned-the-day-after-the-due-date
- signed: the engineer

### BRK-2

- contract: due_date
- what: An unknown item type is answered with a success and the date 1900-01-01.
- why: INV-4 forbids it, and a caller that checks only that a date came back takes 1900-01-01 for a due date.
- expect: The target refuses an unknown item type with an error, `unknown item type`, and no date.
- addresses: INV-4
- breaches: none
- covers: due_date:an-item-type-with-no-lending-rule, due_date:an-unknown-item-type-answers-with-a-success, due_date:a-fault-in-the-helper-library-reaches-the-caller
- signed: the engineer

## Substrate

### `card_check`

- why: It turns a library card number into its check character, and `fine_amount` reads the card number through it, so changing it changes every fine's lookup.
- version: 1

## Working rules

- One contract per move. Three attempts, then revert to clean and escalate.
