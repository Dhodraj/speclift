/**
 * A whole port in memory, seeded from the test fixture. Tests that exercise a use case get a
 * real layout and a real codec, and no disk.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { timestamp, type Timestamp } from '../../src/domain/index.ts';
import type { Clock, Hasher, Layout, TemplateStore } from '../../src/application/ports.ts';
import { markdownCodec } from '../../src/adapters/markdown/index.ts';
import { recordSmoke } from '../../src/application/use-cases/staging.ts';
import { createMove } from '../../src/application/use-cases/create-move.ts';
import { memoryFileStore, type MemoryFileStore } from './memory-file-store.ts';

export const FIXTURE = join(import.meta.dirname, '..', 'fixtures', 'lending');
const TEMPLATES = join(import.meta.dirname, '..', '..', 'templates');

export const layout = (root = '/port'): Layout => ({
  cwd: root,
  root: `${root}/speclift`,
  project: `${root}/speclift/project.md`,
  architecture: `${root}/speclift/architecture.md`,
  config: `${root}/speclift/config.md`,
  ledger: `${root}/speclift/checks.md`,
  sealedLedger: `${root}/speclift/checks.sealed.md`,
  calibrationLog: `${root}/speclift/calibration-log.md`,
  evolvability: `${root}/speclift/evolvability.md`,
  mappings: `${root}/speclift/mappings.md`,
  additions: `${root}/speclift/additions.md`,
  questions: `${root}/speclift/questions.md`,
  confidence: `${root}/speclift/confidence.md`,
  staging: `${root}/speclift/staging.md`,
  discovery: `${root}/speclift/discovery.md`,
  amendments: `${root}/speclift/amendments.md`,
  contracts: `${root}/speclift/contracts`,
  moves: `${root}/speclift/moves`,
  archive: `${root}/speclift/archive`,
  evidence: `${root}/speclift/evidence`,
  snapshots: `${root}/speclift/snapshots`,
});

/** A fixed clock, so a test never depends on when it ran. */
export const fixedClock = (at = '2026-09-25T12:00:00Z'): Clock => ({
  now: (): Timestamp => timestamp(at),
});

/** A deterministic stand-in digest. Enough for a reproducible partition. */
export const countingHash: Hasher = {
  digest: (input) => {
    let h = 2_166_136_261;
    for (let i = 0; i < input.length; i++) {
      h = Math.imul(h ^ input.charCodeAt(i), 16_777_619) >>> 0;
    }
    return h.toString(16).padStart(8, '0').repeat(8);
  },
};

export const templates: TemplateStore = {
  read: (name) => ({ ok: true, value: readFileSync(join(TEMPLATES, name), 'utf8') }),
};

export type Harness = {
  readonly files: MemoryFileStore;
  readonly codec: typeof markdownCodec;
  readonly layout: Layout;
  readonly templates: TemplateStore;
  readonly clock: Clock;
  readonly hash: Hasher;
};

/**
 * The fixture, copied into memory. `test/fixtures/lending` is an invented service, built with
 * the framework's own commands so every file is in the framework's own format. One thing in it
 * was set by hand: both cases of fine_amount's 'The fine is read from one table' were
 * held back before sealing, as a seal drawn before requirements were stratified could do
 * (R-28), so the warning about a requirement held back whole has something to find.
 *
 * The fixture's `target/` is seeded too: two files, each tagged with the confidence item
 * `speclift confidence add` recorded for it. So is its source, `legacy/lending/Loans.vb`, an
 * invented service file whose lines the contracts' source paths name.
 */
