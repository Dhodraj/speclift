/** The checks a caller is allowed to see. Held-back access refuses while sealed. */
import {
  contractId as asContractId,
  list,
  summarise,
  type CheckRow,
  type CheckSummary,
  type ListFilter,
  type PortError,
  type Result,
} from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export type ListInput = {
  readonly contract?: string;
  readonly partition?: 'tuned' | 'held-out';
  readonly calibration?: 'uncalibrated' | 'calibrated' | 'rejected';
  readonly includeOrphaned?: boolean;
};

export const listChecks = (
  deps: ViewDeps,
  input: ListInput = {},
): Result<readonly CheckRow[], PortError> => {
  const view = readView(deps);
  const filter: ListFilter = {
    ...(input.contract === undefined ? {} : { contract: asContractId(input.contract) }),
    ...(input.partition === undefined ? {} : { partition: input.partition }),
    ...(input.calibration === undefined ? {} : { calibration: input.calibration }),
    ...(input.includeOrphaned === undefined ? {} : { includeOrphaned: input.includeOrphaned }),
  };
  return list(view.ledger, filter);
};

export const checkSummary = (deps: ViewDeps): CheckSummary => summarise(readView(deps).ledger);
