#!/usr/bin/env node
/**
 * The composition root and the only place a `Result` becomes an exit code. Wiring happens here, in
 * plain code, top to bottom.
 */
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

import {
  declaredNoBaseline,
  declaredTargets,
  currentMove,
  describe,
  isEvolutionKind,
  isReason,
  isStage,
  nextUp,
  nextMove,
  isUnresolved,
  questionsInReport,
  signatureText,
  statedPathNoCase,
  statementOf,
  type PortError,
  type Result,
  type Stage,
} from '../domain/index.ts';
import {
  AGENTS,
  discoverLayout,
  findAgent,
  layoutFor,
  markdownCodec,
  nodeClock,
  nodeFileStore,
  nodeHasher,
  packageCommands,
  packageTemplates,
  packageVersion,
  today,
} from '../adapters/index.ts';
import { RECORD_DIR, type Layout } from '../application/index.ts';
import * as app from '../application/index.ts';
import * as render from './render.ts';

/** Everything the use cases can ask for. Each takes only the part it needs. */
const env = (layout: Layout) => ({
  files: nodeFileStore,
  codec: markdownCodec,
  // What is written into the record names the folder the port has (ADR-0008).
  templates: packageTemplates,
  clock: nodeClock,
  hash: nodeHasher,
  layout,
});

type Env = ReturnType<typeof env>;
type Values = Record<string, unknown>;

const out = (text: string): void => {
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
};

const asJson = (value: unknown): void => out(JSON.stringify(value, null, 2));

const fail = (message: string): never => {
  process.stderr.write(`speclift: ${message}\n`);
  process.exit(1);
};

/** The one place an error value becomes a message and a non-zero exit. */
const unwrap = <T>(result: Result<T, PortError>): T => {
  if (result.ok) return result.value;
  return fail(describe(result.error));
};

const str = (v: Values, key: string): string => {
  const value = v[key];
  // A flag that takes text and was given none parses as `true`, which was then recorded as the
  // text: `--not-covered` alone wrote the reason "true" over the one that was there (R-96).
  if (value === true) return fail(`--${key} needs a value`);
  const text = Array.isArray(value) ? String(value.at(-1) ?? '') : value === undefined ? '' : String(value);
  // Followed by another flag, the flag took that flag as its text: `--withdraw --json` withdrew a
  // path for the reason "--json", which cannot be undone (R-96).
  if (/^--[a-z][\w-]*$/.test(text)) return fail(`--${key} needs a value, and was given '${text}'`);
  return text;
};

/**
 * A flag that takes a reason. Left out it is empty, and the command says whether it needs one.
 * Given, it has to be a reason: `tbd` and `n/a` stand where one should be (R-87).
 */
const reasonFlag = (v: Values, key: string): string => {
  const text = str(v, key);
  return text !== '' && !isReason(text) ? fail(`--${key} takes a reason, and '${text.trim()}' is not one`) : text;
};

const needLayout = (): Layout => {
  const found = discoverLayout();
  if (found === undefined) {
    return fail(`no ${RECORD_DIR}/project.md found. Run 'speclift init' first`);
  }
  return found;
};

/**
 * Say so, on stderr, when the agent commands installed in the port are not the ones this version
 * of `speclift` ships (R-95). The commands are copied in at `speclift init` and nothing refreshed
 * them, so after an upgrade an agent went on following the old instructions against new rules.
 */
const warnOfStaleCommands = (): void => {
  const layout = discoverLayout();
  if (layout === undefined) return;
  for (const agent of AGENTS) {
    const found = packageCommands.differing(nodeFileStore.join(layout.cwd, agent.dir), agent.filename);
    if (!found.ok) continue;
    const { changed, missing } = found.value;
    if (changed.length === 0 && missing.length === 0) continue;
    process.stderr.write(
      `speclift: the commands installed for ${agent.label} in ${agent.dir} are not the ones this version of speclift ships` +
        `${changed.length === 0 ? '' : `. Differs: ${changed.join(', ')}`}` +
        `${missing.length === 0 ? '' : `. Not installed: ${missing.join(', ')}`}` +
        `. An agent would follow the old instructions. Run 'speclift agents install --agent ${agent.id}'\n`,
    );
  }
};

