# Plan: {{contract}}

> How this contract gets moved. Written before anything is built, and short
> enough to be read.

## What changes

[NEEDS DECISION: the structural change, in one paragraph. Structure only. If
this paragraph describes a behaviour change, it belongs in a declared break or
a deviation, not here.]

## What must not change

- every observed behaviour in the contract document, including the unnamed ones
- the exact wording of any error that something downstream reads
- ordering, idempotency and partial-failure shape
- anything not named in this plan

## Risks specific to this contract

- [NEEDS DECISION: where a technically valid result would be semantically wrong]

## How agreement will be shown

[NEEDS DECISION: which observed cases will be replayed or compared, and against
what. Where the port holds cases back, say so separately: they are not looked at
until the gate, and looking at them early is how a port ends up fitted to its own test.]

## What would make this a re-cut rather than a retry

[NEEDS DECISION: the signal that the boundary itself is wrong. The most common
cause of three failed attempts is a contract cut in the wrong place, and
noticing that on attempt one is much cheaper than on attempt three.]
