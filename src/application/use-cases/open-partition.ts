/**
 * Open the held-back partition. Once, at the gate, and only when nothing blocks the gate.
 * Nothing prevents a second opening; the ledger records it and the pack reports it.
 */
import { saveLedger } from '../ledger-store.ts';
import {
  notAPerson,
  derive,
  err,
  flatMap,
  open,
  refused,
  type PortError,
  type Result,
  type Seal,
} from '../../domain/index.ts';
import type { ArtefactCodec, Clock, FileStore, Layout } from '../ports.ts';
import { readView } from '../read-view.ts';
import { notHeldBack } from './seal-partition.ts';

export type OpenDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
  readonly clock: Clock;
};

export const openPartition = (
  deps: OpenDeps,
  input: { readonly who: string; readonly why: string },
): Result<Seal, PortError> => {
  const view = readView(deps);
  const unused = notHeldBack(view.project, view.ledger, 'open');
  if (unused !== undefined) return err(unused);
  // Asked before anything else, so a placeholder is refused whatever else stands in the way.
  if (notAPerson(input.who) === 'nobody') {
    return err(refused('a name is required.', 'An opening with no name is not a record. Give it with --who.'));
  }
  // Opening is the one independent measurement and it happens once. Opened while something
  // still blocks the gate, it is spent on a port that cannot go through anyway, and after the
  // blockers are fixed it is just another tuned set.
  const blockers = derive(view, { times: [] }).blockers;
  if (blockers.length > 0) {
    return err(
      refused(
        `${blockers.length} thing(s) block the gate, starting with: ${blockers[0]}`,
        "Clear everything 'speclift status' lists as blocking first. The held-back set is " +
          'opened once, and only when the gate can actually be decided.',
      ),
    );
  }
  const opened = open(view.ledger, input.who, input.why, deps.clock.now());
  if (!opened.ok) return opened;
  return flatMap(
    saveLedger(deps, opened.value),
    () => ({ ok: true as const, value: opened.value.seal }),
  );
};
