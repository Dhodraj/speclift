import {
  append,
  emptyLog,
  isAmendmentKind,
  isOrphaned,
  NOTHING,
  saysNothing,
  ok,
  recordedVersion,
  refused,
  staleness,
  type AmendmentKind,
  type AmendmentLog,
  type PortError,
  type Result,
  type StalenessProblem,
  isReason,
  signatureProblem,
} from '../../domain/index.ts';
import { err } from '../../domain/shared/index.ts';
import type { ArtefactCodec, Clock, FileStore, Layout } from '../ports.ts';
import { readView } from '../read-view.ts';

export type AmendDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
  readonly clock: Clock;
};

export type AmendInput = {
  readonly kind: string;
  readonly who: string;
  readonly what: string;
  readonly why: string;
  readonly invalidates: readonly string[];
};

/**
 * Record a change to the approved declaration, or the initial version it starts from.
 *
 * The `to` version is read from the file rather than supplied, so an amendment cannot
 * claim to move somewhere the declaration is not.
 */
export const amend = (deps: AmendDeps, input: AmendInput): Result<AmendmentLog, PortError> => {
  if (!isAmendmentKind(input.kind)) {
    return err(refused('kind must be initial, change or withdrawal.'));
  }
  const problem = signatureProblem(input.who);
  if (problem !== undefined) return err(refused(`${problem}.`));
  // A word that stands where the reason should be is not one (R-87). A blank is refused below.
  if (input.why.trim() !== '' && !isReason(input.why)) {
    return err(refused(`'${input.why.trim()}' is not a reason.`, 'Say why the declaration changed, with --why.'));
  }
  const view = readView(deps);
  const log = view.amendments.entries.length === 0 ? emptyLog() : view.amendments;

  // A name nothing here answers to invalidates nothing, silently. `none` was once written
  // for `nothing` and recorded as a check id.
  const known = new Set<string>([
    ...view.ledger.rows.map((r) => r.id as string),
    ...view.contracts.map((c) => c.id as string),
    ...view.moves.map((m) => m.move.contract as string),
    // A closure is taken back by naming its move as well as its contract, as the message says.
    ...view.moves.map((m) => m.move.id as string),
  ]);
  const invalidates = input.invalidates.map((x) => (saysNothing(x) ? NOTHING : x.trim()));
  const unknown = invalidates.filter((x) => x !== NOTHING && !known.has(x));
  if (unknown.length > 0) {
    return err(
      refused(
        `'${unknown[0]}' is not a check, a contract or a move this port has.`,
        'Name what the change invalidated by its id, or say `nothing`.',
      ),
    );
  }

  const updated = append(log, {
    kind: input.kind as AmendmentKind,
    from: input.kind === 'initial' ? '' : recordedVersion(log),
    to: view.project.version,
    at: deps.clock.now(),
    who: input.who,
    what: input.what,
    why: input.why,
    invalidated: invalidates,
  });
  if (!updated.ok) return updated;

  const made = deps.files.makeDirectory(deps.layout.root);
  if (!made.ok) return made;
  const written = deps.files.write(
    deps.layout.amendments,
    deps.codec.encodeAmendments(updated.value),
  );
  return written.ok ? ok(updated.value) : written;
};

export const readAmendments = (deps: AmendDeps): AmendmentLog => readView(deps).amendments;

/** Everything measured against a version the declaration has moved on from. */
export const reportStaleness = (deps: AmendDeps): readonly StalenessProblem[] => {
  const view = readView(deps);
  return staleness(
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
};
