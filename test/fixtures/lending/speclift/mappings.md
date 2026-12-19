# Dependency mappings

> One entry per construct the recorded behaviour depends on where a dependency is being
> substituted, and what preserves it in the target.

## Mappings

### MAP-1

- construct: text read through the host's ANSI code page, such as a member name with an accented letter
- from: the source reads text through the host's ANSI code page, so the byte written for an accented letter depends on the host
- to: reproduce the host's ANSI code page, taken to be 1252, with one table in both directions
- hazard: a Unicode target writes a different character for the same name, so a name with an accent no longer matches the one a desk application stored
- assumption: testable
- claim: the source host's ANSI code page is 1252
- signature:
- affects: loan_history, card_check

### MAP-2

- construct: The empty string
- from: the old database stores `''` as `NULL`, a member's phone included
- to: the new database stores `''` as a zero-length string, distinct from `NULL`
- hazard: a search for members with no phone compares against `NULL` in one and against `''` in the other, and the answer flips
- assumption: accepted
- claim: no caller relies on `''` and `NULL` being the same value
- signature: the engineer, 2026-09-21. Signed on the claim as written.
- affects: loan_history

### MAP-3

- construct: `CShort` of a card number segment above 32767
- from: the source raises a `Short` overflow, and what the helper library does with it is inside DEP-1
- to: undecided
- hazard: a card number whose first five digits pass 32767 either fails the call or answers a check character the source never gave
- assumption: testable
- claim: none yet. One call on the host would settle it
- signature:
- affects: card_check

### MAP-4

- construct: a column value that is `NULL`
- from: the helper library returns it as a database null, which `Loan_History` writes as an empty field and `Due_Date` reads as zero days
- to: the target writes an empty field in the CSV and reads a null period as zero days
- hazard: a caller that reads the empty return date as a date of zero and a null period as missing sees two answers for one fact
- assumption: accepted
- claim: no caller treats an empty return date and a null lending period as different values
- signature: the engineer, 2026-09-21. Signed on the claim as written.
- affects: loan_history, due_date

### MAP-5

- construct: the table `loans`, whose name is written into the statement as text
- from: the statement names the table itself
- to: the same name, held in the database adapter and nowhere else
- hazard: the statement and the schema are coupled, so the table cannot be renamed without a migration
- assumption: accepted
- claim: the new schema keeps the table named `loans`
- signature: the engineer, 2026-09-21. Signed on the claim as written.
- affects: fine_amount
