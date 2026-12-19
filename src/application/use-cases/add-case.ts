/**
 * Record a case the source was found to do, between moves, through the codec rather than by
 * editing a contract by hand (ADR-0003, R-92). A case found while a move is open goes in that move's
 * behaviour delta instead, so it is reviewed when the move closes.
 */
import {
  contractId as asContractId,
  contractIds,
  deriveCheckId,
  err,
  isDiscoverySource,
  isWithdrawn,
  isProvenance,
  mayProbe,
  PROBE_HEADING,
  probeAllowanceProblems,
  standingAllowance,
  notFound,
  ok,
  parseMethod,
  refused,
  requirementsOf,
  scenariosOf,
  slugify,
  statedPathNoCase,
  statementOf,
  type BehaviourSection,
  type CheckId,
  type DiscoverySource,
  type PortError,
  type Requirement,
  type Result,
  type Scenario,
} from '../../domain/index.ts';
import { contractPath, readView } from '../read-view.ts';
import { syncChecks, type SyncDeps } from './sync-checks.ts';

export type CaseInput = {
  readonly contract: string;
  /** The requirement the case belongs to. A new one needs `statement`. */
  readonly requirement: string;
  readonly statement: string;
  /** Record under Unnamed behaviour rather than Recorded behaviour, for a new requirement. */
  readonly unnamed: boolean;
  readonly title: string;
  readonly provenance: string;
  readonly source: string;
  readonly evidence: string;
  readonly when: string;
  readonly then: string;
  readonly who: string;
  readonly where: string;
  readonly why: string;
  readonly affects: readonly string[];
  readonly mappings: readonly string[];
  /** Contracts the case waits to be built with, so it is checked on their bars (R-30). */
  readonly deferredTo?: readonly string[];
  /** The source paths the case covers, by id, as the contract lists them (R-21). */
  readonly paths?: readonly string[];
};

const blank = (s: string): boolean => s.trim() === '';

