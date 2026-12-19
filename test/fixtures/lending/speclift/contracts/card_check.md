# Contract: CARD_CHECK

## Boundary

- operation: Card_Check(CardNumber As String) As String
- seam: clean
- oracle class: 3
- depends on substrate: none
- discovered from: read
- depends on: none
- inputs: one string, the library card number
- outputs: one string, the check character of the card number
- note: it is public and called by neither the desk application nor the web page, so it is reachable in process and not by a caller.

## Authorship

- written by: agent

## Bindings

_None. `Card_Check` is reachable in process only, so there is one implicit surface._

## Source paths

> Written by `speclift contract path`, never by hand. One row per path through the source for this
> contract: a branch taken or not taken, a loop with none or many, an exit, an error or catch
> path, a call into a dependency. `where` is `<file>:<lines>` in the source. What the hosting
> platform answers and no source file holds is a path too: `where` is `platform: <what provides
> it>`, and `evidence` is `capture <file>` or `documented <where the platform says so>`. A
> scenario names the paths it covers with `PATHS`. `speclift validate` refuses a path no live case
> names, unless `not covered` says why none does.

| id | where | what | evidence | not covered |
|---|---|---|---|---|
| P-1 | Loans.vb:117-119 | the branch taken: no input at all returns the empty string | - | - |
| P-2 | Loans.vb:120-122 | the branch taken: an input of fewer than 9 characters returns the empty string | - | - |
| P-3 | Loans.vb:125-133 | the loops with many: each of the first 9 digits is weighted, from 10 down to 2, and added | - | - |
| P-4 | Loans.vb:123-124 | the branch taken: a segment of the card number above 32767 makes `CShort` fail with an overflow error | - | - |
| P-5 | Loans.vb:134-138 | the exit: the check is the weighted sum taken from 11 modulo 11, written as a digit, or as `X` for 10 | - | - |

## Recorded behaviour

### Requirement: The check is a weighted sum modulo 11

The system SHALL weight the first 9 digits from 10 down to 2, add them, and write the check as 11 minus the sum modulo 11, taken modulo 11, with `X` for 10.

#### Scenario: first digit weighs 10

- **PROVENANCE** read
- **WHEN** Card_Check is called with a card number whose first digit is 1 and whose other eight digits are 0
- **THEN** the sum is 10 and the result is `1`
- **SUPERSEDED BY** card_check:the-weight-of-each-position

#### Scenario: the weight of each position

- **PROVENANCE** read
- **WHEN** Card_Check is called with any card number of 9 digits or more
- **THEN** for the digit at position i, counting from 1, the weight is 11 minus i, and the segments the source reads through `CShort` are the first five digits and the next four
- **MAPPINGS** MAP-1, MAP-3
- **PATHS** P-3, P-4

#### Scenario: a check of ten is written as x

- **PROVENANCE** read
- **WHEN** Card_Check is called with `123456789`
- **THEN** the weighted sum is 210, the check is 10, and the result is `X`
- **MAPPINGS** MAP-1
- **PATHS** P-3, P-5

### Requirement: Short input returns empty output

The system SHALL return an empty string for an input of fewer than 9 characters, because the sum is never taken.

#### Scenario: an empty string

- **PROVENANCE** read
- **WHEN** Card_Check is called with an empty string
- **THEN** the result is an empty string
- **PATHS** P-2

#### Scenario: no input at all

- **PROVENANCE** read
- **WHEN** Card_Check is called with `Nothing`
- **THEN** the result is an empty string
- **PATHS** P-1

### Requirement: A segment above 32767 fails the call

The system SHALL fail the call, with the runtime's overflow error, when the first five digits of the card number read above 32767.

#### Scenario: failure at the boundary

- **PROVENANCE** read
- **WHEN** the first five digits of the card number read above 32767
- **THEN** `CShort` raises an overflow error and the call fails
- **PATHS** P-4

## Unnamed behaviour

### Requirement: A card number with letters gives a check character anyway

The system SHALL be expected to answer a card number that holds a letter with a check character.

#### Scenario: letters in a card number

- **PROVENANCE** read
- **WHEN** a card number holds a letter
- **THEN** a check character is written anyway, and what the runtime does with the letter has not been established
- **PATHS** P-5

## Counterexamples

## Decisions

### Deviations

-

### Preserved under protest

- The check is not a signature. It catches a mistyped digit and nothing else. It is preserved because Fine_Amount reads the card number through it.
