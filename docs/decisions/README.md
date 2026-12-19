# Architecture decisions

| ID | Decision | In one line |
|:---|:---|:---|
| 0001 | [Four layers around a pure domain](ADR-0001-four-layers-around-a-pure-domain.md) | The domain imports nothing. Application, adapters and CLI sit around it. |
| 0002 | [Node standard library only at run time](ADR-0002-node-standard-library-only-at-run-time.md) | No run-time dependency. |
| 0003 | [Markdown record through one codec](ADR-0003-markdown-record-through-one-codec.md) | A port's record is Markdown files. One codec reads and writes them. |
| 0004 | [Version the declaration by content hash](ADR-0004-version-the-declaration-by-content-hash.md) | A move is built against a hash of what it was declared from. |
| 0005 | [Agnostic to languages, target read through the mandate](ADR-0005-agnostic-to-languages-target-read-through-mandate.md) | The framework names no language. It reads the target only through the signed mandate's checks. |
| 0006 | [App at root with one bounds rule](ADR-0006-app-at-root-with-one-bounds-rule.md) | The app sits at the repository root, with the record beside it. |
| 0007 | [Revert with git, snapshot only outside git](ADR-0007-revert-with-git-snapshot-only-outside-git.md) | A failed attempt is reverted with git. A target outside git gets a snapshot. |
| 0008 | [Name everything speclift](ADR-0008-name-everything-speclift.md) | One name for the framework, package, command and record folder. |

Earlier records, reviews and trial runs that the ADRs cite as Reported evidence are not public.

Method rules are in [`../rules.md`](../rules.md). Code conventions are in [`../conventions.md`](../conventions.md).

## How a decision changes

An accepted record's decision does not change. Its implementation plan, measured figures and open points are kept true to the code. A new record supersedes it, says what changed and on what evidence, and lists the superseded choice as a rejected option.
