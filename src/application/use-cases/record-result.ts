/**
 * Record what one case the gate is decided on showed, in `evidence/results.md`, through the
 * codec (ADR-0003, R-92). Only a case the gate asks for can be recorded, so a held-back case is
 * refused while the seal is shut: nobody may run it, so its result could only be invented
 * (R-75).
 */
import {
  err,
  isOpen,
  isSealed,
  mergeResults,
  ok,
  outcomesFor,
  refused,
  resultsRequired,
  type CaseResult,
  type Outcome,
  type PortError,
  type Result,
} from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type ResultInput = {
  readonly case: string;
  readonly outcome: string;
  readonly note: string;
  /** The break, when more than one declared break covers the case. */
  readonly break: string;
};

export const resultsPath = (deps: ViewDeps): string => deps.files.join(deps.layout.evidence, 'results.md');

export const recordResult = (deps: ViewDeps, input: ResultInput): Result<CaseResult, PortError> => {
  const view = readView(deps);
  const id = input.case.replace(/`/g, '').trim();
  const row = view.ledger.rows.find((r) => (r.id as string) === id);
  if (row?.partition === 'held-out' && isSealed(view.ledger) && !isOpen(view.ledger)) {
    // Said without naming the case back: the id came from outside, and the reply stays generic.
    return err(
      refused(
        'that case is held back and the seal is shut.',
        'Nobody runs a held-back case before the gate opens it, so there is no result to record.',
      ),
    );
  }

  const required = resultsRequired(view);
  const mine = required.filter(
    (r) => r.case === id && (input.break.trim() === '' || r.kind === `break ${input.break.trim()}`),
  );
  if (mine.length === 0) {
    return err(
      refused(
        `'${id}' is not a case the gate asks a result for${input.break.trim() === '' ? '' : ` under ${input.break.trim()}`}.`,
        'The gate asks for each calibrated case a declared break covers, and each held-back case once the seal is open. `speclift evidence` lists them in results.md.',
      ),
    );
  }
  if (mine.length > 1) {
    return err(refused(`more than one break covers '${id}'. Say which with --break.`));
  }
  const kind = mine[0]!.kind;
  const allowed = outcomesFor(kind);
  if (!(allowed as readonly string[]).includes(input.outcome)) {
    return err(
      refused(`--outcome for ${kind === 'held-back' ? 'a held-back case' : `a case ${kind} covers`} is ${allowed.join(', ')}.`),
    );
  }
  if (input.note.trim() === '') {
    return err(refused('say what was run and what it showed, with --note. A result with no note is a vote.'));
  }

  const recorded: CaseResult = { case: id, kind, outcome: input.outcome as Outcome, note: input.note.trim() };
  const results = mergeResults(required, view.results).map((r) =>
    r.case === id && r.kind === kind ? recorded : r,
  );
  const made = deps.files.makeDirectory(deps.layout.evidence);
  if (!made.ok) return made;
  const saved = deps.files.write(resultsPath(deps), deps.codec.encodeResults(results));
  return saved.ok ? ok(recorded) : saved;
};
