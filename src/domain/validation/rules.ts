/** Structural validation. It checks that the decisions were made, never that they were right. */
import {
  badPatterns,
  ceilingFor,
  criterionIds,
  declaredIds,
  dispositionOf,
  entriesIn,
  findConflicts,
  MAX_PRIORITIES,
  declaredTargets,
  BASELINE_HEADING,
  baselineProblems,
  declaredNoBaseline,
  HELD_BACK_HEADING,
  heldBackProblems,
  holdsCasesBack,
  mayProbe,
  PROBE_HEADING,
  probeAllowanceProblems,
  standingAllowance,
  targetIgnoreProblems,
  idsIn,
  isAnswered,
  isEvaluable,
  isUnresolved,
  type Conflict,
} from '../project/index.ts';
import { additionProblems, stubsInSlot } from '../addition/index.ts';
import { blockedCases } from '../blocked.ts';
import { coverageOf, pathProblems, placeOf, statedPathNoCase, statedPathOnCase, statementOf } from '../path-coverage.ts';
import { signedDecisions } from '../signed.ts';
import { substrateCycles } from '../substrate-order.ts';
import { notAPerson, signatureProblem } from '../shared/index.ts';
import { frameworkReferences } from '../builder-facing.ts';
import { barFor, barIsEmpty, caseGroups, excludedFromBar, type CheckRow } from '../check/index.ts';
import {
  claimIsAdmissible,
  mergeResults,
  needsNamedSource,
  outcomesFor,
  provenanceCeiling,
  type ResultKind,
} from '../evidence/index.ts';
import {
  BASELINE_KINDS,
  DEFAULT_KIND_TARGET,
  EVOLUTION_KINDS,
  isEvolutionKind,
  placesAllowed,
  targetIsDeclared,
  baselineFor,
  measuresOn,
  meetsTarget,
  regressions,
  targetFor,
  unmeasured,
} from '../evolvability/index.ts';
import { mappingProblems } from '../mapping/index.ts';
import {
  CHECKED_LANGUAGES,
  checksRunFor,
  isCodeFile,
  MANDATE_HEADING,
  mustRunInStaging,
  smokeProblem,
  STAGING_FILE,
  stagingProblems,
  mandateRules as rulesOfMandate,
  normalisePath,
  readMandate,
  violations,
} from '../mandate/index.ts';
import { itemProblems, tagsById } from '../confidence/index.ts';
import { closuresTakenBack, staleness } from '../amendment/index.ts';
import {
  capsOracleClass,
  identityProblems,
  impliedByArithmetic,
  unimplementedShare,
} from '../identity/index.ts';
import {
  bestCoverage,
  discoveryProblems,
  requiresOracleClass,
} from '../discovery/index.ts';
import { BUDGET, deltaProblems, usedWholeBudget } from '../move/index.ts';
import {
  SEAMS,
  claimsObservation,
  bindingProblems,
  coveredBy,
  gapProblems,
  isSeam,
  isWithdrawn,
  needsCheck,
  needsDocument,
  overclaimsOracle,
  PATHS_HEADING,
  requirementsOf,
  scenarioProblems,
  scenariosFor,
  scenariosOf,
  unnamedCount,
  verifiedAgainst,
} from '../contract/index.ts';
import {
  isOpen,
  isOrphaned,
  isSealed,
  methodProblem,
  needsReason,
  rowsFor,
  ruleUsable,
} from '../check/index.ts';
import { canObserve } from '../oracle/index.ts';
import { beyondEndpoint, questionProblems } from '../question/index.ts';
import { STAGES, inForce, type Stage } from '../stage.ts';
import {
  contractIds,
  error,
  expectedUntil,
  reviewHasCome,
  warning,
  type Diagnostic,
  type MoveWithDelta,
  type PortView,
} from '../view.ts';

type Group = { readonly stage: Stage; readonly run: (view: PortView) => readonly Diagnostic[] };

const GROUPS: readonly Group[] = [
  { stage: 'assess', run: (v) => [...assessRules(v), ...dependencyRules(v)] },
  {
    stage: 'declare',
    run: (v) => [
      ...targetRules(v),
      ...scopeRules(v),
      ...contractRules(v),
      ...pathRules(v),
      ...ledgerRules(v),
      ...conflictRules(v),
      ...insertionRules(v),
      ...floorRules(v),
      ...mappingRules(v),
      ...discoveryRules(v),
      ...evolvabilityTargetRules(v),
      ...amendmentRules(v, 'declare'),
      ...signatureRules(v),
      ...mandateRules(v),
      ...heldBackRules(v),
      ...baselineDeclarationRules(v),
      ...probeRules(v),
    ],
  },
  {
    stage: 'port',
    run: (v) => [
      ...additionRules(v),
      ...architectureRules(v),
      ...moveRules(v),
      ...confidenceRules(v),
      ...mandateCheckRules(v),
      ...baselineRules(v),
    ],
  },
  { stage: 'gate', run: (v) => [...gateRules(v), ...resultRules(v), ...questionRules(v), ...stagingRules(v)] },
];

export const validate = (view: PortView, stage: Stage = 'gate'): readonly Diagnostic[] => [
  ...view.decodeDiagnostics.filter((d) => inForce(d.stage, stage)),
  ...GROUPS.filter((g) => inForce(g.stage, stage)).flatMap((g) => g.run(view)),
];

/**
 * Warnings become errors. For a gate that must not be argued with. A warning that is expected
 * until a review that has not come, such as an open endpoint's fence before cutover, stays a
 * warning: it cannot clear before then, and a check that can never pass is not a check.
 */
export const strict = (ds: readonly Diagnostic[], today = ''): readonly Diagnostic[] =>
  ds.map((d) =>
    d.severity === 'warning' && d.expectedUntil !== undefined && !reviewHasCome(d.expectedUntil, today)
      ? d
      : { ...d, severity: 'error' as const },
  );

/** The earliest stage that has an error, or undefined when every stage is clean. */
export const firstFailingStage = (view: PortView): Stage | undefined =>
  STAGES.find((stage) =>
    validate(view, stage).some((d) => d.severity === 'error' && d.stage === stage),
  );

/**
 * A signature says who stands behind a decision: a person, or a delegation under a named policy
 * (R-86). A delegation that names no policy says nothing about what the decision rests on.
 */
/**
 * How a place in the target is written in a finding: under the target's directory when it is a
 * subtree, and as it is when the target is the repository's root (ADR-0006), where `target/` would
 * name a directory that does not exist.
 */
const inTarget = (view: PortView): string => {
  const t = view.project.targetPath.replace(/`/g, '').trim().replace(/^(\.\/)+/, '').replace(/\/+$/, '');
  return t === '' || t === '.' || t.startsWith('/') ? '' : `${t}/`;
};

const signatureRules = (view: PortView): readonly Diagnostic[] =>
  signedDecisions(view).flatMap((d) => {
    if (d.personOnly) return [];
    const problem = signatureProblem(d.text);
    return problem === undefined ? [] : [error('declare', d.where, problem)];
  });

/**
 * The engineer's target mandate (ADR-0005, R-36, R-62): required before the bar is declared, every field
 * answered, and signed by a person. An agent may propose it; a delegated signature is refused,
 * because the decisions in it are the engineer's and nothing downstream may renegotiate them.
 */
const mandateRules = (view: PortView): readonly Diagnostic[] =>
  readMandate(view.mandate).problems.map((p) =>
    error(
      'declare',
      p.field === 'section' ? `architecture.md#${MANDATE_HEADING}` : `architecture.md#${MANDATE_HEADING}.${p.field}`,
      p.message,
    ),
  );

/**
 * Whether the baseline was taken on the source (R-41). A port that reached the gate without
 * one cannot take it now, so a named person may declare it was not taken, with the reason and
 * with the completion test that stands instead. A port that holds a baseline is measured against
 * it, and the declaration is refused.
 */
const baselineDeclarationRules = (view: PortView): readonly Diagnostic[] => {
  const where = `project.md#${BASELINE_HEADING}`;
  const problems = baselineProblems(view.project.evolvabilityBaseline);
  const out = problems.map((message) => error('declare', where, message));
  // A declaration with a problem of its own is refused for that and takes no effect.
  if (view.project.evolvabilityBaseline.kind !== 'not-taken' || problems.length > 0) return out;
  const held = measuresOn(view.evolvability, 'source');
  if (held.length > 0) {
    out.push(
      error(
        'declare',
        where,
        `says the baseline was not taken, and ${held.length} baseline measure(s) are recorded in ` +
          `evolvability.md, starting with '${held[0]?.kind}'. The port has the number it says it ` +
          'does not have. Write `- taken: yes`',
      ),
    );
  }
  return out;
};

/**
 * Whether the port holds cases back (R-29). Going without the held-back partition is a named
 * person's decision, with its reason, and it cannot be declared over a set already sealed. While
 * a row is still held back under such a declaration it is on no bar and in no brief, so that is
 * refused until a sync puts it back.
 */
const heldBackRules = (view: PortView): readonly Diagnostic[] => {
  const where = `project.md#${HELD_BACK_HEADING}`;
  const problems = heldBackProblems(view.project.heldBack);
  const out = problems.map((message) => error('declare', where, message));
  // A declaration with a problem of its own is refused for that and takes no effect.
  if (view.project.heldBack.kind !== 'not-used' || problems.length > 0) return out;
  const { ledger } = view;
  if (isSealed(ledger)) {
    out.push(
      error(
        'declare',
        where,
        `says the partition is not used, and the ledger was sealed at ${ledger.seal.sealedAt}` +
          (isOpen(ledger) ? ` and opened ${ledger.seal.openings.length} time(s)` : '') +
          '. A sealed set was held back from every brief, so it cannot be declared unused afterwards: ' +
          'the decision is taken before anything is sealed. Write `- used: yes`',
      ),
    );
    return out;
  }
  const held = ledger.rows.filter((r) => r.partition === 'held-out' && !isOrphaned(r));
  if (held.length > 0) {
    out.push(
      error(
        'declare',
        'checks.md#Ledger',
        `${held.length} check(s) are still held back, and this port does not use the held-back partition. ` +
          "A held-back check is on no bar and in no brief. Run 'speclift checks sync', which puts every check in the tuned partition",
      ),
    );
  }
  return out;
};

/**
 * What may be sent to the source (R-18). A probe is a request the port chose, sent to a
 * running system, so it is sent only under a declared allowance that a named person approved,
 * and a case recorded from one has to fall inside it. As far as validation can tell, that means
 * its contract is one the allowance names. With no allowance that stands, no probed case is
 * accepted: nothing says the request was one anybody agreed to.
 */
const probeRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const where = `project.md#${PROBE_HEADING}`;
  const { project, ledger } = view;
  const known = contractIds(view);
  for (const message of probeAllowanceProblems(project.probeAllowance, known)) out.push(error('declare', where, message));

  const allowance = standingAllowance(project, known);
  const shut = isSealed(ledger) && !isOpen(ledger);
  const heldBack = new Set(ledger.rows.filter((r) => shut && r.partition === 'held-out').map((r) => r.id as string));
  const probed = (s: { readonly provenance: string; readonly source: string }): boolean =>
    s.provenance === 'probed' || s.source === 'probe';
  const refuse = (contract: string, named: string | undefined): void => {
    const at = named === undefined ? `contracts/${contract}.md#Recorded behaviour` : `contracts/${contract}.md#${named}`;
    const lead = named === undefined ? 'a held-back case was recorded from a probe' : 'was recorded from a probe';
    out.push(
      error(
        'declare',
        at,
        allowance === undefined
          ? `${lead}, and the declaration holds no probe allowance that stands. Nothing says what may be sent to ` +
              `the source or who approved sending it, so no probed case is accepted. A named person declares it in ` +
              `project.md under '${PROBE_HEADING}': the address, what may be sent, what never may, the contracts, and their name`
          : `${lead}, and the probe allowance does not name '${contract}'. It allows probes for ` +
              `${allowance.contracts.join(', ')}. A case outside the allowance records a request nobody approved: ` +
              'the person who approved it names the contract there, or the case is recorded from what was read or captured',
      ),
    );
  };
  for (const contract of view.contracts) {
    const id = contract.id as string;
    if (mayProbe(project, known, id)) continue;
    for (const s of scenariosFor(contract)) {
      if (probed(s)) refuse(id, heldBack.has(s.id as string) ? undefined : (s.id as string));
    }
    for (const mv of view.moves) {
      if (mv.archived || mv.move.contract !== contract.id || mv.delta === undefined) continue;
      for (const s of [...mv.delta.added, ...mv.delta.modified].flatMap((r) => r.scenarios)) {
        if (probed(s)) refuse(id, `${s.id}, in the behaviour delta of move ${mv.move.id}`);
      }
    }
  }
  return out;
};

/** Cap on the places listed per rule, so one broken rule does not bury every other finding. */
const LISTED_PER_RULE = 10;

/**
 * The rules the mandate implies, run over the target (ADR-0005, R-36, R-62). A builder's word that it met
 * them is not taken: every place the target breaks one is an error, whatever the rule's
 * calibration, since the mandate is not negotiable. For a language whose checks are not
 * implemented, each rule is a warning that it was not run, and the verifier runs its command.
 */
const mandateCheckRules = (view: PortView): readonly Diagnostic[] => {
  const m = readMandate(view.mandate).mandate;
  if (m === undefined) return [];
  const closed = view.moves.filter((mv) => mv.archived).length;
  // A target that is not there after moves have closed is a misspelt name one level up: every rule
  // of the mandate checked nothing (R-64).
  if (!view.target.exists) {
    return closed === 0
      ? []
      : [
          warning(
            'port',
            'project.md#Target',
            `the target, '${view.project.targetPath.replace(/`/g, '').trim()}', is not there, though ${closed} move(s) have closed, ` +
              'so no rule of the target mandate checked anything. Declare the target where the app is built',
          ),
        ];
  }
  // A check that read nothing is no check. Whatever the cause (a link, an `ignore`, a folder whose
  // name starts with `.`, a spelling that differs from the folder on disk), a path the mandate
  // names that holds files and had none read is refused, so no rule of it passes on nothing
  // (R-64, ADR-0006).
  const unread = view.mandatePaths
    .filter((p) => p.holds && !p.read)
    .map((p) =>
      error(
        'port',
        `${inTarget(view)}${p.path}`,
        `the target mandate names '${p.path}', which holds files, and the scan read none of them under that name` +
          `${p.topEntry !== (p.path.split('/')[0] ?? '') ? ` (on disk it is '${p.topEntry}')` : ''}. It is a link, listed under ignore, ` +
          "under a folder whose name starts with '.', or spelled otherwise than the folder on disk, so every rule of it checked " +
          'nothing. Name it in the mandate as it is on disk, make it a real folder, take it out of ignore, or move it out of the ' +
          "folder whose name starts with '.'",
      ),
    );
  // The scan skips every name starting with `.`, so code kept under one inside a layer was never
  // checked (R-64, ADR-0006). An entry inside two paths the mandate names, such as the ports inside the
  // application layer, is said once (R-64).
  const hiddenAt = new Map<string, string>();
  for (const p of view.mandatePaths) for (const h of p.hidden) if (!hiddenAt.has(h)) hiddenAt.set(h, p.path);
  const hidden = [...hiddenAt].map(([h, path]) =>
    warning(
      'port',
      `${inTarget(view)}${h}`,
      `holds code the scan does not read, since it skips every name starting with '.', so no rule the target mandate ` +
        `gives '${path}' checked it. Rename it without the '.', or move the code out of it`,
    ),
  );
  // Before a layer is built it is empty, so an empty path is not refused (R-64). Once a move has
  // closed, a layer or the ports with no code the scan read is said: a misspelt layer passed every
  // rule of it on nothing (R-64, ADR-0006), and so did one holding only a README. The one file
  // that may throw is an exemption no rule reads, and code that never throws never writes it, so it
  // is not said. A path inside another one already said is not said again.
  const under = (path: string, p: string): boolean => path === p || path.startsWith(`${p}/`);
  // Where the framework does not check the mandate's language it cannot tell code from other
  // files, so it applies one test (R-64, ADR-0006): the path holds nothing the scan reads.
  const noCode = (p: (typeof view.mandatePaths)[number]): boolean =>
    p.kind !== 'throw-helper' &&
    !(p.holds && !p.read) &&
    p.hidden.length === 0 &&
    (checksRunFor(m.language)
      ? !view.target.files.some((f) => under(f.path, p.path) && isCodeFile(m.language, f.path))
      : !p.holds);
  const bare = closed === 0 ? [] : view.mandatePaths.filter(noCode);
  const empty = bare
    .filter((p) => !bare.some((q) => q !== p && q.path !== p.path && under(p.path, q.path)))
    .map((p) =>
      warning(
        'port',
        `${inTarget(view)}${p.path}`,
        `holds no code the scan read, though ${closed} move(s) have closed, so every rule the target mandate gives it ` +
          'checked nothing. If the mandate spells it otherwise than it is on disk, name it as it is on disk; if it is ' +
          'not built yet, this clears once it is',
      ),
    );
  const unreadable = view.target.unreadable.map((p) =>
    warning('port', `${inTarget(view)}${p}`, 'could not be read, so nothing in it was checked. Make it readable, or list it under ignore'),
  );
  return [...unread, ...hidden, ...empty, ...unreadable, ...mandateRuleChecks(view, m)];
};

const mandateRuleChecks = (view: PortView, m: NonNullable<ReturnType<typeof readMandate>['mandate']>): readonly Diagnostic[] => {
  const rules = rulesOfMandate(m, view.project.targetPath);
  if (!checksRunFor(m.language)) {
    return rules.map((r) =>
      warning(
        'port',
        `checks.md#${r.id}`,
        `not run: the framework checks the target mandate's rules for ${Object.keys(CHECKED_LANGUAGES).join(', ')}, ` +
          `and the target is ${m.language}. A verifier runs its command instead: ${r.howChecked}`,
      ),
    );
  }
  return rules.flatMap((r) => {
    const found = violations(r, view.target.files, m.language);
    return [
      ...found.slice(0, LISTED_PER_RULE).map((v) =>
        error(
          'port',
          `${inTarget(view)}${v.where}`,
          `breaks ${r.id}, the engineer's target mandate: ${v.text}. ${r.statement} The mandate is not ` +
            'negotiable: build to it, or a builder that cannot stops the move as a contradiction',
        ),
      ),
      ...(found.length > LISTED_PER_RULE
        ? [error('port', `checks.md#${r.id}`, `${found.length - LISTED_PER_RULE} more place(s) break ${r.id} than are listed`)]
        : []),
    ];
  });
};

/**
 * Running in staging, when the target mandate names it (R-65). At the gate the final target
 * documents how it runs, and the latest smoke run passed against it as it stands. A move checks
 * the smoke run as it closes; the documentation is the final target's, so it is asked for here.
 */
const stagingRules = (view: PortView): readonly Diagnostic[] => {
  if (!mustRunInStaging(view.mandate)) return [];
  const smoke = smokeProblem(view.staging.runs, view.target.version);
  return [
    ...stagingProblems(view.staging.doc, view.target.files).map((p) =>
      error('gate', `${inTarget(view)}${STAGING_FILE}#${p.id}`, `${p.message}. The target mandate says it runs in staging`),
    ),
    ...(smoke === undefined ? [] : [error('gate', 'staging.md', smoke)]),
  ];
};

/**
 * Everything the target holds that no contract asked for.
 *
 * The framework validates the declaration against the source and the checks against the
 * source, and until now asked nothing about the target's own contents. A build could add a
 * capability the source never had and every rule would pass.
 *
 * It cannot be detected by reading the target, because this framework does not parse it. So
 * it is declared, and these rules refuse the kinds that must not exist.
 */
const additionRules = (view: PortView): readonly Diagnostic[] => {
  const slots = new Set(view.project.insertionPoints.map((p) => p.id));
  return additionProblems(view.additions, slots).map((p) =>
    error('port', `additions.md#${p.id}`, p.message),
  );
};

/**
 * The target architecture document, which the framework requires and does not read.
 *
 * Its content is prose on purpose: it is the one hard human input and no schema would
 * improve it. What is checked is whether the template's markers were answered, because
 * an agent given an unfinished architecture fills the blank itself.
 *
 * It comes into force at `port` and not before, which is the whole reason validation is
 * staged: a source can be assessed and a bar declared with no target in sight.
 */
const architectureRules = (view: PortView): readonly Diagnostic[] => [
  ...view.architectureOpen.map((open) =>
    error(
      'port',
      view.project.architecturePath,
      `decision still open: ${open}. Nothing can be built against an architecture that ` +
        'has not been finished, and an agent will fill the blank itself',
    ),
  ),
  // Every brief embeds this document for the builder, who cannot read this framework's
  // files or run its commands. The second rebuild listed each such mention as a question.
  ...frameworkReferences(view.architectureText).map((ref) =>
    warning(
      'port',
      view.project.architecturePath,
      `names '${ref}', which is part of this framework and not of the target. Every brief ` +
        'embeds this document for the builder, who cannot resolve it. Say what it means in ' +
        "the target's own terms",
    ),
  ),
];

// assess -------------------------------------------------------------------

const assessRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('assess', where, message));
  };
  const w = (where: string, message: string): void => {
    out.push(warning('assess', where, message));
  };
  const { source } = view.project;

  if (source.runnable && source.oracleClass !== 1) {
    w(
      'project.md#Source',
      'the source is marked runnable but the oracle class is not 1. A runnable source is ' +
        'the strongest evidence available and it is being left on the table',
    );
  }
  for (const p of identityProblems(view.project.reconciliation)) {
    e(`project.md#Source identity.${p.field}`, p.message);
  }

  const { reconciliation } = view.project;
  if (reconciliation.identity === 'contradicted') {
    e(
      'project.md#Source identity',
      `the source is contradicted by its own published interface: ${reconciliation.publishedOnly} ` +
        `of ${reconciliation.publishedCount} published operations are implemented nowhere in ` +
        'it. There is no port to plan until the deployed source is located, because every ' +
        'contract derived from this code may describe a system nobody runs',
    );
  }
  // A matching surface is not a matching implementation: every operation can delegate to a
  // type that is in no file in the repository, and `confirmed` reads stronger than that.
  if (reconciliation.identity === 'confirmed') {
    const unreadable = view.project.dependencies.filter(
      (d) => d.ceiling === 3 && !reconciliation.evidence.includes(d.id),
    );
    if (unreadable.length > 0) {
      w(
        'project.md#Source identity',
        `the surface is confirmed and ${unreadable.length} dependency(s) behind it cannot be ` +
          `read: ${unreadable.map((d) => d.id).join(', ')}. Confirmed means the published ` +
          'operations are the operations we hold, not that we hold what they do. Say so in ' +
          'the evidence by name, or a later reader will take it for more than it is',
      );
    }
  }

  const cap = capsOracleClass(reconciliation.identity);
  if (cap !== undefined && source.oracleClass < cap) {
    e(
      'project.md#Source',
      `oracle class ${source.oracleClass} on a source whose identity is contradicted. The ` +
        `artefact being read may not be the artefact that runs, which caps this at ${cap}`,
    );
  }
  if (
    reconciliation.identity === 'assumed' &&
    impliedByArithmetic(reconciliation) === 'contradicted'
  ) {
    out.push(
      warning(
        'assess',
        'project.md#Source identity',
        `${(unimplementedShare(reconciliation) * 100).toFixed(0)} per cent of the published ` +
          'interface is unimplemented here, recorded as expected. Worth re-reading that ' +
          'evidence before anything depends on it',
      ),
    );
  }

  if (source.oracleClass !== 1 && source.oracleReason === '') {
    e(
      'project.md#Source',
      'a class below 1 needs a reason. Without one a later reader cannot tell "we could ' +
        'not observe it" from "we chose not to", and those are different facts about the port',
    );
  }
  if (!source.runnable && source.oracleClass === 1) {
    e(
      'project.md#Source',
      'oracle class 1 claims a runnable source, and runnable is no. Evidence may be ' +
        'declared weak. It may not be declared stronger than it is',
    );
  }
  return out;
};

/**
 * What the source needs that cannot be read: a binary, a stored procedure, an absent
 * assembly. Each one forces a disposition before a plan exists, because the
 * alternative is that the first build failure is the discovery mechanism.
 */
const dependencyRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('assess', where, message));
  };
  const seen = new Set<string>();

  for (const dep of view.project.dependencies) {
    const where = `project.md#${dep.id}`;
    if (seen.has(dep.id)) e(where, 'duplicate dependency id');
    seen.add(dep.id);
    if (dep.what === '') e(where, 'what is required');
    if (dep.disposition === '') {
      e(
        where,
        'no disposition. Say moves, stays, pinned or rewritten. An unaccounted dependency ' +
          'is found on the first build failure instead',
      );
    }
    if (dep.disposition === 'pinned' && dep.version === '') {
      e(where, 'a pinned dependency needs its version, or nothing knows what was pinned');
    }
  }
  return out;
};

// declare ------------------------------------------------------------------

const targetRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const w = (where: string, message: string): void => {
    out.push(warning('declare', where, message));
  };
  const { project } = view;

  if (!view.architectureExists) {
    w('project.md#Target.architecture', `'${project.architecturePath}' does not exist`);
  }
  for (const message of targetIgnoreProblems(project.targetIgnore)) e('project.md#Target.ignore', message);
  // A name the mandate says holds the app's code cannot be ignored: every check of it would
  // pass with nothing read (ADR-0006, R-93).
  const decided = readMandate(view.mandate).mandate;
  if (decided !== undefined) {
    // Each mandate folder as it was matched on disk, the way an `ignore` name is, so the two are
    // compared in one spelling: `Domain/` in the mandate and `ignore: domain` once passed (R-64).
    const top = (path: string): string => {
      const written = normalisePath(path);
      return view.mandatePaths.find((m) => m.path === written)?.topEntry ?? (written.split('/')[0] ?? '');
    };
    // The first that names a folder says what it holds: a layer before a file inside it.
    const code = new Map<string, string>();
    for (const [name, what] of [
      ...decided.layers.map((l) => [top(l.path), `the ${l.name} layer, at ${l.path}`] as const),
      ...(decided.style.kind === 'hexagonal' ? [[top(decided.style.ports), `the ports, at ${decided.style.ports}`] as const] : []),
      ...(decided.errors.kind === 'result' ? [[top(decided.errors.throwHelper), `the one file that may throw, at ${decided.errors.throwHelper}`] as const] : []),
    ]) {
      if (!code.has(name)) code.set(name, what);
    }
    // Checked as each name was matched, so a name in another case cannot pass for another folder.
    for (const name of view.targetIgnoreMatched) {
      const what = code.get(name);
      if (what !== undefined) {
        e('project.md#Target.ignore', `'${name}' holds ${what}, which the target mandate names. Ignoring it would leave that code unread by every check`);
      }
    }
  }
  for (const name of view.targetIgnoreMissing) {
    w('project.md#Target.ignore', `'${name}' is not at the top of the target. A name that is not there leaves nothing out`);
  }

  // The admission check on the target architecture.
  if (project.invariants.length === 0) {
    e(
      'project.md#Structural rules',
      'none declared. With no structural rule there is nothing to check a port against ' +
        'except its output, which is the thing this framework exists to improve on',
    );
  } else if (!project.invariants.some(isEvaluable)) {
    e(
      'project.md#Structural rules',
      'no rule says how it would be told. A rule nobody can evaluate is prose, and prose ' +
        'guards nothing',
    );
  }
  for (const inv of project.invariants) {
    if (inv.statement === '') e(`project.md#${inv.id}`, 'statement is required');
    if (inv.howChecked === '') e(`project.md#${inv.id}`, 'how checked is required');
  }
  for (const id of badPatterns(project.invariants)) {
    e(`project.md#${id}`, 'forbids is not a usable pattern, so nothing can be cross-checked against it');
  }

  if (project.acceptance.trim() === '') {
    e(
      'project.md#Acceptance',
      'empty. Declare what counts as agreement before any result is seen, or the bar is ' +
        'whatever the first run produced',
    );
  }

  for (const s of project.substrate) {
    if (s.reason === '') {
      e(
        `project.md#Substrate.${s.id}`,
        'why is required. Say why it cannot be independently reverted',
      );
    }
    // A substrate is ported as a contract of the same id, moved first (R-30, R-35, R-45). One
    // with no document and in no scope list is moved by nothing. A warning left it passing
    // every command, so it is refused (R-35, R-45).
    // One still being written, with no reason yet, is refused for that first.
    if (
      s.reason !== '' &&
      !view.contracts.some((c) => (c.id as string) === (s.id as string)) &&
      dispositionOf(project.scope, s.id as never) === undefined
    ) {
      e(
        `project.md#Substrate.${s.id}`,
        `has no contract document and is in no scope list, so nothing ports it, and no contract that depends on it ` +
          `can move. Add it with \`speclift contract add ${s.id}\` and list it under Moves, so its move goes first, ` +
          `or list it under Stays when the source keeps it`,
      );
    }
  }
  // Substrate that goes round can never be ported first: each contract in it waits for the next.
  for (const cycle of substrateCycles(view)) {
    e(
      `contracts/${cycle[0]}.md#Boundary`,
      `depends on substrate in a cycle: ${[...cycle, cycle[0]].join(' waits for ')}. Substrate is ported before its ` +
        'dependents, so nothing in the cycle can move. Take one of them out of another\'s `depends on substrate`',
    );
  }

  const known = new Set(view.contracts.map((c) => c.id as string));
  for (const b of project.declaredBreaks) {
    if (!known.has(b.contract)) {
      e(`project.md#${b.id}`, `contract '${b.contract}' is not a contract`);
    }
    if (/^(none|no difference)$/i.test(b.expect.trim())) {
      e(`project.md#${b.id}`, 'a break with no expected difference is not a break');
    }
    // A break departs from what the source was seen to do, which is the opposite of the policy an
    // agent works under, so only a person decides one. A port's agent once justified a break by
    // inputs missing from a sample of captures (R-14, R-23).
    const who = notAPerson(b.signed);
    if (who !== undefined) {
      e(
        `project.md#${b.id}`,
        `${who === 'delegated' ? 'is signed by an agent or under a delegation' : 'names nobody who decided it'}. A break departs from what ` +
          'the source was seen to do, so only a person decides it: an agent may propose one, and a named person signs it ' +
          'with `- signed: <name>`. That an input is not in the captures is no reason for a break: a capture is a sample',
      );
    }
    for (const id of b.addresses) {
      if (!project.invariants.some((i) => i.id === id)) {
        e(`project.md#${b.id}`, `addresses '${id}', which is not a declared rule`);
      }
    }
  }
  return out;
};

const scopeRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const { project } = view;
  const known = new Set(view.contracts.map((c) => c.id as string));
  const seen = new Map<string, string[]>();

  for (const disposition of ['moves', 'stays', 'deleted', 'superseded'] as const) {
    for (const entry of entriesIn(project.scope, disposition)) {
      seen.set(entry.id, [...(seen.get(entry.id) ?? []), disposition]);

      if (needsDocument(disposition) && !known.has(entry.id)) {
        e(
          `project.md#Scope.${disposition}`,
          `'${entry.id}' has no contract document under contracts/ in the record`,
        );
      }
      if (!needsDocument(disposition) && entry.reason === '') {
        e(
          `project.md#Scope.${disposition}`,
          `'${entry.id}' has no reason beside it. A bare id is a list, not a decision`,
        );
      }
      // A behaviour that stays or is deleted is checked against nothing and needs no document,
      // so it leaves the port on the entry alone. A port's agent wrote such an entry and
      // its reason in one step, over a behaviour the record never held (R-10, R-89).
      if (!needsDocument(disposition) && entry.reason !== '') {
        const who = notAPerson(entry.decidedBy);
        if (who !== undefined) {
          e(
            `project.md#Scope.${disposition}`,
            `'${entry.id}' ${who === 'delegated' ? 'is decided under a delegation' : 'names nobody who decided it'}. ` +
              `A behaviour that ${disposition === 'deleted' ? 'is deleted' : 'stays'} is checked against nothing, so leaving it out ` +
              'of the port is a person\'s decision, never an agent\'s: end the entry with a sentence of its own, ' +
              '`Decided by <name>.`, or move it',
          );
        }
      }
      // A scope that is internally coherent can still defeat the reason the port was
      // started, and nothing else in the framework would notice.
      if (disposition !== 'moves' && entry.reason !== '') {
        const cited = entry.survives;
        if (cited.length === 0 && !/no criterion/i.test(entry.reason)) {
          e(
            `project.md#Scope.${disposition}`,
            `'${entry.id}' cites no done-means criterion. Say which DM-n survives leaving ` +
              'this behind, or write "no criterion" and mean it',
          );
        }
        for (const id of cited) {
          if (!criterionIds(project).has(id)) {
            e(`project.md#Scope.${disposition}`, `'${entry.id}' cites ${id}, which is not declared`);
          }
        }
      }
      if (disposition === 'superseded' && entry.reason === '') {
        e(
          'project.md#Scope.superseded',
          `'${entry.id}' must name the target mechanism that provides it. Without one the ` +
            'behaviour is being dropped rather than superseded, and its checks point nowhere',
        );
      }
    }
  }

  for (const [id, where] of seen) {
    if (where.length > 1) {
      e('project.md#Scope', `'${id}' appears in ${where.join(' and ')}`);
    }
  }
  for (const c of view.contracts) {
    if (!seen.has(c.id)) {
      e(
        'project.md#Scope',
        `'${c.id}' is in no scope list. Say moves, stays, deleted or superseded`,
      );
    }
  }
  for (const disposition of ['moves', 'stays', 'deleted', 'superseded'] as const) {
    if (!isAnswered(project.scope, disposition)) {
      e(
        `project.md#Scope.${disposition}`,
        'unanswered. Name what belongs here, or write a bullet beginning "none" with the ' +
          'reason nothing does',
      );
    }
  }
  // The engineer decides what comes next, and the research's limit of three is the rule.
  const moving = new Set(idsIn(project.scope, 'moves') as readonly string[]);
  if (project.priorities.length > MAX_PRIORITIES) {
    e(
      'project.md#Priority',
      `${project.priorities.length} contracts prioritised and the limit is ${MAX_PRIORITIES}. ` +
        'A ranking built on an inventory that is still wrong is harder to correct than no ' +
        'ranking, so name the next three and no more',
    );
  }
  for (const entry of project.priorities) {
    if (!moving.has(entry.contract)) {
      e('project.md#Priority', `'${entry.contract}' is prioritised and is not in the moves list`);
    }
    if (entry.why === '') {
      e('project.md#Priority', `'${entry.contract}' is prioritised with no reason given`);
    }
  }
  if (project.priorities.length === 0 && moving.size > 0) {
    out.push(
      warning(
        'declare',
        'project.md#Priority',
        'nothing is prioritised, so the next contract is whichever an agent happens to pick. ' +
          'Name up to three',
      ),
    );
  }

  if (entriesIn(project.scope, 'deleted').length === 0) {
    out.push(
      warning(
        'declare',
        'project.md#Scope.deleted',
        'nothing is being deleted. In any system of real size something is not worth ' +
          'carrying, and the deleted list is the one that never gets written if moves is ' +
          'written first',
      ),
    );
  }
  return out;
};

const contractRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const { project } = view;
  const substrateIds = new Set(project.substrate.map((s) => s.id as string));
  const declared = declaredIds(project.scope);
  const known = new Set(view.contracts.map((c) => c.id as string));
  const moving = new Set(idsIn(project.scope, 'moves') as readonly string[]);

  for (const contract of view.contracts) {
    const where = `contracts/${contract.id}.md`;

    if (!isSeam(contract.seam)) e(`${where}#Boundary`, `seam must be one of ${SEAMS.join(', ')}`);
    if (contract.seam === 'none' && contract.escalation === '') {
      e(
        `${where}#Escalation`,
        'seam is none, so this cannot be cut. Record the decision to group it or defer it',
      );
    }
    if (overclaimsOracle(contract, project.source.oracleClass)) {
      e(
        `${where}#Boundary`,
        `oracle class ${contract.oracleClass} while the source is class ` +
          `${project.source.oracleClass}. A contract cannot be observed more strongly than ` +
          'the system it belongs to',
      );
    }
    for (const id of contract.dependsOnSubstrate) {
      if (!substrateIds.has(id)) {
        e(
          `${where}#Boundary`,
          `substrate '${id}' is not declared. The field takes the ids of declared substrate only, comma separated, or \`none\`. ` +
            'Say anything more in a paragraph below the list',
        );
      }
    }
    for (const p of scenarioProblems(requirementsOf(contract))) {
      e(`${where}#${p.id}`, p.message);
    }
    // Rejecting a broken case is right. Rejecting the last case of a requirement, and
    // recording nothing in its place, takes the requirement off every brief without a word,
    // so a rebuild can lose the behaviour itself and nobody notices.
    if (moving.has(contract.id as string) && view.ledgerExists) {
      const rows = new Map(view.ledger.rows.map((r) => [r.id as string, r]));
      // Recorded behaviour is what the target must do, so losing it refuses. Unnamed behaviour
      // is the register of hazards and findings for a person, where a case rejected as not
      // a check can leave nothing behind on purpose, so it warns.
      const recorded = new Set(contract.sections['Recorded behaviour'].map((r) => r.title));
      // A case found wrong during a move is corrected in the move's delta, since no command
      // records a case while the move is open. Its SUPERSEDES retires the old case as the fold
      // will, or this error would refuse the archive that writes the fold (R-19).
      const correctedInMove = new Set(
        view.moves
          .filter((m) => m.move.contract === contract.id && !m.archived && m.move.state !== 'escalated')
          .flatMap((m) => (m.delta === undefined ? [] : [...m.delta.added, ...m.delta.modified]))
          .flatMap((r) => r.scenarios.map((sc) => sc.supersedes))
          .filter((id) => id !== ''),
      );
      for (const req of requirementsOf(contract)) {
        const cases = req.scenarios
          .filter((sc) => sc.supersededBy === '' && !correctedInMove.has(sc.id as string))
          .map((sc) => rows.get(sc.id as string))
          .filter((r) => r !== undefined);
        if (cases.length === 0) continue;
        if (cases.every((r) => r.calibration === 'rejected')) {
          (recorded.has(req.title) ? e : (w: string, m: string) => out.push(warning('declare', w, m)))(
            `${where}#${req.title}`,
            `every case of '${req.title}' was rejected, so nothing on the bar says what it ` +
              'requires and no brief carries it. Record a corrected case: with `speclift contract case` ' +
              'between moves, or during a move in its behaviour delta with SUPERSEDES naming the ' +
              'rejected one. A rejection reason may already say what it should state',
          );
        }
      }
    }
    for (const p of gapProblems(
      contract.authorship,
      contract.gaps,
      dispositionOf(project.scope, contract.id),
    )) {
      e(`${where}#Authorship.${p.id}`, p.message);
    }

    const scenarios = scenariosFor(contract);
    const disposition = dispositionOf(project.scope, contract.id);

    for (const scenario of scenarios) {
      // An observation does not identify itself. Traffic, a query log, a screen recording
      // and a support ticket are all observations and they grade differently on coverage.
      if (needsNamedSource(scenario.provenance) && scenario.source === '') {
        e(
          `${where}#${scenario.title}`,
          `provenance '${scenario.provenance}' with no SOURCE. Say which observation it ` +
            'was, because they are not worth the same and this one cannot be placed',
        );
        continue;
      }
      if (scenario.source === '') continue;
      if (!claimIsAdmissible(scenario.provenance, scenario.source)) {
        e(
          `${where}#${scenario.title}`,
          `claims provenance '${scenario.provenance}' from ${scenario.source}, which is ` +
            `worth at most '${provenanceCeiling(scenario.source)}'. A source that was ` +
            'never run cannot produce an observation',
        );
      }
    }

    if (disposition !== undefined && needsCheck(disposition) && scenarios.length === 0) {
      e(
        `${where}#Recorded behaviour`,
        `no scenario, and this contract is '${disposition}', whose behaviour is verified ` +
          `against ${verifiedAgainst(disposition)}. Nothing compared is not the same as agreement`,
      );
    }

    for (const s of scenarios) {
      if (claimsObservation(s.provenance) && !canObserve(contract.oracleClass)) {
        e(
          `${where}#${s.id}`,
          `provenance is ${s.provenance} while the oracle class is ${contract.oracleClass}, ` +
            'which is read source. Something read from code is a claim about the code and ' +
            'must not pass as an observation',
        );
      }
      // A deferral that cannot land leaves the case on its own contract's bar, which is what it
      // was written to take it off (R-30).
      for (const to of s.deferredTo) {
        if (to === contract.id) {
          e(`${where}#${s.id}`, 'DEFERRED TO names its own contract. Name the contract the case waits to be built with');
        } else if (!known.has(to) || !moving.has(to)) {
          e(
            `${where}#${s.id}`,
            `DEFERRED TO '${to}', which is not a moving contract with a document, so no move ` +
              'would be measured against the case. Name the contract whose move builds what it needs',
          );
        }
      }
      for (const other of s.affects) {
        if (!known.has(other) && !declared.has(other as never)) {
          e(
            `${where}#${s.id}`,
            `AFFECTS '${other}', which is in no scope list and has no contract document`,
          );
        }
      }
    }

    const covered = coveredBy(
      contract.bindings,
      scenarios.map((sc) => sc.bindings),
    );
    // A contract in no scope list is refused for that, and is held to a scenario until it is placed.
    for (const p of bindingProblems(contract.bindings, covered, disposition === undefined || needsCheck(disposition))) {
      e(`${where}#Bindings.${p.id}`, p.message);
    }

    for (const id of contract.dependsOn) {
      if (view.project.dependencies.every((d) => d.id !== id)) {
        e(
          `${where}#Boundary`,
          `depends on '${id}', which is not a declared dependency. The field takes ids only, comma separated, ` +
            'such as `DEP-1, DEP-2`, or `none`. Say anything more in a paragraph below the list',
        );
      }
    }
    const ceiling = ceilingFor(view.project, contract.dependsOn);
    if (ceiling !== undefined && contract.oracleClass < ceiling) {
      e(
        `${where}#Boundary`,
        `oracle class ${contract.oracleClass} while a dependency it touches caps it at ` +
          `${ceiling}. Evidence is only as strong as its weakest input, and a dependency ` +
          'nobody can read is the weakest input there is',
      );
    }
    // A probe needs a source that can be asked: one that runs on demand, or one a declared
    // allowance lets the port ask within limits (R-18).
    const needsClass =
      contract.discoveredFrom === 'probe' && mayProbe(project, contractIds(view), contract.id)
        ? undefined
        : requiresOracleClass(contract.discoveredFrom);
    if (needsClass !== undefined && project.source.oracleClass > needsClass) {
      e(
        `${where}#Boundary`,
        `discovered from ${contract.discoveredFrom} while the source is oracle class ` +
          `${project.source.oracleClass}. That source needs class ${needsClass} or better. ` +
          'The ladder in discovery.md exists for exactly this: use a source you have',
      );
    }

    // Prose under Unnamed behaviour is read as nothing. It is not turned into checks; the
    // warning says it is there and unread, with the form a case takes (R-20). A section
    // written as bullets is not told it is empty.
    if (moving.has(contract.id) && contract.unnamedProse.length > 0) {
      const first = contract.unnamedProse[0] ?? '';
      out.push(
        warning(
          'declare',
          `${where}#Unnamed behaviour`,
          `has ${contract.unnamedProse.length} item(s) of text the framework does not read as cases, starting with ` +
            `'${first.length > 80 ? `${first.slice(0, 80)}...` : first}'. None of it is counted, becomes a check or ` +
            'reaches a brief. Write each behaviour as a requirement with a scenario: a heading ' +
            '`### Requirement: <what the source does>`, a line `The system SHALL <the behaviour>.`, then ' +
            '`#### Scenario: <a short name>` with the lines `- **PROVENANCE** read`, `- **EVIDENCE** <file>:<lines>`, ' +
            '`- **WHEN** <the trigger>` and `- **THEN** <the observed answer>`. Or record it with ' +
            `\`speclift contract case ${contract.id} --unnamed --requirement "..." --statement "The system SHALL ..." ` +
            '--title "..." --provenance read --evidence "<file>:<lines>" --when "..." --then "..."`. ' +
            'What is context and no behaviour may stay as prose, and this warning stays with it',
        ),
      );
    } else if (moving.has(contract.id) && unnamedCount(contract) === 0) {
      out.push(
        warning(
          'declare',
          `${where}#Unnamed behaviour`,
          'empty. Timeouts, ordering, idempotency and the exact wording of an error are what ' +
            'people depend on and nobody writes down. An empty section is an answer only if ' +
            'somebody looked',
        ),
      );
    }
  }
  return out;
};

