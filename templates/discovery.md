# Discovery

> One entry per endpoint that accepts arbitrary input, and therefore has no contract to
> state.
>
> Traffic is the strongest source and it is not the only one. Treating it as the only
> one leaves an endpoint nobody can enumerate permanently unaddressed, which is not an
> answer.

## The ladder

**No source is refused.** Anything that carries information about what the source does is
admissible, including a screen recording, a support ticket and a conversation. What a
source cannot do is claim to be worth more than it is, and the last two columns are what
the framework enforces.

Use the best one you actually have, record which, and grade it honestly. A speculative
bound does not stop the port. It decides the fence.

| Source | What it gives | Needs | Coverage ceiling | May claim |
|---|---|---|---|---|
| `traffic` | Captured requests. Real inputs at real frequency | Oracle class 2 or better | `sampled` | `observed` |
| `caller-replay` | A caller you hold, run against a local instance. Real inputs assembled by real client code | Oracle class 1, and a caller you can run | `bounded` | `observed` |
| `tests` | The existing test suite. Inputs somebody chose, with the expected answer attached | Nothing | `bounded` | `observed` |
| `dependency-log` | What the dependency was actually asked. A query log, a statement cache | Nothing | `sampled` | `observed` |
| `application-log` | The system's own record of what it was asked and what it answered | Nothing | `sampled` | `observed` |
| `monitoring` | Traces, an error tracker, metrics. Which paths are live and which errors happen | Nothing | `sampled` | `observed` |
| `probe` | Inputs you chose, sent to the source. Strong about behaviour, silent about coverage | Oracle class 1, or a probe allowance in `project.md` that names the contract. A case recorded from a probe always needs the allowance | `speculative` | `probed` |
| `screen-recording` | Video of the feature in use. A demo, a training recording, a screen capture | Nothing | `sampled` | `observed` |
| `audio-recording` | A support call or a walkthrough where somebody uses or explains it | Nothing | `sampled` | `observed` |
| `support-history` | Tickets, bug reports, incident write-ups. What somebody was surprised by | Nothing | `sampled` | `observed` |
| `documentation` | Specifications, manuals, help text, release notes, on-screen guidance | Nothing | `sampled` | `read` |
| `people` | Interviewing whoever wrote the callers. A wasting asset with a date on it | Nothing | `sampled` | `read` |
| `change-history` | Commits, pull requests, release notes. When behaviour changed, sometimes why | Nothing | `sampled` | `read` |
| `caller-source` | Every call site in client code you hold, read, whether or not it ever ran | Nothing | `complete` | `read` |
| `embedded` | Strings or decompiled output from a binary with no source | Nothing | `sampled` | `read` |
| `read` | The source itself, for a contract that was never open | Nothing | `sampled` | `read` |
| `published-interface` | The operations the interface declares. WSDL, OpenAPI, an IDL | Nothing | `complete` | `read` |
| `data-forensics` | The stored data as evidence of what the system accepted | Nothing | `sampled` | `read` |
| `schema-synthesis` | What could be asked, from the schema and the grants | Nothing | `speculative` | `read` |
| `other` | Anything not named above. Say what it was in the note | Nothing | `speculative` | `read` |

`speclift discovery ladder` prints this from the same data, so it cannot drift from what the
framework enforces.

**Evidence and coverage come apart, and confusing them is the commonest mistake here.**
Reading call sites is the weakest kind of evidence and the only source that can enumerate
a closed set. Captured traffic is the strongest evidence and still only a sample of what
arrives outside the capture window. A probe is reproducible, exact, and tells you nothing
about what callers send, because you chose the inputs.

## Coverage is the other axis, and the more important one

Strength says how good each answer is. **Coverage says whether you have them all**, and
the risk with an open endpoint is never a wrong contract, it is a missing one. Finding
twelve says nothing about whether there are two hundred.

| Coverage | Means |
|---|---|
| `complete` | We can show there are no others |
| `bounded` | We know the upper bound: every call site in code we hold |
| `sampled` | A lower bound only. There may be more |
| `speculative` | No bound at all |

Every source's ceiling is in the ladder table above, and the validator enforces it. The
three worth knowing without looking:

- Only `caller-source` and `published-interface` reach `complete`, because client code you
  hold and a declared interface are closed sets you can count.
- `caller-replay` and `tests` reach `bounded`: a set you hold and can count, which is not
  all of them.
- `probe`, `schema-synthesis` and `other` are capped at `speculative`.

## The one source that bounds nothing, and is still worth using

**Inputs you chose yourself.** Record them as `probe`. Running the endpoint and sending it
things you chose tells you exactly what it does with your input, reproducibly, which makes
it strong evidence about behaviour: it is how the unnamed behaviour in a contract document
gets found.

It says nothing about what callers send, because you chose it. So its coverage ceiling is
`speculative` whatever the count is, and a probe can never support an `allow-list` or a
`refuse` fence.

Both of those are true at once and neither cancels the other. A probe of forty inputs is
forty pieces of behaviour evidence and zero pieces of coverage evidence.

The failure this guards against is worse than a blank list. A blank list forces the fence.
A plausible-looking list produced from your own imagination lets somebody skip it, which is
why the ceiling is enforced and not advisory.

**A local run also changes the answer.** A local instance has a different clock, a
different schema snapshot and a different caller address, and behaviour depending on any
of those is behaviour of a system that exists nowhere else. Any `caller-replay` attempt
must say how the environment differed.

## The fence, and the fallback when nothing gives a bound

An endpoint that moves must say what it does with a shape nobody discovered.

| Fence | Does | Allowed when |
|---|---|---|
| `allow-list` | Only discovered shapes pass. Anything else is refused | Coverage is better than speculative |
| `record-and-pass` | Everything passes and everything is recorded | Always |
| `refuse` | The endpoint is gone. Callers migrate | Coverage is complete |

**`record-and-pass` is the answer when no source gives a bound.** Everything keeps
working, everything is recorded, and the port becomes the instrument that finishes the
discovery. An endpoint nobody could enumerate from outside can enumerate itself from
inside.

It needs a review point. Without one the fence is permanent and the recording is a log
nobody reads.

## Endpoints

### [NEEDS DECISION: the contract id of the open endpoint]

- yielded: [NEEDS DECISION: the contract ids extracted from it, comma separated, or none yet]
- fence: [NEEDS DECISION: allow-list, record-and-pass, or refuse]
- fence does: [NEEDS DECISION: what it does to a shape nobody discovered]
- review after: [NEEDS DECISION: when the recorded set is mined again. Required for record-and-pass]

#### Attempt: [NEEDS DECISION: one of the sources above]

- what: [NEEDS DECISION: what was looked at]
- found: [NEEDS DECISION: how many distinct shapes]
- coverage: [NEEDS DECISION: complete, bounded, sampled, or speculative]
- environment: [required for a source that ran something locally. How the local clock, schema snapshot and caller address differed]
- note: [optional]

_Record an attempt even when it yielded nothing. An unattempted source and an exhausted
one need different responses, and next year nobody will remember which this was._

_Delete this file if no endpoint accepts arbitrary input._
