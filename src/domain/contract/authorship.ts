import { type Disposition } from './seam.ts';

/** Who writes the implementation. Declared by the engineer, never inferred. */
export type Authorship =
  /** An agent builds it from the brief. */
  | 'agent'
  /** A person owns its rules. Each declared gap is built on the most likely behaviour and confirmed by them. */
  | 'human'
  /** An agent builds it, and a person owns the rule in each declared gap (R-54, R-55, R-56). */
  | 'agent-with-gaps';

export const AUTHORSHIPS: readonly Authorship[] = ['agent', 'human', 'agent-with-gaps'];

export const isAuthorship = (value: string): value is Authorship =>
  (AUTHORSHIPS as readonly string[]).includes(value);

export const parseAuthorship = (text: string): Authorship => {
  const v = text.trim().toLowerCase();
  if (v.startsWith('human')) return 'human';
  if (v.includes('gap')) return 'agent-with-gaps';
  return 'agent';
};

/** Whether any part of this contract is reserved for a person. */
export const reservesGaps = (a: Authorship): boolean => a !== 'agent';

/**
 * A named region whose rule a person owns. The builder implements the most likely behaviour
 * there and records it as a confidence item, scored low until that person confirms it
 * (R-54, R-55, R-56). It is never left as a placeholder.
 */
export type Gap = {
  readonly id: string;
  /** What belongs here. */
  readonly what: string;
  /** Why a person owns the rule rather than an agent. */
  readonly why: string;
  /** Where in the source to work from. At least one is required. */
  readonly sourceRefs: readonly string[];
  /**
   * Mapping ids this gap depends on.
   *
   * A rule a person rewrites for a different dependency depends on how that
   * dependency's constructs were mapped, and the two decisions have to be able to
   * reference each other.
   */
  readonly mappings: readonly string[];
};

export type GapProblem = {
  readonly id: string;
  readonly message: string;
};

/**
 * What makes a declared gap usable. A gap without a source reference sends a person looking, which
 * is the work the gap existed to make cheap.
 */
export const gapProblems = (
  authorship: Authorship,
  gaps: readonly Gap[],
  disposition: Disposition | undefined,
): readonly GapProblem[] => {
  const out: GapProblem[] = [];

  if (reservesGaps(authorship) && gaps.length === 0) {
    out.push({
      id: authorship,
      message:
        `authorship is '${authorship}' and no gap is declared. Say what a person writes, ` +
        'or set authorship to agent',
    });
  }
  if (!reservesGaps(authorship) && gaps.length > 0) {
    out.push({
      id: 'agent',
      message:
        `${gaps.length} gap(s) are declared while authorship is 'agent'. An agent asked to ` +
        'build everything will fill them',
    });
  }
  if (gaps.length > 0 && disposition !== undefined && disposition !== 'moves') {
    out.push({
      id: 'scope',
      message: `gaps are declared on a '${disposition}' contract, where nothing is being built`,
    });
  }

  for (const gap of gaps) {
    if (gap.id === '') out.push({ id: '(unnamed)', message: 'gap has no id' });
    if (gap.what === '') out.push({ id: gap.id, message: 'what is required' });
    if (gap.why === '') {
      out.push({
        id: gap.id,
        message: 'why is required. Say why an agent must not write this',
      });
    }
    if (gap.sourceRefs.length === 0) {
      out.push({
        id: gap.id,
        message:
          'at least one source reference is required. A gap with nowhere to look sends a ' +
          'person hunting, which is the work the gap existed to save',
      });
    }
  }

  const seen = new Set<string>();
  for (const gap of gaps) {
    if (seen.has(gap.id)) out.push({ id: gap.id, message: 'duplicate gap id' });
    seen.add(gap.id);
  }
  return out;
};

/**
 * One line per gap, for the move's tasks: built, recorded and tagged, never left open. It is not
 * a box. Whether each gap has a confidence item that names it is worked out when the move is
 * archived (R-67, R-68).
 */
export const gapTasks = (gaps: readonly Gap[]): readonly string[] =>
  gaps.map(
    (g) =>
      `- GAP ${g.id}: ${g.what}. Built on the most likely behaviour, recorded with ` +
      `\`speclift confidence add --gap ${g.id}\` and tagged (source: ${g.sourceRefs.join(', ')})`,
  );