const main = (argv: readonly string[]): void => {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: false,
    options: {
      name: { type: 'string' },
      source: { type: 'string' },
      target: { type: 'string' },
      operation: { type: 'string' },
      agent: { type: 'string', multiple: true },
      contract: { type: 'string' },
      partition: { type: 'string' },
      calibration: { type: 'string' },
      title: { type: 'string' },
      when: { type: 'string' },
      then: { type: 'string' },
      why: { type: 'string' },
      who: { type: 'string' },
      reject: { type: 'string' },
      attempt: { type: 'string' },
      stage: { type: 'string' },
      kind: { type: 'string' },
      on: { type: 'string' },
      places: { type: 'string' },
      slot: { type: 'string' },
      beside: { type: 'string' },
      what: { type: 'string' },
      invalidates: { type: 'string' },
      from: { type: 'string' },
      where: { type: 'string' },
      endpoint: { type: 'string' },
      note: { type: 'string' },
      requirement: { type: 'string' },
      statement: { type: 'string' },
      provenance: { type: 'string' },
      evidence: { type: 'string' },
      affects: { type: 'string' },
      'deferred-to': { type: 'string' },
      mappings: { type: 'string' },
      unnamed: { type: 'boolean' },
      paths: { type: 'string' },
      'not-covered': { type: 'string' },
      withdraw: { type: 'string' },
      case: { type: 'string' },
      outcome: { type: 'string' },
      break: { type: 'string' },
      reachable: { type: 'string' },
      move: { type: 'string' },
      method: { type: 'string' },
      basis: { type: 'string' },
      action: { type: 'string' },
      gap: { type: 'string' },
      by: { type: 'string' },
      concerns: { type: 'string' },
      'confirm-by': { type: 'string' },
      how: { type: 'string' },
      command: { type: 'string' },
      result: { type: 'string' },
      delegated: { type: 'string' },
      holds: { type: 'boolean' },
      vacuous: { type: 'boolean' },
      'higher-bar': { type: 'string' },
      amended: { type: 'string' },
      accept: { type: 'boolean' },
      strict: { type: 'boolean' },
      force: { type: 'boolean' },
      json: { type: 'boolean' },
      write: { type: 'boolean' },
      all: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });

  const [command, ...rest] = positionals as string[];
  const v = values as Values;

  if (v.version === true) return out(packageVersion());

  // The help names the record folder the port in hand uses (ADR-0008).
  if (command === undefined || v.help === true || command === 'help') {
    return out(render.HELP);
  }

  if (command !== 'init' && command !== 'agents') warnOfStaleCommands();

  switch (command) {
    case 'init':
      return cmdInit(v);
    case 'contract':
      return cmdContract(rest, v);
    case 'checks':
      return cmdChecks(rest, v);
    case 'register':
      return cmdRegister(v);
    case 'rules':
      return cmdRules(rest, v);
    case 'conflicts':
      return cmdConflicts(v);
    case 'mappings':
      return cmdMappings(v);
    case 'additions':
      return cmdAdditions(rest, v);
    case 'results':
      return cmdResults(rest, v);
    case 'target':
      return cmdTarget(rest);
    case 'discovery':
      return cmdDiscovery(rest, v);
    case 'unknowns':
      return cmdUnknowns(v);
    case 'questions':
      return cmdQuestions(rest, v);
    case 'next':
      return cmdNext(v);
    case 'amend':
      return cmdAmend(rest, v);
    case 'amendments':
      return cmdAmendments(v);
    case 'evolvability':
      return cmdEvolvability(rest, v);
    case 'move':
      return cmdMove(rest, v);
    case 'counterexample':
      return cmdCounterexample(rest, v);
    case 'validate':
      return cmdValidate(v);
    case 'status':
      return cmdStatus(v);
    case 'archive':
      return cmdArchive(rest);
    case 'evidence':
      return cmdEvidence();
    case 'agents':
      return cmdAgents(rest, v);
    case 'confidence':
      return cmdConfidence(rest, v);
    case 'mandate':
      return cmdMandate(v);
    case 'staging':
      return cmdStaging(rest, v);
    default:
      return fail(`unknown command '${command}'. Run 'speclift help'`);
  }
};

const cmdInit = (v: Values): void => {
  const cwd = process.cwd();
  const deps: Env = env(layoutFor(cwd));
  const written = unwrap(
    app.initialisePort(deps, {
      name: str(v, 'name') === '' ? basename(cwd) : str(v, 'name'),
      source: str(v, 'source') === '' ? '[NEEDS DECISION: path to the source]' : str(v, 'source'),
      // The app sits at the repository's root by default, beside the record (ADR-0006).
      target: str(v, 'target') === '' ? '.' : str(v, 'target'),
      force: v.force === true,
    }),
  );

  for (const path of written) out(`created  ${deps.files.relative(path)}`);
  if (written.length === 0) {
    out(`${RECORD_DIR}/ already exists. Nothing overwritten. Use --force to replace.`);
  }

  for (const id of (v.agent as string[] | undefined) ?? ['claude']) {
    const agent = findAgent(id);
    if (agent === undefined) {
      process.stderr.write(`speclift: unknown agent '${id}', skipped\n`);
      continue;
    }
    const files = unwrap(
      packageCommands.copyInto(deps.files.join(cwd, agent.dir), agent.filename),
    );
    out(`installed ${files.length} commands for ${agent.label} in ${agent.dir}`);
    out(`  try ${agent.invoke('characterize')}`);
  }

  out(
    `\nNext: answer the open decisions in ${RECORD_DIR}/project.md, then run \`speclift validate\`.\n` +
      'The framework refuses while one is open rather than choosing a default, because\n' +
      'on a port every default is a behaviour change nobody reviewed.',
  );
};

const cmdContract = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, id] = rest;

  if (action === undefined || action === 'list') {
    const view = app.readView(deps);
    const rows = view.contracts.map((c) => ({
      id: c.id,
      seam: c.seam,
      oracleClass: c.oracleClass,
      scenarios: c.sections['Recorded behaviour'].length,
      unnamed: c.sections['Unnamed behaviour'].length,
      // Prose under Unnamed behaviour is read as nothing, so it is shown beside the count (R-20).
      unnamedProse: c.unnamedProse.length,
      counterexamples: c.sections['Counterexamples'].length,
    }));
    if (v.json === true) return asJson(rows);
    if (rows.length === 0) {
      return out('no contracts yet. Run /speclift:characterize in your agent.');
    }
    for (const r of rows) {
      out(
        `${r.id.padEnd(30)} seam ${r.seam.padEnd(12)} oracle ${r.oracleClass}  ` +
          `${r.scenarios} requirement(s), ${r.unnamed} unnamed` +
          (r.unnamedProse === 0 ? '' : ` and ${r.unnamedProse} item(s) of prose there not read as cases`) +
          `, ${r.counterexamples} counterexample(s)`,
      );
    }
    return;
  }

  if (action === 'case') return cmdContractCase(id, v);
  if (action === 'path') return cmdContractPath(rest.slice(1), v);
  if (action === 'paths') {
    const found = unwrap(app.reportPaths(deps, id ?? ''));
    if (v.json === true) return asJson(found);
    return out(render.paths(found));
  }
  if (action !== 'add') return fail(`unknown 'contract' action '${action}'`);
  if (id === undefined) return fail('contract add needs an id');

  const path = unwrap(
    app.addContract(deps, {
      id,
      name: str(v, 'name'),
      operation: str(v, 'operation'),
      force: v.force === true,
    }),
  );
  out(`created  ${deps.files.relative(path)}`);
  out(
    'Record what the source does as requirements and scenarios, with provenance on each.\n' +
      "Then run 'speclift checks sync'. Something read from code is a claim about the code.",
  );
};

