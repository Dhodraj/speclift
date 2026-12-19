/** Contradictions between the recorded source behaviour and the target rules. */
import { conflicts, isUnresolved, type Conflict } from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export const reportConflicts = (deps: ViewDeps): readonly Conflict[] => conflicts(readView(deps));

export const unresolvedConflicts = (deps: ViewDeps): readonly Conflict[] =>
  reportConflicts(deps).filter(isUnresolved);
