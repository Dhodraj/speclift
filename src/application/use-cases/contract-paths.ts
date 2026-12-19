/**
 * The source paths of a contract, written through the codec and never by hand (R-21, as
 * ADR-0003, R-92 has it for the rest of the record): list a path, mark one not covered with its reason,
 * and name a path on a case already recorded.
 */
import {
  contractId as asContractId,
  coverageOf,
  err,
  isOpen,
  isPathId,
  isSealed,
  isWithdrawn,
  notAPerson,
  nextPathId,
  notFound,
  ok,
  pathCoverage,
  pathProblems,
  placeOf,
  capturesNamed,
  filesNamed,
  refused,
  scenariosFor,
  slugify,
  statedPathNoCase,
  statementOf,
  type Contract,
  type ContractCoverage,
  type PortError,
  type Result,
  type SourcePath,
} from '../../domain/index.ts';
import { capturesFound, contractPath, readView, sourceLinesOf, type ViewDeps } from '../read-view.ts';

export type PathInput = {
  readonly contract: string;
  /** `<file>:<lines>` in the declared source, or `platform: <what provides it>` (R-24). */
  readonly where: string;
  /** What the path is, in one line. */
  readonly what: string;
  /**
   * For a platform path: `capture <file>`, `documented <where>` or `stated by <person>: <how they
   * know>`. Empty for a path in the source.
   */
  readonly evidence?: string;
  /** Why no case covers it, when it is listed as not covered. Empty otherwise. */
  readonly notCovered: string;
  /** Who decided it goes without a case, when it is listed as not covered (R-14, R-23). */
  readonly decidedBy?: string;
};

const blank = (s: string): boolean => s.trim() === '';

/**
 * Why the person named cannot decide that a path goes without a case, or undefined. A path with no
 * case is left out of what is built, so only a person decides it (R-14, R-23).
 */
const deciderProblem = (who: string, where: string, evidence: string): PortError | undefined => {
  const not = notAPerson(who);
  const stated = statementOf({ id: '', where, what: '', evidence, notCovered: '' }) !== undefined;
  return not === undefined
    ? undefined
    : refused(
        `marking a path not covered needs the name of the person who decided it, with --who${not === 'delegated' ? ': an agent or a delegation does not decide it' : ''}.`,
        'A path with no case is left out of what is built, since the brief carries cases and never paths. ' +
          (stated
            ? "Only a person's statement shows this behaviour, so it has nothing to record a case from: name the person who " +
              'decided it goes without one.'
            : 'Where nothing was ' +
              (placeOf(where).kind === 'platform'
                ? 'captured, record a case from what the platform documents instead'
                : 'captured, record a case read from its lines instead, with --provenance read') +
              ': a capture is a sample, and what it lacks still happens.'),
      );
};

/** A reason that stands where a reason should be and says nothing. */
const isPlaceholder = (s: string): boolean => /^(-|n\/?a|none|tbd|tbc|todo|\?+|<[^>]*>)$/i.test(s.trim());

const find = (deps: ViewDeps, name: string): Result<Contract, PortError> => {
  const contract = readView(deps).contracts.find((c) => c.id === asContractId(name));
  return contract === undefined ? err(notFound(`contract document for '${name}'`)) : ok(contract);
};

const save = (deps: ViewDeps, contract: string, paths: readonly SourcePath[]): Result<void, PortError> => {
  const path = contractPath(deps, contract);
  const text = deps.files.read(path);
  if (!text.ok) return text;
  return deps.files.write(path, deps.codec.writePaths(text.value, paths));
};