const list = (v: Values, key: string): readonly string[] =>
  str(v, key).split(',').map((x) => x.trim()).filter((x) => x !== '' && !/^none$/i.test(x));

const cmdContractCase = (contract: string | undefined, v: Values): void => {
  if (contract === undefined) {
    return fail(
      'speclift contract case <contract> --requirement R --title T --provenance P --evidence E --when W --then T2',
    );
  }
  const deps = env(needLayout());
  const id = unwrap(
    app.addCase(deps, {
      contract,
      requirement: str(v, 'requirement'),
      statement: str(v, 'statement'),
      unnamed: v.unnamed === true,
      title: str(v, 'title'),
      provenance: str(v, 'provenance'),
      source: str(v, 'source'),
      evidence: str(v, 'evidence'),
      when: str(v, 'when'),
      then: str(v, 'then'),
      who: str(v, 'who'),
      where: str(v, 'where'),
      // The WHY of a case, where `unknown` is the answer the instructions ask for. It is not a reason flag.
      why: str(v, 'why'),
      affects: list(v, 'affects'),
      mappings: list(v, 'mappings'),
      deferredTo: list(v, 'deferred-to'),
      paths: list(v, 'paths'),
    }),
  );
  out(`recorded ${id} in contracts/${contract}.md, and put it in the ledger.`);
  out(`It is uncalibrated. Try it against the source: speclift checks calibrate ${id} --accept --method M --note "..."`);
};

/**
 * `speclift contract path <contract> ...`: list a path, mark one not covered, or name one on a case
 * already recorded. Each writes the contract through the codec (R-21).
 */
const cmdContractPath = (rest: readonly string[], v: Values): void => {
  const [contract, id] = rest;
  if (contract === undefined) {
    return fail(
      'speclift contract path <contract> --where <file>:<lines> --what W [--not-covered REASON --who NAME]\n' +
        '      speclift contract path <contract> --where "platform: <what provides it>" --what W --evidence E\n' +
        '      speclift contract path <contract> <P-n> --not-covered REASON --who NAME\n' +
        '      speclift contract path <contract> <P-n> --case <case>\n' +
        '      speclift contract path <contract> <P-n> --withdraw REASON',
    );
  }
  const deps = env(needLayout());
  const reason = reasonFlag(v, 'not-covered');
  if (id === undefined) {
    const path = unwrap(
      app.addPath(deps, {
        contract,
        where: str(v, 'where'),
        what: str(v, 'what'),
        evidence: str(v, 'evidence'),
        notCovered: reason,
        decidedBy: str(v, 'who'),
      }),
    );
    out(`listed ${path.id} in contracts/${contract}.md: ${path.where}, ${path.what}`);
    if (path.evidence !== '') out(`Evidence that the platform does this: ${path.evidence}`);
    return out(
      path.notCovered !== ''
        ? `Marked not covered: ${path.notCovered}. Decided by ${path.decidedBy ?? ''}.`
        : statementOf(path) !== undefined
          ? `${statedPathNoCase(contract, path.id)}.`
          : `It needs a case that names it, with \`- **PATHS** ${path.id}\`, a case read from its lines when nothing was captured, ` +
            `or a person's decision that it goes without one: speclift contract path ${contract} ${path.id} --not-covered "..." --who <name>`,
    );
  }
  const named = str(v, 'case');
  if (named !== '') {
    const done = unwrap(app.namePathOnCase(deps, contract, id, named));
    return out(`${done.case} now names ${done.paths.join(', ')}.`);
  }
  const withdrawing = reasonFlag(v, 'withdraw');
  if (withdrawing !== '') {
    const done = unwrap(app.withdrawPath(deps, contract, id, withdrawing));
    out(`${done.path.id} is withdrawn from the list: ${done.path.withdrawn ?? ''}`);
    if (done.cases.length > 0) out(`No longer named by: ${done.cases.join(', ')}`);
    if (done.heldBack > 0) out(`No longer named by ${done.heldBack} held-back case(s) either, which are not named while the seal is shut.`);
    return out('Its row stays, its id is not given again, and the gate lists it with the reason.');
  }
  if (reason === '') return fail(`speclift contract path ${contract} ${id} --not-covered REASON --who NAME, --case <case> or --withdraw REASON`);
  const was = unwrap(app.reportPaths(deps, contract))[0]?.rows.find((r) => r.path.id === id)?.path;
  const before = was?.notCovered ?? '';
  const beforeWho = was?.decidedBy ?? '';
  const path = unwrap(app.markNotCovered(deps, contract, id, reason, str(v, 'who')));
  out(`${path.id} is marked not covered: ${path.notCovered}. Decided by ${path.decidedBy ?? ''}.`);
  if (before !== '' && before !== path.notCovered) out(`The reason it replaces: ${before}`);
  // A decision made by one person and replaced by another is said, not overwritten silently.
  if (beforeWho !== '' && beforeWho !== (path.decidedBy ?? '')) out(`It replaces the decision of ${beforeWho}.`);
};

