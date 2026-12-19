/**
 * Assemble one contract, its recorded behaviour and its template into a brief. Everything the
 * builder is allowed to know and nothing else.
 */
import type {
  BehaviourSection,
  CheckRow,
  DeclaredBreak,
  Mapping,
  Requirement,
  Scenario,
} from '../../domain/index.ts';
import {
  MANDATE_HEADING,
  mandateRules,
  STAGING_FILE,
  STAGING_REQUIREMENTS,
  readMandate,
  type MandateSection,
  type TargetMandate,
} from '../../domain/index.ts';
import {
  barFor,
  blockedCases,
  borrowedOnBar,
  excludedFromBar,
  holdsCasesBack,
  isUndecided,
  scenariosFor,
  visibleOnBar,
  type Differ,
} from '../../domain/index.ts';
import {
  contractId as asContractId,
  reservesGaps,
  dispositionOf,
  entriesIn,
  err,
  isEvaluable,
  isMandateRule,
  MOVE_RULE,
  notFound,
  ok,
  refused,
  substrateFor,
  type Contract,
  type PortError,
  type Result,
  type Scope,
} from '../../domain/index.ts';
import type { OracleClass } from '../../domain/oracle/index.ts';
import type { ArtefactCodec, FileStore, Layout, TemplateStore } from '../ports.ts';
import { contractPath, readView, type ViewDeps } from '../read-view.ts';
import * as config from './read-config.ts';

export type BriefDeps = ViewDeps & {
  readonly templates: TemplateStore;
};

const listOrNone = (items: readonly string[], none: string): string =>
  items.length === 0 ? `_${none}_` : items.map((i) => `- ${i}`).join('\n');

/**
 * The authorship block for the brief.
 *
 * A declared gap is a region whose rule a person owns (R-54, R-55, R-56). The builder implements the
 * most likely behaviour there, like any other point the record leaves open, and marks it, so the
 * target is complete and the region is scored low until a person confirms it.
 */
const authorshipBlock = (contract: Contract): string => {
  if (!reservesGaps(contract.authorship)) return '_An agent builds all of this._';
  const lines = [
    `**Written by: ${contract.authorship}.**`,
    '',
    'A person owns the rule in each region below. Build each one complete, on the most likely',
    'behaviour: what the source observably does, and where nothing is observed, the closest',
    'reading of the source and its platform. Mark the region as a confidence item, as described',
    'under "When to stop", and list it in your report with what you based it on. It is scored',
    'low until the person who owns the rule confirms it, so a reviewer can tell it from',
    'behaviour the record established.',
    '',
  ];
  for (const gap of contract.gaps) {
    lines.push(
      `### Gap: ${gap.id}`,
      '',
      `- what belongs here: ${gap.what}`,
      `- why a person owns it: ${gap.why}`,
      `- source to work from: ${gap.sourceRefs.join(', ')}`,
      '',
    );
  }
  return lines.join('\n');
};

/** The oracle class, said to someone who has never heard the term. */
const ORACLE_IN_PLAIN_WORDS: Readonly<Record<OracleClass, string>> = {
  1: 'oracle class 1, by running the source. The recorded cases were checked against it.',
  2: 'oracle class 2, from recordings of the source running. Nothing outside what was recorded was checked.',
  3: 'oracle class 3, by reading its code. It was never run, so a recorded case may be wrong at the edges.',
};

/**
 * A scenario as the builder needs it: what the source does, without the record's history.
 *
 * SUPERSEDES and SUPERSEDED BY name checks the builder cannot see and has no use for. The
 * first rebuild listed them as references it could not follow. EVIDENCE names where a case was
 * seen, in the source or a capture the builder does not hold, so it is left out too, and so is
 * PATHS, which names lines of a source the builder does not read (R-21).
 */
