/**
 * Assemble the evidence pack. Recomputed from the artefacts every time and never stored as truth,
 * so it cannot drift away from what actually happened.
 */
import {
  decidedNotToHoldBack,
  declaredNoBaseline,
  declaredTargets,
  standingAllowance,
} from '../../domain/project/index.ts';
import {
  bulkBatches,
  calibrationByMethod,
  countSignatures,
  describeSignature,
  gateDecision,
  parseSignature,
  signedDecisions,
  isOpen,
  maskSealed,
  mergeResults,
  resultsRequired,
  isOrphaned,
  isSealed,
  isUnresolved,
  ok,
  validate,
  reservesGaps,
  isConfirmedByPerson,
  confidenceReport,
  contractIds,
  describeUncovered,
  pathCoverage,
  summariseRules,
  verifiedAgainst,
  type PortError,
  type PortStatus,
  type Result,
} from '../../domain/index.ts';
import { conflicts } from '../../domain/validation/index.ts';
import { bestCoverage } from '../../domain/discovery/index.ts';
import {
  EVOLUTION_KINDS,
  placesAllowed,
  baselineFor,
  targetFor,
} from '../../domain/evolvability/index.ts';
import { entriesIn } from '../../domain/project/index.ts';
import { ORACLE_CLASS_NAMES, type OracleClass } from '../../domain/oracle/index.ts';
import type { TemplateStore } from '../ports.ts';
import { readView, type ViewDeps } from '../read-view.ts';
import { reportStatus } from './report-status.ts';
import { confidenceMarkdown } from './confidence.ts';

export type EvidenceDeps = ViewDeps & {
  readonly templates: TemplateStore;
};

const orNone = (items: readonly string[], none: string): string =>
  items.length === 0 ? `_${none}_` : items.map((i) => `- ${i}`).join('\n');

