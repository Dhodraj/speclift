/**
 * A citation of a move's directory, moved with the directory.
 *
 * Archiving renames `<record>/moves/<id>` to `<record>/archive/<id>`. Every record that cited the
 * old path stops resolving the moment the move closes. The rewrite happens as the move is
 * archived, which is why nothing has to refuse a dangling citation afterwards (R-70).
 */

/**
 * A directory name runs through these, so a citation of `moves/030-named-param` is not a citation
 * of `moves/030-named-param-write`, and `moves/03` is a citation of neither. A `.` is not one of
 * them: a path at the end of a sentence is followed by one, and no contract id holds one.
 */
const nameCharacter = /[A-Za-z0-9_-]/;

const continues = (character: string | undefined): boolean =>
  character !== undefined && nameCharacter.test(character);

export type CitationRewrite = {
  readonly text: string;
  /** How many citations were rewritten. Zero means the text was left exactly as it was. */
  readonly instances: number;
};

/**
 * Every citation of `from` in `text`, rewritten to `to`. Both are the two trailing segments of a
 * move's directory: `moves/<id>` and `archive/<id>`. So a citation matches however it was written,
 * from the record folder, from the repository root, or from the root of the file system.
 *
 * Matching is whole-segment at both ends. Running it twice rewrites nothing the second time,
 * because `to` is not a citation of `from`.
 */
export const rewriteMoveCitations = (text: string, from: string, to: string): CitationRewrite => {
  let rewritten = '';
  let read = 0;
  let instances = 0;
  for (;;) {
    const at = text.indexOf(from, read);
    if (at < 0) break;
    const whole = !continues(text[at - 1]) && !continues(text[at + from.length]);
    rewritten += text.slice(read, at) + (whole ? to : from);
    if (whole) instances++;
    read = at + from.length;
  }
  return { text: rewritten + text.slice(read), instances };
};