// A case on the bar waits on nothing, whatever its BLOCKED BY once said: a blocked case is off
// the bar, and a decided mapping has released it. The move 010 builder read the stale label
// on a case whose mapping had been decided.
const forBuilder = (sc: Scenario): Scenario => ({
  ...sc,
  supersedes: '',
  supersededBy: '',
  blockedBy: [],
  deferredTo: [],
  evidence: '',
  paths: [],
});

/**
 * The parts of the architecture a contract owns: each part whose heading names the contract's
 * id, down to the next heading at its level or above. A heading may name several contracts, so
 * a part every brief needs names each of them.
 */
const ownedParts = (architecture: string, contract: string): string => {
  const escaped = contract.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = new RegExp(`(^|[^\\w-])${escaped}([^\\w-]|$)`, 'i');
  let fenced = false;
  let owning = 0;
  const out: string[] = [];
  for (const line of architecture.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading !== null) {
      const level = heading[1]!.length;
      if (owning > 0 && level <= owning) owning = 0;
      if (owning === 0 && names.test(heading[2]!.replace(/`/g, ''))) owning = level;
    }
    if (owning > 0) out.push(line);
  }
  return out.join('\n');
};

/** Every capture a piece of text names by file, as `<folder>/<file>`, the folder empty when bare. */
const capturesNamed = (text: string): readonly string[] => [
  ...new Set(
    [...text.matchAll(/(?:captures\/([\w.-]+)\/)?\b([0-9][\w.-]*\.http)\b/g)].map(
      (m) => `${m[1] ?? ''}/${m[2]}`,
    ),
  ),
];

/**
 * The captured answers the architecture names by file: whole where this contract needs them,
 * and by name and status line everywhere else.
 *
 * The architecture may say to serve a captured page byte for byte, and the builder reads the
 * brief and nothing else. A builder told to serve pages it cannot open is stuck, and carrying every
 * capture the architecture names into every brief makes each brief large with pages only one
 * contract needs.
 *
 * A capture is carried whole when a case this brief shows names it, or when the architecture
 * names it in a part this contract owns: under a heading that names the contract's id. Every
 * other capture the architecture names is listed with its status line only. A name with its
 * folder, `captures/<folder>/<file>.http`, is found there; a bare file name is found in the
 * first capture folder holding it.
 */
const capturedAnswers = (
  deps: BriefDeps,
  architecture: string,
  contract: string,
  cases: string,
): string => {
  const root = deps.files.join(deps.layout.root, 'captures');
  const folders = deps.files.listDirectories(root);
  const known = folders.ok ? folders.value : [];
  const owned = new Set(capturesNamed(ownedParts(architecture, contract)));
  const found = capturesNamed(architecture).flatMap((name) => {
    const [folder, file] = name.split('/') as [string, string];
    const where = folder !== '' ? [folder] : known;
    const hit = where.find((f) => deps.files.exists(deps.files.join(root, f, file)));
    if (hit === undefined) return [];
    const text = deps.files.read(deps.files.join(root, hit, file));
    const whole = owned.has(name) || cases.includes(file);
    return text.ok ? [{ name: `${hit}/${file}`, text: text.value, whole }] : [];
  });
  if (found.length === 0) return '';
  const blocks = found.filter((c) => c.whole).map(({ name, text }) => {
    const split = text.search(/\r?\n\r?\n/);
    const head = split < 0 ? text : text.slice(0, split);
    const body = split < 0 ? '' : text.slice(split).replace(/^\r?\n\r?\n/, '');
    const endings = body.includes('\r\n') ? 'a carriage return and a line feed' : 'a line feed';
    const last = /\r?\n$/.test(body) ? 'a line ending after the last line' : 'no line ending after the last line';
    return [
      `### ${name}`,
      '',
      `The status line and headers, then the body. In the body every line ends with ${endings}, and there is ${last}. The body is exactly ${new TextEncoder().encode(body).length} bytes.`,
      '',
      '````',
      head.replace(/\r/g, ''),
      '````',
      '',
      body === '' ? '_No body._' : ['````', body.replace(/\r/g, '').replace(/\n$/, ''), '````'].join('\n'),
    ].join('\n');
  });
  const listed = found.filter((c) => !c.whole);
  const others =
    listed.length === 0
      ? ''
      : [
          '### Named for other parts of the service',
          '',
          '_The architecture names these outside the parts that belong to this contract, and no ' +
            'case in this brief names them, so each is listed with its status line only. The ' +
            'brief for the contract that needs one carries it whole. If building this contract ' +
            'needs one of them byte for byte, build the most likely answer from its status line, ' +
            'mark the point as a confidence item, and ask in your report._',
          '',
          ...listed.map(({ name, text }) => `- \`${name}\`: ${text.split(/\r?\n/)[0]!.trim()}`),
        ].join('\n');
  return ['## Captured answers the architecture names', '', ...blocks, others]
    .filter((s) => s !== '')
    .join('\n\n');
};

/** A field as written, closed with a full stop, so the sentence after it reads as its own. */
const withStop = (text: string): string => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/**
 * The engineer's target mandate, at the head of the brief (ADR-0005, R-36, R-62). It is said to be the
 * engineer's and not negotiable, with the one thing to do when it cannot be met: stop the move as
 * a contradiction. Each rule it implies is listed with how it is checked, so the builder knows the
 * target will be read for it rather than taken on trust.
 */
const renderMandate = (section: MandateSection, target: string): string => {
  const read = readMandate(section);
  const m = read.mandate;
  if (m === undefined) {
    return (
      '**No complete target mandate was declared.** Stop and ask. The architecture style, the error ' +
      'model, the type conventions, the stack and the state the target must reach are the engineer\'s ' +
      'to decide, and a builder who chooses them decides what nobody asked it to.'
    );
  }
  const style = (x: TargetMandate['style']): string => {
    switch (x.kind) {
      case 'hexagonal':
        return `hexagonal. The ports are types in the application layer, in \`${x.ports}\`, and only the adapters touch the outside.`;
      case 'other':
        return x.name;
      default: {
        const never: never = x;
        return never;
      }
    }
  };
  const errors = (x: TargetMandate['errors']): string => {
    switch (x.kind) {
      case 'result':
        return (
          `every expected failure is returned as \`${x.type}\`, never thrown. Only \`${x.throwHelper}\` may throw, ` +
          `and only for this: ${x.mayThrow}`
        );
      case 'other':
        return x.text;
      default: {
        const never: never = x;
        return never;
      }
    }
  };
  const state = (x: TargetMandate['state']): string => {
    switch (x.kind) {
      case 'staging':
        return `it runs in staging: ${x.means}`;
      case 'other':
        return x.text;
      default: {
        const never: never = x;
        return never;
      }
    }
  };
  const rules = mandateRules(m, target);
  const staging =
    m.state.kind === 'staging'
      ? [
          '',
          `Running in staging requires each of these of the service as a whole, documented in \`${STAGING_FILE}\` at ` +
            "the target's root with `- start:`, `- health:`, `- logs:`, `- shutdown:` and `- smoke:` fields and a " +
            '`## Configuration` table. Build them from the first move on, not at the end: every move is verified ' +
            'by running the smoke test against the real service, and a move does not close without a passing run.',
          '',
          ...STAGING_REQUIREMENTS.map((r) => `- **${r.id}**: ${r.statement}`),
        ]
      : [];
  return [
    `**The engineer's, signed by ${m.signed}. It is not negotiable.** Build to every line of it. If you ` +
      'cannot, because a case, a mapping, the architecture below or anything else in this brief needs ' +
      'something it rules out, that is a contradiction: stop the whole move, say which line of the mandate ' +
      'and which part of the brief, and build nothing further. Do not work around it, and do not choose ' +
      'another style, error model or dependency because it seems better.',
    '',
    `- architecture: ${style(m.style)}`,
    `- layers: ${m.layers.map((l) => `${l.name} in \`${l.path}/\``).join('; ')}`,
    `- which may depend on which: ${m.layers.map((l) => `${l.name} on ${l.mayDependOn.length === 0 ? 'nothing' : l.mayDependOn.join(', ')}`).join('; ')}`,
    `- errors: ${errors(m.errors)}`,
    `- types: ${m.types.text}`,
    `- language: ${m.languageAsWritten}`,
    `- stack: ${m.stack}`,
    `- dependencies allowed: ${m.dependencies.length === 0 ? 'none.' : withStop(m.dependenciesAsWritten)} Ask before adding any other.`,
    `- the target must reach: ${state(m.state)}`,
    '',
    'What you build is checked against these rules, which follow from the mandate. They are listed again ' +
      'with the other structural rules below.',
    '',
    ...rules.map((r) => `- **${r.id}**: ${r.statement}`),
    ...staging,
  ].join('\n');
};

/**
 * The target architecture, embedded so the conformance check can be aimed at.
 *
 * Its headings are pushed down two levels so they sit inside this section rather than
 * reading as sections of the brief. Fenced blocks are left alone.
 */
const architectureFor = (deps: BriefDeps, declaredPath: string): string => {
  const paths = [
    ...(declaredPath === '' ? [] : [deps.files.join(deps.layout.cwd, declaredPath)]),
    deps.layout.architecture,
  ];
  const written =
    paths
      .map((path) => deps.files.read(path))
      .flatMap((read) => (read.ok && read.value.trim() !== '' ? [read.value] : []))[0] ?? '';
  // The mandate leads the brief on its own, so it is not repeated inside the architecture.
  const text = deps.codec.withoutSection(written, MANDATE_HEADING);
  if (text === '') {
    return (
      '**No target architecture was found.** Stop and ask. Without it the conformance check ' +
      'cannot be aimed at, and an agent will choose the language, the layers and the layout ' +
      'itself.'
    );
  }
  let fenced = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*```/.test(line)) fenced = !fenced;
      return !fenced && /^#{1,4}\s/.test(line) ? `##${line}` : line;
    })
    .join('\n')
    .trim();
};

