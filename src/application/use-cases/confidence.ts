/**
 * Record the points a builder implemented on the most likely behaviour, and the evidence that
 * raises or lowers what they are worth (R-54, R-55, R-56). `confidence.md` in the record is written only here.
 */
import {
  isReason,
  notAPerson,
  confidenceReport,
  confirmedAdditions,
  err,
  idsIn,
  maskSealed,
  MODIFIERS,
  REPORT_FILE,
  SCORE_TABLE,
  TIERS,
  type Behaviour,
  type ClaimRun,
  type ConfidenceReport,
  type EnvironmentDifference,
  type Modifier,
  type TierShare,
  isBasis,
  isConcern,
  isPlace,
  nextItemId,
  notFound,
  ok,
  parseSignature,
  refused,
  requirementsOf,
  scenariosOf,
  tagsById,
  type ConfidenceItem,
  type ConfidenceRecord,
  type RetiredItem,
  type PortError,
  type Result,
} from '../../domain/index.ts';
import type { ArtefactCodec, Clock, FileStore, Layout } from '../ports.ts';
import { readView, resolveTarget } from '../read-view.ts';

export type ConfidenceDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
};

const save = (deps: ConfidenceDeps, record: ConfidenceRecord): Result<void, PortError> =>
  deps.files.write(deps.layout.confidence, deps.codec.encodeConfidence(record));

export type NewItem = {
  readonly contract: string;
  readonly where: string;
  readonly what: string;
  readonly basis: string;
  readonly action: string;
  readonly gap: string;
  /** What it concerns: `source`, the default, or `target` (R-55, R-81). */
  readonly concerns?: string;
  /** For something the target adds, who must confirm it. */
  readonly confirmBy?: string;
};

/**
 * Why an item cannot concern the target, or undefined when it can: something the target adds has
 * a person named to confirm it, and is no rule of the source's, so it implements no declared gap
 * and no case stands for it.
 */
const additionProblem = (id: string, item: { readonly gap: string; readonly resolvedBy: string }, confirmBy: string): PortError | undefined => {
  // A placeholder, or a word that names nobody, is not who must confirm it (R-87).
  if (notAPerson(confirmBy) !== undefined) {
    return refused(
      `${id} concerns something the target adds, so say who must confirm it, with --confirm-by.`,
      'Such as "whoever owns log ingestion in staging". It is in no score, and is listed for that person.',
    );
  }
  if (item.gap !== '') {
    return refused(`${id} implements the declared gap '${item.gap}', which is a rule of the source, so it cannot concern the target.`);
  }
  if (item.resolvedBy !== '') {
    return refused(`${id} is resolved by the case '${item.resolvedBy}', which records what the source does, so it cannot concern the target.`);
  }
  return undefined;
};

/** Record one point, and give it the next id for the builder to tag the code with. */
export const addItem = (deps: ConfidenceDeps, input: NewItem): Result<ConfidenceItem, PortError> => {
  const view = readView(deps);
  const contract = view.contracts.find((c) => (c.id as string) === input.contract);
  if (contract === undefined) return err(notFound(`contract '${input.contract}'`));
  if (!(idsIn(view.project.scope, 'moves') as readonly string[]).includes(input.contract)) {
    return err(refused(`'${input.contract}' is not in the moves list, so nothing is built for it.`));
  }
  if (!isPlace(input.where)) {
    return err(refused(`--where '${input.where}' is not a place in the target. Give it as <file>:<line>.`));
  }
  if (input.what.trim() === '') return err(refused('say what was implemented at that point, with --what.'));
  if (!isBasis(input.basis)) {
    return err(
      refused(
        '--basis is read, platform or default.',
        'read: the closest reading of the source. platform: how its runtime, library or driver ' +
          'behaves. default: a choice with no evidence.',
      ),
    );
  }
  if (input.action.trim() === '') {
    return err(refused('say what an engineer could do to raise it, with --action, such as "send a probe with an empty card number".'));
  }
  if (input.gap !== '' && !contract.gaps.some((g) => g.id === input.gap)) {
    return err(refused(`'${input.contract}' declares no gap '${input.gap}'.`));
  }
  const concerns = (input.concerns ?? '').trim() === '' ? 'source' : (input.concerns ?? '').trim();
  if (!isConcern(concerns)) {
    return err(
      refused(
        '--concerns is source or target.',
        'source: what the source does, which the record did not establish. target: something the ' +
          'target adds that the source never had, such as the path of a health endpoint.',
      ),
    );
  }
  const confirmBy = concerns === 'target' ? (input.confirmBy ?? '').trim() : '';
  const id = nextItemId([...view.confidence.items, ...view.confidence.retired]);
  if (concerns === 'target') {
    const problem = additionProblem(id, { gap: input.gap, resolvedBy: '' }, confirmBy);
    if (problem !== undefined) return err(problem);
  }
  const item: ConfidenceItem = {
    id,
    contract: contract.id,
    where: input.where.trim(),
    what: input.what.trim(),
    basis: input.basis,
    action: input.action.trim(),
    gap: input.gap,
    confirmed: '',
    resolvedBy: '',
    concerns,
    confirmBy,
  };
  const saved = save(deps, { ...view.confidence, items: [...view.confidence.items, item] });
  return saved.ok ? ok(item) : saved;
};

