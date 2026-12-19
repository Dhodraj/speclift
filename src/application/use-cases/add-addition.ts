/**
 * Declare something the target holds that no contract asked for, in `additions.md`, through the
 * codec (ADR-0003, R-92). A malformed entry is refused here. A reachable one or a capability is
 * recorded as declared, because the record says what is true, and `speclift validate` refuses it.
 */
import {
  additionProblems,
  contractId as asContractId,
  err,
  isAdditionKind,
  ok,
  refused,
  type Addition,
  type ContractId,
  type PortError,
  type Result,
} from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type AdditionInput = {
  readonly what: string;
  readonly kind: string;
  readonly why: string;
  /** `yes` or `no`, said outright: a default here would hide a capability. */
  readonly reachable: string;
  readonly slot: string;
  /** The contract whose move created it, or empty. */
  readonly move: string;
};

export const nextAdditionId = (additions: readonly Addition[]): string => {
  const used = additions.map((a) => Number(/^ADD-(\d+)$/.exec(a.id)?.[1])).filter(Number.isFinite);
  return `ADD-${(used.length === 0 ? 0 : Math.max(...used)) + 1}`;
};

export const addAddition = (deps: ViewDeps, input: AdditionInput): Result<Addition, PortError> => {
  if (!isAdditionKind(input.kind)) {
    return err(refused('--kind must be scaffolding, insertion-stub, double or capability.'));
  }
  const reachable = input.reachable.trim().toLowerCase();
  if (reachable !== 'yes' && reachable !== 'no') {
    return err(refused('say whether a caller can reach it, with --reachable yes or --reachable no.'));
  }
  const view = readView(deps);
  if (input.move.trim() !== '' && !view.contracts.some((c) => c.id === input.move.trim())) {
    return err(refused(`--move names '${input.move.trim()}', which is not a contract this port has.`));
  }
  const addition: Addition = {
    id: nextAdditionId(view.additions),
    what: input.what.trim(),
    kind: input.kind,
    why: input.why.trim(),
    reachable: reachable === 'yes',
    slot: input.slot.replace(/`/g, '').trim(),
    fromMove: (input.move.trim() === '' ? '' : asContractId(input.move.trim())) as ContractId | '',
  };

  // Everything the validator refuses about the entry's own form is refused before it is written.
  const slots = new Set(view.project.insertionPoints.map((p) => p.id));
  const malformed = additionProblems([addition], slots).filter(
    (p) => !/caller can reach|a capability the source/.test(p.message),
  );
  if (malformed.length > 0) return err(refused(`${malformed[0]!.message}.`));

  const saved = deps.files.write(deps.layout.additions, deps.codec.encodeAdditions([...view.additions, addition]));
  return saved.ok ? ok(addition) : saved;
};
