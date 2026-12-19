/**
 * Every decision the record takes a signature for, and who stands behind each (R-86):
 * the target mandate (ADR-0005, R-36, R-62), accepted mappings, what stays or is deleted (R-10), declared breaks, amendments,
 * questions accepted as left unanswered, and evolvability targets. A delegated decision is counted apart and never as a person's.
 */
import { isPlaceholder, parseSignature, signatureProblem, type Signature } from './shared/index.ts';
import { MANDATE_HEADING } from './mandate/index.ts';
import { BASELINE_HEADING, HELD_BACK_HEADING, PROBE_HEADING } from './project/index.ts';
import type { PortView } from './view.ts';

export type SignedDecision = {
  readonly where: string;
  readonly what: string;
  /** The signature text as written. */
  readonly text: string;
  readonly signature: Signature | undefined;
  /**
   * Only a person may sign it, and a rule of its own says so in its own words, so the general
   * signature rule leaves it alone and it is not reported twice.
   */
  readonly personOnly: boolean;
};

export type SignatureCounts = {
  readonly person: number;
  readonly delegated: number;
  readonly unsigned: number;
};

export const signedDecisions = (view: PortView): readonly SignedDecision[] => {
  const d = (where: string, what: string, text: string, personOnly = false): SignedDecision => ({
    where,
    what,
    text,
    // A placeholder or a word that names nobody signs nothing, so it counts as unsigned (R-87).
    signature: isPlaceholder(text) || signatureProblem(text) !== undefined ? undefined : parseSignature(text),
    personOnly,
  });
  return [
    // The target mandate (ADR-0005, R-36, R-62). Only a person may sign it, which validation enforces.
    ...(view.mandate.kind === 'written'
      ? [d(`architecture.md#${MANDATE_HEADING}`, 'the target mandate', view.mandate.fields['signed'] ?? '', true)]
      : []),
    ...view.mappings
      .filter((m) => m.assumption === 'accepted' || m.signature.trim() !== '')
      .map((m) => d(`mappings.md#${m.id}`, `${m.id}, ${m.construct}`, m.signature)),
    // Going without the held-back partition (R-29). Only a person may sign it.
    ...(view.project.heldBack.kind === 'not-used'
      ? [d(`project.md#${HELD_BACK_HEADING}`, 'not using the held-back partition', view.project.heldBack.signed, true)]
      : []),
    // Declaring that no baseline was taken (R-41). Only a person may sign it.
    ...(view.project.evolvabilityBaseline.kind === 'not-taken'
      ? [d(`project.md#${BASELINE_HEADING}`, 'taking no evolvability baseline', view.project.evolvabilityBaseline.signed, true)]
      : []),
    // What may be sent to the source (R-18). Only a person may approve it.
    ...(view.project.probeAllowance.kind === 'declared'
      ? [d(`project.md#${PROBE_HEADING}`, 'the probe allowance', view.project.probeAllowance.approvedBy, true)]
      : []),
    // A behaviour left out of the port: it stays or is deleted (R-10). Only a person decides it.
    ...(['stays', 'deleted'] as const).flatMap((disposition) =>
      view.project.scope.entries[disposition].map((entry) =>
        d(`project.md#Scope.${disposition}`, `'${entry.id}' ${disposition === 'deleted' ? 'is deleted' : 'stays'}`, entry.decidedBy, true),
      ),
    ),
    // A path left without a case is left out of what is built. Only a person decides it (R-14, R-23).
    ...view.contracts.flatMap((c) =>
      c.paths
        .filter((p) => p.notCovered.trim() !== '' && (p.withdrawn ?? '').trim() === '')
        .map((p) => d(`contracts/${c.id}.md#Source paths.${p.id}`, `${c.id} ${p.id} goes without a case`, p.decidedBy ?? '', true)),
    ),
    // A declared break departs from what was seen. Only a person may sign it (R-14, R-23).
    ...view.project.declaredBreaks.map((b) => d(`project.md#${b.id}`, `${b.id} on ${b.contract}`, b.signed, true)),
    ...view.amendments.entries.map((e) =>
      d(`amendments.md#${e.to}`, `the ${e.kind} to ${e.to}: ${e.what}`, e.who),
    ),
    ...view.questions
      .filter((q) => q.status === 'accepted')
      .map((q) => d(`questions.md#${q.id}`, `${q.id}, left unanswered: ${q.text}`, q.signed)),
    ...view.project.evolvabilityTargets.map((t) =>
      d(`project.md#Evolvability targets.${t.kind}`, `the '${t.kind}' target of ${t.places}`, t.signed),
    ),
  ];
};

export const countSignatures = (decisions: readonly SignedDecision[]): SignatureCounts => ({
  person: decisions.filter((x) => x.signature?.kind === 'person').length,
  delegated: decisions.filter((x) => x.signature?.kind === 'delegated').length,
  unsigned: decisions.filter((x) => x.signature === undefined).length,
});
