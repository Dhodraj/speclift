/**
 * Turning domain values into lines a person reads. Pure: every function here takes a value and
 * returns a string.
 */
import {
  placesAllowed,
  targetIsDeclared,
  ORACLE_CLASS_NAMES,
  STAGES,
  STAGE_PURPOSE,
  ADDITION_KINDS,
  DIRECTNESS,
  DISCOVERY_SOURCES,
  bestCoverage,
  coverageCeiling,
  provenanceCeiling,
  inForce,
  isUnresolved,
  meetsTarget,
  regressions,
  summariseDiscovery,
  summariseMappings,
  summariseRules,
  unmeasured,
  type CheckRow,
  type CheckSummary,
  type Conflict,
  type AmendmentLog,
  type Diagnostic,
  type GateDecision,
  type Discovery,
  type StalenessProblem,
  type Unknown,
  type Evolvability,
  type Mapping,
  type PortStatus,
  type RegisterEntry,
  type RuleRow,
  type Stage,
  type ConfidenceReport,
  type ContractCoverage,
  describeUncovered,
  type ProbeAllowance,
  confirmedAdditions,
  SCORE_TABLE,
  summariseAdditions,
  type Addition,
  type DeclaredTargets,
} from '../domain/index.ts';
import type { OracleClass } from '../domain/oracle/index.ts';
import type { MandateReport } from '../application/use-cases/mandate.ts';
import type { StagingReport } from '../application/use-cases/staging.ts';

/** Grouped by stage, because a finding you cannot act on yet reads as noise. */
/**
 * At the gate, two separate answers: whether the port is ready to decide, and what a decision
 * would not rest on. Clean validation is not the second.
 */
const decision = (d: GateDecision): readonly string[] => [
  '',
  d.ready
    ? 'ready to decide: yes. Nothing the framework requires is left undone.'
    : `ready to decide: no. ${d.blockers.length} thing(s) block the gate; 'speclift status' lists them.`,
  ...(d.confidence.score === undefined
    ? []
    : [
        `confidence: the port scores ${d.confidence.score}, from ${d.confidence.weakest}; ` +
          `below 60: ${d.confidence.belowSixty.length === 0 ? 'none' : d.confidence.belowSixty.map((o) => `${o.contract} (${o.score})`).join(', ')}; ` +
          `breaks needing owner acceptance: ${d.confidence.needsOwnerAcceptance.length === 0 ? 'none' : d.confidence.needsOwnerAcceptance.join(', ')}` +
          (d.confidence.targetAdditions.total === 0
            ? ''
            : `; target additions: ${d.confidence.targetAdditions.total}, ${d.confidence.targetAdditions.confirmed} confirmed`) +
          ". 'speclift confidence' says what lowers each and what would raise it.",
      ]),
  ...(d.doesNotRestOn.length === 0
    ? ['a decision now would rest on every measure the framework takes.']
    : ['a decision now would NOT rest on:', ...d.doesNotRestOn.map((x) => `  - ${x}`)]),
];

export const issues = (result: {
  readonly issues: readonly Diagnostic[];
  readonly stage: Stage;
  readonly firstFailing: Stage | undefined;
  readonly decision?: GateDecision;
}): string => {
  const tail = result.decision === undefined ? [] : decision(result.decision);
  if (result.issues.length === 0) return [`clean at stage '${result.stage}'`, ...tail].join('\n');

  const lines: string[] = [];
  for (const stage of STAGES) {
    if (!inForce(stage, result.stage)) continue;
    const group = result.issues.filter((i) => i.stage === stage);
    if (group.length === 0) continue;
    lines.push(`## ${stage}: ${STAGE_PURPOSE[stage]}`, '');
    for (const i of group) {
      lines.push(`${i.severity === 'error' ? 'ERROR' : 'warn '}  ${i.where}\n        ${i.message}`);
    }
    lines.push('');
  }

  const errors = result.issues.filter((i) => i.severity === 'error').length;
  lines.push(`${errors} error(s), ${result.issues.length - errors} warning(s) up to '${result.stage}'`);
  if (result.firstFailing !== undefined) {
    lines.push(`earliest failing stage: ${result.firstFailing}`);
  }
  const expected = result.issues.filter((i) => i.severity === 'warning' && i.expectedUntil !== undefined);
  if (expected.length > 0) {
    lines.push(`${expected.length} warning(s) expected until a fence's review comes; --strict leaves them warnings until then`);
  }
  lines.push(...tail);
  return lines.join('\n');
};

export const rules = (rows: readonly RuleRow[]): string => {
  if (rows.length === 0) return "no rules. Declare them in project.md, then run 'speclift rules sync'.";
  const width = Math.max(6, ...rows.map((r) => r.id.length));
  const lines = rows.map((r) => `${r.id.padEnd(width)}  ${r.verdict.padEnd(13)} ${r.note}`);
  const s = summariseRules(rows);
  lines.push(
    '',
    `${s.total} rule(s): ${s.holds} hold, ${s.higherBar} higher bar, ${s.amended} amended, ` +
      `${s.vacuous} vacuous, ${s.uncalibrated} never tried`,
  );
  return lines.join('\n');
};

