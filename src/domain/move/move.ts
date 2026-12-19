/**
 * A move: one contract, from chosen to closed. State is derived from what is on disk, never stored
 * in a field.
 */
import {
  err,
  ok,
  refused,
  type ContractId,
  type MoveId,
  type PortError,
  type Result,
} from '../shared/index.ts';

export type MoveState = 'proposed' | 'planned' | 'building' | 'verified' | 'closed' | 'escalated';

export type AttemptOutcome = 'passed' | 'failed' | 'reverted' | 'escalated' | 'unanswered';

/** Three attempts, then revert to clean and a person looks. */
export const BUDGET = 3;

/**
 * The one instruction that appears verbatim in every brief. It is a domain constant rather than
 * template text because it is the rule, not a presentation of the rule.
 */
export const MOVE_RULE = `Move the behaviour unchanged. Propose improvements separately.
Change nothing that is not in this instruction.

Keep every name a caller or a check can see: operations, parameters, published types.
Renaming one is a behaviour change, however much clearer the new name is.
If two parts of this brief contradict each other, stop the whole move and say which.
Where it leaves behaviour undecided, build the most likely behaviour, mark the point, and list it.
Never pick a side of a contradiction and carry on, and never leave a placeholder that fails.`;

export type Attempt = {
  readonly number: number;
  readonly outcome: AttemptOutcome;
  readonly detail: string;
};

export type Move = {
  readonly id: MoveId;
  readonly contract: ContractId;
  readonly state: MoveState;
  readonly attempt: number;
  readonly attempts: readonly Attempt[];
  readonly tasksTotal: number;
  readonly tasksDone: number;
  /** Counted, not asserted. Ports are abandoned for organisational reasons. */
  readonly touches: number;
  /**
   * The declaration version the move was closed against. Empty for a move that is not closed,
   * or one closed before closing recorded it.
   */
  readonly closedAgainst: string;
  /** When the move was archived, as recorded then. Empty when closing did not record it. */
  readonly closedAt: string;
};

/**
 * Read an outcome from what a person wrote: its first word, whatever explanation follows. The
 * placeholder is detected first, because the prompt that offers the outcomes contains all three
 * words. Searching the whole line read "failed. Verified by an agent…" as passed.
 */
export const parseOutcome = (text: string): AttemptOutcome => {
  if (text === '' || /\[NEEDS/i.test(text)) return 'unanswered';
  const first = /^[\s*_`]*([a-z]+)/i.exec(text)?.[1]?.toLowerCase() ?? '';
  if (first.startsWith('escalat')) return 'escalated';
  if (first.startsWith('pass') || first === 'verified') return 'passed';
  if (first.startsWith('revert')) return 'reverted';
  if (first.startsWith('fail')) return 'failed';
  return 'unanswered';
};

export type StateInput = {
  readonly archived: boolean;
  readonly attempts: readonly Attempt[];
  readonly hasPlan: boolean;
  readonly tasksTotal: number;
  readonly tasksDone: number;
};

/**
 * Derive the state. Escalation beats everything, because a move a person had to take over is not
 * described by how many of its boxes are ticked.
 */
export const deriveState = (input: StateInput): MoveState => {
  const last = input.attempts.at(-1);
  const highest = input.attempts.reduce((n, a) => Math.max(n, a.number), 0);

  if (input.archived) return 'closed';
  if (last?.outcome === 'escalated' || highest > BUDGET) return 'escalated';
  if (last?.outcome === 'passed') return 'verified';
  if (input.tasksTotal > 0 && input.tasksDone > 0) return 'building';
  if (input.hasPlan) return 'planned';
  return 'proposed';
};

/**
 * Passed on the last attempt available. Not a failure. Attempt count predicts a result fitted to
 * its own test, so it is flagged for a person to look at before the gate.
 */
export const usedWholeBudget = (m: Move): boolean =>
  (m.state === 'verified' || m.state === 'closed') && m.attempt >= BUDGET;

/**
 * Whether another attempt may be issued. Refuses while the previous attempt has no outcome, and
 * refuses past the budget.
 */
export const nextAttemptNumber = (m: Move): Result<number, PortError> => {
  const last = m.attempts.at(-1);

  if (last?.outcome === 'unanswered') {
    return err(
      refused(
        `attempt ${m.attempt} has no outcome recorded yet.`,
        'Fill it in before starting another.',
      ),
    );
  }
  if (last?.outcome === 'passed') {
    return err(refused(`'${m.contract}' has already closed.`));
  }
  if (last?.outcome === 'escalated') {
    return err(
      refused(
        `'${m.contract}' is escalated.`,
        'A person decides whether the boundary, the shape or the specification was ' +
          'wrong. If it was the boundary, re-cut it.',
      ),
    );
  }

  const next = m.attempt + 1;
  if (next > BUDGET) {
    return err(
      refused(
        `budget spent on '${m.contract}': ${BUDGET} attempts.`,
        'Revert and escalate. An agent that keeps trying produces a patch that fits ' +
          'the test and nothing else.',
      ),
    );
  }
  return ok(next);
};

/** A move closes when the checks passed and the outcome was recorded. */
export const mayArchive = (m: Move): Result<void, PortError> => {
  if (m.state === 'escalated') {
    return err(
      refused(
        `'${m.id}' is escalated.`,
        'A person decides whether the boundary, the shape or the specification was ' +
          'wrong before it closes.',
      ),
    );
  }
  if (m.state !== 'verified') {
    return err(
      refused(
        `'${m.id}' is ${m.state}.`,
        'A move closes when all three checks have passed and the outcome is recorded, ' +
          'not when the work feels finished.',
      ),
    );
  }
  if (m.tasksTotal > 0 && m.tasksDone < m.tasksTotal) {
    return err(refused(`'${m.id}' has ${m.tasksTotal - m.tasksDone} task(s) unticked.`));
  }
  return ok(undefined);
};