const calibrationFilter = (value: string): 'calibrated' | 'uncalibrated' | 'rejected' =>
  value === 'calibrated' || value === 'uncalibrated' || value === 'rejected'
    ? value
    : fail('--calibration must be calibrated, uncalibrated or rejected');

const cmdChecks = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, id] = rest;

  switch (action) {
    case undefined:
    case 'list': {
      const rows = unwrap(
        app.listChecks(deps, {
          ...(str(v, 'contract') === '' ? {} : { contract: str(v, 'contract') }),
          ...(str(v, 'partition') === ''
            ? {}
            : { partition: str(v, 'partition') as 'tuned' | 'held-out' }),
          ...(str(v, 'calibration') === ''
            ? {}
            : { calibration: calibrationFilter(str(v, 'calibration')) }),
          includeOrphaned: v.all === true,
        }),
      );
      if (v.json === true) return asJson(rows);
      return out(render.checks(rows, app.checkSummary(deps)));
    }

    case 'sync': {
      const report = unwrap(app.syncChecks(deps));
      if (v.json === true) {
        return asJson({
          total: report.total,
          added: report.added.map((r) => r.id),
          orphaned: report.orphaned.map((r) => r.id),
          repartitioned: report.repartitioned,
          keptTuned: report.keptTuned,
        });
      }
      out(`${report.total} check(s) in the ledger.`);
      for (const r of report.added) out(`  added     ${r.id}  ${r.partition}`);
      for (const r of report.orphaned) out(`  orphaned  ${r.id}  (its scenario is gone)`);
      for (const r of report.repartitioned) out(`  moved     ${r}`);
      if (report.keptTuned.length > 0) {
        out(`  ${report.keptTuned.length} check(s) stay tuned: a brief has already shown them, so they cannot be held back.`);
      }
      if (report.added.length === 0 && report.orphaned.length === 0 && report.repartitioned.length === 0) out('  nothing changed.');
      return;
    }

    case 'calibrate': {
      const from = str(v, 'from');
      if (from !== '') {
        // A bulk calibration: every row names its own method and what it compared.
        const entries = deps.codec.decodeCalibrationBatch(readFileSync(from, 'utf8'));
        const rows = unwrap(app.calibrateBulk(deps, entries));
        out(`calibrated ${rows.length} check(s) in bulk, each with its own method and note.`);
        return out('The evidence pack counts them as a bulk calibration.');
      }
      if (id === undefined) return fail('checks calibrate needs a check id, or --from <file> for a bulk calibration');
      const reject = reasonFlag(v, 'reject');
      if (v.accept !== true && reject === '') {
        return fail(
          'pass --accept --method "<how it was tried>" --note "<what was compared>", ' +
            'or --reject "why it is a broken detector"',
        );
      }
      const row = unwrap(
        app.calibrateCheck(deps, {
          id,
          verdict: v.accept === true ? 'calibrated' : 'rejected',
          note: reject,
          method: str(v, 'method'),
          compared: v.accept === true ? str(v, 'note') : '',
        }),
      );
      return out(
        `${row.id}: ${row.calibration}` +
          (row.method === '' ? '' : ` by ${row.method}`) +
          (row.note === '' ? '' : ` (${row.note})`),
      );
    }

    case 'seal': {
      const seal = unwrap(app.sealPartition(deps));
      out(`sealed ${seal.heldOutCount} check(s) at ${seal.sealedAt}`);
      out(`digest ${seal.digest}`);
      return out('They are not readable until `speclift checks open`, and opening is recorded.');
    }

    case 'open': {
      const who = str(v, 'who');
      if (who === '') return fail('--who is required. An opening with no name is not a record');
      const seal = unwrap(
        app.openPartition(deps, { who, why: reasonFlag(v, 'why') === '' ? 'gate' : reasonFlag(v, 'why') }),
      );
      out(`opened by ${who}. ${seal.openings.length} opening(s) recorded.`);
      if (seal.openings.length > 1) {
        out('This is not the first. Every one is in the evidence.');
      }
      return;
    }

    default:
      return fail(`unknown 'checks' action '${action}'`);
  }
};

const cmdRegister = (v: Values): void => {
  const deps = env(needLayout());
  const entries = app.reportRegister(deps);
  if (v.json === true) return asJson(entries);
  out(render.register(entries));
};

const cmdMove = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, target] = rest;

  if (action === undefined || action === 'list') {
    const moves = app.readView(deps).moves.map((m) => m.move);
    if (v.json === true) return asJson(moves);
    for (const m of moves) {
      out(
        `${m.id.padEnd(34)} ${m.state.padEnd(11)} attempt ${m.attempt === 0 ? '-' : m.attempt}  ` +
          `tasks ${m.tasksDone}/${m.tasksTotal}  touches ${m.touches}`,
      );
    }
    return;
  }

  if (target === undefined) return fail(`move ${action} needs an argument`);

  switch (action) {
    case 'new': {
      const dir = unwrap(app.createMove(deps, target, v.force === true));
      out(`created  ${deps.files.relative(dir)}`);
      return out('  brief.md plan.md tasks.md evidence.md behaviour-delta.md');
    }
    case 'next': {
      const { attempt } = unwrap(app.startNextAttempt(deps, target));
      return out(
        `attempt ${attempt}: brief rebuilt from clean, with every counterexample so far.\n` +
          'Every box in tasks.md is unticked: what was ticked was true of the attempt that failed.\n' +
          'Revert the working tree before building. Never patch a failed attempt.',
      );
    }
    case 'brief': {
      // The first move in the list used to be taken, move 004, so a fresh move read attempt 3
      // of 3. A contract whose current move is archived gets attempt 1 of a move not yet made.
      const move = currentMove(app.readView(deps).moves, target);
      const attempt =
        move === undefined || move.archived ? 1 : Math.max(move.move.attempt, 1);
      if (v.write === true) {
        const done = unwrap(app.rewriteBrief(deps, target));
        return out(`rewrote ${deps.files.relative(done.path)} for attempt ${done.attempt}, from the record as it stands.`);
      }
      process.stdout.write(unwrap(app.buildBrief(deps, target, attempt)));
      return;
    }
    default:
      return fail(`unknown 'move' action '${action}'`);
  }
};

