/**
 * Issue the next brief, or refuse. Refuses past the budget and refuses while the previous attempt
 * has no outcome.
 */
import { currentMove, err, notFound, nextAttemptNumber, ok, refused, type PortError, type Result } from '../../domain/index.ts';
import { moveName, readView } from '../read-view.ts';
import { buildBrief, type BriefDeps } from './build-brief.ts';

const ATTEMPT_BLOCK = (attempt: number): string =>
  [
    `## Attempt ${attempt}`,
    '',
    '- outcome: [NEEDS DECISION: passed, failed, or escalated]',
    '- guard: [NEEDS DECISION]',
    '- conformance: [NEEDS DECISION]',
    '- behaviour: [NEEDS DECISION]',
    '- calibration: [NEEDS DECISION]',
    '',
    '### What disagreed',
    '',
    '-',
    '',
    '### What was learned',
    '',
    '-',
  ].join('\n');

export const startNextAttempt = (
  deps: BriefDeps,
  typed: string,
): Result<{ readonly attempt: number; readonly brief: string }, PortError> => {
  const view = readView(deps);
  const moveDirName = moveName(typed);
  const entry = view.moves.find((m) => m.move.id === moveDirName && !m.archived);
  if (entry === undefined) return err(notFound(`open move '${moveDirName}'`));

  const next = nextAttemptNumber(entry.move);
  if (!next.ok) return next;

  const brief = buildBrief(deps, entry.move.contract, next.value, moveDirName.slice(0, 3));
  if (!brief.ok) return brief;

  const dir = deps.files.join(deps.layout.moves, moveDirName);
  const wrote = deps.files.write(deps.files.join(dir, 'brief.md'), brief.value);
  if (!wrote.ok) return wrote;

  // The attempt before was reverted, so what was ticked for it is true of nothing now: the
  // builder's steps and every attestation. A run carried the verifier's three ticks from a
  // failed attempt into the next, over a target that no longer existed (R-47).
  const tasksPath = deps.files.join(dir, 'tasks.md');
  const tasks = deps.files.read(tasksPath);
  if (tasks.ok) {
    const cleared = deps.files.write(tasksPath, tasks.value.replace(/^(\s*[-*]\s+)\[[xX]\]/gm, '$1[ ]'));
    if (!cleared.ok) return cleared;
  }

  const evidencePath = deps.files.join(dir, 'evidence.md');
  const existing = deps.files.read(evidencePath);
  const body = existing.ok ? existing.value : '';
  const appended = `${body.trimEnd()}\n\n${ATTEMPT_BLOCK(next.value)}\n`;
  const saved = deps.files.write(evidencePath, appended);
  if (!saved.ok) return saved;

  return ok({ attempt: next.value, brief: brief.value });
};

/**
 * Write the brief of a contract's open move again, at the attempt it is on (R-44). The
 * declaration can change under an open move, an amendment or a case recorded since, and the
 * brief in the move is then behind it. Nothing rebuilt it short of a new attempt, so an agent
 * asked for a second move to get a current brief.
 */
export const rewriteBrief = (
  deps: BriefDeps,
  contract: string,
): Result<{ readonly move: string; readonly attempt: number; readonly path: string }, PortError> => {
  const entry = currentMove(readView(deps).moves, contract);
  if (entry === undefined || entry.archived) {
    return err(
      refused(
        `'${contract}' has no open move, so there is no brief to write.`,
        `\`speclift move new ${contract}\` creates one, with its brief.`,
      ),
    );
  }
  const attempt = Math.max(entry.move.attempt, 1);
  const brief = buildBrief(deps, contract, attempt, entry.move.id.slice(0, 3));
  if (!brief.ok) return brief;
  const path = deps.files.join(deps.layout.moves, entry.move.id, 'brief.md');
  const wrote = deps.files.write(path, brief.value);
  return wrote.ok ? ok({ move: entry.move.id, attempt, path }) : wrote;
};
