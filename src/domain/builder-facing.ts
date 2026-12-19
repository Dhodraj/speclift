/**
 * What a builder can and cannot resolve.
 *
 * The brief is everything a builder is allowed to know, and some documents are embedded in it
 * verbatim. A document written for the engineer tends to name this framework's own files and
 * commands, and a builder reading `speclift amend` or `project.md` has nothing to resolve them
 * against. The second rebuild listed them as questions it could not answer.
 *
 * This is the framework knowing its own vocabulary. It says nothing about any target.
 */

/** The framework's own artefacts, by file name. */
export const FRAMEWORK_ARTEFACTS: readonly string[] = [
  'project.md',
  'checks.md',
  'mappings.md',
  'discovery.md',
  'amendments.md',
  'additions.md',
  'evolvability.md',
  'config.md',
  'calibration-log.md',
];

const COMMAND = /(?:^|[\s`(])(speclift\s+(?:init|contract|checks|register|rules|conflicts|mappings|discovery|additions|unknowns|next|amend|amendments|evolvability|move|counterexample|validate|status|archive|evidence|agents|mandate|staging|confidence)\b|\/speclift:[a-z]+)/g;

/**
 * Every framework file name or command a builder-facing text mentions, in order, once each.
 */
export const frameworkReferences = (text: string): readonly string[] => {
  const found: string[] = [];
  for (const name of FRAMEWORK_ARTEFACTS) {
    if (new RegExp(`(^|[^\\w-])${name.replace('.', '\\.')}\\b`).test(text)) found.push(name);
  }
  for (const m of text.matchAll(COMMAND)) found.push(m[1]!.replace(/\s+/g, ' '));
  return [...new Set(found)];
};