const cmdCounterexample = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [contract] = rest;
  const title = str(v, 'title');
  const when = str(v, 'when');
  const then = str(v, 'then');
  if (contract === undefined || title === '' || when === '' || then === '') {
    return fail(
      'counterexample needs <contract> --title T --when W --then T2.\n' +
        'A counterexample with no WHEN and THEN is a note, and a note cannot be checked',
    );
  }
  const id = unwrap(
    app.addCounterexample(deps, {
      contract,
      title,
      when,
      then,
      attempt: Number.parseInt(str(v, 'attempt'), 10) || 1,
    }),
  );
  out(`appended ${id} to contracts/${contract}.md.`);
  out('It is part of the specification now and nothing removes it.');
  out("Run 'speclift checks sync' to put it in the ledger.");
};

const cmdValidate = (v: Values): void => {
  const deps = env(needLayout());
  const requested = str(v, 'stage');
  if (requested !== '' && !isStage(requested)) {
    return fail(`--stage must be assess, declare, port or gate`);
  }
  const stage: Stage = requested === '' ? 'gate' : requested;
  const result = app.validatePort(deps, v.strict === true, stage, today());
  if (v.json === true) asJson(result);
  else out(render.issues(result));
  if (!result.ok) process.exit(1);
};

const cmdRules = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, id] = rest;

  switch (action) {
    case undefined:
    case 'list': {
      const rows = app.listRules(deps);
      if (v.json === true) return asJson(rows);
      return out(render.rules(rows));
    }
    case 'sync': {
      const report = unwrap(app.syncRuleCalibration(deps));
      if (v.json === true) return asJson(report);
      out(`${report.rows.length} rule(s) in the ledger.`);
      for (const added of report.added) out(`  added     ${added}`);
      for (const gone of report.orphaned) out(`  dropped   ${gone}  (no longer declared)`);
      if (report.added.length === 0 && report.orphaned.length === 0) out('  nothing changed.');
      return;
    }
    case 'calibrate': {
      if (id === undefined) return fail('rules calibrate needs a rule id');
      const higherBar = reasonFlag(v, 'higher-bar');
      const amended = reasonFlag(v, 'amended');
      if (v.holds !== true && v.vacuous !== true && higherBar === '' && amended === '') {
        return fail(
          'pass --holds, --vacuous (there is no target code yet), --higher-bar "what the ' +
            'existing target code does that this forbids", or --amended "what the rule got wrong"',
        );
      }
      const verdict =
        v.holds === true
          ? 'holds'
          : v.vacuous === true
            ? 'vacuous'
            : higherBar !== ''
              ? 'higher-bar'
              : 'amended';
      const note = higherBar !== '' ? higherBar : amended !== '' ? amended : str(v, 'note');
      const row = unwrap(app.recordRuleVerdict(deps, { id, verdict, note }));
      return out(`${row.id}: ${row.verdict}${row.note === '' ? '' : ` (${row.note})`}`);
    }
    default:
      return fail(`unknown 'rules' action '${action}'`);
  }
};

const cmdMappings = (v: Values): void => {
  const deps = env(needLayout());
  const found = app.reportMappings(deps);
  if (v.json === true) return asJson(found);
  out(render.mappings(found));
};

const cmdUnknowns = (v: Values): void => {
  const deps = env(needLayout());
  const found = app.reportUnknowns(deps);
  if (v.json === true) return asJson(found);
  out(render.unknowns(found));
};

const cmdQuestions = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, arg] = rest;
  if (action === undefined || action === 'list') {
    const found = app.readView(deps).questions;
    if (v.json === true) return asJson(found);
    if (found.length === 0) return out('no questions recorded.');
    for (const q of found) {
      out(`${q.id.padEnd(6)} ${q.status.padEnd(9)} ${q.from}: ${q.text}`);
      if (q.resolution !== '') out(`       ${q.resolution}`);
    }
    const open = found.filter((q) => q.status === 'open').length;
    return out(`\n${found.length} question(s), ${open} open.`);
  }
  if (action === 'import') {
    if (arg === undefined) return fail('speclift questions import <report.md> --from <where>');
    const text = readFileSync(arg, 'utf8');
    const added = unwrap(app.importQuestions(deps, text, str(v, 'from')));
    if (added.length === 0) {
      return out(
        questionsInReport(text).length === 0
          ? 'the report says the builder had no questions. Nothing recorded.'
          : 'every question in that report is already recorded.',
      );
    }
    return out(`recorded ${added.length} question(s), ${added[0]?.id} to ${added.at(-1)?.id}, all open.`);
  }
  if (action === 'add') {
    if (arg === undefined) return fail('speclift questions add "<question>" --from <where>');
    const q = unwrap(app.addQuestion(deps, arg, str(v, 'from')));
    return out(`${q.id}: open.`);
  }
  if (action === 'beyond') {
    if (arg === undefined) return fail('speclift questions beyond <id> --endpoint <contract> --why "..."');
    const endpoint = str(v, 'endpoint');
    const why = reasonFlag(v, 'why');
    const q = unwrap(
      app.resolveQuestion(deps, arg, 'beyond', endpoint === '' || why === '' ? '' : `${endpoint}: ${why}`),
    );
    return out(`${q.id}: beyond, left to the fence on ${endpoint}.`);
  }
  if (action === 'answer' || action === 'accept') {
    if (arg === undefined) return fail(`speclift questions ${action} <id> ${action === 'answer' ? '--where' : '--why'} "..."`);
    const q = unwrap(
      app.resolveQuestion(
        deps,
        arg,
        action === 'answer' ? 'answered' : 'accepted',
        action === 'answer' ? str(v, 'where') : reasonFlag(v, 'why'),
        action === 'accept' ? signatureText(str(v, 'who'), str(v, 'delegated')) : '',
      ),
    );
    return out(`${q.id}: ${q.status}${q.signed === '' ? '' : `, ${q.signed}`}.`);
  }
  return fail(`unknown questions action '${action}'. Use list, import, answer, accept or beyond`);
};