const update = (
  deps: ConfidenceDeps,
  id: string,
  change: (item: ConfidenceItem) => Result<ConfidenceItem, PortError>,
): Result<ConfidenceItem, PortError> => {
  const record = readView(deps).confidence;
  const found = record.items.find((i) => i.id === id);
  if (found === undefined) return err(notFound(`confidence item '${id}'`));
  const changed = change(found);
  if (!changed.ok) return changed;
  const saved = save(deps, { ...record, items: record.items.map((i) => (i.id === id ? changed.value : i)) });
  return saved.ok ? changed : saved;
};

/**
 * A person confirms how a declared gap was built, or something the target adds. A delegation
 * cannot: the gap was a person's to write, and an addition is a person's to decide.
 */
export const confirmItem = (deps: ConfidenceDeps, id: string, who: string): Result<ConfidenceItem, PortError> =>
  update(deps, id, (item) => {
    if (item.gap === '' && item.concerns !== 'target') {
      return err(
        refused(
          `${id} implements no declared gap and concerns the source, so a confirmation does not raise it.`,
          "Record the evidence that settles it as a case, then 'speclift confidence resolve'.",
        ),
      );
    }
    if (parseSignature(who)?.kind !== 'person' || notAPerson(who) !== undefined) {
      return err(
        refused(
          `${item.gap === '' ? 'something the target adds' : 'a gap'} is confirmed by a person, named with --who. A delegated signature does not confirm it, and neither does an agent or a name still to be decided.`,
        ),
      );
    }
    return ok({ ...item, confirmed: who.trim() });
  });

/**
 * Say what an item already recorded concerns (R-55, R-81): move it to something the target adds,
 * naming who must confirm it, or back to the source's behaviour.
 */
export const setConcern = (
  deps: ConfidenceDeps,
  id: string,
  concerns: string,
  confirmBy: string,
): Result<ConfidenceItem, PortError> =>
  update(deps, id, (item) => {
    if (!isConcern(concerns)) return err(refused('say what it concerns: source or target.'));
    // A confirmation of an addition was of the addition. Back as the source's behaviour, the item
    // is scored from its evidence, and only a declared gap keeps a person's confirmation.
    if (concerns === 'source') return ok({ ...item, concerns, confirmBy: '', confirmed: item.gap === '' ? '' : item.confirmed });
    const problem = additionProblem(id, item, confirmBy);
    return problem === undefined ? ok({ ...item, concerns, confirmBy: confirmBy.trim() }) : err(problem);
  });

/**
 * Retire an item whose point is no longer in the target, such as the items of an attempt that
 * failed and was reverted. The row is kept under Retired with the reason and the day; the item
 * leaves every score and check. Refused while the target still tags it: a point still built is
 * not retired.
 */
export const retireItem = (
  deps: ConfidenceDeps & { readonly clock: Clock },
  id: string,
  why: string,
): Result<RetiredItem, PortError> => {
  // A retired item cannot be brought back, so the reason has to be one (R-87).
  if (!isReason(why)) return err(refused('say why the item is retired, with --why.', 'A word such as `tbd` is not a reason.'));
  const view = readView(deps);
  const record = view.confidence;
  if (record.retired.some((r) => r.id === id)) return err(refused(`${id} is already retired.`));
  const found = record.items.find((i) => i.id === id);
  if (found === undefined) return err(notFound(`confidence item '${id}'`));
  const tagged = tagsById(view.target).get(id);
  if (tagged !== undefined) {
    return err(
      refused(
        `${id} is still tagged in the target, at ${tagged.join(', ')}.`,
        'A point that is still built is not retired. Remove the code and its tag first, or leave the item.',
      ),
    );
  }
  const retired: RetiredItem = {
    id,
    contract: found.contract,
    what: found.what,
    why: why.trim(),
    on: (deps.clock.now() as string).slice(0, 10),
  };
  const saved = save(deps, {
    ...record,
    items: record.items.filter((i) => i.id !== id),
    retired: [...record.retired, retired],
  });
  return saved.ok ? ok(retired) : saved;
};

