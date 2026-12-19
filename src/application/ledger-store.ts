/**
 * Where the ledger lives. While the partition is sealed, its held-back rows are kept in a file
 * of their own, so that reading or searching `checks.md` does not show what is held back. The
 * calibration log is split the same way: a line naming a held-back check is kept apart while
 * sealed and merged back, in order, when the seal is opened (R-75).
 */
import { isOpen, isSealed, type Ledger, type PortError, type Result } from '../domain/index.ts';
import type { ArtefactCodec, FileStore, Layout } from './ports.ts';

type StoreDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
};

/** Both files, joined. A row in both is read from `checks.md`. */
export const loadLedger = (deps: StoreDeps, main: string): Ledger => {
  const ledger = deps.codec.decodeLedger(main);
  const sealed = deps.files.read(deps.layout.sealedLedger);
  if (!sealed.ok) return ledger;
  const seen = new Set(ledger.rows.map((r) => r.id as string));
  const rows = [
    ...ledger.rows,
    ...deps.codec.decodeSealedRows(sealed.value).filter((r) => !seen.has(r.id as string)),
  ].sort((a, b) => a.id.localeCompare(b.id));
  return { ...ledger, rows };
};

/** The file that holds the calibration log's held-back lines while the seal is shut. */
export const sealedLogPath = (layout: Layout): string =>
  layout.calibrationLog.replace(/\.md$/, '.sealed.md');

const SEALED_LOG_HEADER = [
  '# Sealed calibration log',
  '',
  '> Machine written. The calibration log lines that name a held-back check, kept out of',
  '> `calibration-log.md` while the partition is sealed. **Do not open this file before the gate.**',
  '> `speclift checks open` merges them back, in order.',
  '',
  '',
].join('\n');

const isEntry = (line: string): boolean => line.startsWith('- ');

/** The time an entry was written, which is its second token. */
const entryTime = (line: string): string => line.split(' ')[1] ?? '';

/**
 * Keep the calibration log level with the seal: every line naming a held-back check moves to
 * the sealed log while the seal is shut, and comes back when it is opened.
 */
const levelLog = (deps: StoreDeps, ledger: Ledger): Result<void, PortError> => {
  const { files, layout } = deps;
  const main = files.read(layout.calibrationLog);
  const apart = sealedLogPath(layout);
  const sealedText = files.read(apart);
  const hide = isSealed(ledger) && !isOpen(ledger);

  if (hide) {
    if (!main.ok) return { ok: true, value: undefined };
    const held = new Set(ledger.rows.filter((r) => r.partition === 'held-out').map((r) => `\`${r.id}\``));
    const names = (line: string): boolean => isEntry(line) && [...held].some((id) => line.includes(id));
    const lines = main.value.split('\n');
    const moving = lines.filter(names);
    if (moving.length === 0) return { ok: true, value: undefined };
    const kept = files.write(layout.calibrationLog, lines.filter((l) => !names(l)).join('\n'));
    if (!kept.ok) return kept;
    const before = sealedText.ok ? sealedText.value : SEALED_LOG_HEADER;
    return files.write(apart, `${before.replace(/\n*$/, '\n')}${moving.join('\n')}\n`);
  }

  if (!sealedText.ok) return { ok: true, value: undefined };
  const returning = sealedText.value.split('\n').filter(isEntry);
  if (returning.length === 0) return { ok: true, value: undefined };
  const lines = main.ok ? main.value.replace(/\n*$/, '').split('\n') : ['# Calibration log', ''];
  const header = lines.filter((l) => !isEntry(l));
  const entries = [...lines.filter(isEntry), ...returning].sort((a, b) =>
    entryTime(a).localeCompare(entryTime(b)),
  );
  const merged = files.write(layout.calibrationLog, `${[...header, ...entries].join('\n')}\n`);
  if (!merged.ok) return merged;
  // Emptied rather than deleted, as the sealed ledger is: nothing here deletes a file.
  return files.write(apart, SEALED_LOG_HEADER);
};

/** Write the ledger, keeping held-back rows and log lines apart while sealed and unopened. */
export const saveLedger = (deps: StoreDeps, ledger: Ledger): Result<void, PortError> => {
  const hide = isSealed(ledger) && !isOpen(ledger);
  const held = hide ? ledger.rows.filter((r) => r.partition === 'held-out') : [];
  const shown = hide ? ledger.rows.filter((r) => r.partition !== 'held-out') : ledger.rows;
  const main = deps.files.write(deps.layout.ledger, deps.codec.encodeLedger({ ...ledger, rows: shown }));
  if (!main.ok) return main;
  const log = levelLog(deps, ledger);
  if (!log.ok) return log;
  if (held.length === 0 && !deps.files.exists(deps.layout.sealedLedger)) return main;
  return deps.files.write(deps.layout.sealedLedger, deps.codec.encodeSealedRows(held));
};