const cmdNext = (v: Values): void => {
  const deps = env(needLayout());
  const view = app.readView(deps);
  const started = new Set(view.moves.map((mv) => mv.move.contract as string));
  // A prioritised contract whose substrate is not ported waits for it, and the substrate is
  // proposed in its place (R-35, R-45).
  const entry = nextMove(view, nextUp(view.project, started));
  if (v.json === true) return asJson(entry ?? null);
  if (entry === undefined) {
    return out(
      view.project.priorities.length === 0
        ? 'nothing is prioritised. Name up to three in project.md under Priority.'
        : 'every prioritised contract has a move. Prioritise the next three.',
    );
  }
  out(`next: ${entry.contract}`);
  out(`  ${entry.why}`);
  out(
    ((): string => {
      switch (entry.action) {
        case 'new':
          return `\n  speclift move new ${entry.contract}`;
        case 'continue':
          return `\n  its move is open: work in it, and archive it before '${entry.waitsFor ?? ''}' starts`;
        case 'decide':
          return `\n  its move escalated: a person decides what happens to it, then speclift move new ${entry.contract}`;
        case 'declare':
          return (
            `\n  the declaration does not port it yet: speclift contract add ${entry.contract} and list it under Moves, ` +
            'or list it under Stays when the source keeps it'
          );
        default: {
          const never: never = entry.action;
          return never;
        }
      }
    })(),
  );
};

const cmdAmend = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const positional = rest[0] ?? '';
  const kind = positional !== '' ? positional : str(v, 'kind');
  const log = unwrap(
    app.amend(deps, {
      kind: kind === '' ? 'change' : kind,
      // A decision an agent takes under a policy is signed as delegated, never as a person's.
      who: signatureText(str(v, 'who'), str(v, 'delegated')),
      what: str(v, 'what'),
      why: reasonFlag(v, 'why'),
      invalidates: str(v, 'invalidates') === ''
        ? []
        : str(v, 'invalidates').split(',').map((x) => x.trim()).filter((x) => x !== ''),
    }),
  );
  const entry = log.entries.at(-1);
  out(`recorded ${entry?.kind} to ${entry?.to}.`);
  const stale = app.reportStaleness(deps);
  if (stale.length > 0) {
    out('\nwhat this made stale:');
    out(render.staleness(stale));
  }
};

const cmdAmendments = (v: Values): void => {
  const deps = env(needLayout());
  const view = app.readView(deps);
  if (v.json === true) {
    return asJson({ log: view.amendments, currentVersion: view.project.version });
  }
  out(render.amendments(view.amendments, view.project.version));
  const stale = app.reportStaleness(deps);
  if (stale.length > 0) {
    out('');
    out(render.staleness(stale));
  }
};

const cmdAdditions = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  if (rest[0] === 'add') {
    const a = unwrap(
      app.addAddition(deps, {
        what: str(v, 'what'),
        kind: str(v, 'kind'),
        why: reasonFlag(v, 'why'),
        reachable: str(v, 'reachable'),
        slot: str(v, 'slot'),
        move: str(v, 'move'),
      }),
    );
    out(`recorded ${a.id} in additions.md.`);
    if (a.reachable || a.kind === 'capability') {
      out("A caller can reach it, or it is a capability, so 'speclift validate' refuses it at 'port'.");
    }
    return;
  }
  if (rest[0] !== undefined && rest[0] !== 'list') return fail(`unknown 'additions' action '${rest[0]}'`);
  const found = app.readView(deps).additions;
  if (v.json === true) return asJson(found);
  out(render.additions(found));
};

const cmdResults = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, id] = rest;
  if (action === undefined || action === 'list') {
    const found = app.readView(deps).results;
    if (v.json === true) return asJson(found);
    if (found.length === 0) return out("no results recorded. 'speclift evidence' lists the cases the gate asks for.");
    for (const r of found) {
      out(`${r.case.padEnd(46)} ${r.kind.padEnd(12)} ${r.outcome === '' ? '-' : r.outcome}${r.note === '' ? '' : `  ${r.note}`}`);
    }
    return;
  }
  if (action !== 'record') return fail(`unknown 'results' action '${action}'`);
  if (id === undefined) return fail('speclift results record <case> --outcome O --note "what was run and seen"');
  const r = unwrap(
    app.recordResult(deps, { case: id, outcome: str(v, 'outcome'), note: str(v, 'note'), break: str(v, 'break') }),
  );
  out(`${r.case}: ${r.outcome} (${r.kind}), in evidence/results.md.`);
};

/** Whether the declared target lies in a git repository; false when no target is declared. */
const inGit = (deps: ReturnType<typeof env>): boolean => {
  const target = app.targetDirectory(deps);
  return target.ok && app.inGitRepository(deps, target.value);
};