export const conflicts = (found: readonly Conflict[]): string => {
  if (found.length === 0) {
    return [
      'no conflicts between the recorded behaviour and the target rules.',
      'A rule that declares nothing forbidden finds nothing, so check that at least one',
      'rule carries a `forbids` pattern before reading this as agreement.',
    ].join('\n');
  }
  return found
    .flatMap((c) => [
      `${isUnresolved(c) ? 'UNRESOLVED' : 'resolved   '}  ${c.check}  against ${c.invariant}`,
      `              ${c.statement}`,
      `              matched: ${c.excerpt}`,
      isUnresolved(c)
        ? '              resolve into a declared break naming this rule, a supersession, a scope change, or an amendment'
        : `              as ${c.resolution.kind}`,
    ])
    .join('\n');
};

/**
 * What may be sent to the source, as lines a builder or a verifier reads before sending
 * anything (R-18). One that does not stand is said not to, so nothing is sent under it.
 */
export const probeAllowance = (allowance: ProbeAllowance, stands: boolean): readonly string[] => {
  switch (allowance.kind) {
    case 'none':
      return ['probe allowance: none declared. Nothing may be sent to the source, and no probed case is accepted'];
    case 'declared':
      return [
        stands
          ? `probe allowance: approved by ${allowance.approvedBy}, for ${allowance.contracts.join(', ')}. Nothing outside it is ever sent`
          : "probe allowance: declared, and refused at 'declare', so it does not stand. Nothing may be sent under it",
        `  address: ${allowance.address === '' ? '(not said)' : allowance.address}`,
        `  may send: ${allowance.maySend === '' ? '(not said)' : allowance.maySend}`,
        `  never send: ${allowance.neverSend === '' ? '(not said)' : allowance.neverSend}`,
      ];
    case 'unreadable':
      return [`probe allowance: not readable, so nothing may be sent to the source. It ${allowance.problem}`];
    default: {
      const never: never = allowance;
      return never;
    }
  }
};

export const status = (s: PortStatus): string => {
  const lines: string[] = [
    `port: ${s.name === '' ? '(unnamed)' : s.name}`,
    `evidence is worth: ${
      s.weakestOracleClass === 0
        ? 'nothing recorded'
        : `${ORACLE_CLASS_NAMES[s.weakestOracleClass as OracleClass]} (class ${s.weakestOracleClass}, the weakest behind any claim)`
    }`,
    `${s.closed}/${s.moving} moving contracts closed`,
    s.closureRate === null
      ? `closure rate: ${s.closureNote}`
      : `closure rate: ${s.closureRate.toFixed(2)}/day (${s.closureNote})`,
    s.touchesPerClosed === null
      ? 'human touches per closed contract: undefined, nothing closed'
      : `human touches per closed contract: ${s.touchesPerClosed.toFixed(2)}`,
    `checks: ${s.checks.total} live, ${s.checks.calibrated} calibrated, ` +
      `${s.checks.uncalibrated} uncalibrated, ${s.checks.rejected} rejected as broken detectors`,
    (s.heldBackNotUsed === undefined
      ? `held back: ${s.checks.heldOut} of ${s.checks.total}, ` +
        (s.checks.opened ? 'opened' : s.checks.sealed ? 'sealed' : 'NOT SEALED')
      : `held back: not used. ${s.heldBackNotUsed.who} decided that: ${s.heldBackNotUsed.why}`) +
      (s.checks.orphaned === 0 ? '' : `, ${s.checks.orphaned} orphaned`),
    ...(s.noBaseline === undefined
      ? []
      : [
          `evolvability baseline: not taken. ${s.noBaseline.who} decided that: ${s.noBaseline.why}. ` +
            `The completion test instead: ${s.noBaseline.instead}`,
        ]),
    `decisions: ${s.decisions.person} signed by a person, ${s.decisions.delegated} delegated under a policy, ` +
      `${s.decisions.unsigned} unsigned`,
    ...probeAllowance(s.probes.allowance, s.probes.stands),
    '',
  ];

  const width = Math.max(8, ...s.rows.map((r) => r.id.length));
  lines.push(
    `${'contract'.padEnd(width)}  ${'scope'.padEnd(11)} ${'seam'.padEnd(12)} ` +
      `${'or'.padEnd(2)} ${'state'.padEnd(11)} ${'mv'.padEnd(3)} ${'att'.padEnd(3)} ${'esc'.padEnd(3)} ` +
      `${'scn'.padEnd(4)} ${'pth'.padEnd(5)} ${'cal'.padEnd(5)} ${'held'.padEnd(4)} ${'cex'.padEnd(3)} tch`,
  );
  for (const r of s.rows) {
    lines.push(
      `${r.id.padEnd(width)}  ${r.disposition.padEnd(11)} ${r.seam.padEnd(12)} ` +
        `${String(r.oracleClass).padEnd(2)} ${r.state.padEnd(11)} ` +
        `${String(r.moves === 0 ? '-' : r.moves).padEnd(3)} ${String(r.attempts === 0 ? '-' : r.attempts).padEnd(3)} ` +
        `${String(r.escalations).padEnd(3)} ${String(r.scenarios).padEnd(4)} ` +
        `${`${r.pathsCovered}/${r.paths}`.padEnd(5)} ` +
        `${`${r.calibrated}/${r.calibrated + r.uncalibrated}`.padEnd(5)} ` +
        `${String(r.heldOut).padEnd(4)} ${String(r.counterexamples).padEnd(3)} ${r.touches}` +
        (r.suspect ? '  SUSPECT: whole budget' : ''),
    );
  }

  lines.push(
    'mv moves, att attempts, esc escalations and tch human touches count every move of the',
    'contract; scn counts its live scenarios, pth its source paths with a case out of those it',
    'lists, cal its calibrated checks.',
  );
  lines.push('');
  // How much of the source the cases cover (R-21). No case is named, held back or not.
  lines.push(
    s.paths.listed === 0
      ? 'source paths: none listed, so nothing measures how much of the source the cases cover'
      : `source paths: ${s.paths.listed} listed, ${s.paths.covered} with a case, ${s.paths.listed - s.paths.covered} left uncovered` +
        (s.paths.uncovered.some((u) => u.withdrawn) ? `, ${s.paths.uncovered.filter((u) => u.withdrawn).length} withdrawn` : ''),
  );
  for (const u of s.paths.uncovered) lines.push(`  ${describeUncovered(u)}`);
  lines.push('');
  if (s.blockers.length === 0) {
    lines.push('nothing blocks the gate. That is not a recommendation to go through it.');
  } else {
    lines.push('blocking the gate:');
    for (const b of s.blockers) lines.push(`  ${b}`);
  }
  return lines.join('\n');
};

