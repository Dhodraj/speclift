/** The stage a rule applies from. An input is mandatory for the stage it enables and no earlier. */
export const STAGES = ['assess', 'declare', 'port', 'gate'] as const;

export type Stage = (typeof STAGES)[number];

export const STAGE_PURPOSE: Readonly<Record<Stage, string>> = {
  assess: 'understand the source: the mandate, a pinned source, what cannot be read',
  declare: 'decide what is acceptable: scope, rules, acceptance, breaks',
  port: 'build and check one contract at a time',
  gate: 'one irreversible decision, against a bar agreed before any numbers',
};

export const stageIndex = (stage: Stage): number => STAGES.indexOf(stage);

/** A rule at or before the requested stage is in force. */
export const inForce = (rule: Stage, requested: Stage): boolean =>
  stageIndex(rule) <= stageIndex(requested);

export const isStage = (value: string): value is Stage =>
  (STAGES as readonly string[]).includes(value);
