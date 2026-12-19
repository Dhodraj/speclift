/**
 * Who stands behind a decision, and on what footing (R-86). An agent must not sign as the
 * engineer, and the pack must not report its decisions as a person's. A signature
 * says whether a person took the decision or it was delegated, and under which policy.
 *
 * Written as text wherever the record takes a signature:
 *
 * - `the engineer, 2026-09-21` or `person: the engineer` is a person's.
 * - `delegated: <policy>` or `delegated by <who>: <policy>` was taken under a policy a person
 *   set, such as "the port's default: keep observed behaviour". The policy is required.
 */
export type Signature =
  | { readonly kind: 'person'; readonly who: string }
  | { readonly kind: 'delegated'; readonly who: string; readonly policy: string };

export type SignatureKind = Signature['kind'];

const DELEGATED = /^\s*delegated(?:\s+by\s+([^:]+?))?\s*(?::\s*(.*))?$/i;

/** The signature written, or undefined when nothing is written. */
export const parseSignature = (text: string): Signature | undefined => {
  const t = text.trim();
  if (t === '' || t === '-') return undefined;
  const delegated = DELEGATED.exec(t);
  if (delegated !== null) {
    return { kind: 'delegated', who: (delegated[1] ?? '').trim(), policy: (delegated[2] ?? '').trim() };
  }
  return { kind: 'person', who: t.replace(/^\s*person\s*:\s*/i, '') };
};

/**
 * Why a written signature cannot stand, or undefined. A delegation must name its policy, and
 * anything else has to be a person's name: `TBD`, or an agent signing as itself, is neither a
 * person nor a delegation (R-87). Nothing written is not judged here.
 */
export const signatureProblem = (text: string): string | undefined => {
  const s = parseSignature(text);
  if (s === undefined) return undefined;
  if (s.kind === 'delegated') {
    // The policy is what stands behind a delegation, so a placeholder there is no policy (R-87, R-86).
    if (!isReason(s.policy)) return "a delegated signature names the policy it was taken under: 'delegated: <policy>'";
    return s.who !== '' && notAPerson(s.who) === 'nobody'
      ? `'${s.who}' names nobody. A delegation says who took it, such as 'delegated by agent: <policy>'`
      : undefined;
  }
  switch (notAPerson(s.who)) {
    case 'nobody':
      return `'${s.who.trim()}' names nobody. A signature is a person's name, or a delegation that names its policy: 'delegated: <policy>'`;
    case 'delegated':
      return `'${s.who.trim()}' is not a person's name. An agent signs under a delegation that names its policy: 'delegated by agent: <policy>'`;
    case undefined:
      return undefined;
  }
};

/** The text a command writes: a delegation when a policy is given, else the name. */
export const signatureText = (who: string, policy: string): string =>
  policy.trim() === ''
    ? who.trim()
    : `delegated${who.trim() === '' ? '' : ` by ${who.trim()}`}: ${policy.trim()}`;

/** How a signature reads in a report. A delegated one never reads as a person's. */
export const describeSignature = (s: Signature | undefined): string =>
  s === undefined
    ? 'unsigned'
    : s.kind === 'person'
      ? `signed by ${s.who}`
      : `**delegated**${s.who === '' ? '' : ` to ${s.who}`} under the policy "${s.policy}"; no person signed it`;

/** A template's `<...>`, or a word that says nothing is decided yet. */
const PLACEHOLDER = /^(<[^>]*>|tbd|tbc|todo|to be decided|to be confirmed|unknown|\?+)\.?$/i;