/**
 * What the declaration does with every contract, so the builder can tell an operation that
 * is deleted from one that stays or is not moved yet. The final rebuild could not, and asked.
 */
const renderScope = (scope: Scope, current: string, substrate: ReadonlySet<string>): string =>
  (['moves', 'stays', 'deleted', 'superseded'] as const)
    .map((d) => {
      const entries = entriesIn(scope, d);
      if (entries.length === 0) {
        return `- **${d}**: ${scope.declaredEmpty.includes(d) ? 'none, on purpose' : 'not declared'}`;
      }
      const items = entries.map((e) => {
        // Substrate is a contract nothing calls from outside, so a builder looking for it among
        // the published operations finds it missing; the ninth rebuild did.
        const marks = [
          ...(e.id === current ? ['this one'] : []),
          ...(substrate.has(e.id as string) ? ['substrate, not a published operation'] : []),
        ];
        const name = `\`${e.id}\`${marks.length === 0 ? '' : ` (${marks.join('; ')})`}`;
        return d === 'moves' || e.reason === '' ? name : `${name}: ${e.reason}`;
      });
      return d === 'moves'
        ? `- **${d}**: ${items.join(', ')}`
        : `- **${d}**:\n${items.map((i) => `  - ${i}`).join('\n')}`;
    })
    .join('\n');

