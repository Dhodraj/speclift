import { err, ok, refused, type PortError, type Result, type Timestamp } from '../shared/index.ts';

/**
 * A change to the approved declaration, recorded.
 *
 * The declared half is approved before any result is seen. That only means something if
 * a later edit is visible, so every change to it is an entry here, and the current file
 * hash has to match the last entry's `to`.
 *
 * It is also the mechanism against circling. An engineer who missed a constraint can
 * withdraw a decision and the framework says what became stale, instead of an agent
 * rediscovering the mismatch one failed attempt at a time.
 */
export type AmendmentKind =
  /** The first record, establishing the version everything else is measured from. */
  | 'initial'
  /** Something was added or changed. */
  | 'change'
  /** A decision is taken back. Needs what it invalidated. */
  | 'withdrawal';

export const AMENDMENT_KINDS: readonly AmendmentKind[] = ['initial', 'change', 'withdrawal'];

export const isAmendmentKind = (value: string): value is AmendmentKind =>
  (AMENDMENT_KINDS as readonly string[]).includes(value);

export type Amendment = {
  readonly kind: AmendmentKind;
  /** The version being left. Empty on the initial entry. */
  readonly from: string;
  /** The version being moved to. */
  readonly to: string;
  readonly at: Timestamp | string;
  readonly who: string;
  readonly what: string;
  readonly why: string;
  /**
   * What this made stale: check ids, contract ids, move ids, or `nothing` on its own.
   * Empty means nobody said, which only an initial entry, or one recorded before this was
   * required, can be.
   *
   * Stated rather than computed, because the framework can detect that a calibration is
   * against an old version and cannot know whether the change touched what that check
   * asserts.
   */
  readonly invalidated: readonly string[];
};

/** What a person writes to say a change invalidated nothing. */
export const NOTHING = 'nothing';

/** `nothing` and `none` both say it. Anything else is a name. */
export const saysNothing = (value: string): boolean => /^(nothing|none)$/i.test(value.trim());

export type AmendmentLog = {
  readonly entries: readonly Amendment[];
};

export const emptyLog = (): AmendmentLog => ({ entries: [] });

export const latest = (log: AmendmentLog): Amendment | undefined => log.entries.at(-1);

/** The version the declaration is currently recorded at. */
export const recordedVersion = (log: AmendmentLog): string => latest(log)?.to ?? '';

export const versions = (log: AmendmentLog): readonly string[] =>
  log.entries.map((e) => e.to);

/** Whether a version was ever the recorded one, so a stale reference can be placed. */
export const wasRecorded = (log: AmendmentLog, version: string): boolean =>
  versions(log).includes(version);

export const append = (
  log: AmendmentLog,
  entry: Amendment,
): Result<AmendmentLog, PortError> => {
  if (entry.to === '') return err(refused('an amendment needs the version it moves to.'));
  if (entry.what === '') return err(refused('an amendment needs to say what changed.'));
  if (entry.why === '') {
    return err(
      refused(
        'an amendment needs a reason.',
        'A change to an approved declaration with no reason is indistinguishable from ' +
          'somebody quietly moving the bar.',
      ),
    );
  }
  if (entry.kind !== 'initial' && entry.invalidated.length === 0) {
    return err(
      refused(
        `a ${entry.kind} must say what it invalidated, or \`nothing\`.`,
        'Taking a decision back without naming the consequences is how the same ground ' +
          'gets reworked from a different angle and never finishes. It is also what says ' +
          'which calibrations have to be confirmed again, and which do not.',
      ),
    );
  }
  if (entry.invalidated.length > 1 && entry.invalidated.some(saysNothing)) {
    return err(refused('`nothing` cannot be listed alongside something it invalidated.'));
  }
  if (entry.kind !== 'initial' && log.entries.length === 0) {
    return err(
      refused(
        `the log is empty, so the first entry is the initial version, not a ${entry.kind}.`,
        'A change from nothing has nothing to be a change from.',
      ),
    );
  }
  const previous = recordedVersion(log);
  if (entry.kind !== 'initial' && entry.from !== previous) {
    return err(
      refused(
        `this amendment leaves version '${entry.from}' and the log is at '${previous}'.`,
        'The chain has to be unbroken, or the history is a list rather than a record.',
      ),
    );
  }
  if (entry.kind === 'initial' && log.entries.length > 0) {
    return err(refused('the initial version is recorded once.'));
  }
  return ok({ entries: [...log.entries, entry] });
};

export type StalenessProblem = {
  readonly where: string;
  readonly message: string;
};

