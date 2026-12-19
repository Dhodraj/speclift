/** Every way this framework can refuse, as a discriminated sum. */

export type PortError =
  /** Something named does not exist. */
  | { readonly kind: 'not-found'; readonly what: string; readonly hint?: string }
  /** The framework will not proceed, and the reason is a rule rather than a fault. */
  | { readonly kind: 'refused'; readonly reason: string; readonly hint?: string }
  /** The held-back partition is sealed. Kept separate so callers can single it out. */
  | { readonly kind: 'sealed'; readonly reason: string }
  /** Two inputs disagree, and a person has to resolve it. */
  | { readonly kind: 'conflict'; readonly reason: string; readonly hint?: string }
  /** An artefact is missing a decision, addressably. */
  | { readonly kind: 'invalid'; readonly where: string; readonly field: string; readonly message: string }
  /** The outside world failed. Only an adapter produces this. */
  | { readonly kind: 'io'; readonly path: string; readonly cause: string };

export const notFound = (what: string, hint?: string): PortError =>
  hint === undefined ? { kind: 'not-found', what } : { kind: 'not-found', what, hint };

export const refused = (reason: string, hint?: string): PortError =>
  hint === undefined ? { kind: 'refused', reason } : { kind: 'refused', reason, hint };

export const sealed = (reason: string): PortError => ({ kind: 'sealed', reason });

export const conflict = (reason: string, hint?: string): PortError =>
  hint === undefined ? { kind: 'conflict', reason } : { kind: 'conflict', reason, hint };

export const invalid = (where: string, field: string, message: string): PortError => ({
  kind: 'invalid',
  where,
  field,
  message,
});

export const ioError = (path: string, cause: string): PortError => ({
  kind: 'io',
  path,
  cause,
});

/** One line, for a person. The CLI is the only caller. */
export const describe = (e: PortError): string => {
  switch (e.kind) {
    case 'not-found':
      return e.hint ? `${e.what} not found. ${e.hint}` : `${e.what} not found`;
    case 'refused':
      return e.hint ? `${e.reason} ${e.hint}` : e.reason;
    case 'sealed':
      return e.reason;
    case 'conflict':
      return e.hint ? `${e.reason} ${e.hint}` : e.reason;
    case 'invalid':
      return `${e.where}.${e.field}: ${e.message}`;
    case 'io':
      return `${e.path}: ${e.cause}`;
  }
};
