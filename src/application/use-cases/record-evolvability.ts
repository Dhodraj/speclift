/**
 * Record an evolvability measure.
 *
 * The baseline can only be taken before anything moves, so the domain refuses a second
 * one per kind. A target measure may be taken repeatedly; the last one counts.
 */
import {
  BASELINE_HEADING,
  declaredNoBaseline,
  declaredTargets,
  emptyEvolvability,
  err,
  ok,
  record,
  refused,
  type Evolvability,
  type Measure,
  type PortError,
  type Result,
} from '../../domain/index.ts';
import type { ArtefactCodec, Clock, FileStore, Layout } from '../ports.ts';
import { readView } from '../read-view.ts';

export type EvolvabilityDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
  readonly clock: Clock;
};

export type RecordMeasureInput = Omit<Measure, 'takenAt'>;

export const recordMeasure = (
  deps: EvolvabilityDeps,
  input: RecordMeasureInput,
): Result<Evolvability, PortError> => {
  const view = readView(deps);
  // A port that declared the baseline unmeasurable does not then record one: the declaration
  // and the number would say opposite things, and the declaration is signed (R-41).
  const declared = declaredNoBaseline(view.project, view.evolvability);
  if (input.on === 'source' && declared !== undefined) {
    return err(
      refused(
        `${declared.who} declared this port took no baseline: ${declared.why}.`,
        `Change \`- taken:\` under \`## ${BASELINE_HEADING}\` in project.md, through ` +
          '`speclift amend change`, before recording one.',
      ),
    );
  }
  const updated = record(view.evolvability, { ...input, takenAt: deps.clock.now() });
  if (!updated.ok) return updated;

  const made = deps.files.makeDirectory(deps.layout.root);
  if (!made.ok) return made;
  const written = deps.files.write(
    deps.layout.evolvability,
    deps.codec.encodeEvolvability(updated.value, declaredTargets(view.project)),
  );
  return written.ok ? ok(updated.value) : written;
};

export const readEvolvability = (deps: EvolvabilityDeps): Evolvability => {
  const view = readView(deps);
  return view.evolvability.measures.length === 0 ? emptyEvolvability() : view.evolvability;
};