const cmdTarget = (rest: readonly string[]): void => {
  const deps = env(needLayout());
  const [action, name] = rest;
  if (action === undefined || action === 'list') {
    const taken = unwrap(app.listSnapshots(deps));
    if (taken.length === 0) {
      return out(
        inGit(deps)
          ? 'no snapshots: the target is in a git repository, and git keeps the target\'s history.'
          : 'no snapshots. `speclift archive` takes one as each move closes.',
      );
    }
    for (const n of taken) out(n);
    return;
  }
  if (action === 'snapshot') {
    const chosen =
      name ??
      app
        .readView(deps)
        .moves.filter((m) => m.archived)
        .map((m) => m.move.id as string)
        .sort()
        .at(-1);
    if (chosen === undefined) return fail('no move is archived yet, so name the snapshot: speclift target snapshot <name>');
    const to = unwrap(app.snapshotTarget(deps, chosen));
    return out(`copied the target to ${deps.files.relative(to)}`);
  }
  if (action === 'restore') {
    if (name === undefined) return fail('speclift target restore <move>. `speclift target` lists the snapshots');
    const r = unwrap(app.restoreTarget(deps, name));
    out(`restored the target from ${deps.files.relative(r.from)}: ${r.restored.join(', ')}`);
    if (r.leftAlone.length > 0) out(`left alone, because it is not the target: ${r.leftAlone.join(', ')}`);
    return out(`what it held before is kept in ${deps.files.relative(r.keptAt)}`);
  }
  return fail(`unknown 'target' action '${action}'`);
};

const cmdDiscovery = (rest: readonly string[], v: Values): void => {
  if (rest[0] === 'ladder') return out(render.ladder());
  const deps = env(needLayout());
  const found = app.reportDiscovery(deps);
  if (v.json === true) return asJson(found);
  out(render.discovery(found));
};

const cmdEvolvability = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action] = rest;

  if (action === undefined || action === 'list') {
    const e = app.readEvolvability(deps);
    const view = app.readView(deps);
    const noBaseline = declaredNoBaseline(view.project, e);
    // The declaration is part of the answer, so it is in the JSON too: a reader of the JSON
    // alone was told there were no measures and never why.
    if (v.json === true) return asJson(noBaseline === undefined ? e : { ...e, noBaseline });
    return out(render.evolvability(e, declaredTargets(view.project), noBaseline));
  }
  if (action !== 'record') return fail(`unknown 'evolvability' action '${action}'`);

  const kind = str(v, 'kind');
  if (!isEvolutionKind(kind)) {
    return fail('--kind must be adding, extending, inserting or rebuilding');
  }
  const on = str(v, 'on');
  if (on !== 'source' && on !== 'target') return fail('--on must be source or target');
  const places = Number.parseInt(str(v, 'places'), 10);
  if (!Number.isInteger(places)) return fail('--places must be a whole number');

  const updated = unwrap(
    app.recordMeasure(deps, {
      kind,
      on,
      what: str(v, 'what'),
      placesChanged: places,
      slot: str(v, 'slot'),
      beside: str(v, 'beside'),
      note: str(v, 'note'),
    }),
  );
  out(`recorded. ${updated.measures.length} measure(s).`);
  const after = app.readView(deps);
  out(
    render.evolvability(updated, declaredTargets(after.project), declaredNoBaseline(after.project, updated)),
  );
};

const cmdConflicts = (v: Values): void => {
  const deps = env(needLayout());
  const found = app.reportConflicts(deps);
  if (v.json === true) return asJson(found);
  out(render.conflicts(found));
  if (found.some(isUnresolved)) process.exit(1);
};

const cmdStatus = (v: Values): void => {
  const deps = env(needLayout());
  const s = app.reportStatus(deps);
  if (v.json === true) return asJson(s);
  out(render.status(s));
};

const cmdArchive = (rest: readonly string[]): void => {
  const deps = env(needLayout());
  const [dir] = rest;
  if (dir === undefined) {
    const open = app.readView(deps).moves.filter((m) => !m.archived).map((m) => m.move.id);
    return fail(
      open.length === 0 ? 'no open moves' : `archive needs a move. Open: ${open.join(', ')}`,
    );
  }
  const result = unwrap(app.archiveMove(deps, dir));
  out(`archived ${deps.files.relative(result.to)}`);
  if (result.folded !== undefined) {
    out(
      `folded the behaviour delta: ${result.folded.added.length} added, ` +
        `${result.folded.modified.length} superseded, ${result.folded.removed.length} withdrawn` +
        (result.folded.present.length === 0
          ? ''
          : `, ${result.folded.present.length} already in the contract and not folded again`),
    );
  }
  if (result.synced !== undefined) {
    out(
      `synced the ledger: ${result.synced.total} check(s), ${result.synced.added.length} added, ` +
        `${result.synced.orphaned.length} orphaned.`,
    );
  }
  if (result.citations.instances > 0) {
    out(
      `rewrote ${result.citations.instances} citation(s) of the move's directory in ` +
        `${result.citations.files.length} record file(s), so each one resolves in the archive`,
    );
  }
  if (result.snapshot !== undefined) out(`copied the target to ${deps.files.relative(result.snapshot)}`);
  if (result.inGit) out('no snapshot: the target is in a git repository, which keeps its history. Commit the target now.');
  for (const w of result.warnings) out(`warn  ${w}`);
};

const cmdEvidence = (): void => {
  const deps = env(needLayout());
  const { path, results, status } = unwrap(app.buildEvidence(deps, today()));
  out(render.evidenceWritten(deps.files.relative(path), deps.files.relative(results)));
  if (status.blockers.length > 0) {
    out('\nThe gate is blocked:');
    for (const b of status.blockers) out(`  ${b}`);
  }
};

