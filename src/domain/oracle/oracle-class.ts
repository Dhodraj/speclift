/**
 * How the source is observed, and therefore what every claim is worth. The research assumes
 * throughout that a frozen source can be run against arbitrary inputs.
 */
import { refused, type PortError, type Result, err, ok } from '../shared/index.ts';

/** A numeric sum rather than an enum: no runtime representation, same in JSON. */
export type OracleClass = 1 | 2 | 3;

export const ORACLE_CLASS_NAMES: Readonly<Record<OracleClass, string>> = {
  1: 'runnable source',
  2: 'recorded observation',
  3: 'read source',
};

export const isOracleClass = (value: unknown): value is OracleClass =>
  value === 1 || value === 2 || value === 3;

export const parseOracleClass = (text: string): Result<OracleClass, PortError> => {
  const n = Number.parseInt(text.trim().charAt(0), 10);
  return isOracleClass(n)
    ? ok(n)
    : err(refused(`'${text}' is not an oracle class`, 'Use 1, 2 or 3.'));
};

export const name = (c: OracleClass): string => ORACLE_CLASS_NAMES[c];

/**
 * A class 3 claim is weaker than a class 1 one, so the higher number is weaker. Evidence is only
 * as strong as its weakest input, so this takes the maximum.
 */
export const weakest = (classes: readonly OracleClass[]): OracleClass | 0 =>
  classes.length === 0 ? 0 : (Math.max(...classes) as OracleClass);

/** Probing asks the source a new question, which needs a source that runs. */
export const canProbe = (c: OracleClass): boolean => c === 1;

/** Only a class that involves running the source can carry an observation. */
export const canObserve = (c: OracleClass): boolean => c === 1 || c === 2;
