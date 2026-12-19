/**
 * Where a contract can be cut, and what happens to it. `none` is not a failure. It is two things
 * sharing state that can never be separated, and it goes to a person to group or defer.
 */

export type Seam = 'clean' | 'introducible' | 'none';

export const SEAMS: readonly Seam[] = ['clean', 'introducible', 'none'];

export const isSeam = (value: string): value is Seam =>
  (SEAMS as readonly string[]).includes(value);

export const parseSeam = (text: string): Seam => {
  const v = text.trim().toLowerCase();
  if (v.startsWith('clean')) return 'clean';
  if (v.startsWith('introducible')) return 'introducible';
  return 'none';
};

/**
 * What happens to a contract. `superseded` is the disposition the eight-category input model was
 * missing: the behaviour goes away because the target already provides it by other means.
 */
export type Disposition = 'moves' | 'stays' | 'deleted' | 'superseded';

export const DISPOSITIONS: readonly Disposition[] = [
  'moves',
  'stays',
  'deleted',
  'superseded',
];

export const isDisposition = (value: string): value is Disposition =>
  (DISPOSITIONS as readonly string[]).includes(value);

/**
 * What a check for this contract is verified against. This is the half of `superseded` that
 * matters.
 */
export type VerifiedAgainst = 'ported-code' | 'target-mechanism' | 'nothing';

export const verifiedAgainst = (d: Disposition): VerifiedAgainst => {
  switch (d) {
    case 'moves':
      return 'ported-code';
    case 'superseded':
      return 'target-mechanism';
    case 'stays':
    case 'deleted':
      return 'nothing';
  }
};

/**
 * A superseded contract needs a document too. You cannot say the target provides a behaviour
 * without recording which behaviour, and the recording is what the check is written from.
 */
export const needsDocument = (d: Disposition): boolean =>
  verifiedAgainst(d) !== 'nothing';

export const needsCheck = (d: Disposition): boolean => needsDocument(d);