export const checks = (rows: readonly CheckRow[], summary: CheckSummary): string => {
  if (rows.length === 0) {
    return summary.total === 0
      ? 'no checks. Run `speclift checks sync`.'
      : `none match. The ledger holds ${summary.total} check(s).`;
  }
  const lines = rows.flatMap((r) => [
    `${r.id.padEnd(46)} ${r.partition.padEnd(9)} ${r.calibration.padEnd(13)} ` +
      // A row's own case has no source: the codec reads the ledger's `-` as empty, and every
      // row printed "from" with nothing after it.
      `${r.provenance.padEnd(14)}${r.source === '' || r.source === '-' ? '' : `from ${r.source}  `}${r.note}`,
    ...(r.calibration === 'uncalibrated'
      ? []
      : [
          `${' '.repeat(4)}by ${r.method === '' ? 'no method recorded' : r.method}` +
            (r.batch === '' ? '' : `, in bulk at ${r.batch}`) +
            (r.compared === '' ? '' : `: ${r.compared}`),
        ]),
  ]);
  lines.push(
    '',
    `${summary.total} live, ${summary.calibrated} calibrated, ${summary.uncalibrated} uncalibrated, ` +
      `${summary.rejected} rejected, ${summary.heldOut} held back, ` +
      (summary.opened ? 'opened' : summary.sealed ? 'sealed' : 'not sealed'),
  );
  return lines.join('\n');
};

export const evolvability = (
  e: Evolvability,
  declared: DeclaredTargets,
  noBaseline?: { readonly who: string; readonly why: string; readonly instead: string },
): string => {
  // Telling an operator to take a baseline the record says cannot be taken is the one thing
  // this command must not do (R-41).
  const declaration =
    noBaseline === undefined
      ? []
      : [
          `no baseline, and ${noBaseline.who} decided that: ${noBaseline.why}.`,
          `The completion test instead: ${noBaseline.instead}.`,
        ];
  if (e.measures.length === 0) {
    return [
      'no evolvability measures.',
      ...(noBaseline === undefined
        ? [
            'The baseline can only be taken before anything moves. Take it now:',
            '  speclift evolvability record --kind inserting --on source --what "a step that times each query" --places 4',
          ]
        : declaration),
      '',
      'Declare what each kind may cost in project.md. The defaults are the framework\'s.',
    ].join('\n');
  }
  const lines = [
    ...(declaration.length === 0 ? [] : [...declaration, '']),
    `${'kind'.padEnd(10)} ${'on'.padEnd(7)} ${'places'.padEnd(7)} ${'target'.padEnd(7)} ${'slot'.padEnd(10)} what`,
  ];
  for (const mm of e.measures) {
    lines.push(
      `${mm.kind.padEnd(10)} ${mm.on.padEnd(7)} ${String(mm.placesChanged).padEnd(7)} ` +
        `${String(placesAllowed(mm.kind, declared)).padEnd(7)} ${(mm.slot === '' ? '-' : mm.slot).padEnd(10)} ` +
        `${mm.what}${meetsTarget(mm, declared) ? '' : '  OVER TARGET'}`,
    );
  }
  const missing = unmeasured(e);
  const worse = regressions(e);
  lines.push('');
  lines.push(
    missing.length === 0
      ? 'every kind with a baseline has a target measurement.'
      : `not measured on the target: ${missing.join(', ')}`,
  );
  if (worse.length > 0) lines.push(`got worse: ${worse.join(', ')}`);
  return lines.join('\n');
};