/** List one more path through the source for a contract. It takes the next id, `P-n`. */
export const addPath = (deps: ViewDeps, input: PathInput): Result<SourcePath, PortError> => {
  const found = find(deps, input.contract);
  if (!found.ok) return found;
  const contract = found.value;
  if (blank(input.where) || blank(input.what)) {
    return err(
      refused(
        'a source path needs --where and --what.',
        '--where is `<file>:<lines>` in the source; --what is one line saying what the path is: a branch taken ' +
          'or not taken, a loop with none or many, an exit, an error or catch path, a call into a dependency.',
      ),
    );
  }
  if (!blank(input.notCovered) && isPlaceholder(input.notCovered)) {
    return err(refused(`'${input.notCovered.trim()}' is not a reason.`, 'Say why no case covers the path.'));
  }
  if (blank(input.notCovered) && !blank(input.decidedBy ?? '')) {
    return err(refused('--who names who decided a path goes without a case, so it goes with --not-covered.'));
  }
  const decider = blank(input.notCovered) ? undefined : deciderProblem(input.decidedBy ?? '', input.where, input.evidence ?? '');
  if (decider !== undefined) return err(decider);
  const path: SourcePath = {
    id: nextPathId(contract.paths),
    where: input.where.replace(/`/g, '').trim(),
    what: input.what.trim(),
    evidence: (input.evidence ?? '').replace(/`/g, '').trim(),
    notCovered: input.notCovered.trim(),
    ...(blank(input.notCovered) ? {} : { decidedBy: (input.decidedBy ?? '').trim() }),
  };
  if (path.evidence !== '' && placeOf(path.where).kind !== 'platform') {
    return err(
      refused(
        '--evidence is for a path the platform provides, written --where "platform: <what provides it>".',
        'A path in the source names its file and lines, which are its evidence.',
      ),
    );
  }
  const same = contract.paths.find((p) => !isWithdrawn(p) && p.where === path.where && p.what === path.what);
  if (same !== undefined) {
    return err(refused(`'${contract.id}' already lists that path, as ${same.id}.`));
  }
  // The place has to be there when it is listed, as it has to be whenever the list is validated.
  const view = readView(deps);
  const lines = sourceLinesOf(deps, view.project.source.path, filesNamed([path]));
  const captures = capturesFound(deps, view.project.source.path, capturesNamed([path]));
  const problem = pathProblems([path], lines, captures)[0];
  if (problem !== undefined) {
    const source = view.project.source.path.replace(/`/g, '').trim();
    return err(
      refused(
        `the path ${problem.message}.`,
        placeOf(path.where).kind === 'source'
          ? `The file is looked for in the declared source, ${source === '' ? 'which project.md does not declare' : source}. ` +
            'A source declared as one file, such as a WSDL, is named by its file name or as written from the port\'s directory.'
          : undefined,
      ),
    );
  }
  const saved = save(deps, input.contract, [...contract.paths, path]);
  return saved.ok ? ok(path) : saved;
};

/** Say why no case covers a listed path. A path a case names is covered, and takes no reason. */
export const markNotCovered = (
  deps: ViewDeps,
  contractName: string,
  id: string,
  reason: string,
  who = '',
): Result<SourcePath, PortError> => {
  const found = find(deps, contractName);
  if (!found.ok) return found;
  const contract = found.value;
  const path = contract.paths.find((p) => p.id === id.trim() && !isWithdrawn(p));
  if (path === undefined) {
    return err(notFound(`source path '${id}' in '${contractName}'`, `\`speclift contract paths ${contractName}\` lists them.`));
  }
  if (blank(reason) || isPlaceholder(reason)) {
    return err(
      refused(
        'marking a path not covered needs the reason, with --not-covered.',
        'Whoever decides the gate reads it, so say what stops a case being recorded for the path.',
      ),
    );
  }
  const decider = deciderProblem(who, path.where, path.evidence);
  if (decider !== undefined) return err(decider);
  const row = coverageOf(readView(deps), contract).rows.find((r) => r.path.id === path.id);
  if (row?.state.kind === 'covered') {
    return err(
      refused(
        `${path.id} is named by a case, so it is covered.`,
        'A path is marked not covered only when no case names it.',
      ),
    );
  }
  const marked: SourcePath = { ...path, notCovered: reason.trim(), decidedBy: who.trim() };
  const saved = save(deps, contractName, contract.paths.map((p) => (p.id === marked.id ? marked : p)));
  return saved.ok ? ok(marked) : saved;
};

/**
 * Take a path off the list, with the reason (R-22): it was listed in error, twice, or on the
 * wrong contract. Its row stays, so its id is never given again, and it is reported with its
 * reason wherever uncovered paths are. Every live case that named it stops naming it.
 */
