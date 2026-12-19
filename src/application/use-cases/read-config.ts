/**
 * Project context and per-artefact rules. Deliberately outside `project.md`, which is the approval
 * surface.
 */
import type { ArtefactCodec, Config, FileStore, Layout } from '../ports.ts';

export type ConfigDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly layout: Layout;
};

export const readConfig = (deps: ConfigDeps): Config => {
  const text = deps.files.read(deps.layout.config);
  return text.ok ? deps.codec.decodeConfig(text.value) : { context: '', rules: {} };
};

export const rulesFor = (config: Config, artefact: string): readonly string[] =>
  config.rules[artefact] ?? [];

export const renderRules = (config: Config, artefact: string): string => {
  const rules = rulesFor(config, artefact);
  if (rules.length === 0) return '';
  return ['## Project rules for this artefact', '', ...rules.map((r) => `- ${r}`), ''].join('\n');
};