/**
 * One mapping, as the builder must read it.
 *
 * An undecided target construct is said plainly, with what to build there (R-54, R-55, R-56): the most
 * likely behaviour, marked as a confidence item, so the choice is visible and scored rather
 * than made silently.
 */
const renderMapping = (mm: Mapping): string => {
  const undecided = isUndecided(mm);
  return [
    `### ${mm.id}: ${mm.construct}`,
    '',
    `- in the source: ${mm.from}`,
    undecided
      ? '- in the target: **undecided.** Build the most likely behaviour here: what the source ' +
        'observably does, and where nothing is observed, the closest reading of the source and ' +
        'its platform. Mark the point as a confidence item, as described under "When to stop", ' +
        'and list it in your report. The choice is scored low until the mapping is decided.'
      : `- in the target: ${mm.to}`,
    `- what goes wrong quietly: ${mm.hazard}`,
    `- the claim behind it, ${mm.assumption === '' ? 'unclassified' : mm.assumption}: ${mm.claim}`,
  ].join('\n');
};

/**
 * One declared break, as the builder may see it.
 *
 * A break can cover a held-back check, and a check id is a slug of its title, so printing the
 * full list names the sealed cases: `abort-on-the-success-path` tells the builder what it is
 * not supposed to have read. The visible covers are listed and the rest are counted.
 */
