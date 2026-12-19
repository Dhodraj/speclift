/**
 * Substrate is ported before the contracts that depend on it (R-35, R-45). A substrate is
 * ported as a contract of the same id, moved by its own move, so whether it is ported is whether
 * that move closed and its closure still holds. The rule was in the commands alone, and
 * `speclift move new` opened a dependent's move with its substrate unbuilt; an agent that read the
 * command stopped, and one that did not would have built the substrate inside the dependent's move.
 */
import { closuresTakenBack } from './amendment/index.ts';
import type { MoveState } from './move/index.ts';
import { dispositionOf, type Priority } from './project/index.ts';
import { currentMove, type PortView } from './view.ts';

/** Why a substrate a contract depends on stops that contract's move. */
export type SubstrateWait =
  /** It moves and its move is not closed: `state` is the move's state, or `not started`. */
  | { readonly kind: 'not-ported'; readonly substrate: string; readonly state: Exclude<MoveState, 'closed' | 'escalated'> | 'not started' }
  /** Its move escalated. A person decides what happens to it before anything builds on it. */
  | { readonly kind: 'escalated'; readonly substrate: string; readonly move: string }
  /** Its move closed, and an amendment since names it, so the closure no longer holds. */
  | { readonly kind: 'taken-back'; readonly substrate: string; readonly move: string }
  /** It has a contract document and is in no scope list, so nothing says it moves. */
  | { readonly kind: 'unlisted'; readonly substrate: string }
  /** No contract document holds it and it is in no scope list, so nothing ports it. */
  | { readonly kind: 'no-contract'; readonly substrate: string };

/**
 * Why one substrate is not ported, or undefined when it is, or has nothing to port: one the
 * scope lists under Stays, Superseded or Deleted waits for nothing. One listed under Moves with
 * no document is refused by the scope rule already, so it is not reported twice.
 */
export const waitFor = (view: PortView, substrate: string): SubstrateWait | undefined => {
  const disposition = dispositionOf(view.project.scope, substrate as never);
  if (disposition !== undefined && disposition !== 'moves') return undefined;
  const documented = view.contracts.some((c) => (c.id as string) === substrate);
  if (!documented) return disposition === undefined ? { kind: 'no-contract', substrate } : undefined;
  if (disposition === undefined) return { kind: 'unlisted', substrate };
  const entry = currentMove(view.moves, substrate);
  if (entry === undefined) return { kind: 'not-ported', substrate, state: 'not started' };
  const { state } = entry.move;
  switch (state) {
    case 'escalated':
      return { kind: 'escalated', substrate, move: entry.move.id };
    case 'closed': {
      const back = closuresTakenBack(view.amendments, [
        { move: entry.move.id, contract: substrate, closedAgainst: entry.move.closedAgainst },
      ]);
      return back.length > 0 ? { kind: 'taken-back', substrate, move: entry.move.id } : undefined;
    }
    case 'proposed':
    case 'planned':
    case 'building':
    case 'verified':
      return { kind: 'not-ported', substrate, state };
    default: {
      const never: never = state;
      return never;
    }
  }
};

/** Every substrate a contract depends on that is not ported, in the order the contract lists them. */
export const substrateWaits = (view: PortView, contract: string): readonly SubstrateWait[] => {
  const own = view.contracts.find((c) => (c.id as string) === contract);
  if (own === undefined) return [];
  return [...new Set(own.dependsOnSubstrate.map((s) => s as string))]
    .filter((id) => id !== contract)
    .map((id) => waitFor(view, id))
    .filter((w): w is SubstrateWait => w !== undefined);
};

/** A wait, as the sentence a refusal opens with. */
export const describeWait = (contract: string, w: SubstrateWait): string => {
  const lead = `'${contract}' depends on substrate '${w.substrate}'`;
  switch (w.kind) {
    case 'not-ported':
      return `${lead}, which moves and is not ported: ${w.state === 'not started' ? 'it has no move yet' : `its move is ${w.state}`}`;
    case 'escalated':
      return `${lead}, whose move ${w.move} escalated`;
    case 'taken-back':
      return `${lead}, whose move ${w.move} closed, and an amendment since names it, so the closure no longer holds`;
    case 'unlisted':
      return `${lead}, which has a contract document and is in no scope list, so nothing says it moves`;
    case 'no-contract':
      return `${lead}, which no contract document holds and no scope list names, so nothing ports it`;
    default: {
      const never: never = w;
      return never;
    }
  }
};

