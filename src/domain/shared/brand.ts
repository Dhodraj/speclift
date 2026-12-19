/** Branded ids, so a contract id cannot be passed where a check id belongs. */

declare const brand: unique symbol;

export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type ContractId = Brand<string, 'ContractId'>;
export type CheckId = Brand<string, 'CheckId'>;
export type MoveId = Brand<string, 'MoveId'>;
export type SubstrateId = Brand<string, 'SubstrateId'>;
/** An ISO-8601 instant. Domain code receives one; it never reads the clock. */
export type Timestamp = Brand<string, 'Timestamp'>;

export const contractId = (value: string): ContractId => value as ContractId;
export const checkId = (value: string): CheckId => value as CheckId;
export const moveId = (value: string): MoveId => value as MoveId;
export const substrateId = (value: string): SubstrateId => value as SubstrateId;
export const timestamp = (value: string): Timestamp => value as Timestamp;

/** Lowercase, hyphenated, punctuation dropped. */
export const slugify = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
