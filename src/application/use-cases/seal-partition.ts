/** Freeze the held-back partition. Calibration comes first and the ordering is forced. */
import { saveLedger } from '../ledger-store.ts';
import {
  decidedNotToHoldBack,
  err,
  flatMap,
  refused,
  seal,
  type Ledger,
  type PortError,
  type Project,
  type Result,
  type Seal,
} from '../../domain/index.ts';
import type { ArtefactCodec, Clock, FileStore, Hasher, Layout } from '../ports.ts';
import { readView } from '../read-view.ts';

export type SealDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
  readonly clock: Clock;
  readonly hash: Hasher;
};

/**
 * Why a port that does not use the held-back partition has nothing to seal or open (R-29),
 * or undefined when it uses one. The refusal names who decided that and why, so nobody takes
 * it for a fault and works round it.
 */
export const notHeldBack = (
  project: Project,
  ledger: Ledger,
  doing: 'seal' | 'open',
): PortError | undefined => {
  const decided = decidedNotToHoldBack(project, ledger);
  return decided === undefined
    ? undefined
    : refused(
        `this port does not use the held-back partition: ${decided.who} decided that, because ${decided.why}.`,
        `There is nothing to ${doing}: a port that holds no case back has every case on a bar and in a brief. ` +
          "To hold cases back, a person changes `used` under 'Held-back partition' in project.md and records the amendment. " +
          'Only cases no brief has shown can then be held back: those of a contract that has had a move stay tuned.',
      );
};

export const sealPartition = (deps: SealDeps): Result<Seal, PortError> => {
  const view = readView(deps);
  const unused = notHeldBack(view.project, view.ledger, 'seal');
  if (unused !== undefined) return err(unused);
  const sealed = seal(view.ledger, deps.clock.now(), (input) => deps.hash.digest(input));
  if (!sealed.ok) return sealed;
  return flatMap(
    saveLedger(deps, sealed.value),
    () => ({ ok: true as const, value: sealed.value.seal }),
  );
};
