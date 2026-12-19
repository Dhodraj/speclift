/**
 * How much of the source each contract records, as a measure a reviewer can check against the
 * code (R-21). A contract lists the paths through the source for it, each case names the paths
 * it covers, and what is left is reported with its reason.
 *
 * An agent writes the list, so it can miss a path. This makes the list checkable: every entry is
 * a file and lines that exist, and every entry has a case or a reason. It does not make the list
 * complete, and nothing here says it is.
 */
import {
  isPathId,
  isWithdrawn,
  needsCheck,
  scenariosFor,
  type Contract,
  type Scenario,
  type SourcePath,
} from './contract/index.ts';
import { isOpen, isOrphaned, isSealed, parseMethod, placeRead, type LineRange } from './check/index.ts';
import { dispositionOf } from './project/index.ts';
import { isReason, notAPerson } from './shared/index.ts';
import type { PortView } from './view.ts';

/** Where a source path is, read from what its `where` says. */
export type PathPlace =
  /** `<file>:<lines>`, in the declared source. */
  | { readonly kind: 'source'; readonly file: string; readonly ranges: readonly LineRange[] }
  /**
   * `platform: <what provides it>`: behaviour the hosting platform produces, which is in no file
   * of the source (R-24). `provider` is empty when nothing follows the colon.
   */
  | { readonly kind: 'platform'; readonly provider: string }
  /** Anything else. It names no place anybody can open. */
  | { readonly kind: 'unreadable' };

export const placeOf = (where: string): PathPlace => {
  const text = where.replace(/`/g, '').trim();
  const platform = /^platform\s*:\s*(.*)$/i.exec(text);
  if (platform !== null) return { kind: 'platform', provider: (platform[1] ?? '').trim() };
  if (parseMethod(`read ${text}`) === undefined) return { kind: 'unreadable' };
  const { file, ranges } = placeRead(text);
  return { kind: 'source', file, ranges };
};

/** What shows that a platform behaviour exists, read from a path's `evidence`. */
export type PlatformEvidence =
  /** A saved answer, named by file, which has to be in the port. */
  | { readonly kind: 'capture'; readonly file: string }
  /** Where the platform's own documentation describes the behaviour. */
  | { readonly kind: 'documented'; readonly where: string }
  /**
   * A person says the platform does this, and how they know, for behaviour nobody captured and no
   * documentation describes. Without it such a behaviour could not be listed, and dropped out of
   * the record unseen (R-24).
   */
  | { readonly kind: 'stated'; readonly who: string; readonly how: string }
  | { readonly kind: 'none' }
  /** Something is written, and it is none of the three forms. */
  | { readonly kind: 'unreadable' };

export const evidenceOf = (evidence: string): PlatformEvidence => {
  const text = evidence.replace(/`/g, '').trim();
  if (text === '') return { kind: 'none' };
  // A file name may hold spaces, so the capture is everything after the word.
  const capture = /^capture\s+(\S.*)$/i.exec(text);
  if (capture !== null) return { kind: 'capture', file: capture[1] ?? '' };
  const documented = /^documented\b[\s:]*(.*)$/i.exec(text);
  if (documented !== null && (documented[1] ?? '').trim() !== '') {
    return { kind: 'documented', where: (documented[1] ?? '').trim() };
  }
  // A name may hold no colon, so the person is everything before the first one.
  const stated = /^stated\s+by\b\s*(.*)$/i.exec(text);
  if (stated !== null) {
    const rest = stated[1] ?? '';
    const colon = rest.indexOf(':');
    return colon < 0
      ? { kind: 'stated', who: rest.trim(), how: '' }
      : { kind: 'stated', who: rest.slice(0, colon).trim(), how: rest.slice(colon + 1).trim() };
  }
  return { kind: 'unreadable' };
};

