/**
 * The engineer's target mandate as the framework reads it, with each rule it implies and every
 * place the target breaks one (ADR-0005, R-36, R-62). A verifier reads this rather than a builder's word.
 */
import {
  checksRunFor,
  mandateRules,
  readMandate,
  violations,
  type MandateProblem,
  type MandateRule,
  type TargetMandate,
  type Violation,
} from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type RuleReport = {
  readonly rule: MandateRule;
  /** Whether the framework ran the check. It runs for the languages it implements. */
  readonly run: boolean;
  readonly violations: readonly Violation[];
};

export type MandateReport = {
  readonly mandate: TargetMandate | undefined;
  readonly problems: readonly MandateProblem[];
  /** Whether there is a target to check. */
  readonly target: boolean;
  readonly rules: readonly RuleReport[];
};

export const reportMandate = (deps: ViewDeps): MandateReport => {
  const view = readView(deps);
  const read = readMandate(view.mandate);
  const m = read.mandate;
  if (m === undefined) return { mandate: undefined, problems: read.problems, target: view.target.exists, rules: [] };
  const run = checksRunFor(m.language) && view.target.exists;
  return {
    mandate: m,
    problems: read.problems,
    target: view.target.exists,
    rules: mandateRules(m, view.project.targetPath).map((rule) => ({
      rule,
      run,
      violations: run ? violations(rule, view.target.files, m.language) : [],
    })),
  };
};