export const withdrawPath = (
  deps: ViewDeps,
  contractName: string,
  id: string,
  reason: string,
): Result<{ readonly path: SourcePath; readonly cases: readonly string[]; readonly heldBack: number }, PortError> => {
  const found = find(deps, contractName);
  if (!found.ok) return found;
  const contract = found.value;
  const path = contract.paths.find((p) => p.id === id.trim());
  if (path === undefined) {
    return err(notFound(`source path '${id}' in '${contractName}'`, `\`speclift contract paths ${contractName}\` lists them.`));
  }
  if (isWithdrawn(path)) return err(refused(`${path.id} is already withdrawn: ${path.withdrawn ?? ''}`));
  if (blank(reason) || isPlaceholder(reason)) {
    return err(
      refused(
        'withdrawing a path needs the reason, with --withdraw.',
        'Whoever decides the gate reads it beside the uncovered paths, so say why the path is not one: ' +
          'listed twice, on the wrong contract, or not a path the source takes.',
      ),
    );
  }
  const file = contractPath(deps, contractName);
  const text = deps.files.read(file);
  if (!text.ok) return text;
  const naming = scenariosFor(contract).filter((s) => s.paths.includes(path.id));
  const unnamed = naming.reduce(
    (doc, s) => deps.codec.setScenarioPaths(doc, s.slug, s.paths.filter((p) => p !== path.id)),
    text.value,
  );
  const withdrawn: SourcePath = { ...path, withdrawn: reason.trim() };
  const saved = deps.files.write(
    file,
    deps.codec.writePaths(unnamed, contract.paths.map((p) => (p.id === withdrawn.id ? withdrawn : p))),
  );
  if (!saved.ok) return saved;
  // A held-back case is not named while the seal is shut, here as everywhere (R-75).
  const { ledger } = readView(deps);
  const shut = isSealed(ledger) && !isOpen(ledger);
  const held = new Set(ledger.rows.filter((r) => shut && r.partition === 'held-out').map((r) => r.id as string));
  const ids = naming.map((s) => s.id as string);
  return ok({ path: withdrawn, cases: ids.filter((c) => !held.has(c)), heldBack: ids.filter((c) => held.has(c)).length });
};

/**
 * Name a listed path on a case the contract already holds, by writing the path's id into the
 * case's `PATHS` label. The case is given as its check id, its title or its slug.
 */
export const namePathOnCase = (
  deps: ViewDeps,
  contractName: string,
  id: string,
  caseName: string,
): Result<{ readonly path: string; readonly case: string; readonly paths: readonly string[] }, PortError> => {
  const found = find(deps, contractName);
  if (!found.ok) return found;
  const contract = found.value;
  const pathId = id.trim();
  if (!isPathId(pathId) || contract.paths.every((p) => p.id !== pathId || isWithdrawn(p))) {
    return err(notFound(`source path '${id}' in '${contractName}'`, `\`speclift contract paths ${contractName}\` lists them.`));
  }
  if (contract.paths.some((p) => p.id === pathId && !isWithdrawn(p) && statementOf(p) !== undefined)) {
    return err(refused(`a case cannot name ${pathId}. ${statedPathNoCase(contractName, pathId)}.`));
  }
  const wanted = caseName.trim();
  const slug = slugify(wanted.startsWith(`${contract.id}:`) ? wanted.slice(contract.id.length + 1) : wanted);
  const scenario = scenariosFor(contract).find((s) => s.slug === slug);
  if (scenario === undefined) {
    return err(
      refused(
        `'${contractName}' has no live case '${caseName}'.`,
        'Give the case by its check id, such as <contract>:<slug>, or by its title.',
      ),
    );
  }
  const paths = [...new Set([...scenario.paths, pathId])];
  const file = contractPath(deps, contractName);
  const text = deps.files.read(file);
  if (!text.ok) return text;
  const saved = deps.files.write(file, deps.codec.setScenarioPaths(text.value, scenario.slug, paths));
  return saved.ok ? ok({ path: pathId, case: scenario.id as string, paths }) : saved;
};

/** Each contract's paths with what covers each, for one contract or for every one that lists any. */
export const reportPaths = (deps: ViewDeps, contractName = ''): Result<readonly ContractCoverage[], PortError> => {
  const view = readView(deps);
  if (contractName === '') return ok(pathCoverage(view).contracts);
  const contract = view.contracts.find((c) => c.id === asContractId(contractName));
  return contract === undefined
    ? err(notFound(`contract document for '${contractName}'`))
    : ok([coverageOf(view, contract)]);
};