/** Every capture the platform paths of a contract cite, by file as written. */
export const capturesNamed = (paths: readonly SourcePath[]): readonly string[] => [
  ...new Set(
    paths.flatMap((p) => {
      const evidence = placeOf(p.where).kind === 'platform' ? evidenceOf(p.evidence) : { kind: 'none' as const };
      return evidence.kind === 'capture' ? [evidence.file] : [];
    }),
  ),
];

/**
 * The statement a platform path rests on, when only a person's word shows the behaviour exists
 * (R-24), or undefined for any other path.
 */
export const statementOf = (p: SourcePath): { readonly who: string; readonly how: string } | undefined => {
  if (placeOf(p.where).kind !== 'platform') return undefined;
  const evidence = evidenceOf(p.evidence);
  return evidence.kind === 'stated' ? { who: evidence.who, how: evidence.how } : undefined;
};

/**
 * Why no case may cover a stated path, and what to do instead. A case read from a note that
 * restates the statement passed as a check, and the gate counted a person's word as one (R-24).
 */
export const statedPathNoCase = (contract: string, id: string): string =>
  `Nothing in the port is evidence for a case of ${id}, a platform behaviour only a person's statement shows, so no case ` +
  `covers it. Mark it not covered with the person who decided that: \`speclift contract path ${contract} ${id} ` +
  `--not-covered "<the reason>" --who <name>\`. Once it is captured, withdraw it (\`speclift contract path ${contract} ${id} ` +
  `--withdraw "captured, listed again"\`), list it again with \`--evidence "capture <file>"\`, and record its case from the capture`;

/**
 * What clears a case that names a stated path. Marking the path not covered does not take it off
 * the case, and only a withdrawal takes a path off every case that names it (R-22).
 */
export const statedPathOnCase = (contract: string, id: string): string =>
  `Nothing in the port is evidence for a case of ${id}, a platform behaviour only a person's statement shows, so no case ` +
  `covers it, and marking it not covered does not take it off the case. Withdraw it, which takes it off every case that ` +
  `names it: \`speclift contract path ${contract} ${id} --withdraw "named by a case it cannot cover"\`. Then list it again with ` +
  `its statement and mark it not covered with the person who decided that, or, once it is captured, list it again with ` +
  `\`--evidence "capture <file>"\` and record its case from the capture`;

/** Every source file the paths of a contract name, as written. */
export const filesNamed = (paths: readonly SourcePath[]): readonly string[] => [
  ...new Set(
    paths.flatMap((p) => {
      const place = placeOf(p.where);
      return place.kind === 'source' ? [place.file] : [];
    }),
  ),
];

export type PathProblem = {
  readonly id: string;
  readonly message: string;
};

const WHERE_FORM =
  'Say where it is as `<file>:<lines>` in the source, with lines like 12, 12-30 or 12-30,44, or as ' +
  '`platform: <what provides it>` for behaviour the hosting platform produces';

const EVIDENCE_FORM =
  'Give `capture <file>`, a saved answer in the port, `documented <where the platform says so>`, or, where ' +
  'nobody captured it and nothing documents it, `stated by <person>: <how they know>`';

/**
 * What is wrong with a list of source paths, whatever covers them. `sourceLines` holds the number
 * of lines of each file found in the declared source, by its name as written; a file that is not
 * there has no entry. `captures` holds each capture a platform path cites that is in the port.
 */
