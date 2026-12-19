# Discovery

> `Loan_History` takes a member id and `Due_Date` an item type and a date, and a caller may send any
> value. Neither has a contract to state, so this records what was tried, what it yielded, and what
> happens to a shape nobody found.

## Endpoints

### loan_history

- yielded: none yet
- fence: record-and-pass
- fence does: every call is accepted and its member id and result shape are recorded. Nothing is refused, so no caller breaks.
- review after: three months of production traffic, or five hundred distinct shapes, whichever comes first

#### Attempt: caller-source

- what: searched the repositories we hold for anything calling `Loan_History`
- found: 0
- coverage: speculative
- note: no caller is in any repository here.

#### Attempt: application-log

- what: the service writes no log of its own
- found: 0
- coverage: speculative
- note: exhausted, not unattempted.

### due_date

- yielded: none yet
- fence: record-and-pass
- fence does: the same fence as `loan_history`'s, one JSON line per call to the target's own log. Nothing is refused and no answer changes.
- review after: three months of production traffic, or five hundred distinct shapes, whichever comes first

#### Attempt: probe

- what: item type and date requests the port sent to the staging copy, with the engineer's approval
- found: 0
- coverage: speculative
- note: they establish how the source answers, not what callers send.
- environment: the staging copy, on its own clock and a schema snapshot from 2026-09-20, called from the port's own address