export const mappings = (found: readonly Mapping[]): string => {
  if (found.length === 0) {
    return [
      'no mappings declared.',
      'A dependency substitution needs one per construct, or the semantics that differ',
      'silently are the ones nobody wrote down.',
    ].join('\n');
  }
  const lines = found.map(
    (mm) =>
      `${mm.id.padEnd(10)} ${(mm.assumption === '' ? 'UNCLASSIFIED' : mm.assumption).padEnd(13)} ` +
      `${mm.construct.padEnd(28)} ${mm.hazard.slice(0, 60)}`,
  );
  const s = summariseMappings(found);
  lines.push(
    '',
    `${s.total} mapping(s): ${s.testable} testable, ${s.accepted} accepted, ` +
      `${s.unclassified} unclassified`,
  );
  return lines.join('\n');
};

export const unknowns = (found: readonly Unknown[]): string => {
  if (found.length === 0) {
    return [
      'nothing is recorded as unknown.',
      'On a real legacy port that is unlikely to be true, so it is worth asking what has',
      'been assumed rather than answered.',
    ].join('\n');
  }
  const lines: string[] = [];
  for (const u of found) {
    lines.push(`${u.where}`);
    lines.push(`    ${u.what}`);
    lines.push(`    blocks: ${u.blocks}`);
  }
  lines.push('', `${found.length} open question(s).`);
  return lines.join('\n');
};

export const amendments = (log: AmendmentLog, currentVersion: string): string => {
  if (log.entries.length === 0) {
    return [
      'no version recorded.',
      `The declaration is at ${currentVersion}. Record it before anything is measured`,
      'against it:',
      '  speclift amend --kind initial --what "the declaration as approved" --why "..." --who NAME',
    ].join('\n');
  }
  const lines = log.entries.map(
    (e) =>
      `${e.kind.padEnd(11)} ${(e.from === '' ? '-' : e.from).padEnd(12)} to ${e.to.padEnd(12)} ` +
      `${e.who.padEnd(14)} ${e.what}`,
  );
  const recorded = log.entries.at(-1)?.to ?? '';
  lines.push('');
  lines.push(
    recorded === currentVersion
      ? `the declaration matches the last recorded version, ${recorded}.`
      : `MISMATCH: the declaration is at ${currentVersion} and the log records ${recorded}.`,
  );
  return lines.join('\n');
};

export const staleness = (found: readonly StalenessProblem[]): string =>
  found.length === 0
    ? 'nothing is measured against a declaration that has since changed.'
    : found.map((p) => `${p.where}\n    ${p.message}`).join('\n');

/**
 * Every source, with what it is worth. Printed so an engineer never has to guess whether
 * the thing they have is admissible: all of it is, and this says what it can claim.
 */
/** What the target holds that no contract asked for. */
export const additions = (found: readonly Addition[]): string => {
  if (found.length === 0) {
    return [
      'no additions recorded.',
      'Anything in the target that no contract asked for belongs here: an entry point, a',
      'manifest, a test double, a stub proving an insertion point. Something a caller can',
      'reach is refused, because that is a capability and a capability needs a contract.',
    ].join('\n');
  }
  const lines = found.map(
    (a) =>
      `${a.id.padEnd(14)} ${a.kind.padEnd(15)} ${a.reachable ? 'REACHABLE' : 'out of reach'}  ` +
      `${a.what}`,
  );
  const s = summariseAdditions(found);
  lines.push(
    '',
    `${s.total} addition(s): ${ADDITION_KINDS.map((k) => `${s.byKind[k]} ${k}`).join(', ')}`,
  );
  if (s.reachable > 0) {
    lines.push(`${s.reachable} a caller can reach, which is refused at 'port'.`);
  }
  return lines.join('\n');
};

export const ladder = (): string => {
  const rows = DISCOVERY_SOURCES.map((source) => [
    source,
    DIRECTNESS[source],
    coverageCeiling(source) ?? 'complete',
    provenanceCeiling(source),
  ]);
  const width = [0, 1, 2, 3].map((i) =>
    Math.max(...rows.map((r) => r[i]!.length), ['source', 'evidence', 'coverage', 'may claim'][i]!.length),
  );
  const line = (cells: readonly string[]): string =>
    cells.map((c, i) => c.padEnd(width[i]!)).join('  ').trimEnd();

  return [
    'No source is refused. What a source cannot do is claim more than it is worth.',
    '',
    line(['source', 'evidence', 'coverage', 'may claim']),
    line(width.map((w) => '-'.repeat(w))),
    ...rows.map(line),
    '',
    'coverage   the most this source can claim about having every input shape',
    'may claim  the strongest provenance a scenario taken from it may declare',
    '',
    'Use the best you have, record which, and grade it honestly. A speculative bound',
    'does not stop the port: it decides the fence.',
  ].join('\n');
};