const sentence = (text: string): string => {
  const t = text.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

const table = (headers: readonly string[], rows: readonly (readonly string[])[]): string =>
  [
    `| ${headers.join(' | ')} |`,
    `|${headers.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

export const buildEvidence = (
  deps: EvidenceDeps,
  today: string,
): Result<{ readonly path: string; readonly results: string; readonly status: PortStatus }, PortError> => {
  const view = readView(deps);
  const status = reportStatus(deps);
  const template = deps.templates.read('evidence-pack.md');
  if (!template.ok) return template;

  const moving = status.rows.filter((r) => r.disposition === 'moves');
  const gateErrors = validate(view, 'gate').filter((d) => d.severity === 'error');
  // Results live in their own file so regenerating the pack keeps them.
  const results = mergeResults(resultsRequired(view), view.results);
  const resultOf = (id: string, kind: string, placeholder: string): string => {
    const r =
      results.find((x) => x.case === id && x.kind === kind) ??
      results.find((x) => x.case === id && x.kind === 'held-back');
    return r === undefined || r.outcome === ''
      ? placeholder
      : `**${r.outcome}**${r.kind === kind ? '' : ', recorded as held back'}${r.note === '' ? '' : `: ${r.note}`}`;
  };
  const superseded = status.rows.filter((r) => r.disposition === 'superseded');

  const decided = gateDecision(view, status.blockers);

  const content = deps.codec.fill(template.value, {
    name: view.project.name,
    ready: decided.ready
      ? '**Yes.** Nothing the framework requires is left undone.'
      : `**No.** ${decided.blockers.length} thing(s) block the gate, listed under what blocks the gate below.`,
    rests_on: orNone(decided.restsOn, 'Nothing measured yet.'),
    does_not_rest_on: orNone(decided.doesNotRestOn, 'Nothing left out. Every measure the framework takes was taken.'),
    confidence: confidenceMarkdown(confidenceReport(view), 3),
    date: today,
    source: `${view.project.source.path} @ ${view.project.source.pinnedAt}`,
    frozen: view.project.source.frozenAt,
    oracle_strength:
      status.weakestOracleClass === 0
        ? 'Nothing recorded.'
        : `${ORACLE_CLASS_NAMES[status.weakestOracleClass as OracleClass]} (class ${status.weakestOracleClass}).`,
    probes: (() => {
      // What was allowed to be sent to the source, and how many cases came from it (R-18).
      const allowance = standingAllowance(view.project, contractIds(view));
      const probed = view.ledger.rows.filter((r) => !isOrphaned(r) && r.provenance === 'probed').length;
      return allowance === undefined
        ? `_No probe allowance stands, so this port was allowed to send nothing to the source. ${probed} check(s) are recorded as probed._`
        : `Probes were allowed, approved by **${allowance.approvedBy}**, for ${allowance.contracts.map((c) => `\`${c}\``).join(', ')}, ` +
            `at ${allowance.address}. Allowed: ${sentence(allowance.maySend)} Never: ${sentence(allowance.neverSend)} ` +
            `${probed} check(s) are recorded as probed.`;
    })(),
    blockers: orNone(status.blockers, 'Nothing blocks the gate.'),
    contracts: table(
      // Counted over every move of the contract, not only its current one (R-83).
      ['contract', 'state', 'oracle', 'scenarios', 'calibrated', 'held back', 'counterexamples', 'moves', 'attempts', 'escalations', 'touches'],
      moving.map((r) => [
        `\`${r.id}\``,
        r.state,
        String(r.oracleClass),
        String(r.scenarios),
        `${r.calibrated}/${r.calibrated + r.uncalibrated}`,
        String(r.heldOut),
        String(r.counterexamples),
        String(r.moves),
        String(r.attempts),
        String(r.escalations),
        String(r.touches),
      ]),
    ),
    paths: (() => {
      // Counted per contract and for the port. No case is named, so a path only a held-back case
      // covers reads as covered and nothing more (R-75).
      const c = pathCoverage(view);
      if (c.listed === 0) {
        return '_No contract lists a source path, so nothing here measures how much of the source the cases cover._';
      }
      return [
        table(
          ['contract', 'paths listed', 'with a case', 'left uncovered'],
          [
            ...c.contracts.map((x) => [`\`${x.contract}\``, String(x.listed), String(x.covered), String(x.listed - x.covered)]),
            ['**the port**', String(c.listed), String(c.covered), String(c.listed - c.covered)],
          ],
        ),
        '',
        ...(c.uncovered.length === 0
          ? ['_Every listed path has a case._']
          : ['**Left uncovered or withdrawn from the list, with the reason each gives:**', '', ...c.uncovered.map((u) => `- ${describeUncovered(u)}`)]),
      ].join('\n');
    })(),
    signatures: (() => {
      // A delegated decision is counted apart and never reported as a person's (R-86).
      const decisions = signedDecisions(view);
      const c = countSignatures(decisions);
      const delegated = decisions.filter((d) => d.signature?.kind === 'delegated');
      const unsigned = decisions.filter((d) => d.signature === undefined);
      return [
        `${decisions.length} decision(s) the record takes a signature for: **${c.person} signed by a person**, ` +
          `**${c.delegated} delegated under a policy**, ${c.unsigned} unsigned.`,
        '',
        ...(delegated.length === 0
          ? ['_No decision was delegated. Every signed one is a person\'s._']
          : [
              '**Delegated, not taken by a person:**',
              '',
              ...delegated.map((d) => `- ${d.where}: ${d.what}. ${describeSignature(d.signature)}`),
            ]),
        ...(unsigned.length === 0
          ? []
          : ['', '**Unsigned:**', '', ...unsigned.map((d) => `- ${d.where}: ${d.what}`)]),
      ].join('\n');
    })(),
    calibration: (() => {
      // Counted over every live row, held back or not; a held-back id is never named while the
      // seal is shut.
      const live = view.ledger.rows.filter((r) => !isOrphaned(r));
      const hidden = isSealed(view.ledger) && !isOpen(view.ledger);
      const heldBack = new Set(
        live.filter((r) => hidden && r.partition === 'held-out').map((r) => r.id as string),
      );
      const counts = calibrationByMethod(live);
      const label = (kind: string): string =>
        kind === 'none'
          ? '**no method recorded**'
          : kind === 'read'
            ? 'read the source again, at named lines'
            : kind === 'capture'
              ? 'compared with a capture'
              : kind === 'run'
                ? 'run against the source'
                : 'a counterexample, by the verify step that found it';
      const batches = bulkBatches(live);
      const none = counts.find((c) => c.kind === 'none');
      return [
        table(
          ['method', 'one at a time', 'in bulk', 'total'],
          counts.map((c) => [label(c.kind), String(c.single), String(c.bulk), String(c.single + c.bulk)]),
        ),
        '',
        ...(batches.length === 0
          ? ['_Nothing was accepted in bulk. Every check was accepted on its own._']
          : [
              '**Accepted in bulk:**',
              '',
              ...batches.map((b) => {
                const named = b.ids.filter((id) => !heldBack.has(id));
                const sealed = b.ids.length - named.length;
                return (
                  `- ${b.at}: ${b.ids.length} check(s) in one bulk calibration: ` +
                  named.map((id) => `\`${id}\``).join(', ') +
                  (sealed === 0 ? '' : `${named.length === 0 ? '' : ', and '}${sealed} held-back case(s), not named while sealed`)
                );
              }),
            ]),
        ...(none === undefined || none.single + none.bulk === 0
          ? []
          : [
              '',
              `**${none.single + none.bulk} check(s) were accepted with no recorded method.** ` +
                'Nothing says how they were tried against the source, so they are agreed with rather than calibrated.',
            ]),
      ].join('\n');
    })(),
    superseded: orNone(
      entriesIn(view.project.scope, 'superseded').map((e) => {
        const contract = view.contracts.find((c) => c.id === e.id);
        const count = contract === undefined ? 0 : status.rows.find((r) => r.id === e.id)?.scenarios ?? 0;
        return (
          `\`${e.id}\`: ${e.reason}. ${count} check(s), verified against ` +
          `${verifiedAgainst('superseded')} rather than ported code`
        );
      }),
      'Nothing. The target provides nothing the source already did.',
    ),
    gaps: orNone(
      view.contracts
        .filter((c) => reservesGaps(c.authorship))
        .flatMap((c) =>
          c.gaps.map((g) => {
            const items = view.confidence.items.filter((i) => i.contract === c.id && i.gap === g.id);
            const state =
              items.length === 0
                ? 'no confidence item records how it was built'
                : items
                    .map((i) =>
                      isConfirmedByPerson(i)
                        ? `built as ${i.id}, confirmed by ${i.confirmed}`
                        : `built as ${i.id}, not yet confirmed by a person`,
                    )
                    .join('; ');
            return (
              `\`${c.id}\` gap **${g.id}**: ${g.what}. A person owns this rule because ${g.why} ` +
              `(source: ${g.sourceRefs.join(', ')}). ${sentence(state)}`
            );
          }),
        ),
      'None. No region of this port is a rule a person owns.',
    ),
    higher_bar: orNone(
      view.ledger.rules
        .filter((r) => r.verdict === 'higher-bar')
        .map((r) => `**${r.id}**: ${r.note}`),
      'None. Every rule holds on the code already in the target.',
    ),
    rule_calibration: (() => {
      const s = summariseRules(view.ledger.rules);
      return (
        `${s.total} rule(s): ${s.holds} hold on the existing target, ${s.higherBar} are a ` +
        `higher bar than the existing code, ${s.amended} were amended, ${s.vacuous} had no ` +
        `target code to try them against, ${s.uncalibrated} were never tried`
      );
    })(),
    conflicts: orNone(
      conflicts(view).map(
        (c) =>
          `\`${c.check}\` against **${c.invariant}**: ` +
          (isUnresolved(c) ? 'UNRESOLVED' : `resolved as ${c.resolution.kind}`),
      ),
      'None found. A rule that declares nothing forbidden finds nothing.',
    ),
    closure_rate:
      status.closureRate === null
        ? status.closureNote
        : `${status.closureRate.toFixed(2)}/day (${status.closureNote})`,
    touches:
      status.touchesPerClosed === null
        ? 'undefined, nothing closed'
        : status.touchesPerClosed.toFixed(2),
    rejected: String(status.checks.rejected),
    evolvability: (() => {
      const e = view.evolvability;
      const noBaseline = declaredNoBaseline(view.project, e);
      const declaration =
        noBaseline === undefined
          ? []
          : [
              `**No baseline was taken.** ${noBaseline.who} decided that: ${noBaseline.why}. ` +
                `The completion test instead: ${noBaseline.instead}. Nothing below compares this ` +
                'target against the source it came from.',
              '',
            ];
      if (e.measures.length === 0) {
        return [
          ...declaration,
          '_No measure was ever taken, so the completion test has no answer._',
        ].join('\n');
      }
      const rows = EVOLUTION_KINDS.map((kind) => {
        const before = baselineFor(e, kind);
        const after = targetFor(e, kind);
        const declared = view.project.evolvabilityTargets.find((t) => t.kind === kind);
        const allowed = placesAllowed(kind, declaredTargets(view.project));
        const verdict =
          after === undefined
            ? '**not measured**'
            : after.placesChanged > allowed
              ? '**over**'
              : 'meets';
        return [
          kind,
          before === undefined ? 'not taken' : String(before.placesChanged),
          after === undefined ? 'not taken' : String(after.placesChanged),
          String(allowed),
          verdict,
          declared === undefined
            ? 'framework default'
            : parseSignature(declared.signed)?.kind === 'delegated'
              ? describeSignature(parseSignature(declared.signed))
              : 'engineer',
          declared?.why ?? '',
        ];
      });
      // The table compares numbers. The gate also refuses a measure that was taken wrongly,
      // such as a slot proven beside its own stub, and that belongs next to the numbers.
      // Refusals block the gate; a measured failure is reported for the person deciding.
      const atGate = validate(view, 'gate').filter((d) => d.where === 'evolvability.md');
      const refused = atGate.filter((d) => d.severity === 'error');
      const failed = atGate.filter((d) => d.severity === 'warning' && /it failed/.test(d.message));
      return [
        ...declaration,
        table(['kind', 'source', 'target', 'allowed', 'verdict', 'set by', 'why'], rows),
        ...(refused.length === 0
          ? []
          : ['', '**Refused at the gate:**', '', ...refused.map((d) => `- ${d.message}`)]),
        ...(failed.length === 0
          ? []
          : ['', '**Failed, for the person deciding:**', '', ...failed.map((d) => `- ${d.message}`)]),
      ].join('\n');
    })(),
    additions:
      view.additions.length === 0
        ? '_None declared._'
        : [
            table(
              ['id', 'kind', 'reachable', 'what', 'why'],
              view.additions.map((a) => [a.id, a.kind, a.reachable ? '**yes**' : 'no', a.what, a.why]),
            ),
            '',
            '_Declared by whoever built them, not detected. This framework does not parse the ' +
              'target, so an addition nobody declared is not in this table and nothing here can ' +
              'say it is missing._',
          ].join('\n'),
    discovery: orNone(
      view.discoveries.map((d) => {
        const coverage = bestCoverage(d.attempts);
        const sources = d.attempts.map((a) => `${a.source} (${a.coverage}, ${a.found})`).join(', ');
        return (
          `\`${d.endpoint}\`: ${d.found.length} contract(s) extracted, best coverage ` +
          `**${coverage}**, fence **${d.fence?.kind ?? 'none'}**. Sources tried: ` +
          `${sources === '' ? 'none' : sources}`
        );
      }),
      'None. No endpoint accepts arbitrary input.',
    ),
    mappings: orNone(
      view.mappings.map(
        (mm) =>
          `**${mm.id}** ${mm.construct}: ${mm.from} becomes ${mm.to}. ` +
          `${mm.assumption === '' ? 'UNCLASSIFIED' : mm.assumption}` +
          (mm.assumption !== 'accepted'
            ? ''
            : mm.signature.trim() === ''
              ? ', **unsigned**: nobody stands behind it, and no query can'
              : `, ${describeSignature(parseSignature(mm.signature))}`) +
          `. Hazard: ${mm.hazard}`,
      ),
      'None. Nothing was substituted.',
    ),
    held_out: (() => {
      const unused = decidedNotToHoldBack(view.project, view.ledger);
      if (unused !== undefined) {
        return (
          `_This port does not use the held-back partition. ${unused.who} decided that: ${unused.why}. ` +
          'No case was held back, sealed or opened, so nothing here measures whether the build was fitted to ' +
          'the cases it was shown._'
        );
      }
      if (!isSealed(view.ledger)) {
        return '_Never sealed, so there is no held-back set and nothing here measures generalisation._';
      }
      if (!isOpen(view.ledger)) {
        return '_The held-back set is still sealed. It is opened once, when nothing blocks the gate, and the cases appear here then._';
      }
      // One row per case, so a result is recorded against each rather than summarised.
      const rows = moving.flatMap((r) => {
        // Read from the breaks, not the bar: the bar excludes a held-back case before it asks
        // whether a break excuses it, which is right for a brief and wrong here.
        const excusedBy = (id: string): string | undefined =>
          view.project.declaredBreaks.find((b) => b.covers.includes(id))?.id;
        return view.ledger.rows
          .filter((row) => row.contract === r.id && row.partition === 'held-out' && !isOrphaned(row))
          .filter((row) => row.calibration === 'calibrated')
          .map((row) => [
            `\`${row.id}\``,
            excusedBy(row.id as string) ?? 'must agree',
            resultOf(row.id as string, 'held-back', '[NEEDS DECISION: holds, fails, or blocked by an undecided mapping]'),
          ]);
      });
      return [
        `Opened ${view.ledger.seal.openings.length} time(s). ` +
          (view.ledger.seal.openings.length > 1
            ? '**More than once, so this set is just another tuned set and measures nothing.**'
            : 'Once, here.'),
        '',
        rows.length === 0 ? '_No calibrated held-back case on a moving contract._' : table(['case', 'must agree, or excused by', 'result'], rows),
      ].join('\n');
    })(),
    breaks: orNone(
      view.project.declaredBreaks.map(
        (b) =>
          `**${b.id}** on \`${b.contract}\`: ${sentence(b.what)} Expected: ${b.expect} ${b.signed.trim() === '' ? 'Signed by nobody.' : `Signed by ${b.signed.trim()}.`}\n` +
          (() => {
            // Only a case that is a check can have held. A rejected or orphaned one is named
            // as not counted, so the list of breaks still accounts for everything it covers.
            const row = (id: string) => view.ledger.rows.find((r) => (r.id as string) === id);
            // A held-back case stays unnamed, and unasked for, while the seal is shut.
            const shut = isSealed(view.ledger) && !isOpen(view.ledger);
            const sealedCase = (id: string): boolean => shut && row(id)?.partition === 'held-out';
            const sealedCount = b.covers.filter(sealedCase).length;
            const counted = b.covers.filter((c) => {
              const r = row(c);
              return r !== undefined && r.calibration === 'calibrated' && !isOrphaned(r) && !sealedCase(c);
            });
            const skipped = b.covers.filter((c) => !counted.includes(c) && !sealedCase(c));
            return [
              ...(counted.length === 0 && sealedCount === 0
                ? ['  - [NEEDS DECISION: held or did not hold]']
                : counted.length === 0
                  ? []
                : counted.map(
                    (c) =>
                      `  - \`${c}\`: ${resultOf(c, `break ${b.id}`, '[NEEDS DECISION: held or did not hold]')}`,
                  )),
              ...(skipped.length === 0
                ? []
                : [`  - not counted, since not a check: ${skipped.map((c) => `\`${c}\``).join(', ')}`]),
              ...(sealedCount === 0
                ? []
                : [
                    `  - ${sealedCount} held-back case(s), not named while the seal is shut. ` +
                      'Their results are recorded when it is opened',
                  ]),
            ].join('\n');
          })(),
      ),
      'None. Every behaviour was to be preserved.',
    ),
    protest: orNone(
      view.contracts.flatMap((c) => c.preservedUnderProtest.map((p) => `\`${c.id}\`: ${p}`)),
      'Nothing recorded. Either the source had no defects worth naming, or nobody looked.',
    ),
    deviations: orNone(
      view.contracts.flatMap((c) => c.deviations.map((d) => `\`${c.id}\`: ${d}`)),
      'None recorded.',
    ),
    suspect: orNone(
      moving.filter((r) => r.suspect).map((r) => `\`${r.id}\`: ${r.attempt} attempts`),
      'None.',
    ),
  });

  const made = deps.files.makeDirectory(deps.layout.evidence);
  if (!made.ok) return made;
  const resultsFile = deps.files.join(deps.layout.evidence, 'results.md');
  const kept = deps.files.write(resultsFile, deps.codec.encodeResults(results));
  if (!kept.ok) return kept;
  const path = deps.files.join(deps.layout.evidence, 'pack.md');
  // The last word on the seal: whatever a section quoted, no held-back id reaches the pack.
  const saved = deps.files.write(path, maskSealed(view.ledger, content));
  if (!saved.ok) return saved;
  void superseded;
  return ok({ path, results: resultsFile, status });
};
