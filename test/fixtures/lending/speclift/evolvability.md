# Evolvability

> The completion test, when the driver is that the system cannot adapt rather than
> a blocked feature. Three kinds, measured on the source before anything moves and
> on the target at the gate.
>
> A baseline can only be taken before the port starts, so it is taken once and
> never again.

## What each kind demands

| kind | demands | target | set by |
|---|---|---|---|
| adding | isolation. How many working things must be edited to let a new one in | 1 | declared |
| extending | that the thing was built open. Whether the change stays local | 1 | declared |
| inserting | an adapter slot. How many places change when a step goes in | 1 | declared |
| rebuilding | that the record is enough. How many questions a person had to answer to rebuild a contract from its document and its ledger alone | 3 | declared |

## Measures

| kind | on | what | places changed | target | slot | beside | taken at | note |
|---|---|---|---|---|---|---|---|---|
| inserting | source | a pass-through step that times each query | 5 | 1 | SLOT-1 | - | 2026-12-19T10:28:13.994Z | every operation calls DbHelper.dll directly, so a timing step touches all five places that reach the database |
| adding | source | a new operation on the class | 3 | 1 | - | - | 2026-12-19T10:28:14.185Z | one method, the class file, and the shared interface the desk application and the web page are built against |
| extending | source | another branch closing rule | 2 | 1 | - | - | 2026-12-19T10:28:14.371Z | the rule and the closing_days row for the branch |
| inserting | target | a pass-through step that times each query, in front of the real database adapter in SLOT-1 | 1 | 1 | SLOT-1 | the database adapter | 2026-12-19T10:28:14.546Z | main.ts is the one existing place that changed. Measured on a throwaway copy of the target. |
| adding | target | Ping as a new operation | 1 | 1 | - | - | 2026-12-19T10:28:14.720Z | main.ts, whose list of operations every route is registered in. Measured on a throwaway copy. |
| extending | target | a closing-day rule for a new branch | 1 | 1 | - | - | 2026-12-19T10:28:14.895Z | one rule in one place. Measured on a throwaway copy. |
| rebuilding | target | due_date with a new item type added, rebuilt by a fresh agent from its brief alone | 4 | 3 | - | - | 2026-12-19T10:28:15.067Z | Four questions the record could not answer, all about bytes a caller receives. Over the declared 3, so the rebuild runs again. |