export const pathProblems = (
  paths: readonly SourcePath[],
  sourceLines: Readonly<Record<string, number>>,
  captures: readonly string[] = [],
): readonly PathProblem[] => {
  const out: PathProblem[] = [];
  const seen = new Set<string>();
  for (const p of paths) {
    const id = p.id === '' ? '(unnamed)' : p.id;
    if (!isPathId(p.id)) {
      out.push({ id, message: `'${p.id}' is not a path id. Paths are numbered P-1, P-2 and so on, by \`speclift contract path\`` });
    }
    if (seen.has(p.id)) out.push({ id, message: 'is listed twice. A path id names one path' });
    seen.add(p.id);
    // A withdrawn path is on the list no longer, so where it pointed is not checked.
    if (isWithdrawn(p)) continue;
    if (p.what.trim() === '') {
      out.push({
        id,
        message:
          'does not say what the path is. One line: a branch taken or not taken, a loop with none ' +
          'or many, an exit, an error or catch path, a call into a dependency',
      });
    }
    const place = placeOf(p.where);
    switch (place.kind) {
      case 'unreadable':
        out.push({
          id,
          message:
            (p.where.trim() === '' ? 'does not say where the path is' : `is at '${p.where.trim()}', which names no place in the source`) +
            `. ${WHERE_FORM}`,
        });
        break;
      case 'platform': {
        if (place.provider === '') {
          out.push({ id, message: 'is a platform behaviour and does not say what provides it. Write `platform: <what provides it>`' });
        }
        const evidence = evidenceOf(p.evidence);
        switch (evidence.kind) {
          case 'none':
            out.push({
              id,
              message:
                'is a platform behaviour with no evidence that it exists. It is in no source file, so ' +
                `something has to show the platform does this. ${EVIDENCE_FORM}`,
            });
            break;
          case 'unreadable':
            out.push({ id, message: `gives '${p.evidence.trim()}' as its evidence, which is none of the forms. ${EVIDENCE_FORM}` });
            break;
          case 'capture':
            if (!captures.includes(evidence.file)) {
              out.push({
                id,
                message:
                  `cites the capture '${evidence.file}', which is not a file in the port. A capture is looked ` +
                  "for as written under the port's directory, under its record folder and under the source",
              });
            }
            break;
          case 'documented':
            break;
          case 'stated': {
            // Nothing in the port shows the behaviour, so only a person may say it exists (R-24).
            const not = notAPerson(evidence.who);
            if (not !== undefined) {
              out.push({
                id,
                message:
                  `is stated to exist by '${evidence.who}', who is not a named person` +
                  `${not === 'delegated' ? ': an agent or a delegation does not state it' : ''}. Nothing in the port shows ` +
                  'this behaviour, so only a person may say the platform does it. Write `stated by <person>: <how they know>`',
              });
            }
            if (!isReason(evidence.how)) {
              out.push({
                id,
                message:
                  'is stated to exist and does not say how the person knows it. Write `stated by <person>: <how they know>`, ' +
                  'such as where they saw the platform do it',
              });
            }
            break;
          }
          default: {
            const never: never = evidence;
            return never;
          }
        }
        break;
      }
      case 'source': {
        const count = sourceLines[place.file];
        if (count === undefined) {
          out.push({
            id,
            message:
              `is at '${place.file}', which is not a file in the declared source. A path nobody can open ` +
              'cannot be checked against the code',
          });
          break;
        }
        const bad = place.ranges.find((r) => r.from < 1 || r.to < r.from || r.to > count);
        if (bad !== undefined) {
          const named = bad.from === bad.to ? `line ${bad.from}` : `lines ${bad.from}-${bad.to}`;
          out.push({
            id,
            message:
              bad.to < bad.from
                ? `is at ${place.file}, ${named}, which run backwards`
                : `is at ${place.file}, ${named}, and the file has ${count} line(s), numbered from 1`,
          });
        }
        break;
      }
      default: {
        const never: never = place;
        return never;
      }
    }
  }
  return out;
};

/** Whether a case covers a listed path, and when none does, whether the list says why. */
export type PathState =
  | { readonly kind: 'covered' }
  /** No case names it, and the list gives the reason and who decided it, as written. */
  | { readonly kind: 'not-covered'; readonly reason: string; readonly decidedBy: string }
  /**
   * No case names it and no reason is given. `rejected` counts the cases that name it and were
   * rejected as broken detectors, which are not checks.
   */
  | { readonly kind: 'uncovered'; readonly rejected: number };

export type PathRow = {
  readonly path: SourcePath;
  readonly state: PathState;
};

