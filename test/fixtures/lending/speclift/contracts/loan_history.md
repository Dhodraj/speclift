# Contract: Loan_History

## Boundary

- operation: Loan_History(MemberId) As String
- seam: clean
- oracle class: 3
- depends on substrate: none
- discovered from: read
- depends on: none
- inputs: a member id
- outputs: one string, the member's loans as comma separated lines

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
| P-1 | Loans.vb:9 | the call into the helper library: the fixed statement and the member id are passed on | - | - | - |
| P-2 | Loans.vb:10-14 | the loop over the rows, none or many, each row joined with commas, and the exit: the lines are joined with line feeds and returned | - | - | - |
| P-3 | Loans.vb:9 | the helper library raises: nothing here catches it | - | DEP-1 cannot be read, and the staging copy is probed only through Due_Date, so what a raised statement answers here was never seen | the engineer |

## Recorded behaviour

### Requirement: A member's history runs its fixed statement

The system SHALL run one fixed statement, with the member id bound as its parameter.

#### Scenario: a member's history runs its fixed statement

- **PROVENANCE** read
- **WHEN** Loan_History is called with a member id
- **THEN** the fixed statement reaches the database, with the member id bound as its parameter
- **PATHS** P-1

### Requirement: Loans are written as CSV lines

The system SHALL write each loan as one line of comma separated values, the lines joined by a line feed.

#### Scenario: a history is written as csv lines

- **PROVENANCE** read
- **WHEN** the member has loans
- **THEN** the answer is one line for each loan, holding the member's name, phone, the title, the loan date and the return date joined by commas, the lines joined by a line feed
- **MAPPINGS** MAP-1, MAP-2
- **PATHS** P-2

#### Scenario: a member who never borrowed answers nothing

- **PROVENANCE** read
- **WHEN** the member has no loans
- **THEN** the body is the empty string
- **PATHS** P-2

#### Scenario: a title holding a comma is not quoted

- **PROVENANCE** read
- **WHEN** a title in a row holds a comma
- **THEN** the comma is written as it is, so the line has one more field than the row has columns
- **PATHS** P-2

### Requirement: A loan never returned has an empty return date

The system SHALL write a return date that is `NULL` as an empty field.

#### Scenario: a loan never returned is written with an empty return date

- **PROVENANCE** read
- **WHEN** the return date of a loan is `NULL`
- **THEN** the field is empty and the commas around it stay
- **AFFECTS** due_date
- **MAPPINGS** MAP-4
- **PATHS** P-2

## Unnamed behaviour

### Requirement: The row order depends on the database

The order of the lines in an answer depends on the database.

#### Scenario: row order follows the database

- **PROVENANCE** read
- **WHEN** a member's history is returned
- **THEN** the lines are in whatever order the database returns the rows
- **PATHS** P-2

## Counterexamples

## Decisions

### Deviations

-

### Preserved under protest

-
