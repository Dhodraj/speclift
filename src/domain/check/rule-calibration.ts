/**
 * Calibrating a target convention against the code already in the target. The symmetry the first
 * build was missing.
 */
import { err, ok, refused, type PortError, type Result } from '../shared/index.ts';
import type { Invariant } from '../project/project.ts';

export type RuleVerdict =
  | 'uncalibrated'
  /** The existing target code satisfies it. */
  | 'holds'
  /** The existing code violates it, and new code is held to it anyway. */
  | 'higher-bar'
  /** It failed because the rule was wrong, and the rule has changed. */
  | 'amended'
  /** There is no existing target code to try it against. */
  | 'vacuous';

export type RuleRow = {
  readonly id: string;
  readonly verdict: RuleVerdict;
  readonly note: string;
};

export const RULE_VERDICTS: readonly RuleVerdict[] = [
  'uncalibrated',
  'holds',
  'higher-bar',
  'amended',
  'vacuous',
];

export const isRuleVerdict = (value: string): value is RuleVerdict =>
  (RULE_VERDICTS as readonly string[]).includes(value);

/** Both of these are a decision about a mismatch, so both need a reason. */
export const needsReason = (v: RuleVerdict): boolean => v === 'higher-bar' || v === 'amended';

/** A rule nobody tried against the target cannot fail the port with any meaning. */
export const ruleUsable = (r: RuleRow): boolean =>
  r.verdict === 'holds' || r.verdict === 'higher-bar' || r.verdict === 'vacuous';

export type RuleSyncReport = {
  readonly rows: readonly RuleRow[];
  readonly added: readonly string[];
  readonly orphaned: readonly string[];
};

/**
 * Bring the rule rows level with the declared invariants. An amended rule returns to uncalibrated,
 * because the point of amending it was that the previous verdict was about a different rule.
 */
export const syncRules = (
  existing: readonly RuleRow[],
  invariants: readonly Invariant[],
): RuleSyncReport => {
  const byId = new Map(existing.map((r) => [r.id, r]));
  const wanted = invariants.filter((i) => i.id !== '').map((i) => i.id);
  const added: string[] = [];

  const rows: RuleRow[] = wanted.map((id) => {
    const before = byId.get(id);
    if (before === undefined) {
      added.push(id);
      return { id, verdict: 'uncalibrated', note: '' };
    }
    return before.verdict === 'amended' ? { ...before, verdict: 'uncalibrated' } : before;
  });

  const orphaned = existing.filter((r) => !wanted.includes(r.id)).map((r) => r.id);
  return { rows, added, orphaned };
};

export const calibrateRule = (
  rows: readonly RuleRow[],
  id: string,
  verdict: Exclude<RuleVerdict, 'uncalibrated'>,
  note: string,
): Result<readonly RuleRow[], PortError> => {
  if (!rows.some((r) => r.id === id)) {
    return err(refused(`no rule '${id}'.`, "Declare it in project.md, then run 'speclift rules sync'."));
  }
  if (needsReason(verdict) && note === '') {
    return err(
      refused(
        `'${verdict}' needs a reason.`,
        verdict === 'higher-bar'
          ? 'Say what the existing target code does that this rule forbids, so a reviewer ' +
            'can see where the port is stricter than the codebase it joined.'
          : 'Say what the rule got wrong, or the next reader cannot tell an amendment from ' +
            'a rule that was quietly dropped.',
      ),
    );
  }
  return ok(rows.map((r) => (r.id === id ? { ...r, verdict, note } : r)));
};

export type RuleSummary = {
  readonly total: number;
  readonly holds: number;
  readonly higherBar: number;
  readonly amended: number;
  readonly vacuous: number;
  readonly uncalibrated: number;
};

export const summariseRules = (rows: readonly RuleRow[]): RuleSummary => ({
  total: rows.length,
  holds: rows.filter((r) => r.verdict === 'holds').length,
  higherBar: rows.filter((r) => r.verdict === 'higher-bar').length,
  amended: rows.filter((r) => r.verdict === 'amended').length,
  vacuous: rows.filter((r) => r.verdict === 'vacuous').length,
  uncalibrated: rows.filter((r) => r.verdict === 'uncalibrated').length,
});
