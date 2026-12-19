/** Run the rules that are in force at the requested stage. */
import {
  derive,
  firstFailingStage,
  gateDecision,
  hasErrors,
  strict,
  validate,
  type Diagnostic,
  type GateDecision,
  type Stage,
} from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type ValidateResult = {
  readonly ok: boolean;
  readonly stage: Stage;
  readonly issues: readonly Diagnostic[];
  /** The earliest stage with an error, whatever stage was asked for. */
  readonly firstFailing: Stage | undefined;
  /**
   * At the gate only: whether the port is ready to decide, and what a decision would rest on
   * and what it would not (R-73).
   */
  readonly decision?: GateDecision;
};

export const validatePort = (
  deps: ViewDeps,
  isStrict: boolean,
  stage: Stage = 'gate',
  /** Today's date, so `--strict` can tell a review that has come from one that has not. */
  today = '',
): ValidateResult => {
  const view = readView(deps);
  const found = validate(view, stage);
  const issues = isStrict ? strict(found, today) : found;
  return {
    ok: !hasErrors(issues),
    stage,
    issues,
    firstFailing: firstFailingStage(view),
    ...(stage === 'gate' ? { decision: gateDecision(view, derive(view, { times: [] }).blockers) } : {}),
  };
};
