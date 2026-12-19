# Contract: Fine_Amount

## Boundary

- operation: Fine_Amount(LoanId) As String
- seam: introducible
- oracle class: 3
- depends on substrate: card_check
- discovered from: read
- depends on: none
- inputs: a loan id
- outputs: one string, either the fine in pence or a refusal
- note: the seam is introducible because the renewal check shares its data access.

## Authorship

- written by: agent-with-gaps

### Gap: closing-days

- what: The closing-day calendar. Which days a branch is closed, and so not counted as late, per branch.
- why: It is a business rule, not a translation. An agent reading the source would produce something that reads as deliberate, and nobody could tell an invented rule from the real one.
- source: Loans.vb:73-113, the `closing_days` table
- mappings: MAP-5

## Bindings

### Binding: in-process-call

- protocol: a call of the public method on `Loans`, from the desk application and from the web page
- published: yes
- compare: the returned string byte for byte
- note: the only way either caller reaches it

## Source paths

> Written by `speclift contract path`, never by hand. One row per path through the source for this
> contract: a branch taken or not taken, a loop with none or many, an exit, an error or catch
> path, a call into a dependency. `where` is `<file>:<lines>` in the source. What the hosting
> platform answers and no source file holds is a path too: `where` is `platform: <what provides
> it>`, and `evidence` is `capture <file>` or `documented <where the platform says so>`. A
> scenario names the paths it covers with `PATHS`. `speclift validate` refuses a path no live case
> names, unless `not covered` says why none does and `decided by` names the person who decided it.

| id | where | what | evidence | not covered | decided by |
|---|---|---|---|---|---|
| P-1 | Loans.vb:31-32 | the statements read the one `loans` table | - | - | - |
| P-2 | Loans.vb:48 | the late days are counted from the due date to the return day, the return day included | - | - | - |
| P-3 | Loans.vb:32 | the call into the helper library, with the loan id as a bound parameter, which answers from its default database | - | - | - |
| P-4 | Loans.vb:33-35 | an exit: the card number gave no check character or no row came back, and the answer is a refusal | - | - | - |
| P-5 | Loans.vb:45-47 | an exit: the loan is already paid, and the answer is a refusal | - | - | - |
| P-6 | Loans.vb:42-44 | an exit: the loan is not yet due, and the answer is `0` | - | - | - |
| P-7 | Loans.vb:49-50,73-113 | the closing days: a day or two for each branch that is taken off the late days | - | the closing-day calendar is the declared gap closing-days, whose rule a person owns. It is built as confidence item C-1, and no case records it | the engineer |
| P-8 | Loans.vb:50-51 | an exit: the fine in pence, as a decimal string, at most the replacement cost | - | - | - |
| P-9 | Loans.vb:52-53 | the catch: the database raises, and its error text is the answer | - | - | - |

## Recorded behaviour

### Requirement: A late loan is fined, up to its replacement cost

The system SHALL return the fine in pence as a decimal string, 20 pence for each late day and never more than the replacement cost of the item.

#### Scenario: a fine never exceeds the replacement cost

- **PROVENANCE** read
- **WHEN** Fine_Amount is called for an unpaid loan returned 400 days after its due date, for an item that costs 1500 pence
- **THEN** the body is exactly `1500`
- **PATHS** P-3, P-8

#### Scenario: a database error is the answer

- **PROVENANCE** read
- **WHEN** the database raises while Fine_Amount reads the loan
- **THEN** the body is the database's error text
- **PATHS** P-9

### Requirement: Each exit has its own exact wording

The system SHALL answer a loan that does not exist with `no such loan`, a loan not yet due with `0` and a loan already paid with `Loan already paid.`.

#### Scenario: no such loan

- **PROVENANCE** read
- **WHEN** the loan query returns no rows
- **THEN** the body is exactly `no such loan`
- **PATHS** P-4

#### Scenario: loan already paid

- **PROVENANCE** read
- **WHEN** the loan is overdue and its fine is already paid
- **THEN** the body is exactly `Loan already paid.`
- **PATHS** P-5

#### Scenario: loan not yet due

- **PROVENANCE** read
- **WHEN** the loan is returned on or before its due date, or is still out and not yet due
- **THEN** the body is exactly `0`
- **PATHS** P-6

#### Scenario: returned the day after the due date

- **PROVENANCE** read
- **WHEN** Fine_Amount is called for an unpaid loan returned the day after its due date
- **THEN** the source counts the return day as a late day, so the fine is for two days and the body is exactly `40`
- **PATHS** P-2, P-8

### Requirement: The fine is read from one table

The system SHALL read every loan from the table `loans`.

#### Scenario: the fine is read from the loans table

- **PROVENANCE** read
- **WHEN** Fine_Amount is called with any loan id
- **THEN** the loan is read from `loans`
- **MAPPINGS** MAP-5
- **PATHS** P-1

#### Scenario: a changed due date shows on the next call

- **PROVENANCE** read
- **WHEN** the due date of a loan in `loans` changes between two calls
- **THEN** the second call returns the fine for the new due date, because nothing is cached
- **MAPPINGS** MAP-5
- **PATHS** P-1, P-3

## Unnamed behaviour

### Requirement: Dead desk code must not be reinstated

The source holds a commented-out desk application version of the check.

#### Scenario: commented-out desk code

- **PROVENANCE** read
- **WHEN** the ported check is reviewed
- **THEN** the commented-out desk code is not carried over

## Counterexamples

## Decisions

### Deviations

-

### Preserved under protest

-
