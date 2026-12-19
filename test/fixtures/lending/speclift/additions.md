# Target additions

> Everything the target holds that no contract asked for.
>
> A mapping says a behaviour must be preserved. A declared break says it must not. This
> is the third case: something in the target and in no contract. It cannot be found by
> reading the target, because this framework does not parse it, so whoever built it
> declares it here.
>
> **Anything a caller can reach is refused.** Whatever it is called, that is a
> capability, and a capability needs a contract. What the target architecture itself
> specifies, such as a surface the port keeps, is declared there and is not listed here.

## Additions

### ADD-1

- what: `target/main.ts`, the composition root
- kind: scaffolding
- why: SLOT-1 needs one place where an adapter is chosen.
- reachable: no
- from move: card_check

### ADD-2

- what: `target/test/doubles/in-memory-database.ts`
- kind: double
- why: The cases on `due_date`'s bar vary what the database returns for an item type, and testing that needs something implementing the database port without a database.
- reachable: no
- from move: due_date

### ADD-3

- what: `target/adapters/db/stub.ts`
- kind: insertion-stub
- why: SLOT-1 is proven by inserting something and counting the places that change. This is that something, and it connects to nothing.
- reachable: no
- slot: SLOT-1
- from move: due_date
