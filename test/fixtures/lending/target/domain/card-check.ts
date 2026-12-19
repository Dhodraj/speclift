import { err, ok, type Result } from './result.ts';
/** The check character of a library card number. Weights 10 down to 2 over the first 9 digits, then mod 11, written as X for 10. */
export const cardCheck = (card: string): Result<string, string> => {
  // confidence: C-2, a segment above 32767 fails the call with the runtime's overflow error
  if (card.length < 9) return ok('');
  const segments = [Number(card.slice(0, 5)), Number(card.slice(5, 9))];
  if (segments.some((n) => n > 32767)) return err('Arithmetic operation resulted in an overflow.');
  const sum = [...card.slice(0, 9)].reduce((total, digit, i) => total + Number(digit) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return ok(check === 10 ? 'X' : String(check));
};
