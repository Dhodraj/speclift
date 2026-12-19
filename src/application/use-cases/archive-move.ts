/** Close a move. Archived, never deleted. */
import {
  describeWait,
  remedyFor,
  substrateWaits,
  attestationProblems,
  describe,
  describeAttestationProblem,
  err,
  isEmpty,
  maskSealed,
  mayArchive,
  rowsFor,
  casesBeyondBrief,
  targetProblems,
  mustRunInStaging,
  smokeProblem,
  notFound,
  ok,
  openDecisionsFor,
  planFold,
  refused,
  requirementsOf,
  scenariosOf,
  usedWholeBudget,
  type CheckId,
  type PortError,
  type Result,
  type SyncReport,
} from '../../domain/index.ts';
import type { Clock, TemplateStore } from '../ports.ts';
import { contractPath, moveDirectory, moveName, readView, resolveTarget } from '../read-view.ts';
import { rewriteCitationsOfArchived, type CitationsRewritten } from './archive-citations.ts';
import { syncChecks, type SyncDeps } from './sync-checks.ts';
import { inGitRepository, snapshotTarget } from './target-snapshot.ts';

export type FoldResult = {
  readonly added: readonly CheckId[];
  readonly modified: readonly CheckId[];
  readonly removed: readonly CheckId[];
  /** Cases the contract already held with the same content, so they were not folded again. */
  readonly present: readonly CheckId[];
};

export type ArchiveResult = {
  readonly to: string;
  readonly warnings: readonly string[];
  readonly folded: FoldResult | undefined;
  /** What bringing the ledger level with the folded contract did, when a delta was folded. */
  readonly synced: SyncReport | undefined;
  /** The copy of the target taken as the move closed, or undefined when none could be. */
  readonly snapshot: string | undefined;
  /** The target is in a git repository, so no snapshot is taken (ADR-0007, R-94). */
  readonly inGit: boolean;
  /** The citations of the move's old directory, rewritten to the archived one (R-70). */
  readonly citations: CitationsRewritten;
};

export type ArchiveDeps = SyncDeps & {
  readonly clock: Clock;
  /** Where the tasks template is read from: its attestations are the ones a move has to carry. */
  readonly templates: TemplateStore;
};