/**
 * What is measured against a version the declaration has moved on from, and that a later
 * amendment takes back.
 *
 * Nothing is invalidated automatically. A calibration against an older declaration may
 * still hold, and only a person can say. The person says it once, in the amendment, by
 * naming what the change invalidated; the framework then refuses to let what was named
 * pass unnoticed, and stops asking about what was not.
 */
/** Something measured against a version, and the names an amendment could take it back by. */
export type Reference = {
  readonly where: string;
  readonly version: string;
  /** A check's own id and its contract's id. */
  readonly names: readonly string[];
};

/**
 * Whether an amendment made after `version` takes the reference back. It does when it names
 * the reference, or when nobody said what it invalidated, since then nothing can be ruled out.
 */
const takenBack = (log: AmendmentLog, version: string, names: readonly string[]): boolean => {
  // With no version, nothing places the reference, so every amendment after the initial one
  // is held against it.
  const since = version === '' ? 0 : log.entries.findIndex((e) => e.to === version) + 1;
  return log.entries.slice(since).some(
    (e) =>
      e.kind !== 'initial' &&
      (e.invalidated.length === 0 ||
        e.invalidated.some((x) => !saysNothing(x) && names.includes(x))),
  );
};

export const staleness = (
  log: AmendmentLog,
  currentVersion: string,
  references: readonly Reference[],
): readonly StalenessProblem[] => {
  const out: StalenessProblem[] = [];

  const recorded = recordedVersion(log);
  if (log.entries.length === 0) {
    out.push({
      where: 'amendments.md',
      message:
        'no version is recorded, so nothing can be told from anything. Record the initial ' +
        'version of the declaration before anything is measured against it',
    });
    return out;
  }
  if (recorded !== currentVersion) {
    out.push({
      where: 'project.md',
      message:
        `the declaration is at '${currentVersion}' and the log records '${recorded}'. ` +
        'project.md, architecture.md, mappings.md or discovery.md was changed and no ' +
        'amendment says what or why. An approved declaration that can be edited silently was ' +
        'never approved',
    });
  }

  for (const ref of references) {
    if (ref.version === currentVersion) continue;
    if (ref.version !== '' && !wasRecorded(log, ref.version)) {
      out.push({
        where: ref.where,
        message:
          `measured against '${ref.version}', which was never a recorded version of the ` +
          'declaration. Nothing can place it',
      });
      continue;
    }
    if (!takenBack(log, ref.version, ref.names)) continue;
    out.push({
      where: ref.where,
      message:
        (ref.version === ''
          ? 'measured before versions were recorded, and an amendment names it or its '
          : `measured against '${ref.version}', and an amendment since then names it or its `) +
        `contract, or says nothing about what it invalidated. The declaration is now ` +
        `'${currentVersion}'. Confirm it still holds or redo it`,
    });
  }
  return out;
};

/** A closed move, as the amendment log sees it. */
export type Closure = {
  readonly move: string;
  readonly contract: string;
  /** The declaration version it closed against, or empty when closing did not record one. */
  readonly closedAgainst: string;
};

/**
 * Closed moves an amendment has since taken back.
 *
 * A move is closed against the bar of its day. An amendment that names its contract or the
 * move changed that bar, so the closure no longer says the contract meets it. A move closed
 * before closing recorded its version is held against every amendment, since nothing places it.
 */
export const closuresTakenBack = (
  log: AmendmentLog,
  closures: readonly Closure[],
): readonly StalenessProblem[] => {
  const out: StalenessProblem[] = [];
  for (const c of closures) {
    const where = `archive/${c.move}`;
    if (c.closedAgainst !== '' && !wasRecorded(log, c.closedAgainst)) {
      out.push({
        where,
        message:
          `closed against '${c.closedAgainst}', which was never a recorded version of the ` +
          'declaration. Nothing can place it',
      });
      continue;
    }
    const since =
      c.closedAgainst === ''
        ? log.entries
        : log.entries.slice(log.entries.findIndex((e) => e.to === c.closedAgainst) + 1);
    const named = since.find(
      (e) =>
        e.kind !== 'initial' &&
        (e.invalidated.length === 0 ||
          e.invalidated.some((x) => x === c.contract || x === c.move)),
    );
    if (named === undefined) continue;
    out.push({
      where,
      message:
        `'${c.contract}' was closed against ${c.closedAgainst === '' ? 'a version it did not record' : `'${c.closedAgainst}'`}, ` +
        `and the amendment to '${named.to}' (${named.what}) ` +
        (named.invalidated.length === 0 ? 'never said what it invalidated' : 'names it') +
        '. The bar it closed against has changed. Move it again, against the declaration as it is now',
    });
  }
  return out;
};
