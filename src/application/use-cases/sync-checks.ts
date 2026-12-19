/**
 * Bring the ledger level with the contract documents. Level-triggered: the whole set of scenarios
 * is compared each time rather than the ledger being updated as a side effect.
 */
import { saveLedger } from '../ledger-store.ts';
import {
  flatMap,
  holdsCasesBack,
  map,
  scenariosFor,
  sync,
  type PortError,
  type Result,
  type SyncReport,
} from '../../domain/index.ts';
import type { ArtefactCodec, FileStore, Hasher, Layout } from '../ports.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type SyncDeps = ViewDeps & {
  readonly hash: Hasher;
};

export const syncChecks = (deps: SyncDeps): Result<SyncReport, PortError> => {
  const view = readView(deps);
  const salt =
    view.ledger.seal.salt === '' || /NEEDS/.test(view.ledger.seal.salt)
      ? `${view.project.name}-${view.project.source.pinnedAt || 'unpinned'}`
      : view.ledger.seal.salt;

  const report = sync({
    ledger: view.ledger,
    scenarios: view.contracts.flatMap(scenariosFor),
    salt,
    fraction: view.ledger.seal.fraction,
    owners: new Set(view.contracts.map((c) => c.id as string)),
    hash: (input) => deps.hash.digest(input),
    holdsBack: holdsCasesBack(view.project, view.ledger),
    shown: new Set(view.moves.map((m) => m.move.contract as string)),
  });

  return map(saveSyncReport(deps, report), () => report);
};

export const saveSyncReport = (
  deps: { readonly files: FileStore; readonly codec: ArtefactCodec; readonly layout: Layout },
  report: { readonly ledger: SyncReport['ledger'] },
): Result<void, PortError> =>
  flatMap(deps.files.makeDirectory(deps.layout.root), () =>
    saveLedger(deps, report.ledger),
  );
