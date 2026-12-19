/** Derive the whole port's state by reading the artefacts. */
import { derive, register, type PortStatus, type RegisterEntry } from '../../domain/index.ts';
import { readView, type ViewDeps } from '../read-view.ts';

export const reportStatus = (deps: ViewDeps): PortStatus => {
  const view = readView(deps);
  // One time per contract, from its latest closed move, as recorded when it was archived. A
  // file's modification time was used before, and every copy or checkout reset it.
  const latest = new Map<string, (typeof view.moves)[number]>();
  for (const m of [...view.moves].sort((a, b) => a.move.id.localeCompare(b.move.id))) {
    latest.set(m.move.contract as string, m);
  }
  const closed = [...latest.values()].filter((m) => m.archived);
  const times = closed
    .map((m) => Date.parse(m.move.closedAt))
    .filter((t) => Number.isFinite(t));
  return derive(view, { times, unrecorded: closed.length - times.length });
};

export const reportRegister = (deps: ViewDeps): readonly RegisterEntry[] =>
  register(readView(deps));

export const reportMappings = (deps: ViewDeps) => readView(deps).mappings;

export const reportDiscovery = (deps: ViewDeps) => readView(deps).discoveries;
