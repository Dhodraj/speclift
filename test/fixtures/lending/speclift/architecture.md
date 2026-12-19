# Target architecture: lending

> The shape the invented lending service is ported into. Written for whoever builds the target.

## The target mandate

> The engineer's decisions about the target. Not negotiable by whoever builds it: a builder who
> cannot meet a line of it stops the move and says which line, and what stands in the way.

- signed: the engineer
- style: hexagonal
- layers: domain at `domain/`; application at `application/`; adapters at `adapters/`
- may depend on: domain on nothing; application on domain; adapters on application, domain
- ports: `application/ports.ts`
- error model: result. Every expected failure is returned, never thrown.
- result type: `Result<T, E>`, declared in `domain/result.ts`
- throw helper: `domain/unreachable.ts`
- may still throw: an invariant that cannot happen, such as a value no case of a sum handles
- type conventions: type aliases for products and sums, an exhaustive `never` check over every sum, and no interface
- language: typescript
- stack: the runtime's current long-term release, its own test runner, and no web framework
- allowed dependencies: pg (the database driver, used by the adapters only)
- target state: staging
- staging means: the service runs as a process on the staging host, against the staging copy of the database, read-only

## 1. Layers, and which may call which

| Layer | Holds | What it is for |
|---|---|---|
| domain | the rules | pure functions, no I/O |
| application | one use case per operation, and the ports | running an operation through the ports |
| adapters | the HTTP transport, the database, the log and the configuration | the only code that touches the outside |

The domain depends on nothing, the application on the domain, and the adapters on both.

## 2. What each part owns, and must never own

| Part | Owns | Must never own |
|---|---|---|
| HTTP transport adapter | the wire format, status codes, headers | a business rule |
| application | the order of the steps of an operation | SQL, or a response write |
| domain | the check character and the lending rules | I/O of any kind |
| database adapter | every connection and every statement | a decision about what an answer means |

## 3. The rules that must never break

1. Every value reaches SQL bound, never concatenated. Told by reading the adapter.
2. Only the transport writes a response. Told by searching for response writes elsewhere.

## 4. How the system is meant to grow

- named insertion points, and therefore required: the database adapter.
- candidates, not yet required: none.

## 5. What stays stable while everything else changes

- The four layers, the call direction, and the two rules above.

## 6. How code and tests are laid out

- where source files live, and how they are named: `target/<layer>/<name>.ts`, in kebab case.
- where tests live, and how a test file is named: `target/test/<layer>/<name>.test.ts`.
- the test runner and assertion library, and whether a test may use anything the code may not: the runtime's own test runner and assertions. A test may use a double of a port.
- the formatting, linting and compiler settings, and the one command that runs all of them with the tests: the runtime's defaults, run together by one `verify` task.
- which dependencies are allowed, and that none may be added without asking: the database driver only. Ask before adding anything.
- how to run the target for a check, with its real dependencies rather than test doubles: start it against the staging database, read-only.

## 7. What an operator and a caller see outside the operations

- the log: standard error, one JSON line per event.
- the configuration: environment variables only, each named in the target's own documentation. A missing or invalid one stops the service at startup, naming it.
- the content type of an answer: `text/plain; charset=utf-8`, for an operation's string.
- requests no operation owns: 404 with an empty body.
- response headers besides the content type: none.
- connections to each dependency: one pool of four, with a ten second timeout.
- the runtime permissions the service needs, named exactly, and the address it listens on: network access to the database host, listening on port 8080.