export const addCase = (deps: SyncDeps, input: CaseInput): Result<CheckId, PortError> => {
  const view = readView(deps);
  const id = asContractId(input.contract);
  const contract = view.contracts.find((c) => c.id === id);
  if (contract === undefined) return err(notFound(`contract document for '${input.contract}'`));

  if ([input.requirement, input.title, input.when, input.then].some(blank)) {
    return err(refused('a case needs --requirement, --title, --when and --then.'));
  }
  if (!isProvenance(input.provenance) || input.provenance === 'counterexample') {
    return err(
      refused(
        `--provenance must be observed, probed or read, not '${input.provenance}'.`,
        'A counterexample is recorded by `speclift counterexample`, which a verify step runs.',
      ),
    );
  }
  if (blank(input.evidence)) {
    return err(
      refused(
        'say where the case was seen, with --evidence: a capture file, `<file>:<lines>` in the ' +
          'source, or the log entry.',
        'A case nobody can find the evidence for again cannot be calibrated.',
      ),
    );
  }
  if (input.provenance === 'read' && parseMethod(`read ${input.evidence.trim()}`) === undefined) {
    return err(refused(`a case read from the source names the lines: --evidence "<file>:<lines>", not '${input.evidence.trim()}'.`));
  }
  const source = input.source.trim().toLowerCase().replace(/\s+/g, '-');
  if (input.provenance !== 'read' && !isDiscoverySource(source)) {
    return err(
      refused(
        `an ${input.provenance} case names the discovery source it came from, with --source.`,
        'Run `speclift discovery ladder` for the twenty, or use `other`.',
      ),
    );
  }
  if (source !== '' && !isDiscoverySource(source)) {
    return err(refused(`'${input.source}' is not a discovery source. Run \`speclift discovery ladder\`.`));
  }
  // A case recorded from a probe has to fall inside the declared probe allowance (R-18).
  const known = contractIds(view);
  if ((input.provenance === 'probed' || source === 'probe') && !mayProbe(view.project, known, id)) {
    const allowance = standingAllowance(view.project, known);
    // A declared allowance that does not stand says what is wrong with it, so it can be put right.
    const problems = probeAllowanceProblems(view.project.probeAllowance, known);
    return err(
      refused(
        allowance !== undefined
          ? `the probe allowance does not name '${id}'. It allows probes for ${allowance.contracts.join(', ')}.`
          : problems.length === 0
            ? 'the declaration holds no probe allowance that stands, so no probed case is accepted.'
            : `the probe allowance in the declaration does not stand, so no probed case is accepted: it ${problems[0]}.`,
        `A named person declares what may be sent in project.md, under '${PROBE_HEADING}'. \`speclift status\` shows it.`,
      ),
    );
  }

  const paths = [...new Set((input.paths ?? []).map((p) => p.trim()).filter((p) => p !== ''))];
  const unlisted = paths.find((p) => contract.paths.every((listed) => listed.id !== p));
  if (unlisted !== undefined) {
    return err(
      refused(
        `'${unlisted}' is not a source path of '${id}'.`,
        `\`speclift contract paths ${id}\` lists them. List the path first with \`speclift contract path ${id} --where <file>:<lines> --what "..."\`.`,
      ),
    );
  }
  // A path only a person's statement shows has nothing in the port to record a case from (R-24).
  const stated = paths.find((p) => contract.paths.some((listed) => listed.id === p && !isWithdrawn(listed) && statementOf(listed) !== undefined));
  if (stated !== undefined) return err(refused(`a case cannot name ${stated}. ${statedPathNoCase(id, stated)}.`));

  // A case added under an open move would move that move's bar while it is being built to.
  const open = view.moves.find(
    (m) => m.move.contract === id && !m.archived && m.move.state !== 'escalated',
  );
  if (open !== undefined) {
    return err(
      refused(
        `move ${open.move.id} is open on '${id}'.`,
        'A case found during a move goes in its behaviour-delta.md under ADDED Requirements, ' +
          'so it is reviewed when the move closes.',
      ),
    );
  }

  const slug = slugify(input.title);
  // Superseded readings too: a title once used is an id the record already holds.
  if (scenariosOf(requirementsOf(contract)).some((s) => s.slug === slug)) {
    return err(
      refused(
        `'${id}' already has a case titled '${input.title}'.`,
        'A check id is taken from its title and has to be unique in the contract. Name the case for what it shows.',
      ),
    );
  }

  const sections: readonly BehaviourSection[] = ['Recorded behaviour', 'Unnamed behaviour'];
  const home = sections.find((s) =>
    contract.sections[s].some((r) => r.title.trim() === input.requirement.trim()),
  );
  if (home !== undefined && !blank(input.statement)) {
    return err(
      refused(
        `'${input.requirement}' is already a requirement, so it keeps its statement.`,
        'Leave out --statement, or correct the statement in a move\'s behaviour delta.',
      ),
    );
  }
  if (home === undefined && blank(input.statement)) {
    return err(
      refused(
        `'${id}' has no requirement '${input.requirement}'.`,
        'A new requirement needs --statement, one SHALL sentence saying what the source does.',
      ),
    );
  }

  const title = input.title.trim();
  const scenario: Scenario = {
    id: deriveCheckId(id, title),
    contract: id,
    requirement: input.requirement.trim(),
    title,
    slug,
    provenance: input.provenance,
    source: source as DiscoverySource | '',
    evidence: input.evidence.trim(),
    paths,
    when: [input.when.trim()],
    then: [input.then.trim()],
    who: blank(input.who) ? [] : [input.who.trim()],
    where: blank(input.where) ? [] : [input.where.trim()],
    // `unknown` is a real answer, and the honest one when nobody said.
    why: blank(input.why) ? 'unknown' : input.why.trim(),
    affects: input.affects,
    bindings: [],
    mappings: input.mappings,
    blockedBy: [],
    deferredTo: input.deferredTo ?? [],
    supersedes: '',
    supersededBy: '',
    attempt: 0,
  };

  const path = contractPath(deps, id);
  const text = deps.files.read(path);
  if (!text.ok) return text;
  const updated =
    home !== undefined
      ? deps.codec.appendToSection(text.value, `Requirement: ${scenario.requirement}`, deps.codec.encodeScenario(scenario))
      : deps.codec.appendToSection(
          text.value,
          input.unnamed ? 'Unnamed behaviour' : 'Recorded behaviour',
          deps.codec.encodeRequirement({
            title: scenario.requirement,
            slug: slugify(scenario.requirement),
            statement: input.statement.trim(),
            scenarios: [scenario],
          } satisfies Requirement),
        );
  const saved = deps.files.write(path, updated);
  if (!saved.ok) return saved;

  const synced = syncChecks(deps);
  return synced.ok ? ok(scenario.id) : synced;
};