export const archiveMove = (
  deps: ArchiveDeps,
  typed: string,
): Result<ArchiveResult, PortError> => {
  const moveDirName = moveName(typed);
  const view = readView(deps);
  const entry = view.moves.find((m) => m.move.id === moveDirName && !m.archived);
  if (entry === undefined) return err(notFound(`open move '${moveDirName}'`));

  // What only a person or an agent can say is attested, in the template's own words (R-67, R-68).
  // A box ticked by a script proves nothing, and one reworded to fit is not the statement the
  // framework asked for, so each required line is looked for as written, and named when it is
  // missing, reworded or unticked.
  const template = deps.templates.read('move-tasks.md');
  if (!template.ok) return template;
  const tasks = deps.files.read(deps.files.join(moveDirectory(deps, moveDirName, false), 'tasks.md'));
  const attested = attestationProblems(
    deps.codec.decodeAttestations(template.value),
    deps.codec.decodeAttestations(tasks.ok ? tasks.value : ''),
  );

  const allowed = mayArchive(entry.move);
  // A move that is not verified says so first. One that is, and has a box open, names the
  // attestation when that is what is open.
  if (!allowed.ok && (entry.move.state !== 'verified' || attested.length === 0)) return allowed;
  if (attested.length > 0) {
    return err(
      refused(
        `${moveDirName} does not close: ${attested.map(describeAttestationProblem).join('; ')}.`,
        "The wording of an attestation is the framework's. Put each line back as the tasks template has it, under " +
          'its own heading, and tick it only when whoever it names can say it is true.',
      ),
    );
  }

  // Closing folds the move's delta into the record, so it waits for the same thing a move's
  // start does, so a move cannot close with validation errors outstanding.
  const open = openDecisionsFor(view, entry.move.contract as string);
  if (open.length > 0) {
    return err(
      refused(
        `${open.length} open decision(s) bear on '${entry.move.contract}', starting with ` +
          `${open[0]?.where}: ${open[0]?.message}.`,
        'Settle them before closing: a closure against an unfinished declaration is taken back.',
      ),
    );
  }

  // Computed, not ticked (R-67, R-68): every check of the contract has been tried against the source.
  // Computed, where it was an operator's tick (R-35, R-45): a substrate that moves has its own
  // move archived before a dependent closes.
  const waiting = substrateWaits(view, entry.move.contract as string)[0];
  if (waiting !== undefined) {
    return err(refused(`${describeWait(entry.move.contract as string, waiting)}.`, remedyFor(waiting)));
  }

  const untried = rowsFor(view.ledger, entry.move.contract).filter((r) => r.calibration === 'uncalibrated');
  if (untried.length > 0) {
    return err(
      refused(
        maskSealed(
          view.ledger,
          `${untried.length} check(s) of '${entry.move.contract}' have never been tried against the source, ` +
            `starting with '${untried[0]?.id}'.`,
        ),
        'Calibrate them first: a check that was never tried cannot tell a defect in the port from a defect in itself.',
      ),
    );
  }

  // A target is complete code (R-54, R-55, R-56), so a move does not close over a placeholder.
  const marker = view.target.markers[0];
  if (marker !== undefined) {
    return err(
      refused(
        `the target holds ${view.target.markers.length} gap marker(s), starting at ${marker.where}: '${marker.text}'.`,
        'Build the most likely behaviour there, record it with `speclift confidence add`, tag it, and verify again.',
      ),
    );
  }

  // Computed, not ticked (R-67, R-68): the confidence tags and the recorded items agree, and the
  // target breaks no rule the target mandate implies.
  const broken = targetProblems(view);
  if (broken.length > 0) {
    return err(
      refused(
        `${broken.length} thing(s) the framework checks on the target do not hold, starting with ` +
          `${broken[0]?.where}: ${broken[0]?.message}.`,
        "'speclift validate --stage port' lists them all.",
      ),
    );
  }

  // Computed, not ticked (R-67, R-68): every declared gap of the contract was built and recorded.
  const owner = view.contracts.find((c) => c.id === entry.move.contract);
  const unbuilt = (owner?.gaps ?? []).filter(
    (g) => !view.confidence.items.some((i) => i.contract === entry.move.contract && i.gap === g.id),
  );
  if (unbuilt.length > 0) {
    return err(
      refused(
        `the declared gap '${unbuilt[0]?.id}' of '${entry.move.contract}' has no confidence item that names it` +
          (unbuilt.length > 1 ? `, and ${unbuilt.length - 1} more gap(s) have none either.` : '.'),
        `Build it on the most likely behaviour, record it with \`speclift confidence add --gap ${unbuilt[0]?.id}\`, and tag the code with the id it prints.`,
      ),
    );
  }

  // When the target must run in staging, the verifier of every move runs the smoke test, and the
  // move closes only on a passing run against the target it leaves (R-65).
  if (mustRunInStaging(view.mandate)) {
    const smoke = smokeProblem(view.staging.runs, view.target.version);
    if (smoke !== undefined) {
      return err(
        refused(
          `the target mandate says the target runs in staging, and ${smoke}.`,
          "The verifier runs the smoke test on this move's target and records it with 'speclift staging record'.",
        ),
      );
    }
  }

  // The bar grew while the move was open, for example a check calibrated inside it, and the brief
  // was not written again. Closed, the move was at once reported as short of its own bar
  // (R-67). Held-back cases are not on a bar, so none is named.
  const beyond = casesBeyondBrief(view, entry);
  if (beyond.length > 0) {
    const contract = entry.move.contract as string;
    return err(
      refused(
        `${beyond.length} case(s) on the bar of '${contract}' are not in this move's brief, starting with '${beyond[0]}': ` +
          'calibrated, recorded or unblocked since the brief was written, so the move was not built to them.',
        `Run \`speclift move brief ${contract} --write\`, build and verify against the brief it writes, then archive.`,
      ),
    );
  }

  const warnings: string[] = [];
  if (usedWholeBudget(entry.move)) {
    warnings.push(
      `${moveDirName} passed on the last attempt available. Attempt count predicts a ` +
        'result fitted to its own test, so somebody should look at it before the gate',
    );
  }

  let folded: FoldResult | undefined;
  if (entry.delta !== undefined && !isEmpty(entry.delta)) {
    const contract = view.contracts.find((c) => c.id === entry.move.contract);
    const plan = planFold(entry.delta, contract === undefined ? [] : scenariosOf(requirementsOf(contract)));
    // Refused before anything is written, so a clash leaves the contract and the move as they were.
    if (plan.clashes.length > 0) {
      const first = plan.clashes[0]!;
      return err(
        refused(
          `${moveDirName}'s behaviour delta has '${first.id}', and ${first.message}.` +
            (plan.clashes.length > 1 ? ` ${plan.clashes.length - 1} more case(s) clash the same way.` : ''),
          'Nothing was folded and the move is still open.',
        ),
      );
    }
    const path = contractPath(deps, entry.move.contract);
    const text = deps.files.read(path);
    if (!text.ok) return text;

    let body = text.value;
    for (const requirement of plan.append) {
      const encoded = deps.codec.encodeRequirement(requirement);
      // A requirement the contract already has gets the new cases under it. Appending a second
      // heading of the same title left an empty statement that validation refused.
      if (body.includes(`### Requirement: ${requirement.title}\n`)) {
        const at = encoded.indexOf('#### Scenario:');
        const cases = at < 0 ? '' : encoded.slice(at);
        const statement = requirement.statement.trim();
        // A statement the contract already carries was folded before, or written by hand.
        const addition = [
          ...(statement === '' || body.includes(statement) ? [] : [`_Corrected by move ${moveDirName}:_ ${statement}`]),
          ...(cases === '' ? [] : [cases]),
        ].join('\n\n');
        if (addition !== '') {
          body = deps.codec.appendToSection(body, `Requirement: ${requirement.title}`, addition);
        }
        continue;
      }
      body = deps.codec.appendToSection(body, 'Recorded behaviour', encoded);
    }
    for (const { slug, by } of plan.supersede) {
      body = deps.codec.markSuperseded(body, slug, by);
    }
    const saved = deps.files.write(path, body);
    if (!saved.ok) return saved;

    folded = {
      added: plan.addedIds,
      modified: plan.modifiedIds,
      removed: plan.removedIds,
      present: plan.presentIds,
    };
  }

  const from = deps.files.join(deps.layout.moves, moveDirName);
  const to = deps.files.join(deps.layout.archive, moveDirName);
  if (deps.files.exists(to)) return err(refused(`already archived: ${to}`));

  // The version this move was measured against. A later amendment that names the contract
  // takes the closure back, and the gate says so instead of trusting a stale close.
  const stamped = deps.files.write(
    deps.files.join(from, 'declaration.md'),
    '# Declaration this move closed against\n\n' +
      `- closed against: ${view.project.version}\n` +
      `- closed at: ${deps.clock.now()}\n`,
  );
  if (!stamped.ok) return stamped;

  const made = deps.files.makeDirectory(deps.layout.archive);
  if (!made.ok) return made;
  const moved = deps.files.rename(from, to);
  if (!moved.ok) return moved;

  // The directory the records cite has just moved, so the citations move with it rather than
  // being left for a later check to refuse (R-70). Run after the rename, so the move's own
  // records are swept where they now sit. A record that cannot be read or written is a warning,
  // for the same reason the two steps below are: the move is closed either way.
  const citations = rewriteCitationsOfArchived(deps, moveDirName);
  for (const problem of citations.problems) {
    warnings.push(`a citation of ${moveDirName} was not rewritten: ${problem}`);
  }

  // The target as it stood when this move closed, so the next move's failed attempt can be
  // reverted to it where git is not available (ADR-0003, R-92). The move is closed whether or not
  // the copy could be taken, so a failure here is a warning.
  // The fold changed the contract, so the ledger is brought level here rather than left to a
  // command somebody has to remember. The move is closed either way, so a failure is a warning.
  let synced: SyncReport | undefined;
  if (folded !== undefined) {
    const report = syncChecks(deps);
    if (report.ok) synced = report.value;
    else warnings.push(`the ledger was not synced: ${describe(report.error)}. Run 'speclift checks sync'`);
  }

  // A target in a git repository takes no snapshot: git keeps its history, and a copy of the app at
  // every move put whatever the app holds, `.env` included, into the record (ADR-0007). It is judged
  // from the target, which may lie outside the repository the port is in (R-94, ADR-0007).
  const where = resolveTarget(deps, view.project.targetPath);
  const git = where !== undefined && inGitRepository(deps, where);
  const snapped = git ? undefined : snapshotTarget(deps, moveDirName);
  if (snapped !== undefined && !snapped.ok) warnings.push(`no snapshot of the target was taken: ${describe(snapped.error)}`);

  return ok({
    to,
    warnings,
    folded,
    synced,
    snapshot: snapped?.ok === true ? snapped.value : undefined,
    inGit: git,
    citations,
  });
};
