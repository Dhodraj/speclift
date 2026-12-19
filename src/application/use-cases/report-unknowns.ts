import type { Unknown } from '../../domain/index.ts';
import { unknowns } from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export const reportUnknowns = (deps: ViewDeps): readonly Unknown[] => unknowns(readView(deps));
