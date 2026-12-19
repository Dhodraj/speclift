import { createHash } from 'node:crypto';
/**
 * The codec: markdown in, domain values out, and back again. The only place that knows the
 * artefact format.
 */
import type { ArtefactCodec, Config, Decoded, MoveSource } from '../../application/ports.ts';
import {
  isRetiredAttestation,
  BEHAVIOUR_SECTIONS,
  contractId as asContractId,
  checkId as asCheckId,
  deriveCheckId,
  error,
  isDiscoverySource,
  isProvenance,
  isDependencyDisposition,
  isSourceIdentity,
  parseAuthorship,
  parseSeam,
  substrateId as asSubstrateId,
  warning,
  type Attempt,
  type BehaviourSection,
  type CheckRow,
  type Contract,
  type ContractId,
  type Delta,
  type Diagnostic,
  type Ledger,
  type Move,
  type Opening,
  type Project,
  type DiscoverySource,
  type Provenance,
  type Requirement,
  type Removal,
  type Scenario,
  type SourcePath,
  PATHS_HEADING,
  type ScopeEntry,
  type Seal,
  isAdditionKind,
  isAmendmentKind,
  isOutcome,
  isQuestionStatus,
  type Question,
  isBasis,
  isConcern,
  type ConfidenceRecord,
  type CaseResult,
  type ResultKind,
  NOTHING,
  saysNothing,
  isAssumptionKind,
  isCoverage,
  isEvolutionKind,
  isFenceKind,
  parseDiscoverySource,
  EVOLUTION_KINDS,
  BASELINE_HEADING,
  type BaselineTaken,
  HELD_BACK_HEADING,
  type HeldBackUse,
  PROBE_HEADING,
  type ProbeAllowance,
  KIND_DEMAND,
  placesAllowed,
  targetIsDeclared,
  type Addition,
  type Amendment,
  type DeclaredTargets,
  type EvolvabilityTarget,
  type AmendmentKind,
  type AmendmentLog,
  type Binding,
  type Coverage,
  type Discovery,
  type DiscoveryAttempt,
  type Disposition,
  type Evolvability,
  type Gap,
  type Mapping,
  type Measure,
  type Reconciliation,
  type EvolutionKind,
} from '../../domain/index.ts';
import {
  ATTESTATIONS_HEADING,
  deriveState,
  isAttester,
  parseOutcome,
  MOVE_RULE,
  type WrittenAttestation,
} from '../../domain/move/index.ts';
import {
  isSmokeResult,
  MANDATE_HEADING,
  type MandateSection,
  type SmokeRun,
  type StagingDoc,
} from '../../domain/mandate/index.ts';
import { isRuleVerdict, type RuleRow, type RuleVerdict } from '../../domain/check/rule-calibration.ts';
import type { Stage } from '../../domain/stage.ts';
import { isOracleClass, type OracleClass } from '../../domain/oracle/index.ts';
import { EMPTY_SEAL } from '../../domain/check/check.ts';
import * as m from './primitives.ts';

/**
 * Which stage each project section comes into force at. The source and the mandate are needed to
 * assess.
 */
const PROJECT_SECTION_STAGE: Readonly<Record<string, Stage>> = {
  Source: 'assess',
  'Source identity': 'assess',
  'Why, and what done means': 'assess',
  'Immovable dependencies': 'assess',
  Target: 'declare',
  Scope: 'declare',
  Priority: 'declare',
  'Structural rules': 'declare',
  'Insertion points': 'declare',
  'Fidelity floor': 'declare',
  Acceptance: 'declare',
  'Declared breaks': 'declare',
  Substrate: 'declare',
};

const PROJECT_SECTIONS = Object.keys(PROJECT_SECTION_STAGE);

/** An open decision belongs to the stage of the section it sits in. */
const stageOfDecision = (text: string, decision: string): Stage => {
  for (const section of PROJECT_SECTIONS) {
    const content = m.contentOf(text, section);
    if (content.includes(decision.slice(0, 40))) {
      return PROJECT_SECTION_STAGE[section] ?? 'declare';
    }
  }
  return 'declare';
};

// `Bindings` is not among them: the template says to delete the section when there is one
// obvious surface, and a contract that did was refused for it (R-13).
const CONTRACT_SECTIONS = [
  'Boundary',
  'Authorship',
  ...BEHAVIOUR_SECTIONS,
  'Decisions',
];

/** `## Authorship` holds one `### Gap: id` per reserved region. */
const decodeGaps = (text: string): readonly Gap[] =>
  (m.find(text, 'Authorship')?.children ?? [])
    .filter((child) => /^Gap:\s*/i.test(child.title))
    .map((child) => {
      const f = m.fields(child.content);
      return {
        id: child.title.replace(/^Gap:\s*/i, '').trim(),
        what: m.isUnanswered(f['what'] ?? '') ? '' : (f['what'] ?? ''),
        why: m.isUnanswered(f['why'] ?? '') ? '' : (f['why'] ?? ''),
        sourceRefs: m.isUnanswered(f['source'] ?? '') ? [] : csv(f['source'] ?? ''),
        mappings: csv(f['mappings'] ?? ''),
      };
    });

/** `## Bindings` holds one `### Binding: id` per wire surface. */
const decodeBindings = (text: string): readonly Binding[] =>
  (m.find(text, 'Bindings')?.children ?? [])
    .filter((child) => /^Binding:\s*/i.test(child.title))
    .map((child) => {
      const f = m.fields(child.content);
      return {
        id: child.title.replace(/^Binding:\s*/i, '').trim(),
        protocol: m.isUnanswered(f['protocol'] ?? '') ? '' : (f['protocol'] ?? ''),
        published: /^y(es)?|true$/i.test(f['published'] ?? ''),
        compare: csv(f['compare'] ?? ''),
        note: m.isUnanswered(f['note'] ?? '') ? '' : (f['note'] ?? ''),
      };
    });

const RULE_HEADERS = ['rule', 'verdict', 'note'];

const LEDGER_HEADERS = [
  'check',
  'contract',
  'source',
  'provenance',
  'partition',
  'calibration',
  'note',
  'calibrated against',
  'method',
  'compared',
  'batch',
];

/** A free-text cell, with any pipe escaped so the table keeps its columns. */
const textCell = (value: string): string => value.replace(/(?<!\\)\|/g, '\\|');
const fromTextCell = (cell: string | undefined): string => fromCell(cell).replace(/\\\|/g, '|');

const oracleClassOf = (text: string): OracleClass => {
  const n = Number.parseInt(text.trim().charAt(0), 10);
  return isOracleClass(n) ? n : 3;
};

