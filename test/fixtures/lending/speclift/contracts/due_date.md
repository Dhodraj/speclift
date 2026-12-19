# Contract: Due_Date

## Boundary

- operation: Due_Date(ItemType, LoanDate) As String
- seam: clean
- oracle class: 1
- depends on substrate: none
- discovered from: read
- depends on: none
- inputs: an item type and a loan date
- outputs: one string, the due date as yyyy-MM-dd

## Authorship

- written by: agent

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
| P-1 | Loans.vb:18 | the call into the helper library, with the item type bound as a parameter | - | - | - |
| P-2 | Loans.vb:19-21 | the branch taken: no lending period for the item type, and the answer is the date 1900-01-01 | - | - | - |
| P-3 | Loans.vb:26 | the exit: the loan date plus the period, written as yyyy-MM-dd | - | - | - |
| P-4 | Loans.vb:22-25 | the branch taken and not taken: a null period is zero days, any other period is read as whole days | - | - | - |
| P-5 | Loans.vb:26 | the loan date moves forward by the days, across the end of a month or a year | - | - | - |
| P-6 | platform: the host's date formatting | the year digits of `yyyy` follow the calendar of the host's culture, and a host set to a calendar other than the Gregorian writes another year | documented the runtime's custom date format strings, which say the calendar of the current culture is used | a request to the production host is outside the probe allowance, and the staging copy runs in a culture the port cannot choose, so a probe shows what that one host writes and nothing about the production host | the engineer |

## Recorded behaviour

### Requirement: The due date is the loan date plus the lending period

The system SHALL write the due date as the loan date plus the lending period of the item type: 21 days for a book, 7 for a DVD and 0 for a reference item.

#### Scenario: a book falls due after 21 days

- **PROVENANCE** read
- **WHEN** Due_Date is called with the item type `BOOK` and the loan date 2026-03-02
- **THEN** the answer is exactly `2026-03-23`
- **PATHS** P-3, P-4, P-5

#### Scenario: a dvd is due after 7 days

- **PROVENANCE** probed
- **SOURCE** probe
- **WHEN** Due_Date is called on the staging copy with the item type `DVD` and the loan date 2026-03-02
- **THEN** the answer is exactly `2026-03-09`
- **PATHS** P-1, P-3

#### Scenario: a loan near a month end may fall due in the next month

- **PROVENANCE** read
- **WHEN** the loan date is near the end of a month
- **THEN** the due date may fall in the next month
- **PATHS** P-3

### Requirement: An unknown item type is answered as a date or fails

The system SHALL answer an item type with no lending period with the date `1900-01-01`, and let a failed lookup reach the caller on the same channel.

#### Scenario: an item type with no lending rule

- **PROVENANCE** read
- **WHEN** the item type has no lending period
- **THEN** the answer is a success whose value is exactly `1900-01-01`
- **PATHS** P-2

#### Scenario: an unknown item type answers with a success

- **PROVENANCE** probed
- **SOURCE** probe
- **WHEN** Due_Date is called on the staging copy with an item type that does not exist
- **THEN** the call succeeds, the same as for a known item type, and the answer is exactly `1900-01-01`
- **PATHS** P-2

#### Scenario: a fault in the helper library reaches the caller

- **PROVENANCE** read
- **WHEN** the helper library itself fails
- **THEN** whatever the helper library raises reaches the caller, which has not been established
- **PATHS** P-1

### Requirement: The item type is a parameter

The system SHALL pass the item type to the database as a bound parameter.

#### Scenario: the item type is bound as a parameter

- **PROVENANCE** read
- **WHEN** Due_Date is called with an item type that holds a single quote
- **THEN** the item type reaches the database as a value and the statement is unchanged
- **PATHS** P-1

#### Scenario: the item type is matched exactly

- **PROVENANCE** read
- **WHEN** Due_Date is called with an item type that has a trailing space
- **THEN** the item type reaches the database as it was sent, with no trimming and no change of case
- **PATHS** P-1

## Unnamed behaviour

## Counterexamples

## Decisions

### Deviations

-

### Preserved under protest

-
