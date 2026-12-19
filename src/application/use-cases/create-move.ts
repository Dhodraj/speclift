/** Create the next move: one contract, its brief, plan, tasks, evidence and delta. */
import {
  contractId as asContractId,
  describeWait,
  remedyFor,
  substrateWaits,
  dispositionOf,
  gapTasks,
  isEmpty,
  err,
  notFound,
  ok,
  openDecisionsFor,
  refused,
  type PortError,
  type Result,
} from '../../domain/index.ts';
import { name as oracleName } from '../../domain/oracle/index.ts';
import type { TemplateStore } from '../ports.ts';
import { readView } from '../read-view.ts';
import { buildBrief, type BriefDeps } from './build-brief.ts';

export type CreateMoveDeps = BriefDeps & {
  readonly templates: TemplateStore;
};

/** Moves are numbered so the order they were chosen in survives. */
const nextNumber = (deps: CreateMoveDeps): string => {
  const open = deps.files.listDirectories(deps.layout.moves);
  const done = deps.files.listDirectories(deps.layout.archive);
  const used = [...(open.ok ? open.value : []), ...(done.ok ? done.value : [])]
    .map((n) => Number.parseInt(n.slice(0, 3), 10))
    .filter((n) => Number.isFinite(n));
  return String((used.length === 0 ? 0 : Math.max(...used)) + 1).padStart(3, '0');
};

export const createMove = (
  deps: CreateMoveDeps,
  contractName: string,
  force: boolean,
): Result<string, PortError> => {
  const view = readView(deps);
  const id = asContractId(contractName);

  if (dispositionOf(view.project.scope, id) !== 'moves') {
    return err(
      refused(
        `'${contractName}' is not in the moves list in project.md.`,
        'Amend and approve the scope first: what moves is a decision, not a side effect ' +
          'of starting work.',
      ),
    );
  }
  const contract = view.contracts.find((c) => c.id === id);
  if (contract === undefined) return err(notFound(`contract document for '${contractName}'`));

  // One open move per contract. A second one splits the attempts, the budget and the behaviour
  // delta between two directories, and status follows only the later. An isolated agent ran
  // `speclift move new` twice on one contract and was given both (R-44). An escalated move is
  // the exception: it is never archived, and the next move of the contract replaces it.
  const underWay = view.moves.find((m) => !m.archived && m.move.contract === id && m.move.state !== 'escalated');
  if (underWay !== undefined) {
    return err(
      refused(
        `'${contractName}' already has an open move, ${underWay.move.id}, which is ${underWay.move.state}.`,
        `Work in that one: \`speclift move next ${underWay.move.id}\` starts its next attempt from a clean brief, ` +
          `\`speclift move brief ${contractName} --write\` writes its brief again when the declaration changed under it, ` +
          `and \`speclift archive ${underWay.move.id}\` closes it once it is verified. A contract has one open move at a time.`,
      ),
    );
  }

  // Substrate is ported before its dependents (R-35, R-45). Built inside a dependent's
  // move, it would be changed by a move that was not its own.
  const waiting = substrateWaits(view, contractName)[0];
  if (waiting !== undefined) return err(refused(`${describeWait(contractName, waiting)}.`, remedyFor(waiting)));

  const open = openDecisionsFor(view, contractName);
  if (open.length > 0) {
    return err(
      refused(
        `${open.length} open decision(s) bear on '${contractName}', starting with ` +
          `${open[0]?.where}: ${open[0]?.message}.`,
        'Settle them first. A move started on an unfinished declaration builds to a decision ' +
          'nobody made.',
      ),
    );
  }

  const number = nextNumber(deps);
  const dir = deps.files.join(deps.layout.moves, `${number}-${contractName}`);
  const made = deps.files.makeDirectory(dir);
  if (!made.ok) return made;

  const brief = buildBrief(deps, contractName, 1, number);
  if (!brief.ok) return brief;

  const values = {
    contract: contract.name === '' ? contractName : contract.name,
    number,
    attempt: '1',
    oracle_class: String(contract.oracleClass),
    oracle_meaning: oracleName(contract.oracleClass),
  };

  const wrote = deps.files.writeNew(deps.files.join(dir, 'brief.md'), brief.value, force);
  if (!wrote.ok) return wrote;

  const gaps = gapTasks(contract.gaps);
  const filled = {
    ...values,
    gaps:
      gaps.length === 0
        ? '_None. An agent builds all of this._'
        : gaps.join('\n'),
  };

  for (const [file, template] of [
    ['plan.md', 'move-plan.md'],
    ['tasks.md', 'move-tasks.md'],
    ['evidence.md', 'move-evidence.md'],
    ['behaviour-delta.md', 'behaviour-delta.md'],
  ] as const) {
    const text = deps.templates.read(template);
    if (!text.ok) return text;
    const result = deps.files.writeNew(
      deps.files.join(dir, file),
      deps.codec.fill(text.value, filled),
      force,
    );
    if (!result.ok) return result;
  }

  // An escalated move is never archived, so its behaviour delta is never folded in. What it
  // learned about the source is carried into the next move of the contract instead of lost.
  const escalated = view.moves
    .filter((m) => !m.archived && m.move.contract === id && m.move.state === 'escalated')
    .sort((a, b) => a.move.id.localeCompare(b.move.id))
    .at(-1);
  if (escalated?.delta !== undefined && !isEmpty(escalated.delta)) {
    const from = deps.files.read(
      deps.files.join(deps.layout.moves, escalated.move.id, 'behaviour-delta.md'),
    );
    if (from.ok) {
      const carried = deps.files.write(deps.files.join(dir, 'behaviour-delta.md'), from.value);
      if (!carried.ok) return carried;
      // Left behind, the same cases would be checked twice: once in each move.
      const empty = deps.templates.read('behaviour-delta.md');
      if (!empty.ok) return empty;
      const cleared = deps.files.write(
        deps.files.join(deps.layout.moves, escalated.move.id, 'behaviour-delta.md'),
        `> Carried into move ${number}-${contractName}, which now holds it.\n\n` +
          deps.codec.fill(empty.value, filled),
      );
      if (!cleared.ok) return cleared;
    }
  }

  return ok(dir);
};
