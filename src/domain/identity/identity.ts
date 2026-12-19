import { type OracleClass } from '../oracle/index.ts';

/**
 * Whether the code you hold is the code that is deployed.
 *
 * Every other question assumes this one is settled, and on a real legacy service it
 * frequently is not. A repository can be a branch, an older deployment, or a different
 * service with a similar name, and nothing about reading it would tell you.
 */
export type SourceIdentity =
  /** Shown, not assumed. A build hash, a version endpoint, or a matching surface. */
  | 'confirmed'
  /** Nothing contradicts it and nothing confirms it. */
  | 'assumed'
  /** The published interface and the source disagree. */
  | 'contradicted';

export const SOURCE_IDENTITIES: readonly SourceIdentity[] = [
  'confirmed',
  'assumed',
  'contradicted',
];

export const isSourceIdentity = (value: string): value is SourceIdentity =>
  (SOURCE_IDENTITIES as readonly string[]).includes(value);

/**
 * The arithmetic of a published interface against the surface the source implements.
 *
 * Three buckets, and each one means something different, so each needs its own answer.
 */
export type Reconciliation = {
  /** Operations the published interface declares. */
  readonly publishedCount: number;
  /** Operations the source you hold implements. */
  readonly sourceCount: number;
  readonly inBoth: number;
  /**
   * Published and not implemented anywhere in the source.
   *
   * Callers can call these. The source you hold cannot answer them. Either the
   * repository is stale, or the interface belongs to a different deployment.
   */
  readonly publishedOnly: number;
  /** Implemented and not published. Dead code, a second endpoint, or a partial interface. */
  readonly sourceOnly: number;
  readonly identity: SourceIdentity | '';
  /** How the identity was established, or why it is only assumed. */
  readonly evidence: string;
  /** What is being done about each bucket. */
  readonly publishedOnlyDisposition: string;
  readonly sourceOnlyDisposition: string;
};

export const emptyReconciliation = (): Reconciliation => ({
  publishedCount: 0,
  sourceCount: 0,
  inBoth: 0,
  publishedOnly: 0,
  sourceOnly: 0,
  identity: '',
  evidence: '',
  publishedOnlyDisposition: '',
  sourceOnlyDisposition: '',
});

export const isDeclared = (r: Reconciliation): boolean =>
  r.publishedCount > 0 || r.sourceCount > 0;

/**
 * What the arithmetic says on its own, before anybody interprets it.
 *
 * The framework does not decide the identity. It states what the numbers are consistent
 * with, and refuses a verdict the numbers contradict unless a reason is given.
 */
export const impliedByArithmetic = (r: Reconciliation): SourceIdentity =>
  r.publishedOnly > 0 ? 'contradicted' : 'assumed';

/** A published operation the source cannot answer, as a share of the interface. */
export const unimplementedShare = (r: Reconciliation): number =>
  r.publishedCount === 0 ? 0 : r.publishedOnly / r.publishedCount;

/**
 * A contradicted source caps what any evidence can be worth, because the artefact being
 * read may not be the artefact that runs.
 */
export const capsOracleClass = (identity: SourceIdentity | ''): OracleClass | undefined =>
  identity === 'contradicted' ? 3 : undefined;

export type IdentityProblem = {
  readonly field: string;
  readonly message: string;
};

export const identityProblems = (r: Reconciliation): readonly IdentityProblem[] => {
  const out: IdentityProblem[] = [];
  if (!isDeclared(r)) {
    return [
      {
        field: 'reconciliation',
        message:
          'the published interface was never reconciled against the source. Count the ' +
          'operations on each side and say which are in both, because a source that does ' +
          'not implement what callers can call is not the system being ported',
      },
    ];
  }

  if (r.inBoth + r.publishedOnly !== r.publishedCount) {
    out.push({
      field: 'published',
      message:
        `${r.inBoth} in both plus ${r.publishedOnly} published only does not reach the ` +
        `${r.publishedCount} the interface declares. The arithmetic has to close`,
    });
  }
  if (r.inBoth + r.sourceOnly !== r.sourceCount) {
    out.push({
      field: 'source',
      message:
        `${r.inBoth} in both plus ${r.sourceOnly} source only does not reach the ` +
        `${r.sourceCount} the source implements. The arithmetic has to close`,
    });
  }

  if (r.identity === '') {
    out.push({
      field: 'identity',
      message:
        'no verdict. Say confirmed, assumed or contradicted. The framework will not infer ' +
        'it, because the answer decides whether there is a port to do at all',
    });
  }
  if (r.identity === 'confirmed' && r.evidence === '') {
    out.push({
      field: 'evidence',
      message:
        'confirmed needs the evidence that confirmed it: a build hash against the deployed ' +
        'binary, a version endpoint, or a surface that matches exactly. Confirmed without ' +
        'evidence is assumed with more confidence',
    });
  }
  if (r.identity === 'assumed' && r.evidence === '') {
    out.push({
      field: 'evidence',
      message: 'assumed needs a note saying what was looked for and not found',
    });
  }

  const implied = impliedByArithmetic(r);
  if (implied === 'contradicted' && r.identity !== 'contradicted' && r.evidence === '') {
    out.push({
      field: 'identity',
      message:
        `${r.publishedOnly} published operation(s) are implemented nowhere in the source, ` +
        `which is ${(unimplementedShare(r) * 100).toFixed(0)} per cent of the interface. ` +
        `That contradicts '${r.identity}'. Either record it as contradicted, or say in the ` +
        'evidence why the gap is expected',
    });
  }

  if (r.publishedOnly > 0 && r.publishedOnlyDisposition === '') {
    out.push({
      field: 'published only',
      message:
        'no disposition. Callers can call these and the source cannot answer them. Say ' +
        'whether the repository is stale, the interface belongs to another deployment, or ' +
        'the operations were withdrawn',
    });
  }
  if (r.sourceOnly > 0 && r.sourceOnlyDisposition === '') {
    out.push({
      field: 'source only',
      message:
        'no disposition. The source implements these and no caller can reach them through ' +
        'this interface. Say whether they are dead, reachable another way, or the interface ' +
        'is partial',
    });
  }

  return out;
};
