/**
 * The gate, reported as two separate things (R-73). Whether the port is ready to decide:
 * everything the framework requires is done, so nothing blocks the gate. And what the decision
 * would rest on and what it would not: a rebuild never measured, a seal never opened, a break
 * result left blank, a fence never read. The first is a yes or a no; the second is for the
 * person deciding, and neither stands in for the other.
 */
import { declaredNoBaseline, decidedNotToHoldBack, idsIn, declaredTargets } from '../project/index.ts';
import { calibrationByMethod, isOpen, isOrphaned, isSealed } from '../check/index.ts';
import { mergeResults } from '../evidence/index.ts';
import { EVOLUTION_KINDS, meetsTarget, placesAllowed, targetFor } from '../evolvability/index.ts';
import { resultsRequired } from '../validation/index.ts';
import type { PortView } from '../view.ts';
import { countSignatures, signedDecisions } from '../signed.ts';
import { confidenceReport } from '../confidence/index.ts';
import { mustRunInStaging, smokeProblem } from '../mandate/index.ts';
import { describeUncovered, pathCoverage } from '../path-coverage.ts';

export type GateDecision = {
  /** Nothing the framework requires is left undone. */
  readonly ready: boolean;
  /** What blocks the gate, when it is not ready. */
  readonly blockers: readonly string[];
  /** What a decision taken now would rest on. */
  readonly restsOn: readonly string[];
  /** What it would not rest on, because it was never measured, opened, recorded or read. */
  readonly doesNotRestOn: readonly string[];
  /**
   * How much the port's behaviour is worth, from its evidence (R-81): the port's score, the
   * operations below 60, and the breaks no person has accepted. Information, never a blocker.
   */
  readonly confidence: {
    readonly score: number | undefined;
    readonly weakest: string | undefined;
    readonly belowSixty: readonly { readonly contract: string; readonly score: number }[];
    readonly needsOwnerAcceptance: readonly string[];
    /** What the target adds that the source never had, and how many a person confirmed (R-55, R-81). */
    readonly targetAdditions: { readonly total: number; readonly confirmed: number };
  };
};