/** What to do about a wait, as the second half of a refusal. */
export const remedyFor = (w: SubstrateWait): string => {
  const first = 'Substrate is ported before its dependents';
  switch (w.kind) {
    case 'not-ported':
      return w.state === 'not started'
        ? `${first}: \`speclift move new ${w.substrate}\` first, and this move once that one is archived.`
        : `${first}: finish and archive the move of '${w.substrate}' first, and start this one once it is archived.`;
    case 'escalated':
      return `${first}. A person decides what happens to '${w.substrate}'; then \`speclift move new ${w.substrate}\` starts its next move.`;
    case 'taken-back':
      return `${first}: \`speclift move new ${w.substrate}\` moves it again, against the declaration as it is now.`;
    case 'unlisted':
      return `${first}: list '${w.substrate}' under Moves in project.md, then \`speclift move new ${w.substrate}\`.`;
    case 'no-contract':
      return (
        `${first}: add it with \`speclift contract add ${w.substrate}\` and list it under Moves, so its move goes first, ` +
        'or list it under Stays when the source keeps it.'
      );
    default: {
      const never: never = w;
      return never;
    }
  }
};

/**
 * Substrate dependencies that go round: each contract waits for the next, so none can move. Each
 * cycle once, as the contracts in it, starting from the one that sorts first.
 */
export const substrateCycles = (view: PortView): readonly (readonly string[])[] => {
  const edges = new Map(
    view.contracts.map((c) => [c.id as string, c.dependsOnSubstrate.map((s) => s as string).filter((s) => s !== (c.id as string))]),
  );
  const found = new Map<string, readonly string[]>();
  const walk = (at: string, path: readonly string[]): void => {
    const loop = path.indexOf(at);
    if (loop >= 0) {
      const cycle = path.slice(loop);
      const start = cycle.indexOf([...cycle].sort()[0]!);
      const ordered = [...cycle.slice(start), ...cycle.slice(0, start)];
      found.set(ordered.join(' '), ordered);
      return;
    }
    for (const next of edges.get(at) ?? []) walk(next, [...path, at]);
  };
  for (const id of edges.keys()) walk(id, []);
  return [...found.values()];
};

/** What is proposed after the prioritised contract, when a substrate is proposed in its place. */
export type NextAction =
  /** No move yet, or a new move is what it needs: `speclift move new`. */
  | 'new'
  /** Its move is open: work in it and archive it. */
  | 'continue'
  /** Its move escalated: a person decides, then a new move. */
  | 'decide'
  /** The declaration does not port it yet: add it as a contract under Moves, or list it under Stays. */
  | 'declare';

export type NextMove = {
  readonly contract: string;
  readonly why: string;
  /** The prioritised entry's position, as `speclift next` has always reported it (ADR-0004, R-31, R-33, R-34). */
  readonly position: number;
  readonly action: NextAction;
  /** The prioritised contract that waits, when a substrate is proposed in its place. */
  readonly waitsFor?: string;
};

const actionOf = (w: SubstrateWait): NextAction => {
  switch (w.kind) {
    case 'not-ported':
      return w.state === 'not started' ? 'new' : 'continue';
    case 'escalated':
      return 'decide';
    case 'taken-back':
      return 'new';
    case 'unlisted':
    case 'no-contract':
      return 'declare';
    default: {
      const never: never = w;
      return never;
    }
  }
};

/**
 * What to move next: the prioritised contract, or, when it waits for substrate, the substrate it
 * waits for, followed down to one that waits for nothing (R-35, R-45). A cycle is reported as one,
 * since nothing in it can move until a person breaks it.
 */
export const nextMove = (view: PortView, prioritised: Priority | undefined): NextMove | undefined => {
  if (prioritised === undefined) return undefined;
  const top = prioritised.contract as string;
  const chain = [top];
  const first = substrateWaits(view, top)[0];
  if (first === undefined) return { contract: top, why: prioritised.why, position: prioritised.position, action: 'new' };
  let wait: SubstrateWait = first;
  for (;;) {
    if (chain.includes(wait.substrate)) {
      return {
        contract: wait.substrate,
        why: `substrate dependencies go round: ${[...chain, wait.substrate].join(' waits for ')}. Nothing in it can move until a person breaks the cycle in the declaration`,
        position: prioritised.position,
        action: 'declare',
        waitsFor: top,
      };
    }
    chain.push(wait.substrate);
    const deeper = actionOf(wait) === 'declare' ? undefined : substrateWaits(view, wait.substrate)[0];
    if (deeper === undefined) break;
    wait = deeper;
  }
  return {
    contract: wait.substrate,
    why: `substrate of '${chain[chain.length - 2]}'${chain.length > 2 ? `, on the way to '${top}'` : ''}, which waits for it. Substrate is ported before its dependents`,
    position: prioritised.position,
    action: actionOf(wait),
    waitsFor: top,
  };
};
