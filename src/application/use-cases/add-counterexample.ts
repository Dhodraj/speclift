/**
 * Append a counterexample to the contract document, as a scenario, and put it on the ledger.
 *
 * The contract write is the only write this framework makes to a recorded artefact, and it
 * is an append. The ledger write is what makes the case reach the next brief: the brief shows
 * the bar, the bar is computed from the ledger, and a case with no ledger row is on no bar.
 * The counterexample the last attempt failed on is the one case the next attempt must read.
 */
import { saveLedger } from '../ledger-store.ts';
import {
  calibrate,
  contractId as asContractId,
  deriveCheckId,
  err,
  notFound,
  ok,
  scenariosFor,
  slugify,
  type CheckId,
  type PortError,
  type Requirement,
  type Result,
} from '../../domain/index.ts';
import { contractPath, readView } from '../read-view.ts';
import { syncChecks, type SyncDeps } from './sync-checks.ts';

export type CounterexampleInput = {
  readonly contract: string;
  readonly title: string;
  readonly when: string;
  readonly then: string;
  readonly attempt: number;
};

export const addCounterexample = (
  deps: SyncDeps,
  input: CounterexampleInput,
): Result<CheckId, PortError> => {
  const view = readView(deps);
  const id = asContractId(input.contract);
  const contract = view.contracts.find((c) => c.id === id);
  if (contract === undefined) {
    return err(notFound(`contract document for '${input.contract}'`));
  }

  const taken = new Set(scenariosFor(contract).map((s) => s.slug));
  let title = input.title;
  let slug = slugify(title);
  let n = 2;
  while (taken.has(slug)) {
    title = `${input.title} ${n}`;
    slug = slugify(title);
    n += 1;
  }

  const requirement: Requirement = {
    title,
    slug,
    statement: `The target SHALL agree with the source on this case. Found on attempt ${input.attempt}.`,
    scenarios: [
      {
        id: deriveCheckId(id, title),
        contract: id,
        requirement: title,
        title,
        slug,
        provenance: 'counterexample',
        source: '',
        evidence: '',
        paths: [],
        when: [input.when],
        then: [input.then],
        who: [],
        where: [],
        why: '',
        affects: [],
        bindings: [],
        mappings: [],
        blockedBy: [],
        deferredTo: [],
        supersedes: '',
        supersededBy: '',
        attempt: input.attempt,
      },
    ],
  };

  const path = contractPath(deps, input.contract);
  const text = deps.files.read(path);
  if (!text.ok) return text;

  const updated = deps.codec.appendToSection(
    text.value,
    'Counterexamples',
    deps.codec.encodeRequirement(requirement),
  );
  const saved = deps.files.write(path, updated);
  if (!saved.ok) return saved;

  const checkId = deriveCheckId(id, title);
  const synced = syncChecks(deps);
  if (!synced.ok) return synced;

  // Calibrated by construction. It exists because a verify step compared the port with the
  // source and they disagreed, which is the source side of the case being established.
  const after = readView(deps);
  const calibrated = calibrate(
    after.ledger,
    checkId,
    'calibrated',
    `found on attempt ${input.attempt}. A counterexample records a disagreement a verify ` +
      'step observed, so the comparison that found it is its calibration',
    after.project.version,
    {
      method: `verify attempt ${input.attempt}`,
      compared: `the target against the source, on attempt ${input.attempt}, which disagreed here`,
    },
  );
  if (!calibrated.ok) return calibrated;
  const ledgerSaved = saveLedger(deps, calibrated.value);
  if (!ledgerSaved.ok) return ledgerSaved;

  return ok(checkId);
};