const renderBreak = (b: DeclaredBreak, visible: ReadonlySet<string>): string => {
  const shown = b.covers.filter((id) => visible.has(id));
  const hidden = b.covers.length - shown.length;
  const covers =
    b.covers.length === 0
      ? 'no recorded case. This is a structural break only'
      : [
          shown.length === 0 ? '' : shown.join(', '),
          hidden === 0 ? '' : `${hidden} more in the held-back partition or not on the bar`,
        ]
          .filter((s) => s !== '')
          .join(', and ');
  return `### ${b.id}\n\n- what: ${b.what}\n- why: ${b.why}\n- expect: ${b.expect}\n- covers: ${covers}`;
};

/**
 * The line over an excused case. A case two breaks cover lists each break's `expect`, since
 * the target meets all of them (R-90).
 */
const excusedLine = (d: Differ): string => {
  const [only] = d.by;
  if (only !== undefined && d.by.length === 1) {
    return `**\`${d.row.id}\`**, excused by **${only.id}**. The target must instead: ${only.expect}`;
  }
  const names = d.by.map((b) => `**${b.id}**`);
  return [
    `**\`${d.row.id}\`**, excused by ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}. ` +
      'The target must instead meet every one of them:',
    '',
    ...d.by.map((b) => `- **${b.id}**: ${b.expect}`),
  ].join('\n');
};

