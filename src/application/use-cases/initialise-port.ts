/**
 * Scaffold a port, with every decision left open. The templates drop `[NEEDS DECISION]` markers
 * rather than defaults, so the next thing that happens is somebody answering them.
 */
import {
  all,
  emptyLedger,
  emptyLog,
  err,
  refused,
  type PortError,
  type Result,
  ok,
} from '../../domain/index.ts';
import { isThisPackage, RECORD_DIR } from '../record-folder.ts';
import type { ArtefactCodec, Clock, FileStore, Layout, TemplateStore } from '../ports.ts';

export type InitialiseDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly templates: TemplateStore;
  readonly layout: Layout;
  readonly clock: Clock;
};

export type InitialiseInput = {
  readonly name: string;
  readonly source: string;
  readonly target: string;
  readonly force: boolean;
};

export const initialisePort = (
  deps: InitialiseDeps,
  input: InitialiseInput,
): Result<readonly string[], PortError> => {
  const { files, codec, templates, layout } = deps;

  // The repository clones into a folder named like the record. A record written there would sit
  // among the framework's own files (ADR-0008).
  const manifest = files.read(files.join(layout.root, 'package.json'));
  if (manifest.ok && isThisPackage(manifest.value)) {
    return err(
      refused(
        `${RECORD_DIR}/ here is a copy of the framework, not a record.`,
        'Keep the framework somewhere else, such as .framework/, and run speclift init again: the record is written into ' +
          `${RECORD_DIR}/.`,
      ),
    );
  }

  const dirs = all(
    [layout.root, layout.contracts, layout.moves, layout.archive, layout.evidence].map((d) =>
      files.makeDirectory(d),
    ),
  );
  if (!dirs.ok) return dirs;

  const values = {
    name: input.name,
    source: input.source,
    target: input.target,
    substrate_example: 'example-substrate',
  };

  const written: string[] = [];
  for (const [path, template] of [
    [layout.project, 'project.md'],
    [layout.architecture, 'architecture.md'],
    [layout.config, 'config.md'],
    [layout.mappings, 'mappings.md'],
    [layout.discovery, 'discovery.md'],
  ] as const) {
    const text = templates.read(template);
    if (!text.ok) return text;
    const result = files.writeNew(path, codec.fill(text.value, values), input.force);
    if (!result.ok) return result;
    if (result.value) written.push(path);
  }

  if (!files.exists(layout.ledger)) {
    const ledger = {
      ...emptyLedger(),
      seal: {
        ...emptyLedger().seal,
        salt: `${input.name}-${deps.clock.now().slice(0, 10)}`,
      },
    };
    const result = files.write(layout.ledger, codec.encodeLedger(ledger));
    if (!result.ok) return result;
    written.push(layout.ledger);
  }

  if (!files.exists(layout.additions)) {
    const result = files.write(layout.additions, codec.encodeAdditions([]));
    if (!result.ok) return result;
    written.push(layout.additions);
  }

  if (!files.exists(layout.amendments)) {
    const result = files.write(layout.amendments, codec.encodeAmendments(emptyLog()));
    if (!result.ok) return result;
    written.push(layout.amendments);
  }

  return ok(written);
};