/** What stands where an answer should be and is not one: blank, `-`, an open marker, a placeholder. */
export const isPlaceholder = (value: string | undefined): boolean => {
  if (value === undefined) return true;
  const t = value.replace(/`/g, '').trim();
  return t === '' || t === '-' || /\[NEEDS/i.test(t) || PLACEHOLDER.test(t);
};

/** Words that say nobody, or that the question does not apply. They are not a name and not a reason. */
const NOBODY = /^(none|nobody|no one|n\/?a|not applicable|nil|null)\.?$/i;

/**
 * Words that say the decision is still to come, wherever they stand in what is written. A review
 * found `TBD - the engineer to sign` and `to be signed by the engineer` each passing as a name,
 * because the lists above match only a whole answer; the next found
 * `the engineer (proposed)` and `awaiting the engineer` (R-87).
 */
const UNDECIDED =
  /(?:^|[^a-z])(?:tbd|tbc|tba|todo|n\/a|unsigned|undecided|unassigned|proposed|proposal|awaiting|placeholder|your name|to be (?:decided|confirmed|signed|named|determined|agreed|approved|assigned)|not (?:yet )?(?:decided|signed|approved|assigned|confirmed)|when (?:he|she|they)|to (?:sign|decide|confirm|approve))(?:$|[^a-z])|\?/i;

/**
 * Words that name nobody when they are the name itself. They are looked for only in what comes
 * before the first comma, full stop, semicolon or bracket, because a signature may carry a note
 * after the name: `the engineer, 2026-09-21. No one objected` is the engineer's (R-87).
 */
const NAMES_NOBODY =
  /(?:^|[^a-z])(?:unknown|pending|nobody|no one|none|anyone|anybody|not yet|not applicable|not known)(?:$|[^a-z])/i;

/** What is written before the first comma, full stop, semicolon or bracket: the name, without its note. */
const nameOf = (text: string): string => (text.split(/[,;(]|\.(?:\s|$)/)[0] ?? '').trim();

/**
 * An agent named as itself. It is not a person, and where it may decide at all it signs under a
 * delegation. A product's name counts only when it is the whole name, so a person called Claude
 * Shannon signs as one.
 */
const AN_AGENT =
  /(?:^|[^a-z])(?:an?|the|this|my|our) (?:agent|sub-?agent|assistant|model|bot|builder|verifier|orchestrator)(?:$|[^a-z])/i;
const AGENT_NAME = /^(?:agent|sub-?agent|assistant|model|bot|orchestrator|claude(?: code)?|copilot|chatgpt|gpt(?:-\S+)?|llm|ai|codex|gemini|cursor)$/i;

/**
 * Why the text is not a named person, or undefined when it is one. Where only a person may
 * decide (the target mandate, going without the held-back partition, a probe allowance), a
 * blank, a placeholder, "none", "n/a" and any form of delegation are all refused. A review
 * found `TBD`, `n/a` and "delegated to the agent under the engineer's policy" each passing as
 * a name (R-87).
 */
export const notAPerson = (text: string | undefined): 'nobody' | 'delegated' | undefined => {
  if (isPlaceholder(text)) return 'nobody';
  const t = (text as string).replace(/`/g, '').trim();
  const name = nameOf(t.replace(/^\s*person\s*:\s*/i, ''));
  if (NOBODY.test(t) || UNDECIDED.test(t) || NAMES_NOBODY.test(name)) return 'nobody';
  if (parseSignature(t)?.kind === 'delegated' || /\bdelegat/i.test(t) || AN_AGENT.test(t) || AGENT_NAME.test(name)) {
    return 'delegated';
  }
  return undefined;
};

/**
 * Whether the text gives a reason: written, and not a placeholder, a word that says none, a
 * sentence that opens by putting the reason off (`TBD later`), or punctuation alone. A reason
 * may open with `none` or `unknown`: "none of the callers send it" is one.
 */
export const isReason = (text: string | undefined): boolean => {
  if (isPlaceholder(text)) return false;
  const t = (text as string).replace(/`/g, '').trim();
  return !NOBODY.test(t) && !/^(?:tbd|tbc|tba|todo)(?:$|[^a-z])/i.test(t) && !/^pending\.?$/i.test(t) && /[a-z0-9]/i.test(t);
};