export const gateDecision = (view: PortView, blockers: readonly string[]): GateDecision => {
  const { ledger, evolvability } = view;
  const moving = new Set(idsIn(view.project.scope, 'moves') as readonly string[]);
  const live = ledger.rows.filter((r) => !isOrphaned(r));
  const restsOn: string[] = [];
  const not: string[] = [];

  const counts = calibrationByMethod(live);
  const tried = counts.filter((c) => c.kind !== 'none');
  const accepted = tried.reduce((n, c) => n + c.single + c.bulk, 0);
  const inBulk = counts.reduce((n, c) => n + c.bulk, 0);
  if (accepted > 0) {
    restsOn.push(
      `${accepted} check(s) calibrated with a recorded method: ` +
        tried
          .filter((c) => c.single + c.bulk > 0)
          .map((c) => `${c.single + c.bulk} by ${c.kind}`)
          .join(', ') +
        (inBulk === 0 ? '' : `, ${inBulk} of them in bulk`),
    );
  }
  const none = counts.find((c) => c.kind === 'none');
  const noMethod = none === undefined ? 0 : none.single + none.bulk;
  if (noMethod > 0) {
    not.push(`${noMethod} check(s) accepted with no recorded method, so nothing says they were tried`);
  }

  // How much of the source the cases cover, by the paths each contract lists (R-21). The list
  // is an agent's, so what it rests on is the listed paths and no more; each path left uncovered
  // is named with its reason, and no case is named, held back or not.
  const paths = pathCoverage(view);
  if (paths.listed > 0) {
    restsOn.push(
      `${paths.covered} of ${paths.listed} listed source path(s) with a case, across ` +
        `${paths.contracts.filter((c) => c.listed > 0).length} contract(s). An agent listed the paths, and each is ` +
        'checked to be lines that exist in the source, not checked for completeness',
    );
  }
  for (const u of paths.uncovered) {
    not.push(`${u.withdrawn ? 'a source path taken off the list' : 'a case for a listed source path'}: ${describeUncovered(u)}`);
  }
  const unlisted = paths.contracts.filter((c) => c.verified && c.listed === 0);
  if (unlisted.length > 0) {
    not.push(
      `any measure of how much of the source ${unlisted.map((c) => `\`${c.contract}\``).join(', ')} records: ` +
        `${unlisted.length === 1 ? 'it lists' : 'they list'} no source path`,
    );
  }

  // The seal: never sealed, sealed and never opened, or opened more than once.
  // A port a person decided holds nothing back has no such measure, and says who decided (R-29).
  const heldBack = live.filter((r) => r.partition === 'held-out' && moving.has(r.contract as string));
  const unused = decidedNotToHoldBack(view.project, view.ledger);
  if (unused !== undefined) {
    not.push(
      `a held-back measure: none exists. ${unused.who} decided this port does not use the held-back partition: ` +
        `${unused.why}. So nothing measures whether the build was fitted to the cases it was shown`,
    );
  } else if (!isSealed(ledger)) {
    not.push('the held-back set: it was never sealed, so nothing measures whether the build generalised');
  } else if (!isOpen(ledger)) {
    not.push(
      `the held-back set: ${heldBack.length} case(s) sealed and never opened, so none of them was run against the target`,
    );
  } else if (ledger.seal.openings.length > 1) {
    not.push(
      `the held-back set as an independent measure: it was opened ${ledger.seal.openings.length} times, so it is another tuned set`,
    );
  }

  // Results: each case a break covers, and each held-back case once opened.
  const results = mergeResults(resultsRequired(view), view.results);
  const blank = (kind: 'break' | 'held-back') =>
    results.filter((r) => (kind === 'break' ? r.kind !== 'held-back' : r.kind === 'held-back') && r.outcome === '');
  const recorded = (kind: 'break' | 'held-back') =>
    results.filter((r) => (kind === 'break' ? r.kind !== 'held-back' : r.kind === 'held-back') && r.outcome !== '');
  if (recorded('break').length > 0) {
    restsOn.push(`${recorded('break').length} recorded result(s) for cases a declared break covers`);
  }
  if (blank('break').length > 0) {
    not.push(`${blank('break').length} case(s) a declared break covers, whose results are blank`);
  }
  if (recorded('held-back').length > 0) {
    const r = recorded('held-back');
    restsOn.push(
      `${r.length} held-back case(s) run once the seal was opened: ` +
        `${r.filter((x) => x.outcome === 'holds').length} held, ${r.filter((x) => x.outcome === 'fails').length} failed, ` +
        `${r.filter((x) => x.outcome === 'blocked').length} blocked by an undecided mapping`,
    );
  }
  if (blank('held-back').length > 0) {
    not.push(`${blank('held-back').length} held-back case(s) with no recorded result`);
  }

  // The completion test. A port whose baseline was declared not taken has no comparison with
  // the source, and says who decided that and what stands instead (R-41).
  const noBaseline = declaredNoBaseline(view.project, evolvability);
  if (noBaseline !== undefined) {
    not.push(
      `any comparison with the source: ${noBaseline.who} decided this port took no evolvability ` +
        `baseline: ${noBaseline.why}. The completion test instead: ${noBaseline.instead}`,
    );
  }
  const declared = declaredTargets(view.project);
  for (const kind of EVOLUTION_KINDS) {
    const taken = targetFor(evolvability, kind);
    if (taken === undefined) {
      not.push(
        kind === 'rebuilding'
          ? 'a rebuild: none was measured, so nothing shows the record is enough to rebuild a contract from'
          : `the '${kind}' completion test: it was never measured on the target`,
      );
    } else {
      restsOn.push(
        `'${kind}' measured on the target: ${taken.placesChanged} against ${placesAllowed(kind, declared)}` +
          (meetsTarget(taken, declared) ? '' : ', which is over'),
      );
    }
  }

  // Open endpoints: a fence nobody has read yet says nothing about what callers send.
  for (const d of view.discoveries) {
    if (d.fence === undefined) continue;
    if (d.found.length === 0) {
      not.push(
        `what callers send to \`${d.endpoint}\`: its ${d.fence.kind} fence was never read` +
          (d.fence.reviewAfter === '' ? '' : `, and its review comes after ${d.fence.reviewAfter}`),
      );
    } else {
      restsOn.push(`\`${d.endpoint}\`: ${d.found.length} contract(s) extracted from what its fence recorded`);
    }
  }

  // Who stands behind the decisions the record took a signature for (R-86).
  const signed = countSignatures(signedDecisions(view));
  if (signed.person > 0) restsOn.push(`${signed.person} decision(s) signed by a person`);
  if (signed.delegated > 0) {
    not.push(`a person's judgement on ${signed.delegated} decision(s) delegated under a policy`);
  }
  if (signed.unsigned > 0) not.push(`a signature on ${signed.unsigned} decision(s) nobody signed`);

  // Running in staging, when the target mandate names it (R-65).
  if (mustRunInStaging(view.mandate)) {
    const latest = view.staging.runs.at(-1);
    if (latest !== undefined && smokeProblem(view.staging.runs, view.target.version) === undefined) {
      restsOn.push(
        `the target running in staging: a smoke run passed on the target as it stands, at ${latest.at}, ` +
          `with \`${latest.command}\` (evidence: ${latest.evidence})`,
      );
    } else {
      not.push('the target running in staging: no smoke run has passed on the target as it stands');
    }
  }

  // Confidence, computed from the evidence above. Low is information for the engineers; it
  // blocks nothing (R-81).
  const c = confidenceReport(view);
  if (c.score !== undefined) {
    restsOn.push(
      `behaviour scored from its evidence: the port scores ${c.score}, from its weakest operation, \`${c.weakest}\`` +
        (c.belowSixty.length === 0
          ? ', and no operation is below 60'
          : `; ${c.belowSixty.length} operation(s) below 60: ${c.belowSixty.map((o) => `\`${o.contract}\` (${o.score})`).join(', ')}`),
    );
  }
  if (c.needsOwnerAcceptance.length > 0) {
    not.push(
      `an owner's acceptance of ${c.needsOwnerAcceptance.join(', ')}: each is scored on its replacement, and no person has accepted it`,
    );
  }
  // What the target adds is in no score. Each is a decision a named person confirms (R-55, R-81).
  const confirmed = c.additions.filter((a) => a.confirmed !== '');
  const open = c.additions.filter((a) => a.confirmed === '');
  if (confirmed.length > 0) {
    restsOn.push(
      `${confirmed.length} thing(s) the target adds that the source never had, confirmed by a person: ` +
        confirmed.map((a) => a.id).join(', '),
    );
  }
  if (open.length > 0) {
    not.push(
      `a person's confirmation of ${open.length} thing(s) the target adds that the source never had: ` +
        `${open.map((a) => `${a.id} (${a.confirmBy})`).join(', ')}. None is in a score, and none says anything ` +
        'about fidelity to the source',
    );
  }
  return {
    ready: blockers.length === 0,
    blockers,
    restsOn,
    doesNotRestOn: not,
    confidence: {
      score: c.score,
      weakest: c.weakest,
      belowSixty: c.belowSixty,
      needsOwnerAcceptance: c.needsOwnerAcceptance,
      targetAdditions: { total: c.additions.length, confirmed: confirmed.length },
    },
  };
};