/** A case recorded since now stands for the item, so the item is scored on that case's evidence. */
export const resolveItem = (deps: ConfidenceDeps, id: string, by: string): Result<ConfidenceItem, PortError> =>
  update(deps, id, (item) => {
    if (item.concerns === 'target') {
      return err(
        refused(
          `${id} concerns something the target adds, which the source never had, so no case of the source stands for it.`,
          `A person confirms it: speclift confidence confirm ${id} --who NAME.`,
        ),
      );
    }
    const view = readView(deps);
    const contract = view.contracts.find((c) => c.id === item.contract);
    const cases = contract === undefined ? [] : scenariosOf(requirementsOf(contract)).map((s) => s.id as string);
    if (!cases.includes(by.trim())) {
      return err(
        refused(
          `'${by}' is not a case of '${item.contract}'.`,
          "Record what settled it with 'speclift contract case', then name the case id it prints.",
        ),
      );
    }
    return ok({ ...item, resolvedBy: by.trim() });
  });

/** A mapping's testable claim was run. Only a testable claim can be: no run settles an accepted one. */
export const recordRun = (deps: ConfidenceDeps, mapping: string, note: string): Result<ClaimRun, PortError> => {
  const view = readView(deps);
  const found = view.mappings.find((mm) => mm.id === mapping);
  if (found === undefined) return err(notFound(`mapping '${mapping}'`));
  if (found.assumption !== 'testable') {
    return err(refused(`${mapping}'s claim is ${found.assumption === '' ? 'unclassified' : 'accepted'}, and only a testable claim can be run.`));
  }
  if (note.trim() === '') return err(refused('say what was run and what it returned, with --note.'));
  const run: ClaimRun = { mapping, note: note.trim() };
  const saved = save(deps, { ...view.confidence, runs: [...view.confidence.runs, run] });
  return saved.ok ? ok(run) : saved;
};

/**
 * Verification ran somewhere that differs from production, for the behaviours named: case ids,
 * contract ids, mapping ids, break ids or item ids.
 */
export const recordDifference = (
  deps: ConfidenceDeps,
  appliesTo: readonly string[],
  how: string,
): Result<EnvironmentDifference, PortError> => {
  const view = readView(deps);
  if (appliesTo.length === 0) return err(refused('name what the difference applies to, with --what.'));
  if (how.trim() === '') return err(refused('say how the environment differs from production, with --how.'));
  const known = new Set<string>([
    ...view.contracts.map((c) => c.id as string),
    ...view.ledger.rows.map((r) => r.id as string),
    ...view.mappings.map((mm) => mm.id),
    ...view.project.declaredBreaks.map((b) => b.id),
    ...view.confidence.items.map((i) => i.id),
  ]);
  const unknown = appliesTo.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    return err(refused(`${unknown.join(', ')} name(s) nothing in the record.`, 'Name a contract, a case, a mapping, a break or an item.'));
  }
  const difference: EnvironmentDifference = { appliesTo, how: how.trim() };
  const saved = save(deps, { ...view.confidence, differences: [...view.confidence.differences, difference] });
  return saved.ok ? ok(difference) : saved;
};

const pct = (share: number): string => `${Math.round(share * 100)}%`;

const cellText = (text: string): string => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** The tiers as one line: `95 0%, 85 6%, ...`. */
export const tierLine = (shares: readonly TierShare[], separator = ', '): string =>
  shares.map((s) => `${SCORE_TABLE[s.tier].score} ${pct(s.share)}`).join(separator);

const nameOf = (b: Behaviour): string =>
  b.kind === 'case' ? `\`${b.id}\`` : `**${b.id}** ${b.what}` + (b.tagged.length === 0 ? '' : ` (tagged at ${b.tagged.join(', ')})`);

/**
 * The confidence report as markdown, for `CONFIDENCE.md` at the target's root and the evidence
 * pack. `level` is the heading level of each operation's section.
 */