const cmdConfidence = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action, id] = rest;
  if (action === 'add') {
    const item = unwrap(
      app.addItem(deps, {
        contract: str(v, 'contract'),
        where: str(v, 'where'),
        what: str(v, 'what'),
        basis: str(v, 'basis'),
        action: str(v, 'action'),
        gap: str(v, 'gap'),
        concerns: str(v, 'concerns'),
        confirmBy: str(v, 'confirm-by'),
      }),
    );
    out(`recorded ${item.id} in confidence.md${item.concerns === 'target' ? ', as something the target adds: it is in no score' : ''}.`);
    return out(`Tag the code at ${item.where} with a comment holding 'confidence: ${item.id}'.`);
  }
  if (action === 'concerns') {
    const [, , concerns] = rest;
    if (id === undefined || concerns === undefined) {
      return fail('speclift confidence concerns <C-n> source|target [--confirm-by "who must confirm it"]');
    }
    const item = unwrap(app.setConcern(deps, id, concerns, str(v, 'confirm-by')));
    return out(
      item.concerns === 'target'
        ? `${item.id}: something the target adds, in no score, for ${item.confirmBy} to confirm.`
        : `${item.id}: the source's behaviour, scored from its evidence.`,
    );
  }
  if (action === 'confirm') {
    if (id === undefined) return fail('speclift confidence confirm <C-n> --who NAME');
    const item = unwrap(app.confirmItem(deps, id, str(v, 'who')));
    return out(`${item.id}: confirmed by ${item.confirmed}.`);
  }
  if (action === 'retire') {
    if (id === undefined) return fail('speclift confidence retire <C-n> --why "why its point is gone from the target"');
    const gone = unwrap(app.retireItem(deps, id, reasonFlag(v, 'why')));
    return out(`${gone.id}: retired. It is kept in confidence.md with the reason, and is in no score.`);
  }
  if (action === 'resolve') {
    if (id === undefined) return fail('speclift confidence resolve <C-n> --by <case id>');
    const item = unwrap(app.resolveItem(deps, id, str(v, 'by')));
    return out(`${item.id}: now scored on ${item.resolvedBy}.`);
  }
  if (action === 'ran') {
    if (id === undefined) return fail('speclift confidence ran <MAP-n> --note "what was run and what it returned"');
    const run = unwrap(app.recordRun(deps, id, str(v, 'note')));
    return out(`${run.mapping}: its claim is recorded as run.`);
  }
  if (action === 'differs') {
    const d = unwrap(app.recordDifference(deps, list(v, 'what'), str(v, 'how')));
    return out(`recorded: verification differs from production for ${d.appliesTo.join(', ')}.`);
  }
  if (action === undefined) {
    const written = unwrap(app.reportConfidence(deps));
    if (v.json === true) return asJson(written.report);
    out(render.confidence(written.report));
    return out(
      written.path === undefined
        ? '\nno target is declared in project.md, so CONFIDENCE.md was not written.'
        : `\nwrote ${deps.files.relative(written.path)}`,
    );
  }
  if (action !== 'list') return fail(`unknown 'confidence' action '${action}'`);
  const { items, retired } = app.readView(deps).confidence;
  // The JSON stays the list of live items, as before; retired ones are in confidence.md.
  if (v.json === true) return asJson(items);
  if (items.length === 0 && retired.length === 0) return out('no confidence items recorded.');
  for (const i of items) {
    out(`${i.id.padEnd(5)} ${(i.contract as string).padEnd(20)} ${i.concerns.padEnd(7)} ${i.basis.padEnd(9)} ${i.where}  ${i.what}`);
  }
  for (const r of retired) {
    out(`${r.id.padEnd(5)} ${(r.contract as string).padEnd(20)} retired ${r.on}: ${r.why}  (${r.what})`);
  }
};

const cmdMandate = (v: Values): void => {
  const report = app.reportMandate(env(needLayout()));
  if (v.json === true) return asJson(report);
  out(render.mandate(report));
  if (report.problems.length > 0 || report.rules.some((r) => r.violations.length > 0)) process.exitCode = 1;
};

const cmdStaging = (rest: readonly string[], v: Values): void => {
  const deps = env(needLayout());
  const [action] = rest;
  if (action === 'record') {
    const run = unwrap(
      app.recordSmoke(deps, { command: str(v, 'command'), result: str(v, 'result'), evidence: str(v, 'evidence') }),
    );
    return out(`recorded a ${run.result} smoke run against the target at ${run.target}.`);
  }
  if (action !== undefined) return fail(`unknown 'staging' action '${action}'`);
  const report = app.reportStaging(deps);
  if (v.json === true) return asJson(report);
  out(render.staging(report));
  if (report.required && (report.smoke !== undefined || report.requirements.some((r) => r.problems.length > 0))) {
    process.exitCode = 1;
  }
};

const cmdAgents = (rest: readonly string[], v: Values): void => {
  const [action] = rest;
  if (action !== undefined && action !== 'install') {
    return fail(`unknown 'agents' action '${action}'`);
  }
  if (action === undefined) {
    for (const a of AGENTS) out(`${a.id.padEnd(10)} ${a.label.padEnd(28)} ${a.dir}`);
    return;
  }
  for (const id of (v.agent as string[] | undefined) ?? ['claude']) {
    const agent = findAgent(id);
    if (agent === undefined) return fail(`unknown agent '${id}'`);
    const files = unwrap(
      packageCommands.copyInto(
        nodeFileStore.join(process.cwd(), agent.dir),
        agent.filename,
      ),
    );
    out(`installed ${files.length} commands for ${agent.label}`);
  }
};

main(process.argv.slice(2));