/** A case that names a path its contract does not list. */
export type UnlistedPath = {
  /** The case, or where it is written when it is in a move's behaviour delta. */
  readonly case: string;
  readonly path: string;
  /** The case is held back and the seal is shut, so it is not named (R-75). */
  readonly sealed: boolean;
  /** The path was listed and then withdrawn. */
  readonly withdrawn: boolean;
};

export type ContractCoverage = {
  readonly contract: string;
  /** Its behaviour is verified, so it has to list its paths and cover each or say why not. */
  readonly verified: boolean;
  readonly rows: readonly PathRow[];
  readonly listed: number;
  /** Paths with a case. */
  readonly covered: number;
  readonly unlisted: readonly UnlistedPath[];
  /** Paths taken off the list, each with its reason. In no count. */
  readonly withdrawn: readonly SourcePath[];
};

/**
 * Whether a recorded case is a check at all: one whose every ledger row was rejected is a broken
 * detector, and covers nothing. A case not in the ledger yet counts, since nothing has tried it.
 */
const isRejected = (view: PortView, s: Scenario): boolean => {
  const rows = view.ledger.rows.filter(
    (r) =>
      !isOrphaned(r) &&
      (r.id === s.id || (r.source === (s.contract as string) && (r.id as string).split(':')[1] === s.slug)),
  );
  return rows.length > 0 && rows.every((r) => r.calibration === 'rejected');
};

/**
 * One contract's paths, each with what covers it. A path is covered when a live case of the
 * contract names it, held back or not, or when a case in the behaviour delta of a move still open
 * on the contract does: that is where a case found during a move is written until the move closes.
 * No case is named here, so a path covered only by a held-back case reads as covered and nothing
 * more (R-75).
 */
export const coverageOf = (view: PortView, contract: Contract): ContractCoverage => {
  const disposition = dispositionOf(view.project.scope, contract.id);
  const shut = isSealed(view.ledger) && !isOpen(view.ledger);
  const heldBack = new Set(
    view.ledger.rows.filter((r) => shut && r.partition === 'held-out').map((r) => r.id as string),
  );
  const live = contract.paths.filter((p) => !isWithdrawn(p));
  const withdrawn = new Set(contract.paths.filter(isWithdrawn).map((p) => p.id));
  const listed = new Set(live.map((p) => p.id));
  // A case cannot cover a path only a person's statement shows: nothing in the port is its evidence
  // (R-24). `declare` refuses such a case; here it counts for nothing.
  const stated = new Set(live.filter((p) => statementOf(p) !== undefined).map((p) => p.id));
  const naming = new Map<string, number>();
  const rejected = new Map<string, number>();
  const unlisted: UnlistedPath[] = [];
  const count = (into: Map<string, number>, id: string): void => {
    into.set(id, (into.get(id) ?? 0) + 1);
  };

  for (const s of scenariosFor(contract)) {
    const broken = isRejected(view, s);
    for (const id of s.paths) {
      if (!listed.has(id)) {
        unlisted.push({ case: s.id as string, path: id, sealed: heldBack.has(s.id as string), withdrawn: withdrawn.has(id) });
      }
      else if (!stated.has(id)) count(broken ? rejected : naming, id);
    }
  }
  for (const m of view.moves) {
    if (m.archived || m.move.contract !== contract.id || m.delta === undefined) continue;
    for (const s of [...m.delta.added, ...m.delta.modified].flatMap((r) => r.scenarios)) {
      for (const id of s.paths) {
        if (!listed.has(id)) {
          unlisted.push({
            case: `${s.id}, in the behaviour delta of move ${m.move.id}`,
            path: id,
            sealed: false,
            withdrawn: withdrawn.has(id),
          });
        } else if (!stated.has(id)) count(naming, id);
      }
    }
  }

  const rows = live.map((path): PathRow => ({
    path,
    state:
      (naming.get(path.id) ?? 0) > 0
        ? { kind: 'covered' }
        : path.notCovered.trim() !== ''
          ? { kind: 'not-covered', reason: path.notCovered.trim(), decidedBy: (path.decidedBy ?? '').trim() }
          : { kind: 'uncovered', rejected: rejected.get(path.id) ?? 0 },
  }));
  return {
    contract: contract.id as string,
    verified: disposition !== undefined && needsCheck(disposition),
    rows,
    listed: rows.length,
    covered: rows.filter((r) => r.state.kind === 'covered').length,
    unlisted,
    withdrawn: contract.paths.filter(isWithdrawn),
  };
};