export const discovery = (found: readonly Discovery[]): string => {
  if (found.length === 0) {
    return [
      'no discovery records.',
      'An endpoint that accepts arbitrary input has no contract to state. Enumerate it',
      'from whatever source you have, or fence it so the port records what goes through.',
    ].join('\n');
  }
  const lines: string[] = [];
  for (const d of found) {
    lines.push(
      `${d.endpoint}  coverage ${bestCoverage(d.attempts)}  ` +
        `fence ${d.fence === undefined ? 'NONE' : d.fence.kind}  yielded ${d.found.length}`,
    );
    for (const a of d.attempts) {
      lines.push(`    ${a.source.padEnd(20)} ${a.coverage.padEnd(12)} found ${a.found}  ${a.what}`);
    }
  }
  const s = summariseDiscovery(found);
  lines.push(
    '',
    `${s.endpoints} endpoint(s), ${s.found} contract(s) extracted, worst coverage ` +
      `${s.worstCoverage}, ${s.unfenced} unfenced`,
  );
  return lines.join('\n');
};

export const register = (entries: readonly RegisterEntry[]): string => {
  if (entries.length === 0) {
    return [
      'nothing in the register.',
      'Either no behaviour crosses a contract, or nobody has marked one with AFFECTS.',
      'On a legacy service the second is far more likely than the first.',
    ].join('\n');
  }
  return entries
    .flatMap((e) => [
      `${e.id}  (${e.provenance})`,
      `  ${e.requirement}`,
      `  affects: ${e.affects.join(', ')}`,
    ])
    .join('\n');
};

/**
 * `speclift contract paths`: each contract's source paths, where each is, and whether a case covers
 * it. The case is not named, so a path only a held-back case covers reads as covered (R-75).
 */