export const fromFixture = (): Harness => {
  const files = memoryFileStore();
  const l = layout();
  const src = join(FIXTURE, 'speclift');

  for (const name of readdirSync(src)) {
    if (name.endsWith('.md')) files.seed(`${l.root}/${name}`, readFileSync(join(src, name), 'utf8'));
  }
  for (const name of readdirSync(join(src, 'contracts'))) {
    files.seed(`${l.contracts}/${name}`, readFileSync(join(src, 'contracts', name), 'utf8'));
  }
  // The target the fixture's confidence items are tagged in (R-54, R-55, R-56).
  const seedTree = (from: string, to: string): void => {
    for (const name of readdirSync(from)) {
      const path = join(from, name);
      if (statSync(path).isDirectory()) seedTree(path, `${to}/${name}`);
      else files.seed(`${to}/${name}`, readFileSync(path, 'utf8'));
    }
  };
  seedTree(join(FIXTURE, 'target'), `${l.cwd}/target`);
  // The source the fixture's contracts list their paths in (R-21).
  seedTree(join(FIXTURE, 'legacy'), `${l.cwd}/legacy`);
  files.makeDirectory(l.moves);
  files.makeDirectory(l.archive);

  return { files, codec: markdownCodec, layout: l, templates, clock: fixedClock(), hash: countingHash };
};

/**
 * A file of the source, in memory, with the number of lines given, in place of whatever the
 * fixture seeded under that name. A calibration by `read` names a file and lines that have to be
 * there (R-27), and a test of it says how many lines the file has.
 */
export const sourceFile = (h: Harness, name: string, lines: number): void => {
  h.files.write(
    `${h.layout.cwd}/legacy/lending/${name}`,
    Array.from({ length: lines }, (_, i) => `' line ${i + 1}`).join('\n') + '\n',
  );
};

/**
 * Take the signature off one mapping, in memory. Tests of the refusal on an unsigned mapping
 * make their own unsigned mapping, rather than relying on the fixture leaving one open.
 */
export const unsign = (h: Harness, mapping: string): void => {
  const path = `${h.layout.root}/mappings.md`;
  const text = h.files.read(path);
  if (!text.ok) throw new Error('no mappings.md');
  const at = text.value.indexOf(`### ${mapping}\n`);
  if (at < 0) throw new Error(`no ${mapping}`);
  const next = text.value.indexOf('\n### ', at + 1);
  const end = next < 0 ? text.value.length : next;
  const block = text.value.slice(at, end).replace(/^- signature:.*$/m, '- signature:');
  h.files.write(path, text.value.slice(0, at) + block + text.value.slice(end));
};

export const empty = (): Harness => ({
  files: memoryFileStore(),
  codec: markdownCodec,
  layout: layout(),
  templates,
  clock: fixedClock(),
  hash: countingHash,
});

/**
 * Record a passing smoke run against the target as it stands (R-65). The fixture's mandate
 * says the target runs in staging, so a move closes only after one. Returns whether it recorded.
 */
export const smokePassed = (h: Harness): boolean => {
  h.files.write(`${h.layout.cwd}/smoke.log`, 'started, GET /health 200, stopped\n');
  return recordSmoke(h, { command: 'the smoke test', result: 'passed', evidence: 'smoke.log' }).ok;
};

/** The fixture with a target mandate whose target state is not staging. */
export const notStaging = (h: Harness): void => {
  const text = h.files.read(h.layout.architecture);
  if (!text.ok) throw new Error('no architecture.md');
  h.files.write(h.layout.architecture, text.value.replace(/^- target state: .*$/m, '- target state: a library, published'));
};

/**
 * `card_check` is the substrate of `fine_amount`, so `fine_amount` moves only once `card_check` has
 * been ported (R-35, R-45). This puts a move of `card_check` in the archive as `000-card_check`, closed,
 * so a test about something else can start `fine_amount` at `001-fine_amount`.
 */
export const substratePorted = (h: Harness): void => {
  const made = createMove(h, 'card_check', false);
  if (!made.ok) throw new Error(JSON.stringify(made.error));
  const moved = h.files.rename(`${h.layout.moves}/001-card_check`, `${h.layout.archive}/000-card_check`);
  if (!moved.ok) throw new Error(JSON.stringify(moved.error));
};