export const confidenceMarkdown = (report: ConfidenceReport, level: number): string => {
  const h = '#'.repeat(level);
  const head =
    report.score === undefined
      ? ['Nothing moves, so there is no operation to score.']
      : [
          `**Port score: ${report.score}**, from its weakest operation, \`${report.weakest}\`. ` +
            `${report.behaviours} behaviour(s): ${tierLine(report.shares)}.`,
          '',
          ...(report.notScored === 0 ? [] : [`- ${report.notScored} held-back case(s) are not scored while the seal is shut.`]),
          `- Operations below 60: ${report.belowSixty.length === 0 ? 'none' : report.belowSixty.map((o) => `\`${o.contract}\` (${o.score})`).join(', ')}.`,
          `- Declared breaks needing owner acceptance: ${report.needsOwnerAcceptance.length === 0 ? 'none' : report.needsOwnerAcceptance.join(', ')}.`,
          ...(report.additions.length === 0
            ? []
            : [
                `- Target additions: ${report.additions.length}, ${confirmedAdditions(report.additions)} confirmed by a person. None is in a score.`,
              ]),
        ];
  const table = [
    `| operation | score | behaviours | ${TIERS.map((t) => SCORE_TABLE[t].score).join(' | ')} |`,
    `|---|---|---|${TIERS.map(() => '---').join('|')}|`,
    ...report.operations.map(
      (o) => `| \`${o.contract}\` | ${o.score} | ${o.behaviours} | ${o.shares.map((s) => pct(s.share)).join(' | ')} |`,
    ),
  ];
  const sections = report.operations.flatMap((o) => [
    '',
    `${h} \`${o.contract}\`: ${o.score}`,
    '',
    o.weakest.length === 0
      ? o.behaviours === 0
        ? '_Nothing recorded, so whatever is built is a default._'
        : '_Every behaviour is seen on the live source and matched byte for byte._'
      : [
          '| score | what | lowered by | to raise it |',
          '|---|---|---|---|',
          ...o.weakest.map(
            (b) =>
              `| ${b.score} | ${cellText(`${b.kind} ${nameOf(b)}`)} | ${cellText(b.lowers.join('; '))} | ` +
              `${cellText(b.actions.length === 0 ? 'nothing further' : b.actions.join('; '))} |`,
          ),
        ].join('\n'),
  ]);
  const rule = [
    '',
    `${h} How a score is computed`,
    '',
    '| points | evidence |',
    '|---|---|',
    ...TIERS.map((t) => `| ${SCORE_TABLE[t].score} | ${SCORE_TABLE[t].means} |`),
    ...(Object.keys(MODIFIERS) as Modifier[]).map(
      (m) => `| ${MODIFIERS[m].score > 0 ? '+' : ''}${MODIFIERS[m].score} | ${MODIFIERS[m].means} |`,
    ),
    '',
    'Every score is computed by the framework from what the record holds; no agent estimates one. ' +
      "A behaviour a declared break covers is scored on its replacement, and flagged until a person signs the break, as `declare` requires. " +
      'Something the target adds that the source never had is in no score. ' +
      "An operation's score is its weakest behaviour's, and the port's is its weakest operation's. " +
      'Low confidence is information for the engineers, not an error.',
  ];
  // What the target adds, apart from the scores: each a decision for a named person (R-55, R-81).
  const additions =
    report.additions.length === 0
      ? []
      : [
          '',
          `${h} What the target adds`,
          '',
          `${report.additions.length} point(s) concern something the target adds that the source never had, ` +
            'such as what running as a service requires. They say nothing about fidelity to the source, so none ' +
            `is in a score above. Each is a decision for the person named to confirm: ` +
            `${confirmedAdditions(report.additions)} confirmed, ` +
            `${report.additions.length - confirmedAdditions(report.additions)} not yet.`,
          '',
          '| item | operation | what the target adds | tagged at | who must confirm it | what to confirm | confirmed by |',
          '|---|---|---|---|---|---|---|',
          ...report.additions.map(
            (a) =>
              `| **${a.id}** | \`${a.contract}\` | ${cellText(a.what)} | ${a.tagged.length === 0 ? 'nowhere' : cellText(a.tagged.join(', '))} | ` +
              `${cellText(a.confirmBy)} | ${cellText(a.action)} | ${a.confirmed === '' ? 'not yet' : cellText(a.confirmed)} |`,
          ),
        ];
  return [...head, '', ...table, ...sections, ...additions, ...rule].join('\n');
};

export type ConfidenceWritten = {
  readonly report: ConfidenceReport;
  /** Where `CONFIDENCE.md` was written, or undefined when no target is declared. */
  readonly path: string | undefined;
};

/** Score the port and write `CONFIDENCE.md` at the target's root. */
export const reportConfidence = (deps: ConfidenceDeps): Result<ConfidenceWritten, PortError> => {
  const view = readView(deps);
  const report = confidenceReport(view);
  const root = resolveTarget(deps, view.project.targetPath);
  if (root === undefined) return ok({ report, path: undefined });
  const path = deps.files.join(root, REPORT_FILE);
  const text = maskSealed(
    view.ledger,
    [
      `# Confidence: ${view.project.name}`,
      '',
      '> Computed by SpecLift, the porting framework, from the evidence in the port\'s record, and written again',
      '> each time it runs. Do not edit it: change the evidence, and run it again.',
      '>',
      "> Leave it out of the target's formatter and linter: it is written in the framework's layout,",
      "> not the target's.",
      '',
      confidenceMarkdown(report, 2),
      '',
    ].join('\n'),
  );
  const made = deps.files.makeDirectory(root);
  if (!made.ok) return made;
  const saved = deps.files.write(path, text);
  return saved.ok ? ok({ report, path }) : saved;
};
