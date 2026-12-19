# Evidence: {{name}}

> Assembled for one decision, taken once: whether to cut over. Everything the
> port did exists to make this defensible.
>
> Moving the code is the part anyone can do now. What nobody hands you is a
> defensible answer to "how do you know it still does what it did". That answer
> is the product. The ported code is a by-product.

Generated {{date}} against source {{source}}, frozen {{frozen}}.

## Ready to decide

{{ready}}

### What this decision rests on

{{rests_on}}

### What it does not rest on

{{does_not_rest_on}}

_Ready means everything the framework requires is done. It is not a recommendation, and it
does not mean every measure was taken: the second list is what a decision taken now would be
made without. Whoever decides should read it first._

## Confidence

{{confidence}}

## How much this evidence is worth

**{{oracle_strength}}**

That is the weakest input behind any claim below. Evidence is only as strong as
its weakest input, so it is stated first rather than in a footnote. A pack may
declare weak evidence. It may not present something read from code as something
observed.

{{probes}}

_A probe is a request the port chose, sent to the running source. It is sent only under an
allowance a named person approved, which says where, exactly what, and what never._

## What blocks the gate

{{blockers}}

Nothing blocking is not the same as a recommendation to go through.

## Contracts

{{contracts}}

## Source paths, and how many have a case

{{paths}}

_Each contract lists the paths through the source for it: a branch taken or not taken, a loop
with none or many, an exit, an error or catch path, a call into a dependency. A case names the
paths it covers. An agent wrote the lists, and each entry is checked to be lines that exist in
the source. A list can still miss a path, and nothing here shows that it does not: what this
shows is how many of the listed paths a case covers, and which are left, with the reason each
gives._

## How each check was calibrated

{{calibration}}

_A check earns the right to fail the port by holding against the source first. How it was
tried is what that is worth: run, compared with a capture, or read again at named lines. An
accept with no method is a vote, and a bulk calibration is listed so nobody mistakes it for
one check at a time._

## What the target already provided

{{superseded}}

_Behaviour that went away because the target supplies it by other means. Its checks
point there, not at ported code._

## Did it become easier to change

{{evolvability}}

_The completion test, when the driver was that the system could not adapt. Three kinds,
measured on the source before anything moved and on the target here._

## What the target gained that no contract asked for

{{additions}}

_Anything a caller can reach is a capability, and a capability without a contract is
refused at `port`. A yes in the reachable column should not be here at all._

## Open endpoints, and what is known about them

{{discovery}}

_An endpoint that accepts arbitrary input has no contract to state. What is recorded here
is which source enumerated it, whether that source gave a bound, and what happens to a
shape nobody found._

## Who decided

{{signatures}}

_A decision taken by an agent under a policy a person set, such as keeping observed behaviour,
is delegated. It is counted here apart from the decisions a person signed, and nowhere in this
pack is it reported as a person's._

## Mappings, and what stands behind each

{{mappings}}

_A testable assumption became an assertion. An accepted one has a name against it,
because no query could falsify it._

## Cost

- closure rate: {{closure_rate}}
- human touches per closed contract: {{touches}}
- checks rejected as broken detectors: {{rejected}}

_The rate matters more than the gap. A gap says where the port is; the rate says
whether it will arrive, and it is the only one that tells nearly finished from
stalled on a plateau._

_A rejection count of zero across a whole port means calibration was not really
done._

## Held-back cases

{{held_out}}

_Where a port holds cases back, they are opened once, here, and never used to correct
anything. A port corrected until its whole set passes has been fitted to the set rather
than to the source, and the set has stopped measuring anything._

## Declared gaps, and who confirmed each

{{gaps}}

_Regions whose rule a person owns, declared before the work started. Each is built on the
most likely behaviour and recorded as a confidence item, so a reviewer can tell a rule its
owner confirmed from one an agent chose._

## The target's own rules, tried against the target's own code

{{rule_calibration}}

### Held to a higher bar than the existing code

{{higher_bar}}

_Places where this port is stricter than the codebase it joined. Somebody should see
that before deciding, because it is a claim about the old code as much as the new._

## Contradictions between the source and the target rules

{{conflicts}}

_Found when the scope was declared, not on the third failed attempt. Each one had to
resolve into a declared break, a supersession, a scope change, or an amendment._

## Declared breaks, and whether each held

{{breaks}}

## Behaviour preserved under protest

{{protest}}

_Reproduced on purpose, and somebody thinks it is wrong. Whoever decides the
cutover should see what they are inheriting._

## Deviations

{{deviations}}

## Contracts that used the whole budget

{{suspect}}

_Passed on the last attempt available. Not a failure. A thing to look at, because
attempt count predicts a result fitted to its own test._
