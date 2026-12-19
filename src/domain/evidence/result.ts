/**
 * What a person recorded for each case the gate is decided on. Kept in its own file so that
 * regenerating the evidence pack does not lose it.
 */

/**
 * A held-back case holds, fails or is blocked by an undecided mapping; a case a break covers held
 * or did not.
 */
export type Outcome = 'holds' | 'fails' | 'blocked' | 'held' | 'did-not-hold';

export const OUTCOMES: readonly Outcome[] = ['holds', 'fails', 'blocked', 'held', 'did-not-hold'];

export const isOutcome = (value: string): value is Outcome =>
  (OUTCOMES as readonly string[]).includes(value);

/** Where a case's result comes from: the held-back set, or a declared break by id. */
export type ResultKind = 'held-back' | `break ${string}`;

export type CaseResult = {
  readonly case: string;
  readonly kind: ResultKind;
  /** Empty until a person records it. */
  readonly outcome: Outcome | '';
  readonly note: string;
};

/** Outcomes that fit a kind: a held-back case is measured, a break's case either held or not. */
export const outcomesFor = (kind: ResultKind): readonly Outcome[] =>
  kind === 'held-back' ? ['holds', 'fails', 'blocked'] : ['held', 'did-not-hold'];

/**
 * Keep every recorded result for a case still required, and add an empty row for each
 * required case with none. A result for a case no longer required is dropped, since nothing
 * is decided on it.
 */
export const mergeResults = (
  required: readonly { readonly case: string; readonly kind: ResultKind }[],
  recorded: readonly CaseResult[],
): readonly CaseResult[] =>
  required.map((r) => {
    const found = recorded.find((x) => x.case === r.case && x.kind === r.kind);
    return found ?? { case: r.case, kind: r.kind, outcome: '', note: '' };
  });