/** The id an entry begins with. `id: reason` is a natural way to write one, so a colon ends it too. */
const firstWord = (value: string): string => (value.trim().split(/[\s,(]/)[0] ?? '').replace(/:+$/, '');

/**
 * What an empty value is written as, in a table cell or a field.
 *
 * A blank table cell does not survive every renderer, so empty is written as `-`. Every
 * write of it has to be read back as empty, and three times it was not: a field was
 * written as `-` and decoded as the literal string. These two are the only place either
 * direction is spelled, so a write and its read cannot drift apart.
 */
const EMPTY_CELL = '-';
const toCell = (value: string): string => (value === '' ? EMPTY_CELL : value);
const fromCell = (cell: string | undefined): string =>
  cell === undefined || cell === EMPTY_CELL ? '' : cell;

const csv = (value: string): readonly string[] =>
  value
    .split(',')
    .map((s) => s.replace(/`/g, '').trim())
    .filter((s) => s !== '' && !/^(none|n\/a)$/i.test(s));

// scenarios ----------------------------------------------------------------

/** Told about a label the decoder could not use, so the caller can raise a diagnostic. */
type NoteBadLabel = (scenarioTitle: string, message: string) => void;

const decodeRequirements = (
  sections: readonly m.Section[],
  contract: ContractId,
  note: NoteBadLabel = () => undefined,
): readonly Requirement[] => {
  const out: Requirement[] = [];
  for (const section of sections) {
    const reqMatch = /^Requirement:\s*(.+)$/i.exec(section.title);
    if (reqMatch === null) continue;
    const title = reqMatch[1]!.trim();
    const scenarios: Scenario[] = [];

    for (const child of section.children) {
      const scenMatch = /^Scenario:\s*(.+)$/i.exec(child.title);
      if (scenMatch === null) continue;
      const scenarioTitle = scenMatch[1]!.trim();
      const found = m.labels(child.content);
      const raw = (found.get('PROVENANCE')?.[0] ?? '').toLowerCase().trim();
      const provenance: Provenance = isProvenance(raw) ? raw : 'read';
      const rawSource = (found.get('SOURCE')?.[0] ?? '').trim();
      // A misspelt source would otherwise fall back to `read` and quietly lower the
      // ceiling, which is the one thing this field exists to stop.
      if (rawSource !== '' && !isDiscoverySource(rawSource.toLowerCase().replace(/\s+/g, '-'))) {
        note(
          scenarioTitle,
          `SOURCE '${rawSource}' is not a discovery source, so it was dropped and the ` +
            'ceiling it would have set is not being enforced. Run `speclift discovery ladder` ' +
            'for the twenty, or use `other` and say what it was in the note',
        );
      }

      scenarios.push({
        id: deriveCheckId(contract, scenarioTitle),
        contract,
        requirement: title,
        title: scenarioTitle,
        slug: m.slugify(scenarioTitle),
        provenance,
        source: isDiscoverySource(rawSource.toLowerCase().replace(/\s+/g, '-'))
          ? (rawSource.toLowerCase().replace(/\s+/g, '-') as DiscoverySource)
          : '',
        evidence: (found.get('EVIDENCE')?.[0] ?? '').trim(),
        // The template's `[...]` stands where the ids go and is not a list of them: read as ids,
        // it gave three refusals about paths nobody named on every fresh contract (R-21).
        paths: /^\[.*\]$/.test((found.get('PATHS')?.[0] ?? '').trim()) ? [] : csv(found.get('PATHS')?.[0] ?? ''),
        when: found.get('WHEN') ?? [],
        then: found.get('THEN') ?? [],
        who: found.get('WHO') ?? [],
        where: found.get('WHERE') ?? [],
        why: (found.get('WHY')?.[0] ?? '').trim(),
        affects: csv(found.get('AFFECTS')?.[0] ?? ''),
        bindings: csv(found.get('BINDINGS')?.[0] ?? ''),
        mappings: csv(found.get('MAPPINGS')?.[0] ?? ''),
        blockedBy: csv(found.get('BLOCKED BY')?.[0] ?? ''),
        deferredTo: csv((found.get('DEFERRED TO')?.[0] ?? '').replace(/`/g, '')),
        // Backticks are stripped because every template writes the id as `code`, and a
        // reference that fails on its own documented spelling is the parser's fault.
        supersedes: (found.get('SUPERSEDES')?.[0] ?? '').replace(/`/g, '').trim(),
        supersededBy: (found.get('SUPERSEDED BY')?.[0] ?? '').trim(),
        attempt: Number.parseInt(found.get('ATTEMPT')?.[0] ?? '0', 10) || 0,
      });
    }

    out.push({ title, slug: m.slugify(title), statement: section.body.trim(), scenarios });
  }
  return out;
};

const encodeScenario = (s: Scenario): string => {
  const lines = [`#### Scenario: ${s.title}`, '', `- **PROVENANCE** ${s.provenance}`];
  if (s.source !== '') lines.push(`- **SOURCE** ${s.source}`);
  if (s.evidence !== '') lines.push(`- **EVIDENCE** ${s.evidence}`);
  if (s.paths.length > 0) lines.push(`- **PATHS** ${s.paths.join(', ')}`);
  for (const w of s.when) lines.push(`- **WHEN** ${w}`);
  for (const t of s.then) lines.push(`- **THEN** ${t}`);
  for (const w of s.who) lines.push(`- **WHO** ${w}`);
  for (const w of s.where) lines.push(`- **WHERE** ${w}`);
  if (s.why !== '') lines.push(`- **WHY** ${s.why}`);
  if (s.affects.length > 0) lines.push(`- **AFFECTS** ${s.affects.join(', ')}`);
  if (s.bindings.length > 0) lines.push(`- **BINDINGS** ${s.bindings.join(', ')}`);
  if (s.mappings.length > 0) lines.push(`- **MAPPINGS** ${s.mappings.join(', ')}`);
  if (s.blockedBy.length > 0) lines.push(`- **BLOCKED BY** ${s.blockedBy.join(', ')}`);
  if (s.deferredTo.length > 0) lines.push(`- **DEFERRED TO** ${s.deferredTo.join(', ')}`);
  if (s.supersedes !== '') lines.push(`- **SUPERSEDES** ${s.supersedes}`);
  if (s.supersededBy !== '') lines.push(`- **SUPERSEDED BY** ${s.supersededBy}`);
  if (s.attempt !== 0) lines.push(`- **ATTEMPT** ${s.attempt}`);
  return lines.join('\n');
};

// source paths --------------------------------------------------------------

/** `## Source paths` in a contract document: one row per path, written only by the CLI (R-21). */
const PATH_HEADERS = ['id', 'where', 'what', 'evidence', 'not covered'];

const PATHS_NOTE = [
  '> Written by `speclift contract path`, never by hand. One row per path through the source for this',
  '> contract: a branch taken or not taken, a loop with none or many, an exit, an error or catch',
  '> path, a call into a dependency. `where` is `<file>:<lines>` in the source, the file\'s own name',
  '> when the source is one file. What the hosting platform answers and no source file holds is a',
  '> path too: `where` is `platform: <what provides it>`, and `evidence` is `capture <file>`,',
  '> `documented <where the platform says so>` or `stated by <person>: <how they know>`. A scenario',
  '> names the paths it covers with `PATHS`, never a stated one. `speclift validate` refuses a path no',
  '> live case names, unless `not covered` says why none does and `decided by` names the person who',
  '> decided it.',
];

/** Read by column name, so a table written with its columns in another order is still read. */
const decodePaths = (text: string): readonly SourcePath[] => {
  const table = m.parseTable(m.contentOf(text, PATHS_HEADING));
  if (table === undefined) return [];
  const at = (name: string): number => table.headers.findIndex((h) => h.trim().toLowerCase() === name);
  const column = {
    id: at('id'),
    where: at('where'),
    what: at('what'),
    evidence: at('evidence'),
    notCovered: at('not covered'),
    decidedBy: at('decided by'),
    withdrawn: at('withdrawn'),
  };
  const read = (cells: readonly string[], index: number): string =>
    index < 0 ? '' : fromTextCell(cells[index]).trim();
  return table.rows
    .map((cells) => ({
      id: read(cells, column.id).replace(/`/g, ''),
      where: read(cells, column.where).replace(/`/g, ''),
      what: read(cells, column.what),
      // A section with no such column has every path is in the source.
      evidence: read(cells, column.evidence).replace(/`/g, ''),
      notCovered: read(cells, column.notCovered),
      // Written only once a path is marked not covered with who decided it (R-14, R-23).
      ...(read(cells, column.decidedBy) === '' ? {} : { decidedBy: read(cells, column.decidedBy) }),
      // The column is written only once a path has been withdrawn (R-22).
      ...(read(cells, column.withdrawn) === '' ? {} : { withdrawn: read(cells, column.withdrawn) }),
    }))
    .filter((p) => p.id !== '' || p.where !== '' || p.what !== '');
};

/** The contract document with its `## Source paths` section holding these paths and nothing else. */
const writePaths = (text: string, paths: readonly SourcePath[]): string =>
  m.setSection(
    text,
    PATHS_HEADING,
    [
      ...PATHS_NOTE,
      '',
      ((): string => {
        // The optional columns are written only when a path uses them, so a table that has
        // never needed them reads as it always did.
        const decided = paths.some((p) => (p.decidedBy ?? '') !== '');
        const withdrawn = paths.some((p) => (p.withdrawn ?? '') !== '');
        return m.renderTable(
          [...PATH_HEADERS, ...(decided ? ['decided by'] : []), ...(withdrawn ? ['withdrawn'] : [])],
          paths.map((p) => [
            p.id,
            cell(p.where),
            cell(p.what),
            cell(p.evidence),
            cell(p.notCovered),
            ...(decided ? [cell(p.decidedBy ?? '')] : []),
            ...(withdrawn ? [cell(p.withdrawn ?? '')] : []),
          ]),
        );
      })(),
    ].join('\n'),
    'Recorded behaviour',
  );

/**
 * The contract document with one scenario's `PATHS` label set to these ids. A label already
 * there is replaced, with any lines that continued it.
 */
const setScenarioPaths = (text: string, scenarioSlug: string, paths: readonly string[]): string => {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => {
    const found = /^####\s+Scenario:\s*(.+)$/.exec(line);
    return found !== null && m.slugify(found[1]!.trim()) === scenarioSlug;
  });
  if (start === -1) return text;
  const next = lines.findIndex((line, i) => i > start && /^#{1,4}\s/.test(line));
  const end = next === -1 ? lines.length : next;
  const kept: string[] = [];
  let dropping = false;
  for (const line of lines.slice(start, end)) {
    if (/^\s*[-*]\s+\*\*PATHS\*\*/.test(line)) {
      dropping = true;
      continue;
    }
    if (dropping && line.trim() !== '' && !/^\s*[-*]\s/.test(line)) continue;
    dropping = false;
    kept.push(line);
  }
  while (kept.length > 0 && (kept[kept.length - 1] as string).trim() === '') kept.pop();
  // With no path left to name, the label goes.
  const label = paths.length === 0 ? [] : [`- **PATHS** ${paths.join(', ')}`];
  return [...lines.slice(0, start), ...kept, ...label, '', ...lines.slice(end)].join('\n');
};

// project ------------------------------------------------------------------

/**
 * Who decided a scope entry: the name after `Decided by`, where those words begin a sentence or
 * a clause, after punctuation. Read anywhere in the reason, "to be decided by the engineer" and
 * "not decided by anyone" each named a decider (R-10). A short title before the name, such
 * as `Dr.`, is part of it.
 */
const decider = (reason: string): string =>
  (/(?:^|[.;,!?:)*_]\s*|\s[-\u2013]\s+)[*_]*Decided by:?\s+((?:[A-Z][a-z]{0,3}\.\s+)?[^.;*_]+)/i.exec(reason)?.[1] ?? '').trim();

/** A bullet beginning `none` declares the list empty on purpose. */
const DECLARED_EMPTY = /^none\b/i;

const decodeScope = (text: string): Project['scope'] => {
  const section = m.find(text, 'Scope');
  const entries: Record<Disposition, ScopeEntry[]> = {
    moves: [],
    stays: [],
    deleted: [],
    superseded: [],
  };
  const declaredEmpty: Disposition[] = [];

  for (const disposition of ['moves', 'stays', 'deleted', 'superseded'] as const) {
    const child = section?.children.find((c) => c.slug === disposition);
    for (const item of child === undefined ? [] : m.bullets(child.content)) {
      const plain = item.replace(/`/g, '');
      const id = firstWord(plain);
      if (m.isUnanswered(id)) continue;
      if (DECLARED_EMPTY.test(plain)) {
        if (!declaredEmpty.includes(disposition)) declaredEmpty.push(disposition);
        continue;
      }
      const reason = plain.slice(id.length).replace(/^[\s:\u2014-]+/, '').trim();
      entries[disposition].push({
        id: asContractId(id),
        reason,
        survives: [...reason.matchAll(/\bDM-\d+\b/g)].map((mm) => mm[0]),
        replacedBy: [...reason.matchAll(/replaced by ([\w,\s]+)/gi)]
          .flatMap((mm) => csv(mm[1] ?? ''))
          .map(asContractId),
        decidedBy: decider(reason),
      });
    }
  }
  return { entries, declaredEmpty };
};

/**
 * `## Held-back partition`: whether cases are held back (R-29). A port with no such
 * section, or no `used` field in it, uses the partition, as every port did before the section.
 */
const decodeHeldBack = (text: string): HeldBackUse => {
  const f = m.fields(m.contentOf(text, HELD_BACK_HEADING));
  const used = (f['used'] ?? '').replace(/`/g, '').trim();
  // An unanswered marker is refused as an open decision, so it is not reported twice.
  if (used === '' || m.isUnanswered(used) || /^yes\b/i.test(used)) return { kind: 'used' };
  if (!/^no\b/i.test(used)) return { kind: 'unreadable', text: used };
  // A template's `<...>` and a bare `-` stand where an answer should be, and are not one.
  const field = (k: string): string => {
    const value = (f[k] ?? '').trim();
    return m.isUnanswered(value) || value === '-' || /^<[^>]*>$/.test(value) ? '' : value;
  };
  return { kind: 'not-used', signed: field('signed'), why: field('why') };
};

/**
 * `## Evolvability baseline`: whether the baseline was taken on the source (R-41). A port
 * with no such section, or no `taken` field in it, is expected to have one, as every port was
 * before the section.
 */
const decodeBaselineTaken = (text: string): BaselineTaken => {
  const f = m.fields(m.contentOf(text, BASELINE_HEADING));
  const taken = (f['taken'] ?? '').replace(/`/g, '').trim();
  // An unanswered marker is refused as an open decision, so it is not reported twice.
  if (taken === '' || m.isUnanswered(taken) || /^yes\b/i.test(taken)) return { kind: 'taken' };
  // `no` as a person writes it: `no`, `none`, `not taken`, `never taken`, `not measured`. The
  // field was `/^no\b/`, which read `no baseline` as an answer and refused `none`.
  if (!/^(no\b|none\b|not\s|never\s)/i.test(taken)) return { kind: 'unreadable', text: taken };
  // A template's `<...>` and a bare `-` stand where an answer should be, and are not one.
  const field = (k: string): string => {
    const value = (f[k] ?? '').trim();
    return m.isUnanswered(value) || value === '-' || /^<[^>]*>$/.test(value) ? '' : value;
  };
  return { kind: 'not-taken', signed: field('signed'), why: field('why'), instead: field('instead') };
};

/**
 * `## Probe allowance`: what may be sent to the source (R-18). A port with no such section,
 * or with `- allowed: no` and none of the allowance's fields, declares none.
 */
const decodeProbeAllowance = (text: string): ProbeAllowance => {
  const f = m.fields(m.contentOf(text, PROBE_HEADING));
  // A template's `<...>` and a bare `-` stand where an answer should be, and are not one.
  const field = (k: string): string => {
    const value = (f[k] ?? '').trim();
    return m.isUnanswered(value) || value === '-' || /^<[^>]*>$/.test(value) ? '' : value;
  };
  const written = ['address', 'may-send', 'never-send', 'contracts', 'approved-by'].filter((k) => f[k] !== undefined);
  const allowed = field('allowed').replace(/`/g, '').trim();
  // `allowed: no` beside an allowance is two answers. Neither is taken: nothing may be sent
  // until the section says one thing (R-18).
  if (/^no\b/i.test(allowed)) {
    return written.length === 0
      ? { kind: 'none' }
      : {
          kind: 'unreadable',
          problem:
            `says \`- allowed: no\` and also writes ${written.map((k) => `\`${k.replace(/-/g, ' ')}\``).join(', ')}. ` +
            'That is two answers, so nothing may be sent. To allow probing, take the `allowed` line out; to allow none, take the others out',
        };
  }
  if (allowed !== '' && !/^yes\b/i.test(allowed)) {
    return {
      kind: 'unreadable',
      problem: `'${allowed}' is neither yes nor no. Write \`- allowed: no\`, or the five lines of an allowance`,
    };
  }
  if (written.length === 0 && allowed === '') return { kind: 'none' };
  return {
    kind: 'declared',
    address: field('address'),
    maySend: field('may-send'),
    neverSend: field('never-send'),
    contracts: csv(field('contracts')),
    approvedBy: field('approved-by'),
  };
};

const decodeProject = (text: string): Decoded<Project> => {
  const diagnostics: Diagnostic[] = [];

  if (text.trim() === '') {
    diagnostics.push(error('assess', 'project.md', "missing. Run 'speclift init' first"));
  } else {
    for (const section of PROJECT_SECTIONS) {
      if (!m.has(text, section)) {
        diagnostics.push(
          error(PROJECT_SECTION_STAGE[section] ?? 'declare', `project.md#${section}`, 'section missing'),
        );
      }
    }
    for (const open of m.openDecisions(text)) {
      diagnostics.push(
        error(
          stageOfDecision(text, open),
          'project.md',
          `decision still open: ${open}. The framework refuses rather than choosing a ` +
            'default, because a default nobody made is a behaviour change nobody reviewed',
        ),
      );
    }
  }

  const sourceFields = m.fields(m.contentOf(text, 'Source'));
  const targetFields = m.fields(m.contentOf(text, 'Target'));
  for (const [key, value] of [
    ['path', sourceFields['path'] ?? ''],
    ['pinned at', sourceFields['pinned-at'] ?? ''],
    ['frozen', sourceFields['frozen'] ?? ''],
  ] as const) {
    if (value === '' || m.isUnanswered(value)) {
      diagnostics.push(error('assess', 'project.md#Source', `${key} is required`));
    }
  }
  if ((targetFields['path'] ?? '') === '') {
    diagnostics.push(error('declare', 'project.md#Target', 'path is required'));
  }
  if ((targetFields['architecture'] ?? '') === '') {
    diagnostics.push(
      error(
        'declare',
        'project.md#Target',
        'architecture is required. It is the one input this framework does not contain, ' +
          'and the briefs and the structural rules are both derived from it',
      ),
    );
  }

  const invariantSection = m.find(text, 'Structural rules');
  const invariants = (invariantSection?.children ?? []).map((child) => {
    const f = m.fields(child.content);
    const how = f['how-checked'] ?? '';
    return {
      id: child.title.split(/[\s:]/)[0] ?? child.title,
      statement: m.isUnanswered(f['statement'] ?? '') ? '' : (f['statement'] ?? ''),
      howChecked: m.isUnanswered(how) ? '' : how,
      forbids: m.isUnanswered(f['forbids'] ?? '') ? '' : (f['forbids'] ?? ''),
    };
  });

  const substrate = (m.find(text, 'Substrate')?.children ?? []).map((child) => {
    const f = m.fields(child.content);
    const reason = f['why'] ?? f['reason'] ?? '';
    return {
      id: asSubstrateId(firstWord(child.title.replace(/`/g, ''))),
      name: child.title.replace(/`/g, '').trim(),
      reason: m.isUnanswered(reason) ? '' : reason,
      version: Number.parseInt(f['version'] ?? '1', 10) || 1,
    };
  });

  const declaredBreaks = (m.find(text, 'Declared breaks')?.children ?? [])
    .map((child) => {
      const f = m.fields(child.content);
      return {
        id: child.title.split(/[\s:]/)[0] ?? child.title,
        contract: asContractId((f['contract'] ?? '').replace(/`/g, '').trim()),
        what: f['what'] ?? '',
        why: f['why'] ?? '',
        expect: f['expect'] ?? '',
        addresses: csv(f['addresses'] ?? ''),
        breaches: csv(f['breaches'] ?? ''),
        covers: csv(f['covers'] ?? ''),
        signed: m.isUnanswered(f['signed'] ?? '') ? '' : (f['signed'] ?? '').trim(),
      };
    })
    .filter(
      (b) =>
        !m.isUnanswered(b.id) && !m.isUnanswered(b.contract) && !m.isUnanswered(b.what),
    );

  const numbered = (section: string, prefix: RegExp): readonly { id: string; body: string }[] =>
    (m.find(text, section)?.children ?? [])
      .filter((child) => prefix.test(child.title))
      .map((child) => ({ id: child.title.split(/[\s:]/)[0] ?? child.title, body: child.content }));

  const doneCriteria = numbered('Why, and what done means', /^DM-\d+/i).map((c) => ({
    id: c.id,
    statement: m.isUnanswered(m.fields(c.body)['statement'] ?? '')
      ? ''
      : (m.fields(c.body)['statement'] ?? ''),
  }));

  // `## Evolvability targets` is a table, because it is four numbers and a reason each.
  const evolvabilityTargets: readonly EvolvabilityTarget[] = (
    m.parseTable(m.contentOf(text, 'Evolvability targets'))?.rows ?? []
  )
    .filter((cells) => isEvolutionKind((cells[0] ?? '').trim()))
    .filter((cells) => !m.isUnanswered(cells[1] ?? ''))
    .map((cells) => ({
      kind: (cells[0] ?? '').trim(),
      places: Number.parseInt(cells[1] ?? '', 10),
      why: cells[2] ?? '',
      signed: m.isUnanswered(cells[3] ?? '') ? '' : (cells[3] ?? '').trim(),
    }))
    .filter((t) => Number.isInteger(t.places));

  const insertionPoints = numbered('Insertion points', /^SLOT-/i).map((c) => {
    const f = m.fields(c.body);
    const field = (k: string): string => (m.isUnanswered(f[k] ?? '') ? '' : (f[k] ?? ''));
    return {
      id: c.id,
      what: field('what'),
      where: field('where'),
      unchanged: field('unchanged'),
      guardedBy: field('guarded-by'),
    };
  });

  const fidelityFloor = numbered('Fidelity floor', /^FF-\d+/i).map((c) => {
    const f = m.fields(c.body);
    return {
      id: c.id,
      statement: m.isUnanswered(f['statement'] ?? '') ? '' : (f['statement'] ?? ''),
      note: f['note'] ?? '',
    };
  });

  const dependencies = numbered('Immovable dependencies', /^DEP-/i).map((c) => {
    const f = m.fields(c.body);
    const disposition = (f['disposition'] ?? '').trim().toLowerCase();
    return {
      id: c.id,
      what: m.isUnanswered(f['what'] ?? '') ? '' : (f['what'] ?? ''),
      disposition: isDependencyDisposition(disposition) ? disposition : ('' as const),
      version: m.isUnanswered(f['version'] ?? '') ? '' : (f['version'] ?? ''),
      ceiling: oracleClassOf(f['ceiling'] ?? '3'),
    };
  });

  const rec = m.fields(m.contentOf(text, 'Source identity'));
  const recField = (k: string): string => (m.isUnanswered(rec[k] ?? '') ? '' : (rec[k] ?? ''));
  const recNumber = (k: string): number => Number.parseInt(recField(k) || '0', 10) || 0;
  const identityRaw = recField('identity').trim().toLowerCase();
  const reconciliation: Reconciliation = {
    publishedCount: recNumber('published-operations'),
    sourceCount: recNumber('source-operations'),
    inBoth: recNumber('in-both'),
    publishedOnly: recNumber('published-only'),
    sourceOnly: recNumber('source-only'),
    identity: isSourceIdentity(identityRaw) ? identityRaw : '',
    evidence: recField('evidence'),
    publishedOnlyDisposition: recField('published-only-disposition'),
    sourceOnlyDisposition: recField('source-only-disposition'),
  };

  const priorities = m
    .bullets(m.contentOf(text, 'Priority'))
    .filter((line) => !m.isUnanswered(line))
    .map((line, index) => {
      const plain = line.replace(/`/g, '');
      const id = firstWord(plain);
      return {
        position: index + 1,
        contract: asContractId(id),
        why: plain.slice(id.length).replace(/^[\s:\u2014-]+/, '').trim(),
      };
    });

  const acceptanceText = m.contentOf(text, 'Acceptance');

  return {
    value: {
      name: (m.parse(text)[0]?.title ?? '').replace(/^Port:\s*/i, '').trim(),
      version: version(text),
      source: {
        path: sourceFields['path'] ?? '',
        pinnedAt: sourceFields['pinned-at'] ?? '',
        frozenAt: sourceFields['frozen'] ?? '',
        runnable: /^y(es)?|true$/i.test(sourceFields['runnable'] ?? ''),
        oracleClass: oracleClassOf(sourceFields['oracle-class'] ?? '3'),
        oracleReason: m.isUnanswered(sourceFields['oracle-class-reason'] ?? '')
          ? ''
          : (sourceFields['oracle-class-reason'] ?? ''),
      },
      targetPath: targetFields['path'] ?? '',
      targetIgnore: /^(none|-)?$/i.test((targetFields['ignore'] ?? '').replace(/`/g, '').trim()) || m.isUnanswered(targetFields['ignore'] ?? '')
        ? []
        : csv(targetFields['ignore'] ?? '').map((x) => x.replace(/\/+$/, '')).filter((x) => x !== ''),
      architecturePath: targetFields['architecture'] ?? '',
      doneMeans: m.contentOf(text, 'Why, and what done means'),
      doneCriteria,
      scope: decodeScope(text),
      priorities,
      invariants,
      insertionPoints,
      evolvabilityTargets,
      fidelityFloor,
      dependencies,
      substrate,
      declaredBreaks,
      acceptance: m.openDecisions(acceptanceText).length > 0 ? '' : acceptanceText,
      evolvabilityBaseline: decodeBaselineTaken(text),
      heldBack: decodeHeldBack(text),
      probeAllowance: decodeProbeAllowance(text),
      reconciliation,
    },
    diagnostics,
  };
};

// contract -----------------------------------------------------------------

const decodeContract = (id: ContractId, text: string): Decoded<Contract> => {
  const diagnostics: Diagnostic[] = [];
  const where = `contracts/${id}.md`;

  for (const section of CONTRACT_SECTIONS) {
    if (!m.has(text, section)) {
      diagnostics.push(error('declare', `${where}#${section}`, 'section missing'));
    }
  }
  for (const open of m.openDecisions(text)) {
    diagnostics.push(error('declare', where, `decision still open: ${open}`));
  }

  const sections = {} as Record<BehaviourSection, readonly Requirement[]>;
  for (const name of BEHAVIOUR_SECTIONS) {
    sections[name] = decodeRequirements(m.find(text, name)?.children ?? [], id, (title, msg) =>
      diagnostics.push(error('declare', `${where}#${title}`, msg)),
    );
  }

  const inSection = new Set(
    BEHAVIOUR_SECTIONS.flatMap((name) => sections[name]).map((r) => `Requirement: ${r.title}`),
  );
  // Headings come from the section tree, which skips fenced code. Scanning the raw text read
  // the template's own fenced example as a requirement, so every contract made from the shipped
  // template was refused at declare.
  const requirementHeadings = m
    .flatten(m.parse(text))
    .filter((s) => s.level === 3 && /^Requirement:\s*\S/.test(s.title));
  for (const heading of requirementHeadings) {
    const title = heading.title.trim();
    if (!inSection.has(title)) {
      diagnostics.push(
        error(
          'declare',
          `${where}#${title}`,
          'this requirement is not under Recorded behaviour, Unnamed behaviour or ' +
            'Counterexamples, so nothing parses it and nothing checks it',
        ),
      );
    }
  }

  // What is written under Unnamed behaviour and is not a requirement: prose directly under the
  // heading, and any section there that is not one. It is read as nothing, and reported (R-20).
  const unnamed = m.find(text, 'Unnamed behaviour');
  const unnamedProse = m.proseItems(
    [
      unnamed?.body ?? '',
      ...(unnamed?.children ?? [])
        .filter((c) => !/^Requirement:\s*/i.test(c.title))
        .map((c) => `${'#'.repeat(c.level)} ${c.title}\n\n${c.content}`),
    ].join('\n\n'),
  );

  const boundary = m.fields(m.contentOf(text, 'Boundary'));
  const decisions = m.find(text, 'Decisions');
  const child = (slug: string): string =>
    decisions?.children.find((c) => c.slug === slug)?.content ?? '';

  return {
    value: {
      id,
      name: (m.parse(text)[0]?.title ?? id).replace(/^Contract:\s*/i, '').trim(),
      operation: boundary['operation'] ?? '',
      seam: parseSeam(boundary['seam'] ?? 'none'),
      oracleClass: oracleClassOf(boundary['oracle-class'] ?? '3'),
      dependsOnSubstrate: csv(boundary['depends-on-substrate'] ?? '').map(asSubstrateId),
      authorship: parseAuthorship(m.fields(m.contentOf(text, 'Authorship'))['written-by'] ?? 'agent'),
      gaps: decodeGaps(text),
      bindings: decodeBindings(text),
      discoveredFrom: parseDiscoverySource(boundary['discovered-from'] ?? 'read'),
      dependsOn: csv(boundary['depends-on'] ?? ''),
      sections,
      unnamedProse,
      paths: decodePaths(text),
      deviations: m.bullets(child('deviations')),
      preservedUnderProtest: m.bullets(child('preserved-under-protest')),
      escalation: m.contentOf(text, 'Escalation'),
    },
    diagnostics,
  };
};

// ledger -------------------------------------------------------------------

const decodeLedger = (text: string): Ledger => {
  const sealFields = m.fields(m.contentOf(text, 'Seal'));
  const openings: readonly Opening[] = m.bullets(m.contentOf(text, 'Openings')).map((line) => {
    const parsed = /^(\S+)\s+by\s+(.+?):\s*(.*)$/.exec(line);
    return parsed === null
      ? { at: '', who: line, why: '' }
      : { at: parsed[1]!, who: parsed[2]!.trim(), why: parsed[3]!.trim() };
  });

  const sealedAt = sealFields['sealed-at'] ?? '';
  const seal: Seal = {
    fraction: Number.parseFloat(sealFields['held-out-fraction'] ?? '0.25') || 0,
    salt: sealFields['salt'] ?? '',
    sealedAt: /^not sealed$/i.test(sealedAt) ? '' : sealedAt,
    heldOutCount: Number.parseInt(sealFields['held-out-count'] ?? '0', 10) || 0,
    digest: fromCell(sealFields['digest']),
    openings,
  };

  const ruleTable = m.parseTable(m.contentOf(text, 'Rule calibration'));
  const rules: readonly RuleRow[] = (ruleTable?.rows ?? []).map((cells) => ({
    id: cells[0] ?? '',
    verdict: isRuleVerdict(cells[1] ?? '') ? (cells[1] as RuleVerdict) : 'uncalibrated',
    note: cells[2] ?? '',
  }));

  const parsed = m.parseTable(m.contentOf(text, 'Ledger'));
  const rows: readonly CheckRow[] = (parsed?.rows ?? []).map((cells) => ({
    id: asCheckId(cells[0] ?? ''),
    contract: asContractId(cells[1] ?? ''),
    source: fromCell(cells[2]),
    provenance: (isProvenance(cells[3] ?? '') ? cells[3] : 'read') as Provenance,
    partition: cells[4] === 'held-out' ? 'held-out' : 'tuned',
    calibration:
      cells[5] === 'calibrated' || cells[5] === 'rejected' ? cells[5] : 'uncalibrated',
    note: cells[6] ?? '',
    calibratedAgainst: fromCell(cells[7]),
    // A ledger with no such columns has no method recorded (R-26).
    method: fromTextCell(cells[8]),
    compared: fromTextCell(cells[9]),
    batch: fromCell(cells[10]),
  }));

  return { seal, rows, rules };
};

const encodeLedger = (ledger: Ledger): string => {
  const { seal, rows, rules } = ledger;
  return [
    '# Checks',
    '',
    '> Machine written. One row per scenario in `contracts/`, plus one row for each',
    '> other contract a scenario says it affects.',
    '>',
    '> A check earns the right to fail something by holding against the frozen',
    '> source first. One that fails there is a broken detector and is rejected, not',
    '> recorded as a finding about the port.',
    '>',
    '> The partition is assigned by hashing the check id against the salt below. It',
    '> is not a choice, and it cannot be revisited after a result is seen.',
    '',
    '## Seal',
    '',
    `- held-out fraction: ${seal.fraction}`,
    `- salt: ${seal.salt === '' ? '[NEEDS DECISION: any stable string, set once and never changed]' : seal.salt}`,
    `- sealed at: ${seal.sealedAt === '' ? 'not sealed' : seal.sealedAt}`,
    `- held-out count: ${seal.heldOutCount}`,
    `- digest: ${toCell(seal.digest)}`,
    '',
    '## Openings',
    '',
    seal.openings.length === 0
      ? '_Never opened._'
      : seal.openings.map((o) => `- ${o.at} by ${o.who}: ${o.why}`).join('\n'),
    '',
    '## Rule calibration',
    '',
    '> One row per structural rule, tried against the code already in the target.',
    '> A rule the existing code breaks is either wrong, or a bar new code is held to',
    '> and old code is not. Both are decisions, so both carry a reason.',
    '',
    m.renderTable(
      RULE_HEADERS,
      rules.map((r) => [r.id, r.verdict, r.note]),
    ),
    '',
    '## Ledger',
    '',
    m.renderTable(
      LEDGER_HEADERS,
      rows.map((r) => [
        r.id,
        r.contract,
        toCell(r.source),
        r.provenance,
        r.partition,
        r.calibration,
        r.note,
        toCell(r.calibratedAgainst),
        toCell(textCell(r.method)),
        toCell(textCell(r.compared)),
        toCell(r.batch),
      ]),
    ),
    '',
  ].join('\n');
};

const encodeSealedRows = (rows: readonly CheckRow[]): string =>
  [
    '# Sealed checks',
    '',
    '> Machine written. The held-back rows of the ledger, kept out of `checks.md` while the',
    '> partition is sealed, so that reading or searching the ledger does not show what is held',
    '> back. **Do not open this file before the gate.** `speclift checks open` merges these rows',
    '> back into `checks.md`.',
    '',
    '## Ledger',
    '',
    m.renderTable(
      LEDGER_HEADERS,
      rows.map((r) => [
        r.id,
        r.contract,
        toCell(r.source),
        r.provenance,
        r.partition,
        r.calibration,
        r.note,
        toCell(r.calibratedAgainst),
        toCell(textCell(r.method)),
        toCell(textCell(r.compared)),
        toCell(r.batch),
      ]),
    ),
    '',
  ].join('\n');

const decodeSealedRows = (text: string): readonly CheckRow[] => decodeLedger(text).rows;

/**
 * A bulk calibration: the first table in the file, with columns `check`, `method` and `note`,
 * one row per check. Each row carries its own method and what it compared.
 */
const decodeCalibrationBatch = (
  text: string,
): readonly { readonly id: string; readonly method: string; readonly compared: string }[] =>
  (m.parseTable(text)?.rows ?? [])
    .map((cells) => ({
      id: (cells[0] ?? '').replace(/`/g, '').trim(),
      method: fromTextCell(cells[1]).replace(/`/g, '').trim(),
      compared: fromTextCell(cells[2]).trim(),
    }))
    .filter((e) => e.id !== '');

// move ---------------------------------------------------------------------

const decodeMove = (source: MoveSource): Move => {
  // A line the template no longer asks for is no task at all (R-67).
  const tasks = m.checklist(source.tasks).filter((t) => !isRetiredAttestation(t.text));
  const done = tasks.filter((t) => t.done).length;

  const attempts: readonly Attempt[] = m
    .flatten(m.parse(source.evidence))
    .filter((s) => /^attempt\s+\d+/i.test(s.title))
    .map((s) => {
      const f = m.fields(s.content);
      return {
        number: Number.parseInt(/(\d+)/.exec(s.title)?.[1] ?? '0', 10),
        outcome: parseOutcome(f['outcome'] ?? ''),
        detail: f['detail'] ?? '',
      };
    });

  return {
    id: source.id,
    contract: source.contract,
    state: deriveState({
      archived: source.archived,
      attempts,
      hasPlan: source.plan.trim() !== '',
      tasksTotal: tasks.length,
      tasksDone: done,
    }),
    attempt: attempts.reduce((n, a) => Math.max(n, a.number), 0),
    attempts,
    tasksTotal: tasks.length,
    tasksDone: done,
    touches: m.bullets(m.contentOf(source.evidence, 'Human touches')).length,
    closedAgainst: fromCell(m.fields(source.declaration)['closed-against']),
    closedAt: fromCell(m.fields(source.declaration)['closed-at']),
  };
};

/**
 * The attestations in a move's tasks, or in the template they come from (R-67, R-68): every box
 * under `## Attestations`, by the attester its heading names. A heading names one when it holds
 * the word `operator`, `builder` or `verifier`.
 */
const decodeAttestations = (text: string): readonly WrittenAttestation[] =>
  (m.find(text, ATTESTATIONS_HEADING)?.children ?? []).flatMap((child) => {
    const by = child.title.toLowerCase().split(/[^a-z]+/).find(isAttester);
    return by === undefined ? [] : m.checklist(child.content).map((item) => ({ by, text: item.text, done: item.done }));
  });

// delta --------------------------------------------------------------------

const decodeDelta = (text: string, contract: ContractId): Delta | undefined => {
  const removed: readonly Removal[] = m
    .bullets(m.contentOf(text, 'REMOVED Requirements'))
    .map((line) => {
      const parsed = /^`?([^`\s]+)`?\s*[\u2014:-]+\s*(.*)$/.exec(line);
      return parsed === null
        ? { id: asCheckId(line.trim()), why: '' }
        : { id: asCheckId(parsed[1]!.trim()), why: parsed[2]!.trim() };
    });

  return {
    contract,
    added: decodeRequirements(m.find(text, 'ADDED Requirements')?.children ?? [], contract),
    modified: decodeRequirements(m.find(text, 'MODIFIED Requirements')?.children ?? [], contract),
    removed,
  };
};

// requirement rendering and in-place annotation ------------------------------

const encodeRequirement = (req: Requirement): string =>
  [
    `### Requirement: ${req.title}`,
    '',
    req.statement,
    '',
    ...req.scenarios.flatMap((s) => [encodeScenario(s), '']),
  ]
    .join('\n')
    .trimEnd();

/** Annotate a scenario block in place. */
const markSuperseded = (text: string, scenarioSlug: string, by: string): string => {
  const lines = text.split('\n');
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    const found = /^####\s+Scenario:\s*(.+)$/.exec(lines[i] ?? '');
    if (found !== null && m.slugify(found[1]!.trim()) === scenarioSlug) {
      start = i;
      break;
    }
  }
  if (start === -1) return text;

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#{1,4}\s/.test(lines[i] ?? '')) {
      end = i;
      break;
    }
  }
  const block = lines.slice(start, end);
  while (block.length > 0 && (block[block.length - 1] as string).trim() === '') block.pop();
  if (block.some((l) => /\*\*SUPERSEDED BY\*\*/.test(l))) return text;
  return [...lines.slice(0, start), ...block, `- **SUPERSEDED BY** ${by}`, '', ...lines.slice(end)].join('\n');
};

// config -------------------------------------------------------------------

const decodeConfig = (text: string): Config => {
  const rules: Record<string, readonly string[]> = {};
  for (const child of m.find(text, 'Rules')?.children ?? []) {
    const items = m.bullets(child.content).filter((b) => !m.isUnanswered(b));
    if (items.length > 0) rules[child.slug] = items;
  }
  const context = m
    .contentOf(text, 'Context')
    .split(/\n\s*\n/)
    .map((para) => para.trim())
    .filter((para) => para !== '' && !/^_[\s\S]*_$/.test(para) && !m.isUnanswered(para))
    .join('\n\n')
    .trim();
  return { context, rules };
};

const EVOLVABILITY_HEADERS = [
  'kind',
  'on',
  'what',
  'places changed',
  'target',
  'slot',
  'beside',
  'taken at',
  'note',
];

const decodeEvolvability = (text: string): Evolvability => {
  const parsed = m.parseTable(m.contentOf(text, 'Measures'));
  const measures: readonly Measure[] = (parsed?.rows ?? [])
    .filter((cells) => isEvolutionKind(cells[0] ?? ''))
    .map((cells) => ({
      kind: (cells[0] ?? 'adding') as EvolutionKind,
      on: cells[1] === 'target' ? 'target' : 'source',
      what: fromTextCell(cells[2]),
      placesChanged: Number.parseInt(cells[3] ?? '0', 10) || 0,
      slot: fromCell(cells[5]),
      beside: fromTextCell(cells[6]),
      takenAt: cells[7] ?? '',
      note: fromTextCell(cells[8]),
    }));
  return { measures };
};

const encodeEvolvability = (
  evolvability: Evolvability,
  declared: DeclaredTargets,
): string =>
  [
    '# Evolvability',
    '',
    '> The completion test, when the driver is that the system cannot adapt rather than',
    '> a blocked feature. Three kinds, measured on the source before anything moves and',
    '> on the target at the gate.',
    '>',
    '> A baseline can only be taken before the port starts, so it is taken once and',
    '> never again.',
    '',
    '## What each kind demands',
    '',
    m.renderTable(
      ['kind', 'demands', 'target', 'set by'],
      EVOLUTION_KINDS.map((kind) => [
        kind,
        KIND_DEMAND[kind],
        String(placesAllowed(kind, declared)),
        targetIsDeclared(kind, declared) ? 'declared' : 'default',
      ]),
    ),
    '',
    '## Measures',
    '',
    m.renderTable(
      EVOLVABILITY_HEADERS,
      evolvability.measures.map((mm) => [
        // Free text is escaped: a `|` in a note split its row into a malformed one, which was
        // then read as no measure at all.
        mm.kind,
        mm.on,
        cell(mm.what),
        String(mm.placesChanged),
        String(placesAllowed(mm.kind, declared)),
        toCell(mm.slot),
        cell(mm.beside),
        mm.takenAt,
        cell(mm.note),
      ]),
    ),
    '',
  ].join('\n');

/** `mappings.md` holds one `### MAP-n` per construct. */
const decodeMappings = (text: string): readonly Mapping[] =>
  m
    .findAll(text, 'Mappings')
    .flatMap((section) => section.children)
    .filter((child) => /^MAP-/i.test(child.title))
    .map((child) => {
      const f = m.fields(child.content);
      const field = (k: string): string => (m.isUnanswered(f[k] ?? '') ? '' : (f[k] ?? ''));
      const assumption = field('assumption').trim().toLowerCase();
      return {
        id: child.title.split(/[\s:]/)[0] ?? child.title,
        construct: field('construct'),
        from: field('from'),
        to: field('to'),
        hazard: field('hazard'),
        assumption: isAssumptionKind(assumption) ? assumption : ('' as const),
        claim: field('claim'),
        signature: field('signature'),
        affects: csv(field('affects')).map(asContractId),
      };
    });

/** `questions.md`: one row per question a builder asked that the record did not answer. */
const QUESTION_HEADERS = ['id', 'from', 'status', 'question', 'resolution', 'signed'];

const decodeQuestions = (text: string): readonly Question[] =>
  (m.parseTable(m.contentOf(text, 'Questions'))?.rows ?? [])
    .map((cells): Question => {
      const status = (cells[2] ?? '').trim();
      return {
        id: (cells[0] ?? '').trim(),
        from: fromCell(cells[1]),
        // Anything that is not a status reads as open, so a typo cannot close a question.
        status: isQuestionStatus(status) ? status : 'open',
        text: fromCell(cells[3]).replace(/\\\|/g, '|'),
        resolution: fromCell(cells[4]).replace(/\\\|/g, '|'),
        // A file with no such column is unsigned.
        signed: fromCell(cells[5]).replace(/\\\|/g, '|'),
      };
    })
    .filter((q) => q.id !== '');

const cell = (value: string): string => toCell(value.replace(/\n/g, ' ').replace(/\|/g, '\\|'));

const encodeQuestions = (questions: readonly Question[]): string =>
  [
    '# Questions',
    '',
    '> Every question a builder asked that the record did not answer, from a regeneration test or',
    '> a move. One stays `open` until the record answers it (`answered`, saying where) or a person',
    '> leaves it with a reason (`accepted`). An open question blocks the gate: it is evidence the',
    '> record is not yet enough to build from.',
    '',
    '## Questions',
    '',
    m.renderTable(
      QUESTION_HEADERS,
      questions.map((q) => [q.id, cell(q.from), q.status, cell(q.text), cell(q.resolution), cell(q.signed)]),
    ),
    '',
  ].join('\n');

/** `confidence.md`: written only by the CLI (R-54, R-55, R-56). */
const ITEM_HEADERS = ['id', 'contract', 'where', 'what', 'basis', 'action', 'gap', 'confirmed', 'resolved by', 'concerns', 'to confirm'];
const RETIRED_HEADERS = ['id', 'contract', 'what', 'why', 'on'];
const RUN_HEADERS = ['mapping', 'note'];
const DIFFERENCE_HEADERS = ['applies to', 'how'];

const decodeConfidence = (text: string): ConfidenceRecord => ({
  items: (m.parseTable(m.contentOf(text, 'Items'))?.rows ?? [])
    .map((cells) => {
      const basis = (cells[4] ?? '').trim();
      const concerns = fromTextCell(cells[9]).trim();
      return {
        id: (cells[0] ?? '').trim(),
        contract: asContractId(fromTextCell(cells[1])),
        where: fromTextCell(cells[2]),
        what: fromTextCell(cells[3]),
        // Anything that is not a basis reads as a default, the lowest there is.
        basis: isBasis(basis) ? basis : ('default' as const),
        action: fromTextCell(cells[5]),
        gap: fromTextCell(cells[6]),
        confirmed: fromTextCell(cells[7]),
        resolvedBy: fromTextCell(cells[8]),
        // A file with neither column: every item concerns the source.
        concerns: isConcern(concerns) ? concerns : ('source' as const),
        confirmBy: fromTextCell(cells[10]),
      };
    })
    .filter((i) => i.id !== ''),
  // A file with no such section: nothing was retired.
  retired: (m.parseTable(m.contentOf(text, 'Retired'))?.rows ?? [])
    .map((cells) => ({
      id: (cells[0] ?? '').trim(),
      contract: asContractId(fromTextCell(cells[1])),
      what: fromTextCell(cells[2]),
      why: fromTextCell(cells[3]),
      on: (cells[4] ?? '').trim(),
    }))
    .filter((r) => r.id !== ''),
  runs: (m.parseTable(m.contentOf(text, 'Claims run'))?.rows ?? [])
    .map((cells) => ({ mapping: fromTextCell(cells[0]), note: fromTextCell(cells[1]) }))
    .filter((r) => r.mapping !== ''),
  differences: (m.parseTable(m.contentOf(text, 'Environment differences'))?.rows ?? [])
    .map((cells) => ({
      appliesTo: fromTextCell(cells[0]).split(',').map((x) => x.trim()).filter((x) => x !== ''),
      how: fromTextCell(cells[1]),
    }))
    .filter((d) => d.appliesTo.length > 0),
});

const encodeConfidence = (record: ConfidenceRecord): string =>
  [
    '# Confidence',
    '',
    '> Written by `speclift confidence`, never by hand. Each item is a point where the source\'s',
    '> behaviour was not established, so the builder implemented the most likely behaviour and',
    '> tagged the code there with the item\'s id. `concerns` is `source` for such a point, and',
    '> `target` for something the target adds that the source never had, which is in no score and',
    '> is confirmed by the person `to confirm` names. The other two tables are evidence a score reads.',
    '',
    '## Items',
    '',
    m.renderTable(
      ITEM_HEADERS,
      record.items.map((i) => [
        i.id,
        cell(i.contract),
        cell(i.where),
        cell(i.what),
        i.basis,
        cell(i.action),
        cell(i.gap),
        cell(i.confirmed),
        cell(i.resolvedBy),
        i.concerns,
        cell(i.confirmBy),
      ]),
    ),
    '',
    '## Retired',
    '',
    '_Items whose point is no longer in the target, each with why and when. None is scored._',
    '',
    m.renderTable(
      RETIRED_HEADERS,
      record.retired.map((r) => [r.id, cell(r.contract), cell(r.what), cell(r.why), r.on]),
    ),
    '',
    '## Claims run',
    '',
    m.renderTable(RUN_HEADERS, record.runs.map((r) => [cell(r.mapping), cell(r.note)])),
    '',
    '## Environment differences',
    '',
    m.renderTable(DIFFERENCE_HEADERS, record.differences.map((d) => [cell(d.appliesTo.join(', ')), cell(d.how)])),
    '',
  ].join('\n');

/** `evidence/results.md`: one row per case the gate is decided on, written by a person. */
const RESULT_HEADERS = ['case', 'kind', 'outcome', 'note'];

const decodeResults = (text: string): readonly CaseResult[] =>
  (m.parseTable(m.contentOf(text, 'Results'))?.rows ?? [])
    .map((cells): CaseResult => {
      const outcome = fromCell(cells[2]).trim();
      const kind = (cells[1] ?? '').trim();
      return {
        case: (cells[0] ?? '').replace(/`/g, '').trim(),
        kind: (kind === 'held-back' || /^break \S+$/.test(kind) ? kind : 'held-back') as ResultKind,
        // A value that is not an outcome is not recorded. It stays open, so the gate still
        // asks for it rather than reading a typo as a result.
        outcome: isOutcome(outcome) ? outcome : '',
        note: fromCell(cells[3]),
      };
    })
    .filter((r) => r.case !== '');

const encodeResults = (results: readonly CaseResult[]): string =>
  [
    '# Gate results',
    '',
    '> What each case the gate is decided on showed, recorded by a person. The evidence pack',
    '> reads this file, so regenerating the pack keeps it.',
    '>',
    '> `outcome` for a held-back case: `holds`, `fails`, or `blocked` by an undecided mapping.',
    '> For a case a declared break covers: `held` or `did-not-hold`. Leave `-` until it has been',
    '> looked at.',
    '> Record what was seen, and fix nothing in response.',
    '',
    '## Results',
    '',
    m.renderTable(
      RESULT_HEADERS,
      results.map((r) => [`\`${r.case}\``, r.kind, toCell(r.outcome), toCell(r.note)]),
    ),
    '',
  ].join('\n');

/** `additions.md` holds one `### <id>` per thing the target holds that no contract asked for. */
const decodeAdditions = (text: string): readonly Addition[] =>
  m
    .findAll(text, 'Additions')
    .flatMap((section) => section.children)
    .map((child) => {
      const f = m.fields(child.content);
      const field = (k: string): string => (m.isUnanswered(f[k] ?? '') ? '' : (f[k] ?? ''));
      const kind = field('kind');
      return {
        id: child.title.split(/[\s:]/)[0] ?? child.title,
        what: field('what'),
        // An unreadable kind falls to `capability`, which is the refusal. A typo must not
        // downgrade the thing being declared into something the framework lets through.
        kind: isAdditionKind(kind) ? kind : 'capability',
        why: field('why'),
        reachable: /^(yes|true)\b/i.test(field('reachable')),
        slot: field('slot').replace(/`/g, '').trim(),
        fromMove: (field('from-move') === ''
          ? ''
          : asContractId(field('from-move'))) as ContractId | '',
      };
    })
    .filter((a) => a.id !== '' && !/^none\b/i.test(a.id));

const encodeAdditions = (additions: readonly Addition[]): string =>
  [
    // Not `# Additions`: the h1 and the `## Additions` section slugify the same, `findAll`
    // returns both, and the h1's children come through as a bogus entry.
    '# Target additions',
    '',
    '> Everything the target holds that no contract asked for.',
    '>',
    '> A mapping says a behaviour must be preserved. A declared break says it must not. This',
    '> is the third case: something in the target and in no contract. It cannot be found by',
    '> reading the target, because this framework does not parse it, so whoever built it',
    '> declares it here.',
    '>',
    '> **Anything a caller can reach is refused.** Whatever it is called, that is a',
    '> capability, and a capability needs a contract. What the target architecture itself',
    '> specifies, such as a surface the port keeps, is declared there and is not listed here.',
    '',
    '## Additions',
    '',
    ...additions.flatMap((a) => [
      `### ${a.id}`,
      '',
      `- what: ${a.what}`,
      `- kind: ${a.kind}`,
      `- why: ${a.why}`,
      `- reachable: ${a.reachable ? 'yes' : 'no'}`,
      ...(a.slot === '' ? [] : [`- slot: ${a.slot}`]),
      ...(a.fromMove === '' ? [] : [`- from move: ${a.fromMove}`]),
      '',
    ]),
  ].join('\n');

/** `discovery.md` holds one `### <endpoint>` per open endpoint. */
const decodeDiscovery = (text: string): readonly Discovery[] =>
  m
    .findAll(text, 'Endpoints')
    .flatMap((section) => section.children)
    .map((child) => {
      const f = m.fields(child.content);
      const field = (k: string): string => (m.isUnanswered(f[k] ?? '') ? '' : (f[k] ?? ''));

      const attempts: readonly DiscoveryAttempt[] = (child.children ?? [])
        .filter((grand) => /^Attempt:/i.test(grand.title))
        .map((grand) => {
          const g = m.fields(grand.content);
          const gf = (k: string): string => (m.isUnanswered(g[k] ?? '') ? '' : (g[k] ?? ''));
          return {
            source: parseDiscoverySource(grand.title.replace(/^Attempt:\s*/i, '')),
            coverage: isCoverage(gf('coverage')) ? (gf('coverage') as Coverage) : 'speculative',
            what: gf('what'),
            found: Number.parseInt(gf('found') || '0', 10) || 0,
            note: gf('note'),
            environment: gf('environment'),
          };
        });

      const kind = field('fence');
      return {
        endpoint: asContractId(child.title.replace(/`/g, '').trim()),
        attempts,
        found: /^none\b/i.test(field('yielded')) ? [] : csv(field('yielded')).map(asContractId),
        fence: isFenceKind(kind)
          ? { kind, what: field('fence-does'), reviewAfter: field('review-after') }
          : undefined,
      };
    });

/** A short content hash. Long enough to be unambiguous, short enough to read in a table. */
const version = (text: string): string =>
  `v${createHash('sha256').update(text).digest('hex').slice(0, 10)}`;

/**
 * The version of everything a move is built against: `project.md` without its priority list,
 * and the architecture, the mappings and the discovery record (ADR-0004).
 *
 * Hashing `project.md` alone left a change to the other three invisible to a closed move. The
 * priority list is left out because it only orders the work and says nothing a move is built
 * against, so rotating it is no amendment.
 */
const declarationVersion = (parts: {
  readonly project: string;
  readonly architecture: string;
  readonly mappings: string;
  readonly discovery: string;
}): string =>
  version(
    [
      `project.md\n${parts.project.replace(/^## Priority[ \t]*\r?\n[\s\S]*?(?=^## |(?![\s\S]))/m, '')}`,
      `architecture.md\n${parts.architecture}`,
      `mappings.md\n${parts.mappings}`,
      `discovery.md\n${parts.discovery}`,
    ].join('\u0000'),
  );

const AMENDMENT_HEADERS = ['kind', 'from', 'to', 'at', 'who', 'what', 'why', 'invalidated'];

const decodeAmendments = (text: string): AmendmentLog => {
  const parsed = m.parseTable(m.contentOf(text, 'Versions'));
  const entries: readonly Amendment[] = (parsed?.rows ?? [])
    .filter((cells) => isAmendmentKind(cells[0] ?? ''))
    .map((cells) => ({
      kind: (cells[0] ?? 'change') as AmendmentKind,
      from: fromCell(cells[1]),
      to: cells[2] ?? '',
      at: cells[3] ?? '',
      who: cells[4] ?? '',
      what: cells[5] ?? '',
      why: cells[6] ?? '',
      // `-` is nobody having said. `nothing` and `none` are someone saying nothing.
      // Split by hand rather than with `csv`, which drops `none` as if the cell were empty.
      invalidated: fromCell(cells[7]) === ''
        ? []
        : (cells[7] ?? '')
            .split(',')
            .map((x) => x.replace(/`/g, '').trim())
            .filter((x) => x !== '')
            .map((x) => (saysNothing(x) ? NOTHING : x)),
    }));
  return { entries };
};

const encodeAmendments = (log: AmendmentLog): string =>
  [
    '# Amendments',
    '',
    '> Every change to the approved declaration, in order. Append only.',
    '>',
    '> The declaration is approved before any result is seen, and that only means something',
    '> if a later edit is visible. The version is the hash of everything a move is built',
    '> against: `project.md` without its priority list, `architecture.md`, `mappings.md` and',
    '> `discovery.md`. It has to match the last `to` below, or something was changed and',
    '> nothing says what.',
    '>',
    '> It is also how a missed constraint gets fixed without circling. Withdraw the',
    '> decision, name what it invalidated, and the framework reports what to redo instead of',
    '> an agent rediscovering the mismatch one failed attempt at a time.',
    '',
    '## Versions',
    '',
    m.renderTable(
      AMENDMENT_HEADERS,
      log.entries.map((e) => [
        e.kind,
        toCell(e.from),
        e.to,
        String(e.at),
        e.who,
        e.what,
        e.why,
        e.invalidated.length === 0 ? EMPTY_CELL : e.invalidated.join(', '),
      ]),
    ),
    '',
  ].join('\n');

/**
 * The target mandate's section of the target architecture, as named fields (ADR-0005, R-36, R-62). The rest
 * of that document is prose the framework does not read.
 */
const decodeMandate = (architecture: string): MandateSection => {
  const found = m.find(architecture, MANDATE_HEADING);
  return found === undefined ? { kind: 'missing' } : { kind: 'written', fields: m.fields(found.content) };
};

/** The target's `STAGING.md`, which its builder writes (R-65). An absent field reads as empty. */
const decodeStagingDoc = (text: string): StagingDoc => {
  const f = m.fields(text);
  return {
    start: f['start'] ?? '',
    health: f['health'] ?? '',
    logs: f['logs'] ?? '',
    shutdown: f['shutdown'] ?? '',
    smoke: f['smoke'] ?? '',
    configuration: (m.parseTable(m.contentOf(text, 'Configuration'))?.rows ?? [])
      .map((cells) => ({
        variable: fromTextCell(cells[0]).replace(/`/g, ''),
        required: fromTextCell(cells[1]),
        meaning: fromTextCell(cells[2]),
      }))
      .filter((r) => r.variable !== ''),
  };
};

/** `staging.md`: every smoke run, written only by `speclift staging record` (R-65). */
const SMOKE_HEADERS = ['at', 'result', 'command', 'evidence', 'target'];

const decodeSmokeRuns = (text: string): readonly SmokeRun[] =>
  (m.parseTable(m.contentOf(text, 'Smoke runs'))?.rows ?? []).flatMap((cells) => {
    const result = fromTextCell(cells[1]);
    return isSmokeResult(result)
      ? [{ at: fromTextCell(cells[0]), result, command: fromTextCell(cells[2]), evidence: fromTextCell(cells[3]), target: fromTextCell(cells[4]) }]
      : [];
  });

const encodeSmokeRuns = (runs: readonly SmokeRun[]): string =>
  [
    '# Staging',
    '',
    '> Written by `speclift staging record`, never by hand. Each row is one run of the smoke test: the',
    '> real service started as a process against a real database, sent real requests, its answers',
    '> checked, and stopped. `target` is the content hash of the target the run was made against.',
    '',
    '## Smoke runs',
    '',
    m.renderTable(SMOKE_HEADERS, runs.map((r) => [cell(r.at), r.result, cell(r.command), cell(r.evidence), cell(r.target)])),
    '',
  ].join('\n');

export const markdownCodec: ArtefactCodec = {
  decodeProject,
  decodeContract,
  decodeLedger,
  encodeLedger,
  encodeSealedRows,
  decodeSealedRows,
  decodeCalibrationBatch,
  decodeMove,
  decodeAttestations,
  decodeDelta,
  decodeConfig,
  decodeEvolvability,
  encodeEvolvability,
  decodeMappings,
  decodeAdditions,
  encodeAdditions,
  decodeDiscovery,
  decodeAmendments,
  decodeResults,
  encodeResults,
  decodeQuestions,
  encodeQuestions,
  decodeConfidence,
  encodeConfidence,
  encodeAmendments,
  openDecisions: m.openDecisions,
  decodeMandate,
  withoutSection: m.withoutSection,
  decodeStagingDoc,
  decodeSmokeRuns,
  encodeSmokeRuns,
  version,
  declarationVersion,
  encodeRequirement,
  encodeScenario,
  writePaths,
  setScenarioPaths,
  appendToSection: m.appendTo,
  markSuperseded,
  fill: m.fill,
  section: m.contentOf,
  briefCarriesRule: (text) => text.includes(MOVE_RULE.split('\n')[0] as string),
  // From the section tree, so a scenario heading inside a fenced block, such as a captured page
  // or an example, is not counted as a case the brief showed.
  briefCases: (text) =>
    m
      .flatten(m.parse(text))
      .filter((s) => s.level === 4 && /^Scenario:\s*\S/.test(s.title))
      .map((s) => m.slugify(s.title.replace(/^Scenario:\s*/, '').trim())),
};

export { EMPTY_SEAL, warning };