/** A path no case covers, with the reason the list gives, empty when it gives none. */
export type UncoveredPath = {
  readonly contract: string;
  readonly id: string;
  readonly where: string;
  readonly what: string;
  readonly reason: string;
  /** Who decided it goes without a case, as written; empty when nobody is named. */
  readonly decidedBy: string;
  /** It was taken off the list, and `reason` says why. It is in no count. */
  readonly withdrawn: boolean;
  /** Who states the behaviour exists and how they know, for a stated platform path; empty otherwise. */
  readonly stated: string;
};

export type PortCoverage = {
  /** Every contract whose behaviour is verified, and any other that lists a path. */
  readonly contracts: readonly ContractCoverage[];
  readonly listed: number;
  readonly covered: number;
  /**
   * Every path with no case: not covered for a stated reason, with no reason, or withdrawn. A
   * withdrawn path is reported here so that taking a path off the list is as visible to whoever
   * decides the gate as leaving it uncovered (R-22).
   */
  readonly uncovered: readonly UncoveredPath[];
};

const uncoveredIn = (c: ContractCoverage): readonly UncoveredPath[] => [
  ...c.rows.flatMap((row): readonly UncoveredPath[] => {
    const statement = statementOf(row.path);
    const at = {
      contract: c.contract,
      id: row.path.id,
      where: row.path.where,
      what: row.path.what,
      withdrawn: false,
      stated: statement === undefined ? '' : `${statement.who}: ${statement.how}`,
    };
    switch (row.state.kind) {
      case 'covered':
        return [];
      case 'not-covered':
        return [{ ...at, reason: row.state.reason, decidedBy: row.state.decidedBy }];
      case 'uncovered':
        return [{ ...at, reason: '', decidedBy: '' }];
      default: {
        const never: never = row.state;
        return never;
      }
    }
  }),
  ...c.withdrawn.map((p) => ({
    contract: c.contract,
    id: p.id,
    where: p.where,
    what: p.what,
    reason: (p.withdrawn ?? '').trim(),
    decidedBy: '',
    withdrawn: true,
    stated: '',
  })),
];

/** Paths listed, paths with a case and paths left uncovered, per contract and for the port. */
export const pathCoverage = (view: PortView): PortCoverage => {
  const contracts = view.contracts
    .map((c) => coverageOf(view, c))
    .filter((c) => c.verified || c.listed > 0 || c.withdrawn.length > 0);
  return {
    contracts,
    listed: contracts.reduce((n, c) => n + c.listed, 0),
    covered: contracts.reduce((n, c) => n + c.covered, 0),
    uncovered: contracts.flatMap(uncoveredIn),
  };
};

/** One uncovered path as a line: which, where, what, and the reason given or that none is. */
export const describeUncovered = (u: UncoveredPath): string =>
  `${u.contract} ${u.id}, at ${u.where}: ${u.what.replace(/\.$/, '')}. ` +
  (u.withdrawn
    ? `Withdrawn from the list: ${u.reason}`
    : u.reason === ''
      ? 'No reason given'
      : `Not covered: ${u.reason.replace(/\.$/, '')}. ${u.decidedBy === '' ? 'Nobody is named as deciding it' : `Decided by ${u.decidedBy}`}`) +
  // Whoever decides the gate sees that the behaviour's existence rests on a person's word (R-24).
  (u.stated === '' ? '' : `. Only a statement shows it exists, by ${u.stated.replace(/\.$/, '')}`);