export const paths = (found: readonly ContractCoverage[]): string => {
  if (found.length === 0) {
    return [
      'no source paths listed.',
      'List each path through the source for a contract with',
      '  speclift contract path <contract> --where <file>:<lines> --what "..."',
    ].join('\n');
  }
  const lines: string[] = [];
  for (const c of found) {
    lines.push(
      `${c.contract}  ${c.listed} listed, ${c.covered} with a case, ${c.listed - c.covered} left uncovered`,
    );
    const width = Math.max(5, ...c.rows.map((r) => r.path.where.length), ...c.withdrawn.map((p) => p.where.length));
    for (const row of c.rows) {
      const state = ((): string => {
        switch (row.state.kind) {
          case 'covered':
            return 'covered';
          case 'not-covered':
            return `NOT COVERED: ${row.state.reason}. Decided by ${row.state.decidedBy === '' ? 'nobody named' : row.state.decidedBy}`;
          case 'uncovered':
            return row.state.rejected === 0
              ? 'NO CASE AND NO REASON'
              : `NO CASE AND NO REASON: the ${row.state.rejected} case(s) naming it were rejected`;
          default: {
            const never: never = row.state;
            return never;
          }
        }
      })();
      lines.push(
        `  ${row.path.id.padEnd(5)} ${row.path.where.padEnd(width)}  ${row.path.what}`,
        ...(row.path.evidence === '' ? [] : [`        evidence: ${row.path.evidence}`]),
        `        ${state}`,
      );
    }
    for (const p of c.withdrawn) {
      lines.push(`  ${p.id.padEnd(5)} ${p.where.padEnd(width)}  ${p.what}`, `        WITHDRAWN: ${p.withdrawn ?? ''}`);
    }
    for (const u of c.unlisted) {
      lines.push(`  ${u.sealed ? 'a held-back case' : u.case} names ${u.path}, which ${u.withdrawn ? 'was withdrawn' : 'is not listed'}`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd();
};

/** `speclift confidence`: the port's score, then each operation with its weakest behaviours. */
export const confidence = (r: ConfidenceReport): string => {
  if (r.score === undefined) return 'nothing moves, so there is no operation to score.';
  const pct = (share: number): string => `${Math.round(share * 100)}%`;
  const tiers = (shares: ConfidenceReport['shares']): string =>
    shares.map((s) => `${SCORE_TABLE[s.tier].score} ${pct(s.share)}`).join(' | ');
  const lines = [
    `port score ${r.score}, from its weakest operation, ${r.weakest}`,
    `${r.behaviours} behaviour(s): ${tiers(r.shares)}`,
    ...(r.notScored === 0 ? [] : [`${r.notScored} held-back case(s) are not scored while the seal is shut.`]),
    `below 60: ${r.belowSixty.length === 0 ? 'none' : r.belowSixty.map((o) => `${o.contract} (${o.score})`).join(', ')}`,
    `breaks needing owner acceptance: ${r.needsOwnerAcceptance.length === 0 ? 'none' : r.needsOwnerAcceptance.join(', ')}`,
  ];
  for (const o of r.operations) {
    lines.push('', `${o.contract.padEnd(20)} ${String(o.score).padStart(3)}  ${o.behaviours} behaviour(s)  ${tiers(o.shares)}`);
    for (const b of o.weakest) {
      lines.push(`  ${String(b.score).padStart(3)}  ${b.kind} ${b.kind === 'case' ? b.id : `${b.id}: ${b.what}`}`);
      if (b.tagged.length > 0) lines.push(`       tagged at ${b.tagged.join(', ')}`);
      lines.push(`       lowered by: ${b.lowers.join('; ')}`);
      if (b.actions.length > 0) lines.push(`       to raise it: ${b.actions.join('; ')}`);
    }
  }
  // What the target adds, apart from every score above (R-55, R-81).
  if (r.additions.length > 0) {
    lines.push(
      '',
      `target additions: ${r.additions.length}, ${confirmedAdditions(r.additions)} confirmed by a person. ` +
        'None is in a score: the source never had them.',
    );
    for (const a of r.additions) {
      lines.push(`  ${a.id}  ${a.contract}  ${a.what}`);
      if (a.tagged.length > 0) lines.push(`       tagged at ${a.tagged.join(', ')}`);
      lines.push(`       to confirm it: ${a.confirmBy}: ${a.action}`);
      lines.push(
        a.confirmed === ''
          ? `       not yet confirmed: speclift confidence confirm ${a.id} --who NAME`
          : `       confirmed by ${a.confirmed}`,
      );
    }
  }
  return lines.join('\n');
};

/** What `speclift evidence` wrote. Both files, since results.md is the one a person fills in. */
export const evidenceWritten = (pack: string, results: string): string =>
  `wrote ${pack}\nwrote ${results}, one row per case the gate asks a result for`;

/** The target mandate, each rule it implies with its check, and where the target breaks each. */
export const mandate = (r: MandateReport): string => {
  if (r.mandate === undefined) {
    return [
      'the target mandate cannot be built against yet:',
      ...r.problems.map((p) => `  ${p.field}: ${p.message}`),
      '',
      "Answer it in the target architecture's 'The target mandate' section, signed by a person.",
    ].join('\n');
  }
  const lines: string[] = [`target mandate, signed by ${r.mandate.signed}`, ''];
  for (const x of r.rules) {
    const verdict = !x.run
      ? r.target
        ? `not run by the framework for ${r.mandate.language}; run the command`
        : 'not run: there is no target yet'
      : x.violations.length === 0
        ? 'holds'
        : `BROKEN in ${x.violations.length} place(s)`;
    lines.push(`${x.rule.id.padEnd(10)} ${verdict}`, `           ${x.rule.statement}`, `           checked: ${x.rule.howChecked}`);
    for (const v of x.violations) lines.push(`           ${v.where}  ${v.text}`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
};

/** What running in staging requires, where the target stands on each, and every smoke run. */
export const staging = (r: StagingReport): string => {
  if (!r.required) return 'the target mandate does not name staging as the target state. Nothing here applies.';
  const lines: string[] = [`the target runs in staging: ${r.means}`, ''];
  for (const req of r.requirements) {
    lines.push(`${req.id.padEnd(12)} ${req.problems.length === 0 ? 'documented' : 'MISSING'}`, `             ${req.statement}`);
    for (const p of req.problems) lines.push(`             ${p}`);
  }
  lines.push('', `smoke runs: ${r.runs.length}; the target is at ${r.target === '' ? '(no target)' : r.target}`);
  for (const run of r.runs) lines.push(`  ${run.at}  ${run.result.padEnd(6)}  ${run.target}  ${run.command}  (evidence: ${run.evidence})`);
  lines.push(r.smoke === undefined ? 'the latest smoke run passed on the target as it stands.' : r.smoke);
  return lines.join('\n');
};

export const HELP = `speclift - SpecLift, spec-driven porting for AI agents

The specification is mined from the running system rather than written up front,
and it grows on every failed attempt. Artefacts, governed differently:

  speclift/project.md      declared. A person writes and approves it.
  speclift/contracts/*.md  recorded. Append only. Requirements and scenarios.
  speclift/checks.md       the ledger. Every scenario, its calibration, its partition.
  speclift/config.md       context and per-artefact rules. Cannot cause a refusal.

Usage
  speclift init [--name N] [--source PATH] [--target PATH] [--agent claude]
                                            the target is the repository's root unless --target
                                            names a subtree; list under Target what at the root
                                            is not the app, with '- ignore:'

  speclift contract add <id> [--name N] [--operation OP]
  speclift contract list [--json]
  speclift contract case <contract> --requirement R [--statement S] [--unnamed]
                          --title T --provenance observed|probed|read [--source S]
                          --evidence E --when W --then T2
                          [--who W] [--where W] [--why Y] [--affects a,b] [--mappings MAP-1]
                          [--deferred-to c] [--paths P-1,P-2]
                                            record a case between moves. E is where it was
                                            seen: a capture, or <file>:<lines> for read.
                                            --deferred-to puts it on c's bar instead of this
                                            contract's, for a case that needs c built first.
                                            --paths names the source paths the case covers.
                                            A probed case is refused unless project.md declares
                                            a probe allowance, approved by a named person, that
                                            names the contract
  speclift contract path <contract> --where <file>:<lines> --what W [--not-covered REASON --who NAME]
                                            list one path through the source for the
                                            contract: a branch taken or not taken, a loop
                                            with none or many, an exit, an error or catch
                                            path, a call into a dependency. Prints its id,
                                            P-n. The file and lines must be in the source
  speclift contract path <contract> --where "platform: <what provides it>" --what W
                          --evidence "capture <file>" | "documented <where>"
                                     | "stated by <person>: <how they know>"
                                            list something the hosting platform answers and
                                            no source file holds, such as a generated help
                                            page, with the evidence that it exists. It is a
                                            path like any other: it needs a case or a reason.
                                            A stated one takes only a reason
  speclift contract path <contract> <P-n> --not-covered REASON --who NAME
                                            say why no case covers a listed path, and who
                                            decided it: only a person does
  speclift contract path <contract> <P-n> --case <case>
                                            name a listed path on a case already recorded
  speclift contract path <contract> <P-n> --withdraw REASON
                                            take a path off the list: listed in error, or a
                                            stated one captured since, to list it again with
                                            the capture. Its row and id stay, it is taken off
                                            every case, and the gate lists it with the reason
  speclift contract paths [<contract>] [--json]
                                            each listed path, and whether a case covers it.
                                            'speclift validate --stage declare' refuses a moving
                                            contract with no path, and a path with neither a
                                            live case naming it nor a reason

  speclift checks sync                      bring the ledger level with the contracts
  speclift checks list [--contract X] [--partition tuned|held-out]
                       [--calibration calibrated|uncalibrated|rejected] [--all] [--json]
  speclift checks calibrate <id> --accept --method M --note "what was compared"
                          M is run, capture <file>, or read <file>:<lines>;
                          a case read from code takes read <file>:<lines>.
                          The file must be in the port, under its directory,
                          speclift/ or the source and nowhere outside them, and
                          the lines in the file
  speclift checks calibrate <id> --reject "reason" [--method M]
  speclift checks calibrate --from <file.md>
                          bulk: a table | check | method | note |, one row per check,
                          each held to the same; one row refused refuses them all
  speclift checks seal                      freeze the held-back partition
  speclift checks open --who NAME            once, at the gate. Recorded.
                                            Both refuse on a port whose project.md says, under
                                            'Held-back partition', that a named person decided
                                            not to use it; 'speclift status' shows which
  speclift register [--json]                the cross-contract unnamed behaviour

  speclift move new <contract>              create the next move and its brief. Refused while a
                                            substrate it depends on moves and is not archived
  speclift move next <move-dir>             start the next attempt, rebuilt from clean.
                                            <move-dir> is 004-x or speclift/moves/004-x
  speclift move brief <contract> [--write]  print the current brief. With --write, put it in the
                                            open move's brief.md, when the record changed under it
                                            (a contract has one open move: 'move new' refuses a second)
  speclift move list [--json]

  speclift counterexample <contract> --title T --when W --then T2 [--attempt N]

  speclift mandate [--json]                 the engineer's target mandate, each rule it
                                            implies with its check command, and every place
                                            the target breaks one. Exits 1 if any does
  speclift staging [--json]                 when the target mandate names staging: what it
                                            requires, where the target stands on each, and
                                            every smoke run. Exits 1 while anything is missing
  speclift staging record --command C --result passed|failed --evidence <file>
                                            record one smoke run of the real service against
                                            the target as it stands. A move closes, and the
                                            gate passes, only on a passing run on the current
                                            target
  speclift rules sync                       one row per structural rule, those the target
                                            mandate implies included
  speclift rules list [--json]
  speclift rules calibrate <ID> --holds | --vacuous | --higher-bar "why" | --amended "why"
  speclift conflicts [--json]               recorded behaviour against the target rules
  speclift mappings [--json]                semantic mappings for a dependency substitution
  speclift additions [--json]               what the target holds that no contract asked for
  speclift additions add --what W --kind scaffolding|insertion-stub|double|capability
                          --why Y --reachable yes|no [--slot SLOT-1] [--move CONTRACT]
  speclift discovery [--json]               what is known about each open endpoint
  speclift discovery ladder                 every source, and what each one may claim
  speclift evolvability [--json]            the completion test, measured
  speclift evolvability record --kind adding|extending|inserting|rebuilding
                          --on source|target --what W --places N
                          [--slot SLOT-1] [--beside "what it went in next to"] [--note ...]

  speclift unknowns [--json]                every open question, in one place
  speclift questions [--json]               what builders asked that the record did not answer
  speclift questions import <report.md> --from W
                          reads the numbered list under the report's questions heading;
                          refuses a report with no such heading, or neither a list nor none
  speclift questions add "<question>" --from W
  speclift questions answer <id> --where W  W starts with a place in the record: a file in the
                          port, a case id, a MAP- or BRK- id, or capture <file>
  speclift questions accept <id> --why Y [--who NAME | --delegated POLICY]
  speclift questions beyond <id> --endpoint E --why Y   left to an open endpoint's fence
  speclift next                             the highest priority contract with no move yet, or
                                            the substrate it waits for
  speclift amend initial|change|withdrawal --what W --why Y --who NAME [--delegated POLICY]
                 --invalidates "a, b"|nothing   each a check, a contract or a move id
                                            record a change to the approved declaration
                                            (project.md without its priority list,
                                            architecture.md, mappings.md, discovery.md),
                                            and what it takes back (not on initial)
  speclift amendments [--json]              the version history, and whether it matches

  speclift validate [--stage assess|declare|port|gate] [--strict] [--json]
  speclift status [--json]                  derived from the files, never from a field.
                                            Prints the probe allowance: where probes may be
                                            sent, what may and may never be sent, for which
                                            contracts, and who approved it. With none, nothing
                                            is sent to the source
  speclift archive <move-dir>               folds the behaviour delta into truth, syncs
                                            the ledger, rewrites every citation of
                                            speclift/moves/<move-dir> in the record to
                                            speclift/archive/<move-dir>, and copies the
                                            target to speclift/snapshots/. First it works
                                            out what it can, and refuses while one does
                                            not hold: no
                                            open decision on the contract, no check of it
                                            uncalibrated, no gap marker, confidence tags
                                            matched, each declared gap recorded, the target
                                            mandate's rules, a passing smoke run. It also
                                            refuses, naming the line, while an attestation
                                            in the move's tasks is missing, reworded or
                                            unticked
  speclift target                           list the target snapshots
  speclift target snapshot [<name>]         copy the target, for a port with no git
  speclift target restore <name>            put a snapshot back; what the target held
                                            is moved aside, not deleted
  speclift evidence                         write the pack, evidence/pack.md, and
                                            evidence/results.md with a row per case the
                                            gate asks a result for, keeping those recorded
  speclift results [--json]                 what each case the gate is decided on showed
  speclift results record <case> --outcome O --note N [--break BRK-1]
                          O is holds|fails|blocked for a held-back case,
                          held|did-not-hold for a case a break covers
  speclift confidence [--json]              score every behaviour of the source from its
                                            evidence, per operation and for the port, with
                                            what lowers each and what would raise it, then
                                            list what the target adds, apart and unscored;
                                            writes CONFIDENCE.md at the target's root
  speclift confidence list [--json]         the confidence items builders recorded
  speclift confidence add --contract X --where <file>:<line> --what W
                          --basis read|platform|default --action A [--gap G]
                          [--concerns source|target --confirm-by WHO]
                                            record a point built on the most likely
                                            behaviour, and print its id to tag the code
                                            there with, as confidence: C-n. --concerns
                                            target is for something the target adds that
                                            the source never had, such as a health
                                            endpoint's path: it is in no score, and is
                                            listed for WHO to confirm
  speclift confidence concerns <C-n> source|target [--confirm-by WHO]
                                            say what an item already recorded concerns
  speclift confidence confirm <C-n> --who NAME
                                            a person confirms how a declared gap was built,
                                            or something the target adds
  speclift confidence retire <C-n> --why Y   its point is gone from the target, such as after
                                            a reverted attempt. Kept with the reason, not scored
  speclift confidence resolve <C-n> --by <case>
                                            a case recorded since stands for the item
  speclift confidence ran <MAP-n> --note N  a mapping's testable claim was run
  speclift confidence differs --what "a, b" --how H
                                            verification differs from production for a
                                            case, contract, mapping, break or item
  speclift agents [install] [--agent ...]   the agent commands are copied into the port. When the
                                            copy is not what this version ships, every command
                                            says so; 'speclift agents install' puts it level
  speclift help

Work in your agent, not here:

  /speclift:characterize   mine contracts, seams and substrate from the source
  /speclift:declare        scope, structural rules, acceptance, declared breaks
  /speclift:observe        record what the source does, as scenarios, with provenance
  /speclift:calibrate      try every check against the frozen source, and every rule
                           against the code already in the target
  /speclift:move           propose one contract's move
  /speclift:implement      build it, under the move rule
  /speclift:verify         check it, and grow the specification on failure
  /speclift:evidence       assemble the pack for the gate
  /speclift:recut          split or merge a contract whose boundary was wrong
  /speclift:rebuild        rebuild one closed contract from its brief alone, isolated,
                           and count the questions it had to ask
  /speclift:run            one capability, start to gate, driven by the commands above
`;