/**
 * How much of the source each contract records (R-21). "At least one scenario" let a port pass
 * its gate with a few checks for many operations. A contract whose behaviour is verified lists the paths through the source for it,
 * and every listed path has a live case naming it or a reason it has none. A list is an agent's
 * and can miss a path: what is held here is that every entry can be opened and is accounted for.
 * What the hosting platform answers is listed as a path too, with its evidence, so it is not
 * dropped by being in no source file (R-24).
 */
const pathRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  for (const contract of view.contracts) {
    const where = `contracts/${contract.id}.md#${PATHS_HEADING}`;
    const e = (at: string, message: string): void => {
      out.push(error('declare', at, message));
    };
    const disposition = dispositionOf(view.project.scope, contract.id);
    if (disposition !== undefined && needsCheck(disposition) && contract.paths.every(isWithdrawn)) {
      e(
        where,
        `no source path is listed, and this contract is '${disposition}', whose behaviour is verified ` +
          `against ${verifiedAgainst(disposition)}. A count of scenarios does not say how much of the source ` +
          'they cover. List each path through the source for this contract, a branch taken or not taken, ' +
          'a loop with none or many, an exit, an error or catch path, a call into a dependency, with ' +
          `\`speclift contract path ${contract.id} --where <file>:<lines> --what "..."\`, and name on each case the paths it covers`,
      );
    }
    for (const p of pathProblems(contract.paths, view.sourceLines, view.pathCaptures)) e(`${where}.${p.id}`, p.message);
    // No case covers a path only a person's statement shows: a case read from a note restating it
    // passed, and the gate counted a person's word as a check (R-24).
    const stated = new Set(contract.paths.filter((p) => !isWithdrawn(p) && statementOf(p) !== undefined).map((p) => p.id));
    if (stated.size > 0) {
      // A held-back case is not named while the seal is shut (R-75).
      const shut = isSealed(view.ledger) && !isOpen(view.ledger);
      const heldBack = new Set(view.ledger.rows.filter((r) => shut && r.partition === 'held-out').map((r) => r.id as string));
      const naming = [
        ...scenariosFor(contract).map((s) => ({
          at: heldBack.has(s.id as string) ? where : `contracts/${contract.id}.md#${s.slug}`,
          held: heldBack.has(s.id as string),
          paths: s.paths,
        })),
        ...view.moves
          .filter((mv) => !mv.archived && mv.move.contract === contract.id && mv.delta !== undefined)
          .flatMap((mv) =>
            [...(mv.delta?.added ?? []), ...(mv.delta?.modified ?? [])]
              .flatMap((r) => r.scenarios)
              .map((s) => ({ at: `moves/${mv.move.id}/behaviour-delta.md#${s.slug}`, held: false, paths: s.paths })),
          ),
      ];
      for (const n of naming) {
        for (const id of n.paths.filter((p) => stated.has(p))) {
          e(n.at, `${n.held ? 'a held-back case names' : 'names'} ${id}. ${statedPathOnCase(contract.id as string, id)}`);
        }
      }
    }

    const coverage = coverageOf(view, contract);
    if (coverage.verified) {
      for (const row of coverage.rows) {
        // A path with no case is left out of what is built: the brief carries cases, never paths.
        // So going without one is a person's decision, and "never captured" is not a reason when
        // a case can be read from the source (R-14, R-23).
        if (row.state.kind === 'not-covered') {
          const who = notAPerson(row.state.decidedBy);
          if (who !== undefined) {
            const { id } = row.path;
            e(
              `${where}.${id}`,
              `is marked not covered and ${who === 'delegated' ? 'is decided by an agent or under a delegation' : 'names nobody who decided it'}. ` +
                'A path with no case is left out of what is built, since the brief carries cases and never paths, so only a ' +
                `person decides it: \`speclift contract path ${contract.id} ${id} --not-covered "<the reason>" --who <name>\`. ` +
                (placeOf(row.path.where).kind === 'source'
                  ? 'Where nothing was captured, record a case read from its lines instead, with `--provenance read`: a capture is a sample, and what it lacks still happens'
                  : statementOf(row.path) !== undefined
                    ? 'Only a person\'s statement shows this behaviour exists, so nothing in the port is evidence for a case of it'
                    : 'Where nothing was captured, record a case from what the platform documents instead: a capture is a sample, and what it lacks still happens'),
            );
          }
          continue;
        }
        if (row.state.kind !== 'uncovered') continue;
        const { id } = row.path;
        if (statementOf(row.path) !== undefined) {
          e(`${where}.${id}`, `at ${row.path.where}, ${row.path.what.replace(/\.$/, '')}: no reason is given. ${statedPathNoCase(contract.id as string, id)}`);
          continue;
        }
        e(
          `${where}.${id}`,
          `at ${row.path.where}, ${row.path.what.replace(/\.$/, '')}: ` +
            (row.state.rejected === 0
              ? 'no live case names it, and no reason is given'
              : `the ${row.state.rejected} case(s) naming it were rejected as broken detectors, so none is a check, and no reason is given`) +
            `. Record a case that covers it, with \`- **PATHS** ${id}\` on the scenario ` +
            `(\`speclift contract case ${contract.id} --paths ${id} ...\`, or \`speclift contract path ${contract.id} ${id} --case <case>\` ` +
            `for a case already recorded), or, when nothing can record one, not even a reading of its lines, say why none does ` +
            `and who decided it: \`speclift contract path ${contract.id} ${id} --not-covered "<the reason>" --who <name>\`. ` +
            'A capture set is a sample: that nothing was captured is not such a reason',
        );
      }
    }
    for (const u of coverage.unlisted) {
      e(
        u.sealed ? where : `contracts/${contract.id}.md#${u.case}`,
        `${u.sealed ? 'a held-back case names' : 'PATHS names'} '${u.path}', which ${u.withdrawn ? 'was withdrawn from the list' : 'is not a source path'} of this contract. ` +
          `\`speclift contract paths ${contract.id}\` lists them. Name one that is listed, or list the path first with \`speclift contract path\``,
      );
    }
  }
  return out;
};

const ledgerRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const { ledger, project } = view;
  const scenarios = view.contracts.flatMap(scenariosFor);

  if (scenarios.length > 0 && !view.ledgerExists) {
    e(
      'checks.md',
      `${scenarios.length} scenario(s) exist and there is no ledger. Run 'speclift checks sync': ` +
        'a case nothing tracks is a case nothing can refuse',
    );
    return out;
  }
  if (!view.ledgerExists) return out;

  // A case DEFERRED TO another contract is filed under that contract's id, not its own (R-30),
  // so it is looked for where the sync puts it.
  const inLedger = new Set(ledger.rows.map((r) => r.id as string));
  const owners = new Set(view.contracts.map((x) => x.id as string));
  const filedAs = (s: (typeof scenarios)[number]): readonly string[] => {
    const deferred = s.deferredTo.filter((d) => d !== s.contract && owners.has(d));
    return deferred.length > 0 ? deferred.map((d) => `${d}:${s.slug}`) : [s.id as string];
  };
  const missing = scenarios.flatMap((s) => filedAs(s).filter((id) => !inLedger.has(id)));
  if (missing.length > 0) {
    e(
      'checks.md#Ledger',
      `${missing.length} scenario(s) are not in the ledger, starting with '${missing[0]}'. ` +
        "Run 'speclift checks sync'",
    );
  }
  if (ledger.seal.salt === '' || /NEEDS/.test(ledger.seal.salt)) {
    e(
      'checks.md#Seal',
      'a salt is required before anything is sealed, and never changed afterwards. It is what ' +
        'makes the held-back split reproducible instead of chosen',
    );
  }

  if (isSealed(ledger)) {
    // An existing seal can hold a requirement back whole (R-28), and the brief then drops
    // it whole. The seal is not redrawn, since that would spend it. One more case recorded for
    // the requirement lands tuned and puts the requirement back in the brief.
    const rows = new Map(ledger.rows.map((r) => [r.id as string, r]));
    const groups = new Map<string, { title: string; held: number; live: number }>();
    for (const [id, c] of caseGroups(scenarios, new Set(view.contracts.map((x) => x.id as string)))) {
      const row = rows.get(id as string);
      if (row === undefined || isOrphaned(row)) continue;
      const g = groups.get(c.group) ?? { title: `${c.owner}: ${c.scenario.requirement}`, held: 0, live: 0 };
      g.live += 1;
      if (row.partition === 'held-out') g.held += 1;
      groups.set(c.group, g);
    }
    const whole = [...groups.values()].filter((g) => g.live > 0 && g.held === g.live);
    if (whole.length > 0) {
      out.push(
        warning(
          'declare',
          'checks.md#Seal',
          `${whole.length} requirement(s) are held back whole, starting with '${whole[0]?.title}'. ` +
            'The brief drops each of them, so the builder never learns they exist and the gate ' +
            'measures behaviour the port was never shown. Record one more case for each; it ' +
            'lands tuned, and the seal stays as it is',
        ),
      );
    }
  }

  // How each accepted check was tried (R-26). A row accepted before a method was recorded
  // is reported, since it cannot be told from a vote; one whose method cannot calibrate its
  // provenance, such as a case read from code accepted by 'run', is refused. A held-back row is
  // counted and never named while the seal is shut.
  const hidden = isSealed(ledger) && !isOpen(ledger);
  const nameable = (r: CheckRow): boolean => !(hidden && r.partition === 'held-out');
  const accepted = ledger.rows.filter((r) => r.calibration === 'calibrated' && !isOrphaned(r));
  const noMethod = accepted.filter((r) => r.method === '');
  if (noMethod.length > 0) {
    const first = noMethod.find(nameable);
    out.push(
      warning(
        'declare',
        'checks.md#Ledger',
        `${noMethod.length} calibrated check(s) have no recorded method` +
          (first === undefined ? '' : `, starting with '${first.id}'`) +
          '. Nothing says how they were tried against the source, so the pack counts them apart. ' +
          "Calibrate them again with --method and --note",
      ),
    );
  }
  for (const r of accepted.filter((x) => x.method !== '')) {
    const problem = methodProblem(r.provenance, r.method);
    if (problem === undefined) continue;
    e(nameable(r) ? `checks.md#${r.id}` : 'checks.md#Seal', nameable(r) ? problem : `a held-back check: ${problem}`);
  }

  const ruleIds = new Set(ledger.rules.map((r) => r.id));
  const missingRules = project.invariants.filter((i) => i.id !== '' && !ruleIds.has(i.id));
  if (missingRules.length > 0) {
    e(
      'checks.md#Rule calibration',
      `${missingRules.length} declared rule(s) have no calibration row, starting with ` +
        `'${missingRules[0]?.id}'. Run 'speclift rules sync'`,
    );
  }
  for (const rule of ledger.rules) {
    if (needsReason(rule.verdict) && rule.note === '') {
      e(`checks.md#${rule.id}`, `'${rule.verdict}' was recorded with no reason`);
    }
  }
  return out;
};

const conflictRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];

  for (const c of conflicts(view).filter(isUnresolved)) {
    out.push(
      error(
        'declare',
        `project.md#${c.invariant}`,
        `conflicts with '${c.check}': the source does something this rule forbids ` +
          `(${c.excerpt}). That is neither a defect nor a deviation, it is two inputs ` +
          'disagreeing. Resolve it into a declared break naming this rule, a supersession, ' +
          'a scope change, or an amendment to the rule',
      ),
    );
  }

  // A break resolves a conflict by pattern. The pattern finds the cases worded like it and
  // misses the rest, so the break has to name every check it covers. Otherwise the brief
  // tells an agent to preserve a behaviour and to break it, in the same document.
  for (const b of view.project.declaredBreaks) {
    for (const id of b.covers) {
      if (!view.ledger.rows.some((r) => (r.id as string) === id)) {
        e(
          `project.md#${b.id}`,
          `covers '${id}', which is not a check. A break can only excuse behaviour that ` +
            'was recorded',
        );
      }
    }
  }

  for (const c of conflicts(view)) {
    const resolution = c.resolution;
    if (resolution.kind !== 'declared-break') continue;
    const covering = view.project.declaredBreaks.find((b) => b.id === resolution.id);
    if (covering !== undefined && !covering.covers.includes(c.check as string)) {
      e(
        `project.md#${covering.id}`,
        `resolves the conflict on '${c.check}' and does not list it under covers. The ` +
          'break decides which checks must differ, and a check it excuses by pattern and ' +
          'not by name is still on the behaviour bar. An agent is then told to preserve it ' +
          'and to break it',
      );
    }
  }

  return out;

  function e(where: string, message: string): void {
    out.push(error('declare', where, message));
  }
};

/**
 * The third kind of evolution is the one that cannot be retrofitted, so a slot is
 * declared, guarded by an invariant, and proven by inserting something into it.
 */
const insertionRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const invariantIds = new Set(view.project.invariants.map((i) => i.id));
  const seen = new Set<string>();

  for (const slot of view.project.insertionPoints) {
    const where = `project.md#${slot.id}`;
    if (seen.has(slot.id)) e(where, 'duplicate insertion point id');
    seen.add(slot.id);
    for (const [field, value] of [
      ['what', slot.what],
      ['where', slot.where],
      ['unchanged', slot.unchanged],
      ['guarded by', slot.guardedBy],
    ] as const) {
      if (value === '') e(where, `${field} is required`);
    }
    if (slot.guardedBy !== '' && !invariantIds.has(slot.guardedBy)) {
      e(
        where,
        `guarded by '${slot.guardedBy}', which is not a declared rule. A slot nothing ` +
          'checks is a slot that closes the first time somebody reaches past it',
      );
    }
  }
  return out;
};

const floorRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const floorIds = new Set(view.project.fidelityFloor.map((f) => f.id));

  for (const entry of view.project.fidelityFloor) {
    if (entry.statement === '') {
      e(`project.md#${entry.id}`, 'statement is required, as correctness rather than mechanism');
    }
  }
  for (const b of view.project.declaredBreaks) {
    for (const id of b.breaches) {
      if (!floorIds.has(id)) {
        e(`project.md#${b.id}`, `breaches '${id}', which is not a declared fidelity floor`);
      }
    }
  }
  return out;
};

const mappingRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const known = new Set(view.contracts.map((c) => c.id as string));

  for (const p of mappingProblems(view.mappings, known)) {
    e(`mappings.md#${p.id}`, p.message);
  }

  const mappingIds = new Set(view.mappings.map((mm) => mm.id));
  for (const contract of view.contracts) {
    for (const gap of contract.gaps) {
      for (const id of gap.mappings) {
        if (!mappingIds.has(id)) {
          e(
            `contracts/${contract.id}.md#Gap.${gap.id}`,
            `depends on mapping '${id}', which is not declared`,
          );
        }
      }
    }
    for (const scenario of scenariosFor(contract)) {
      for (const id of scenario.mappings) {
        if (!mappingIds.has(id)) {
          e(`contracts/${contract.id}.md#${scenario.id}`, `MAPPINGS names '${id}', which is not declared`);
        }
      }
      for (const id of scenario.blockedBy) {
        if (!mappingIds.has(id)) {
          e(`contracts/${contract.id}.md#${scenario.id}`, `BLOCKED BY names '${id}', which is not declared`);
        }
      }
    }
  }
  return out;
};

/**
 * An open endpoint accepts arbitrary input, so it has no contract to state and cannot
 * simply be ported. Enumerating it has a ladder of sources, and where no source gives a
 * bound the honest move is a fence that records what goes through, so the port becomes
 * the instrument that finishes the discovery.
 */
/**
 * The cases on a contract's bar now that a move was not built to: in neither its brief nor its
 * own behaviour delta. What the brief showed and what the delta added were built to and verified
 * by the move. A move whose brief shows no case at all is left alone, since nothing places it.
 * Used on a closed move, and by `speclift archive` on the move it closes (R-67).
 */
export const casesBeyondBrief = (view: PortView, m: MoveWithDelta): readonly string[] => {
  if (m.briefCases.length === 0) return [];
  const fromDelta =
    m.delta === undefined ? [] : [...m.delta.added, ...m.delta.modified].flatMap((r) => r.scenarios.map((sc) => sc.slug));
  const shown = new Set([...m.briefCases, ...fromDelta]);
  const bar = barFor(
    view.ledger,
    m.move.contract,
    view.project.declaredBreaks,
    new Set(blockedCases(view.contracts, view.mappings).keys()),
  );
  return [...bar.must.map((r) => r.id), ...bar.mustDiffer.map((d) => d.row.id)]
    .map((id) => id as string)
    .filter((id) => !shown.has(id.split(':')[1] ?? ''));
};

/**
 * Whether anything is measured against a declaration that has since changed.
 *
 * Nothing is invalidated automatically. A calibration against an older declaration may
 * still hold and only a person can say. What the framework refuses is letting it pass
 * unnoticed, which is what makes an agent rework the same ground from a new angle.
 */
const amendmentRules = (view: PortView, stage: 'declare' | 'gate'): readonly Diagnostic[] => {
  const found = staleness(
    view.amendments,
    view.project.version,
    view.ledger.rows
      .filter((r) => r.calibration !== 'uncalibrated' && !isOrphaned(r))
      .map((r) => ({
        where: `checks.md#${r.id}`,
        version: r.calibratedAgainst,
        names: [r.id as string, r.contract as string],
      })),
  );
  // The latest closed move per contract, unless a later move for it is under way.
  const latest = new Map<string, MoveWithDelta>();
  for (const m of [...view.moves].sort((a, b) => a.move.id.localeCompare(b.move.id))) {
    latest.set(m.move.contract as string, m);
  }
  const closures = [...latest.values()]
    .filter((m) => m.archived)
    .map((m) => ({
      move: m.move.id as string,
      contract: m.move.contract as string,
      closedAgainst: m.move.closedAgainst,
    }));
  // A closure is also taken back when the bar has grown since: a case recorded after the move
  // closed was never built to, so a contract can gain cases and stay closed.
  const grown = [...latest.values()]
    .filter((m) => m.archived)
    .flatMap((m) => {
      const missing = casesBeyondBrief(view, m);
      return missing.length === 0
        ? []
        : [
            {
              where: `archive/${m.move.id}`,
              message:
                `${missing.length} case(s) on the bar of '${m.move.contract}' joined it after the ` +
                `move closed, starting with '${missing[0]}': recorded since, or unblocked by a ` +
                'decision. The closed target was never built to them. Move it again',
            },
          ];
    });
  return [...found, ...closuresTakenBack(view.amendments, closures), ...grown].map((p) =>
    stage === 'gate'
      ? error('gate', p.where, p.message)
      : warning('declare', p.where, p.message),
  );
};

const discoveryRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('declare', where, message));
  };
  const known = new Set(view.contracts.map((c) => c.id as string));

  for (const p of discoveryProblems(view.discoveries, known, view.project.source.oracleClass, (endpoint) =>
    mayProbe(view.project, known, endpoint),
  )) {
    e(`discovery.md#${p.id}`, p.message);
  }

  // A contract that takes arbitrary input, is moving, and has no discovery record is
  // being ported as though its contract were known.
  const described = new Set(view.discoveries.map((d) => d.endpoint as string));
  const moving = new Set(idsIn(view.project.scope, 'moves') as readonly string[]);
  for (const contract of view.contracts) {
    if (!moving.has(contract.id)) continue;
    if (!/arbitrary|raw sql|any sql|caller-supplied/i.test(contract.operation + ' ' + contract.name)) {
      continue;
    }
    if (!described.has(contract.id)) {
      e(
        `discovery.md`,
        `'${contract.id}' accepts arbitrary input and is moving, with no discovery record. ` +
          'Either enumerate what callers actually send, or fence it and say so',
      );
    }
  }

  for (const d of view.discoveries) {
    const coverage = bestCoverage(d.attempts);
    if (coverage === 'speculative' && d.fence?.kind === 'record-and-pass') {
      out.push(
        expectedUntil(
          warning(
            'declare',
            `discovery.md#${d.endpoint}`,
            'nothing gave a bound, so this fence is the discovery. Expect the recorded set to ' +
              'be the only enumeration you ever get, and review it when the fence says to',
          ),
          d.fence.reviewAfter,
        ),
      );
    }
  }
  return out;
};

/**
 * The baseline can only be taken before anything moves, so once building starts it is
 * gone. A port whose completion test is three numbers, with no numbers, has no
 * completion test.
 */
/**
 * What the engineer said each kind of evolution may cost.
 *
 * The framework has defaults and no standing to enforce them, per ADR-0005, R-84: the engineer
 * declares the target and what is acceptable in it. These rules check that a declared
 * number is usable and that a number looser than the default carries its reason, so the
 * choice is recorded rather than silent.
 */
const evolvabilityTargetRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const seen = new Set<string>();

  for (const t of view.project.evolvabilityTargets) {
    const where = `project.md#Evolvability targets.${t.kind}`;
    const kind = t.kind;
    if (!isEvolutionKind(kind)) {
      out.push(
        error(
          'declare',
          where,
          `'${t.kind}' is not a kind of evolution. The kinds are ` +
            `${EVOLUTION_KINDS.join(', ')}`,
        ),
      );
      continue;
    }
    if (seen.has(kind)) {
      out.push(error('declare', where, 'declared twice'));
    }
    seen.add(kind);

    if (!Number.isInteger(t.places) || t.places < 0) {
      out.push(error('declare', where, 'places must be a whole number, zero or more'));
      continue;
    }
    if (t.places > DEFAULT_KIND_TARGET[kind] && t.why === '') {
      out.push(
        error(
          'declare',
          where,
          `${t.places} is looser than the default of ${DEFAULT_KIND_TARGET[kind]} and ` +
            'carries no reason. The number ' +
            'is yours to set and a bar moved without one is a bar nobody can review',
        ),
      );
    }
  }

  for (const kind of EVOLUTION_KINDS) {
    if (!targetIsDeclared(kind, declaredTargets(view.project))) {
      out.push(
        warning(
          'declare',
          'project.md#Evolvability targets',
          `'${kind}' is not declared, so the default of ${DEFAULT_KIND_TARGET[kind]} is the ` +
            'bar. That is the framework choosing a number about your target',
        ),
      );
    }
  }
  return out;
};

const baselineRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  // A named person may declare the baseline was not taken (R-41). Validation then says
  // nothing, as it says nothing about a port that holds no case back: a warning here becomes an
  // error under `--strict`, which is the gate's own procedure, so the port would carry the
  // refusal it declared its way out of. The status, the gate's decision, the pack and
  // `speclift evolvability` each say who decided, why, and what stands instead.
  if (declaredNoBaseline(view.project, view.evolvability) !== undefined) return out;
  // The old rule read every measure, so a port with a target measure and no baseline passed it.
  if (measuresOn(view.evolvability, 'source').length === 0) {
    out.push(
      error(
        'port',
        'evolvability.md',
        'no baseline. Measure adding, extending and inserting on the source before ' +
          'anything moves: after that the number cannot be taken, and a port driven by ' +
          'evolvability with no baseline has no completion test. A port that cannot take it ' +
          'says so under `## Evolvability baseline` in project.md, signed by a named person',
      ),
    );
    return out;
  }
  for (const kind of BASELINE_KINDS) {
    if (baselineFor(view.evolvability, kind) === undefined) {
      out.push(
        warning(
          'port',
          'evolvability.md',
          `no baseline for '${kind}'. Done cannot be stated for a kind nobody measured`,
        ),
      );
    }
  }
  return out;
};

export const conflicts = (view: PortView): readonly Conflict[] =>
  findConflicts({
    invariants: view.project.invariants,
    breaks: view.project.declaredBreaks,
    scenarios: view.contracts
      .filter((c) => {
        const d = dispositionOf(view.project.scope, c.id);
        return d === undefined || needsCheck(d) || d === 'stays' || d === 'deleted';
      })
      .flatMap(scenariosFor),
    dispositionOf: (id) => dispositionOf(view.project.scope, id),
  });

// port ---------------------------------------------------------------------

const moveRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('port', where, message));
  };
  const known = new Set(view.contracts.map((c) => c.id as string));
  const moving = new Set(idsIn(view.project.scope, 'moves') as readonly string[]);

  for (const entry of view.moves) {
    if (entry.archived) continue;
    const { move, delta } = entry;
    const where = `moves/${move.id}`;

    if (!known.has(move.contract)) e(where, `no contract document for '${move.contract}'`);
    if (!moving.has(move.contract)) {
      e(where, `'${move.contract}' is not in the moves list. Amend the scope first`);
    }
    if (!entry.briefCarriesRule) {
      e(
        `${where}/brief.md`,
        'the move rule is missing. It is written out in every brief because an agent asked ' +
          'to port into a new structure tidies as it goes, every time',
      );
    }
    if (move.attempt > BUDGET && move.state !== 'escalated') {
      e(
        `${where}/evidence.md`,
        `attempt ${move.attempt} past a budget of ${BUDGET}. Revert and escalate`,
      );
    }
    if (usedWholeBudget(move)) {
      out.push(
        warning(
          'port',
          where,
          'passed on the last attempt available. Attempt count predicts overfitting, so a ' +
            'person should look at this one before the gate',
        ),
      );
    }
    if (move.state === 'building' && move.tasksTotal === 0) {
      out.push(warning('port', `${where}/tasks.md`, 'no tasks. There is nothing to be part way through'));
    }

    if (delta !== undefined) {
      const contract = view.contracts.find((c) => c.id === move.contract);
      const existing = new Set(
        contract === undefined ? [] : scenariosFor(contract).map((s) => s.id as string),
      );
      const present = contract === undefined ? [] : scenariosOf(requirementsOf(contract));
      for (const p of deltaProblems(delta, existing, present)) {
        e(`${where}/behaviour-delta.md#${p.id}`, p.message);
      }
    }
  }
  return out;
};

/**
 * A target is complete code (R-54, R-55, R-56). A gap marker in it fails the move it is part of, and
 * every point built on the most likely behaviour is an item that is recorded and tagged, so an
 * engineer can go from the report to the code and back.
 */
const confidenceRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('port', where, message));
  };
  for (const marker of view.target.markers) {
    e(
      `${inTarget(view)}${marker.where}`,
      `a gap marker: '${marker.text}'. A ported target is complete code. Implement the most likely ` +
        "behaviour here, record it with 'speclift confidence add', and tag the point with the id it gives",
    );
  }
  const gapsOf = (id: string): readonly string[] | undefined =>
    view.contracts.find((c) => (c.id as string) === id)?.gaps.map((g) => g.id);
  for (const p of itemProblems(view.confidence, gapsOf)) e(`confidence.md#${p.id}`, p.message);

  const recorded = new Set(view.confidence.items.map((i) => i.id));
  const tagged = tagsById(view.target);
  const retired = new Set(view.confidence.retired.map((r) => r.id));
  for (const [id, where] of tagged) {
    if (retired.has(id)) {
      e(
        `${inTarget(view)}${where[0]}`,
        `tagged confidence ${id}, which was retired. Remove the tag, or if the point is built on the ` +
          "most likely behaviour again, record it again with 'speclift confidence add' and tag that id",
      );
    } else if (!recorded.has(id)) {
      e(`${inTarget(view)}${where[0]}`, `tagged confidence ${id}, which is not recorded. Record the point with 'speclift confidence add'`);
    }
  }
  for (const item of view.confidence.items) {
    if (!tagged.has(item.id)) {
      e(
        `confidence.md#${item.id}`,
        `is tagged nowhere in the target. Put 'confidence: ${item.id}' in a comment at ${item.where}, ` +
          `where it was built. If that point is gone, such as after a reverted attempt, retire the ` +
          `item: speclift confidence retire ${item.id} --why "..."`,
      );
    }
  }
  const mappings = new Map(view.mappings.map((mm) => [mm.id, mm]));
  for (const run of view.confidence.runs) {
    const mm = mappings.get(run.mapping);
    if (mm === undefined) e(`confidence.md#${run.mapping}`, 'records a run of a mapping that is not declared');
    else if (mm.assumption !== 'testable') {
      e(`confidence.md#${run.mapping}`, 'records a run of a claim that is not testable, which no run can settle');
    }
  }
  return out;
};

/**
 * What the framework works out about the target when a move closes, so that none of it is a box
 * somebody ticks (R-67, R-68): no gap marker, every confidence tag matched to a recorded item and
 * every item to a tag, and no rule of the target mandate broken.
 */
export const targetProblems = (view: PortView): readonly Diagnostic[] =>
  [...confidenceRules(view), ...mandateCheckRules(view)].filter((d) => d.severity === 'error');

// gate ---------------------------------------------------------------------

const gateRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  const e = (where: string, message: string): void => {
    out.push(error('gate', where, message));
  };
  const { ledger, project } = view;
  const moving = new Set(idsIn(project.scope, 'moves') as readonly string[]);
  const blocked = blockedCases(view.contracts, view.mappings);

  // A case that waits on an undecided mapping was never on a bar, so no move verified it. The
  // port does not do what the source does there until someone decides, and says so here.
  for (const [id, waitsOn] of blocked) {
    const row = ledger.rows.find((r) => r.id === id);
    if (row === undefined || !moving.has(row.contract as string) || isOrphaned(row)) continue;
    e(
      `checks.md#${id}`,
      `waits on ${waitsOn.join(', ')}, which nobody has decided, so no move was measured ` +
        'against it. Decide the mapping and move the contract again, or declare a break that ' +
        'covers the case',
    );
  }

  for (const { move, archived } of view.moves) {
    const closed = move.state === 'verified' || archived;
    if (!closed || !moving.has(move.contract)) continue;
    const rows = rowsFor(ledger, move.contract);
    const uncalibrated = rows.filter((r) => r.calibration === 'uncalibrated');
    if (uncalibrated.length > 0) {
      e(
        `checks.md#${move.contract}`,
        `${move.state} with ${uncalibrated.length} uncalibrated check(s). A check that was ` +
          'never tried against the frozen source cannot tell a defect in the port from a ' +
          'defect in itself',
      );
    }
    // Measured against nothing, in either direction. The old rule caught only the case
    // where every check was rejected, and a contract whose every check was held back or
    // excused passed having verified nothing.
    const bar = barFor(ledger, move.contract, project.declaredBreaks, new Set(blocked.keys()));
    if (rows.length > 0 && barIsEmpty(bar)) {
      const why = (['held-out', 'rejected', 'uncalibrated', 'blocked'] as const)
        .map((reason) => [reason, excludedFromBar(bar, reason)] as const)
        .filter(([, n]) => n > 0)
        .map(([reason, n]) => `${n} ${reason}`)
        .join(', ');
      e(
        `checks.md#${move.contract}`,
        `nothing was on the bar, so nothing was checked: ${why}. That is not the same as ` +
          'passing',
      );
    }
  }

  const unusableRules = ledger.rules.filter((r) => !ruleUsable(r));
  if (unusableRules.length > 0) {
    e(
      'checks.md#Rule calibration',
      `${unusableRules.length} rule(s) were never tried against the existing target code, ` +
        `starting with '${unusableRules[0]?.id}'. A convention the target's own code already ` +
        'breaks is fiction, and fiction in the guard looks like coverage',
    );
  }

  for (const slot of project.insertionPoints) {
    // The latest measurement of the slot, as the completion test reads one. Reading the first,
    // the gate kept a measurement a later one had replaced, and the two disagreed.
    const proof = view.evolvability.measures
      .filter((mm) => mm.on === 'target' && mm.kind === 'inserting' && mm.slot === slot.id)
      .at(-1);
    if (proof === undefined) {
      e(
        `evolvability.md#${slot.id}`,
        'no insertion was ever measured against this slot. A slot nobody inserted into is ' +
          'a claim, and the one kind of evolution that cannot be retrofitted is the one ' +
          'worth proving',
      );
    } else if (!meetsTarget(proof, declaredTargets(view.project))) {
      e(
        `evolvability.md#${slot.id}`,
        `inserting into it changed ${proof.placesChanged} places, and the target is ` +
          `${placesAllowed('inserting', declaredTargets(view.project))}. The slot exists ` +
          'and it is not doing its job',
      );
    }
  }

  out.push(...amendmentRules(view, 'gate'));

  for (const d of view.discoveries) {
    if (d.fence?.kind === 'record-and-pass' && d.found.length === 0) {
      // Before the review the fence names, there is nothing for it to have recorded: it records
      // traffic the target serves. The warning is expected until then (R-73).
      out.push(
        expectedUntil(
          warning(
            'gate',
            `discovery.md#${d.endpoint}`,
            'the fence records and passes and nothing was ever extracted from what it ' +
              `recorded. The instrument was built and not read. Its review comes after: ${d.fence.reviewAfter}`,
          ),
          d.fence.reviewAfter,
        ),
      );
    }
  }

  // A slot proven by putting a stub beside a stub is proven for stubs. The port exists for
  // the real insertion, so at the gate the slot has to hold something that works.
  for (const point of view.project.insertionPoints) {
    const proof = targetFor(view.evolvability, 'inserting');
    if (proof === undefined || proof.slot !== point.id) continue;
    const stubs = stubsInSlot(view.additions, point.id);
    const besideAStub = stubs.some((a) => proof.beside.includes(a.what) || proof.beside.includes(a.id));
    if (stubs.length > 0 && (proof.beside === '' || besideAStub)) {
      e(
        'evolvability.md',
        `'${point.id}' was proven by inserting beside '${proof.beside || 'nothing named'}', ` +
          `which is itself a stub in the same slot. That measures the wiring and says nothing ` +
          'about the slot holding something that works, which is what this port is for',
      );
    }
  }

  // The cheapest decisive test in the research: if a contract cannot be rebuilt from its
  // own record, the record does not hold what we believe it holds.
  if (targetFor(view.evolvability, 'rebuilding') === undefined) {
    out.push(
      warning(
        'gate',
        'evolvability.md',
        'nothing was rebuilt. Have a fresh agent rebuild one closed contract from its brief ' +
          'alone, in a neutral directory, as the rebuild command describes, then record it ' +
          'with --kind rebuilding. The claim that this record carries to the next port is ' +
          'untested until somebody has',
      ),
    );
  }

  // The completion test is the comparison with the number the engineer declared, and until
  // now only the insertion slot was held to it. A target measure that beat its baseline and
  // missed its declared number passed the gate: a rebuild needing eight questions against a
  // declared two produced no signal at all. The insertion slot keeps its own message above.
  const declared = declaredTargets(project);
  for (const kind of EVOLUTION_KINDS) {
    if (kind === 'inserting') continue;
    const taken = targetFor(view.evolvability, kind);
    if (taken === undefined || meetsTarget(taken, declared)) continue;
    // A measured failure is a result for the person at the gate, as a held-back case that fails
    // is. It is reported and does not block: only a missing measure means there is not enough
    // evidence to decide.
    out.push(warning(
      'gate',
      'evolvability.md',
      `'${kind}' measured ${taken.placesChanged} on the target and the declared target is ` +
        `${placesAllowed(kind, declared)}. The completion test is that comparison, and it failed. ` +
        'Whoever decides the gate should see this first',
    ));
  }

  for (const kind of unmeasured(view.evolvability)) {
    e(
      'evolvability.md',
      `'${kind}' has a baseline on the source and no measurement on the target. The ` +
        'completion test is the comparison, so half of it is not an answer',
    );
  }
  for (const kind of regressions(view.evolvability)) {
    const before = baselineFor(view.evolvability, kind);
    const after = targetFor(view.evolvability, kind);
    out.push(
      warning(
        'gate',
        'evolvability.md',
        `'${kind}' got worse: ${before?.placesChanged} places on the source, ` +
          `${after?.placesChanged} on the target. The port was driven by evolvability`,
      ),
    );
  }

  // A rule calibrated as vacuous was tried when the target had no code. Once a move has
  // closed there is code, and the calibration no longer says whether the rule holds on it.
  if (view.moves.some((m) => m.archived)) {
    const vacuous = ledger.rules.filter((r) => r.verdict === 'vacuous');
    if (vacuous.length > 0) {
      out.push(
        warning(
          'gate',
          'checks.md#Rule calibration',
          `${vacuous.length} structural rule(s) are calibrated as vacuous, starting with ` +
            `'${vacuous[0]?.id}', although a move has closed and the target has code. ` +
            "Calibrate them again with 'speclift rules sync' against the code that exists now",
        ),
      );
    }
  }

  // A port that holds nothing back has nothing to seal; the gate's decision says so instead.
  if (holdsCasesBack(project, ledger) && ledger.seal.fraction > 0 && !isSealed(ledger) && ledger.rows.length > 0) {
    const heldOut = ledger.rows.filter((r) => r.partition === 'held-out' && !isOrphaned(r));
    out.push(
      warning(
        'gate',
        'checks.md#Seal',
        `${heldOut.length} check(s) are held back and the partition is not sealed. Until it ` +
          'is, nothing stops it being used to correct the port, and then it measures nothing',
      ),
    );
  }
  if (isOpen(ledger)) {
    const stillOpen = view.moves.filter((m) => !m.archived && m.move.state !== 'closed');
    if (stillOpen.length > 0) {
      e(
        'checks.md#Openings',
        `the held-back partition was opened while ${stillOpen.length} move(s) are still open. ` +
          'It is opened once, at the gate. Opened earlier it is just another tuned set',
      );
    }
  }
  return out;
};

/**
 * What stops a move of this contract from starting: every error up to `declare` that bears
 * on it. A mapping's error bears on the contracts the mapping affects; a contract's or a
 * check's error bears on its own contract; anything else bears on every contract.
 *
 * The move command said to validate first and not to work around a refusal, and nothing
 * enforced it, so a move could start on a declaration nobody had finished.
 */
export const openDecisionsFor = (view: PortView, contract: string): readonly Diagnostic[] =>
  validate(view, 'declare')
    .filter((d) => d.severity === 'error')
    .filter((d) => {
      const mapping = /^mappings\.md#(.+)$/.exec(d.where)?.[1];
      if (mapping !== undefined) {
        const m = view.mappings.find((x) => x.id === mapping);
        return m === undefined || m.affects.length === 0 || m.affects.some((a) => a === contract);
      }
      const own = /^contracts\/([^./#]+)/.exec(d.where)?.[1] ?? /^checks\.md#([^:]+):/.exec(d.where)?.[1];
      return own === undefined || own === contract;
    });

/**
 * Every case the gate is decided on, and where its result comes from: each calibrated
 * held-back case on a moving contract once the seal is open, and each calibrated case a
 * declared break covers. While the seal is shut nothing held back is asked for, even when a
 * break covers it: a result for a case nobody may run can only be invented (R-75).
 */
export const resultsRequired = (
  view: PortView,
): readonly { readonly case: string; readonly kind: ResultKind }[] => {
  const moving = new Set(idsIn(view.project.scope, 'moves') as readonly string[]);
  const shut = isSealed(view.ledger) && !isOpen(view.ledger);
  const counted = (r: CheckRow): boolean =>
    r.calibration === 'calibrated' && !isOrphaned(r) && !(shut && r.partition === 'held-out');
  const heldBack = isOpen(view.ledger)
    ? view.ledger.rows
        .filter((r) => moving.has(r.contract as string) && r.partition === 'held-out' && counted(r))
        .map((r) => ({ case: r.id as string, kind: 'held-back' as ResultKind }))
    : [];
  const rows = new Map(view.ledger.rows.map((r) => [r.id as string, r]));
  // A held-back case a break covers is recorded once, as held-back: its result is whether
  // the target differs as the break expects.
  const held = new Set(heldBack.map((r) => r.case));
  const covered = view.project.declaredBreaks.flatMap((b) =>
    b.covers
      .filter((c) => {
        const r = rows.get(c);
        return r !== undefined && counted(r) && !held.has(c);
      })
      .map((c) => ({ case: c, kind: `break ${b.id}` as ResultKind })),
  );
  return [...heldBack, ...covered];
};

/**
 * At the gate, every case the gate is decided on needs a recorded result: each case a break
 * covers, sealed or not, and each held-back case once the seal is open (R-73), so a gate
 * with a blank result for any of them reports an error. A case that failed, or a break that did not hold, is reported, not
 * refused: whether to go through with it is the decision the gate exists for, and it is a
 * person's.
 */
const resultRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  for (const r of mergeResults(resultsRequired(view), view.results)) {
    const where = `evidence/results.md#${r.case}`;
    if (r.outcome === '') {
      out.push(error('gate', where, `no result recorded for ${r.kind === 'held-back' ? 'held-back case' : r.kind + "'s case"} '${r.case}'`));
    } else if (!outcomesFor(r.kind).includes(r.outcome)) {
      out.push(error('gate', where, `'${r.outcome}' is not an outcome for a ${r.kind === 'held-back' ? 'held-back case' : 'break'}; use ${outcomesFor(r.kind).join(' or ')}`));
    } else if (r.outcome === 'fails' || r.outcome === 'did-not-hold') {
      out.push(warning('gate', where, `'${r.case}' ${r.outcome === 'fails' ? 'failed' : `did not hold under ${r.kind.slice(6)}`}. The gate can still be decided; whoever decides it should see this first`));
    }
  }
  return out;
};

/**
 * A question a builder asked that the record did not answer. A malformed one refuses at
 * `declare`. An open one refuses at the gate: it says the record is not yet enough to build
 * from, which is missing evidence, not a result to decide on.
 */
const questionRules = (view: PortView): readonly Diagnostic[] => {
  const out: Diagnostic[] = [];
  for (const p of questionProblems(view.questions)) {
    out.push(error('gate', `questions.md#${p.id}`, p.message));
  }
  // A completion test that was measured and failed is reported rather than refused (R-78),
  // and it is not waved through either: it needs a question from `evolvability <kind>` that is
  // closed, answered by fixing the cause and measuring again, or accepted with a reason.
  const declared = declaredTargets(view.project);
  for (const kind of EVOLUTION_KINDS) {
    const taken = targetFor(view.evolvability, kind);
    if (taken === undefined || meetsTarget(taken, declared)) continue;
    const from = `evolvability ${kind}`;
    const closed = view.questions.some((q) => q.from === from && q.status !== 'open');
    if (!closed) {
      out.push(
        error(
          'gate',
          'questions.md',
          `'${kind}' failed its completion test and nothing resolves it. Record it with ` +
            `speclift questions add "..." --from "${from}", then fix the cause and measure again, ` +
            'or accept it with a reason',
        ),
      );
    }
  }

  // A question beyond the bounded domain waits for its endpoint's fence, so the endpoint must
  // still be declared with one; if the fence goes, the question is open again in all but name.
  const fenced = new Set(
    view.discoveries.filter((d) => d.fence !== undefined).map((d) => d.endpoint as string),
  );
  for (const q of view.questions.filter((x) => x.status === 'beyond')) {
    const endpoint = beyondEndpoint(q);
    if (endpoint === undefined || !fenced.has(endpoint)) {
      out.push(
        error(
          'gate',
          `questions.md#${q.id}`,
          `marked beyond the bounded domain, but '${endpoint ?? ''}' is not an open endpoint with ` +
            'a fence in discovery.md, so nothing will answer it',
        ),
      );
    }
  }

  const open = view.questions.filter((q) => q.status === 'open');
  if (open.length > 0) {
    out.push(
      error(
        'gate',
        'questions.md',
        `${open.length} question(s) builders asked are still open, starting with ` +
          `${open[0]?.id} from ${open[0]?.from}: ${open[0]?.text}. Answer each in the record, or ` +
          'accept leaving it with a reason',
      ),
    );
  }
  return out;
};