export const buildBrief = (
  deps: BriefDeps,
  contractName: string,
  attempt: number,
  /** The move's number, such as `003`. Left out, the contract's open move is used. */
  moveNumber?: string,
): Result<string, PortError> => {
  const view = readView(deps);
  // An escalated move stays open as a record and is never built again, so it is not the one
  // a brief is for.
  const open = view.moves.filter(
    (m) => !m.archived && m.move.contract === contractName && m.move.state !== 'escalated',
  );
  const number = moveNumber ?? open.at(-1)?.move.id.slice(0, 3) ?? '(not created yet)';
  const id = asContractId(contractName);
  const contract = view.contracts.find((c) => c.id === id);
  if (contract === undefined) {
    return err(notFound(`contract document for '${contractName}'`));
  }
  const disposition = dispositionOf(view.project.scope, id);
  if (disposition !== 'moves') {
    return err(refused(`'${contractName}' is '${disposition ?? 'unassigned'}', not moving.`));
  }

  const template = deps.templates.read('move-brief.md');
  if (!template.ok) return template;

  const text = deps.files.read(contractPath(deps, contractName));
  const body = text.ok ? text.value : '';
  const { codec } = deps;

  // What the builder is measured against, computed once. Every break is passed, not only
  // the ones on this contract, because a case reaches a brief through AFFECTS and a break on
  // the contract that recorded it still governs. The brief shows the bar and nothing else:
  // not the sealed partition, not a detector that asserts nothing, and not an excused case
  // under the heading that says to preserve it.
  const blocked = blockedCases(view.contracts, view.mappings);
  const bar = barFor(view.ledger, id, view.project.declaredBreaks, new Set(blocked.keys()));
  const mustHere = new Set(bar.must.map((r) => r.id as string));

  const onTheBar = (section: BehaviourSection): string =>
    contract.sections[section]
      .map((req): Requirement => ({
        ...req,
        scenarios: req.scenarios.filter((sc) => mustHere.has(sc.id as string)).map(forBuilder),
      }))
      // A requirement with no case left on the bar is dropped whole. Its statement names
      // the behaviour, so printing it with no scenario leaks whatever it was hiding.
      .filter((req) => req.scenarios.length > 0)
      .map((req) => codec.encodeRequirement(req))
      .join('\n\n');

  /** Where a row's wording lives: this contract's document, or the one that recorded it. */
  const wordingOf = (row: CheckRow): Scenario | undefined => {
    const home = row.source === '' ? contract : view.contracts.find((c) => c.id === row.source);
    const slug = (row.id as string).split(':')[1];
    return home === undefined ? undefined : scenariosFor(home).find((sc) => sc.slug === slug);
  };

  const asCase = (row: CheckRow): string => {
    const scenario = wordingOf(row);
    return scenario === undefined
      ? `- \`${row.id}\` has its wording in \`contracts/${row.source}.md\`, which could not ` +
          'be read. Read it before building.'
      : codec.encodeRequirement({
          title: scenario.requirement,
          slug: scenario.requirement,
          statement: '',
          scenarios: [forBuilder(scenario)],
        });
  };

  // The mappings the cases on the bar depend on, in either direction, and every mapping
  // declared against this contract. A case that names MAP-8 and a brief that does not carry
  // MAP-8 leaves the builder to decide what the mapping says, which the first rebuild did. A
  // mapping whose affects names this contract is the same decision reached from the other
  // side: a borrowed case without the label left MAP-9 out of the brief it was written for.
  const mappingIds = new Set([
    ...[...bar.must, ...bar.mustDiffer.map((d) => d.row)].flatMap((row) => wordingOf(row)?.mappings ?? []),
    // What a blocked case waits on, so the builder reads that the point is undecided.
    ...bar.excluded.flatMap((x) => (x.why === 'blocked' ? (blocked.get(x.row.id as string) ?? []) : [])),
  ]);
  // And every mapping a structural rule in the brief names: INV-1 refers to MAP-5, and a brief
  // that states the rule without the mapping leaves the builder unable to read it.
  const ruleText = view.project.invariants.map((i) => `${i.statement} ${i.howChecked}`).join(' ');
  const namedByRules = new Set(ruleText.match(/\bMAP-\d+\b/g) ?? []);
  const mappings = view.mappings.filter(
    (mm) => mappingIds.has(mm.id) || mm.affects.some((a) => a === id) || namedByRules.has(mm.id),
  );
  const missingMappings = [...mappingIds].filter((mid) => !mappings.some((mm) => mm.id === mid));

  const borrowed = borrowedOnBar(bar)
    .map((row) => `**From \`${row.source}\`**, which recorded it:\n\n${asCase(row)}`)
    .join('\n\n');

  const heldBackHere = excludedFromBar(bar, 'held-out');
  const notChecks = excludedFromBar(bar, 'rejected') + excludedFromBar(bar, 'uncalibrated');
  // Named, with what each waits on, so the builder marks the point it built on the most likely
  // behaviour. The case's own wording is not shown: its THEN is the behaviour nobody has chosen.
  const waiting = bar.excluded
    .filter((x) => x.why === 'blocked')
    .map((x) => `\`${x.row.id}\` waits on ${(blocked.get(x.row.id as string) ?? []).join(', ')}`);

  // Cases recorded here that wait to be built with another contract are on that contract's bar
  // (R-30). Counted per contract and not named: a case's id is its title, and the other
  // contract may hold it back.
  const documented = new Set(view.contracts.map((c) => c.id as string));
  const deferredTo = new Map<string, number>();
  for (const sc of scenariosFor(contract)) {
    for (const to of new Set(sc.deferredTo.filter((d) => d !== id && documented.has(d)))) {
      deferredTo.set(to, (deferredTo.get(to) ?? 0) + 1);
    }
  }
  const deferred = [...deferredTo].map(([to, n]) => `${n} wait for \`${to}\``);

  const recorded = onTheBar('Recorded behaviour');
  const unnamed = onTheBar('Unnamed behaviour');
  const counterexamples = onTheBar('Counterexamples');
  const cfg = config.readConfig(deps);
  // This contract's breaks, and every other break that excuses a case shown in this brief.
  // The excused section already read all of them, while this list read only the contract's
  // own, so a brief could say a case is excused by BRK-2 and never declare BRK-2.
  const excusing = new Set(bar.mustDiffer.flatMap((d) => d.by.map((b) => b.id)));
  const breaks = view.project.declaredBreaks.filter(
    (b) => b.contract === id || excusing.has(b.id),
  );
  const substrate = substrateFor(view.project, contract.dependsOnSubstrate);

  // An empty section leaves its blank lines behind, and the first rebuild read three of them
  // at the top as content that had been removed.
  return ok(
    codec
      .fill(template.value, {
      number,
      contract: contract.name === '' ? contractName : contract.name,
      attempt: String(attempt),
      move_rule: MOVE_RULE,
      mandate: renderMandate(view.mandate, view.project.targetPath),
      authorship: authorshipBlock(contract),
      context: cfg.context === '' ? '' : `## Project context\n\n${cfg.context}\n`,
      rules: config.renderRules(cfg, 'brief'),
      scope: renderScope(
        view.project.scope,
        id as string,
        new Set(view.project.substrate.map((s) => s.id as string)),
      ),
      boundary: `${codec.section(body, 'Boundary')}\n\n- how its behaviour was established: ${ORACLE_IN_PLAIN_WORDS[contract.oracleClass]}`,
      behaviour:
        [
          recorded,
          unnamed === '' ? '' : `### Unnamed behaviour\n\n${unnamed}`,
          borrowed === ''
            ? ''
            : '### Recorded elsewhere, and still on this bar\n\n' +
              '_These were recorded against another contract and this one is measured ' +
              'against them, because it does the same thing or because they need this one ' +
              "built. They are not repeated in this contract's document, so they are carried " +
              'here._\n\n' +
              borrowed,
          heldBackHere === 0
            ? ''
            : `_${heldBackHere} case(s) for this contract are in the held-back partition and ` +
              'are not in this brief. Build for the cases above. If the build only passes ' +
              'because it was fitted to them, the held-back set is what says so at the gate._',
          deferred.length === 0
            ? ''
            : '_Some cases recorded for this contract need another contract built first, so ' +
              "they are on that contract's bar and not on this one: " + deferred.join('; ') +
              '. Build this contract without them, and do not stand in for what they need._',
          waiting.length === 0
            ? ''
            : `_${waiting.length} case(s) wait on a mapping nobody has decided, so they are not on ` +
              'the bar: ' + waiting.join('; ') + '. Build the most likely behaviour there, as each ' +
              'mapping says, mark it as a confidence item, and build everything else._',
          notChecks === 0
            ? ''
            : `_${notChecks} recorded case(s) are not checks: rejected as detectors, or never ` +
              'tried against the frozen source. Each rejection carries its reason in the ' +
              'ledger. They are not on the bar and are not shown._',
        ]
          .filter((s) => s !== '')
          .join('\n\n') || '_Nothing recorded. Nothing can be checked against this yet._',
      counterexamples: counterexamples === '' ? '_None yet._' : counterexamples,
      architecture: architectureFor(deps, view.project.architecturePath),
      captured: capturedAnswers(
        deps,
        architectureFor(deps, view.project.architecturePath),
        id as string,
        [...bar.must, ...bar.mustDiffer.map((d) => d.row)]
          .map((row) => wordingOf(row))
          .flatMap((sc) =>
            sc === undefined ? [] : [sc.evidence, ...sc.when, ...sc.then, ...sc.who, ...sc.where, sc.why],
          )
          .join('\n'),
      ),
      mappings:
        mappings.length === 0 && missingMappings.length === 0
          ? '_None. No case on the bar names a dependency substitution, none is declared against this contract, and no structural rule names one._'
          : [
              ...mappings.map(renderMapping),
              ...missingMappings.map(
                (mid) =>
                  `### ${mid}\n\n**Named by a case on the bar and not written down anywhere ` +
                  'this brief can show you.** Build the most likely behaviour at this point and mark ' +
                  'it as a confidence item, as described under "When to stop". What the mapping ' +
                  'says is a decision this brief cannot give you.',
              ),
            ].join('\n\n'),
      // A port a person decided holds nothing back says so, in place of the promise that some are (R-29).
      held_back: holdsCasesBack(view.project, view.ledger)
        ? 'Every scenario below is a check. The ones in the held-back partition are **not** here, and will ' +
          'not be, until the gate.'
        : 'Every scenario below is a check. This port holds no case back, so every case this contract is ' +
          'measured against is here.',
      substrate: listOrNone(
        substrate.map((s) => `\`${s.id}\` v${s.version}: ${s.name}. ${s.reason}`),
        'None.',
      ),
      invariants: listOrNone(
        view.project.invariants.map(
          (i) =>
            `**${i.id}**${isMandateRule(i.id) ? ", from the engineer's target mandate" : ''}: ${i.statement}` +
            (isEvaluable(i) ? ` (checked: ${i.howChecked})` : ' (not machine checked)'),
        ),
        'None declared, which the validator refuses.',
      ),
      covered:
        bar.mustDiffer.length === 0
          ? '_None. Every case above is on the behaviour bar, and every one must agree._'
          : [
              ...bar.mustDiffer.map((d) => `${excusedLine(d)}\n\n${asCase(d.row)}`),
              '_These are **not** on the behaviour bar. Each records what the source does, and ' +
                'a declared break says the target must not do it, so the correct outcome is ' +
                "that it differs in the way the break's `expect` describes. Making one of " +
                'these pass is reproducing the behaviour somebody decided to be rid of. The ' +
                'rest of the cases above are the bar, and every one of them must agree._',
            ].join('\n\n'),
      breaks:
        breaks.length === 0
          ? '_None. Every behaviour above is to be preserved._'
          : [
              ...breaks.map((b) => renderBreak(b, visibleOnBar(bar))),
              '_Behaviour that must **not** be preserved. It was declared before any result ' +
                'was seen. Reproducing it here is a failure, not a pass._',
            ].join('\n\n'),
      })
      .split('\n')
      .reduce(collapseOutsideFences, { lines: [], fence: '', blank: false }).lines.join('\n'),
  );
};

/**
 * Runs of blank lines become one, except inside a fenced block. Collapsing everywhere took two
 * bytes out of a captured page the brief carries byte for byte, whose body begins with two
 * blank lines.
 */
const collapseOutsideFences = (
  acc: { lines: string[]; fence: string; blank: boolean },
  line: string,
): { lines: string[]; fence: string; blank: boolean } => {
  const marker = /^(`{3,}|~{3,})/.exec(line)?.[1];
  if (acc.fence !== '') {
    acc.lines.push(line);
    if (marker !== undefined && line.trim() === acc.fence) acc.fence = '';
    return acc;
  }
  if (marker !== undefined) {
    acc.lines.push(line);
    return { ...acc, fence: marker, blank: false };
  }
  const blank = line.trim() === '';
  if (!(blank && acc.blank)) acc.lines.push(line);
  return { ...acc, blank };
};
