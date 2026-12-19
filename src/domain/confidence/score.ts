/**
 * Confidence, computed from evidence (R-81). Every behaviour a port stands on gets a score from
 * 0 to 100 read off what the record holds about it: how it was seen, whether it was compared
 * byte for byte, whether it ran in verification. No agent estimates a score, and none is stored.
 * The table below is the whole of the rule, as data, so it can be tuned in one place.
 */
import { blockedCases } from '../blocked.ts';
import { isOpen, isOrphaned, isSealed, methodKindOf, type CheckRow } from '../check/index.ts';
import { claimsObservation } from '../contract/index.ts';
import { isUndecided, type Mapping } from '../mapping/index.ts';
import { idsIn, mayProbe, PROBE_HEADING, type DeclaredBreak } from '../project/index.ts';
import { absurd, notAPerson, parseSignature } from '../shared/index.ts';
import { contractIds, currentMove, type PortView } from '../view.ts';
import { isConfirmedByPerson, type Basis, type ConfidenceItem } from './item.ts';
import { tagsById } from './scan.ts';

/** What kind of evidence stands behind a behaviour, strongest first. */
export type Tier = 'live-matched' | 'live' | 'stand-in' | 'read' | 'platform' | 'default';

export const TIERS: readonly Tier[] = ['live-matched', 'live', 'stand-in', 'read', 'platform', 'default'];

export type TierRule = { readonly score: number; readonly means: string };

/** The score each kind of evidence is worth. */
export const SCORE_TABLE: Readonly<Record<Tier, TierRule>> = {
  'live-matched': {
    score: 95,
    means: 'seen on the live source and matched byte for byte: a probed or observed case, calibrated by capture, verified',
  },
  live: { score: 85, means: 'seen on the live source, not compared byte for byte' },
  'stand-in': {
    score: 70,
    means: 'read from the source and run against a stand-in environment, such as a local database, in verification',
  },
  read: { score: 60, means: 'read from the source only' },
  platform: { score: 45, means: "platform knowledge: how the source's runtime, library or driver behaves, not seen" },
  default: { score: 30, means: 'a chosen default with no evidence' },
};

export type Modifier = 'environment-differs' | 'claim-run';

export const MODIFIERS: Readonly<Record<Modifier, TierRule>> = {
  'environment-differs': {
    score: -10,
    means: 'the verification environment is recorded as differing from production for this behaviour',
  },
  'claim-run': { score: 10, means: "a mapping's testable claim was run" },
};

/** The one place a score is computed: the tier's score, moved by each modifier, kept within 0 to 100. */
export const scoreOf = (tier: Tier, modifiers: readonly Modifier[]): number =>
  Math.min(100, Math.max(0, modifiers.reduce((n, m) => n + MODIFIERS[m].score, SCORE_TABLE[tier].score)));

export const tierOfScore = (tier: Tier): number => SCORE_TABLE[tier].score;

/** What a score is about: a live case, a mapping, a declared break's replacement, an item, or a gap nobody recorded. */
export type BehaviourKind = 'case' | 'mapping' | 'break' | 'item' | 'gap';

export type Behaviour = {
  readonly kind: BehaviourKind;
  readonly id: string;
  readonly contract: string;
  readonly what: string;
  readonly tier: Tier;
  readonly modifiers: readonly Modifier[];
  readonly score: number;
  /** What holds it below the top tier, in words. */
  readonly lowers: readonly string[];
  /** What an engineer can do to raise it, each concrete. */
  readonly actions: readonly string[];
  /** A declared break a person has not accepted: scored on its replacement, and flagged. */
  readonly needsOwnerAcceptance: boolean;
  /** For an item, where the target is tagged with its id. */
  readonly tagged: readonly string[];
};

export type TierShare = { readonly tier: Tier; readonly count: number; readonly share: number };

export type OperationConfidence = {
  readonly contract: string;
  /** The weakest behaviour's score, or the default's when nothing is recorded. */
  readonly score: number;
  readonly behaviours: number;
  readonly shares: readonly TierShare[];
  /** The lowest scored behaviours, weakest first. */
  readonly weakest: readonly Behaviour[];
  readonly all: readonly Behaviour[];
};

/**
 * Something the target adds that the source never had (R-55, R-81), such as the path of a health
 * endpoint the target state requires. It has no score: the table grades evidence about the
 * source, and there is none to grade. It is a decision, confirmed by a person or not yet.
 */
export type TargetAddition = {
  readonly id: string;
  readonly contract: string;
  readonly what: string;
  /** Where the target is tagged with its id. */
  readonly tagged: readonly string[];
  /** Who must confirm it, as recorded. */
  readonly confirmBy: string;
  /** What there is to confirm, as the builder put it. */
  readonly action: string;
  /** The person who confirmed it, or empty. */
  readonly confirmed: string;
};

export type ConfidenceReport = {
  /** The weakest operation's score, or undefined when nothing moves. */
  readonly score: number | undefined;
  readonly weakest: string | undefined;
  readonly shares: readonly TierShare[];
  readonly behaviours: number;
  readonly operations: readonly OperationConfidence[];
  readonly belowSixty: readonly { readonly contract: string; readonly score: number }[];
  /** Declared breaks on a moving contract no person has accepted. */
  readonly needsOwnerAcceptance: readonly string[];
  /** Held-back cases left out while the seal is shut, counted and never named. */
  readonly notScored: number;
  /** What the target adds, on moving contracts. In no score above. */
  readonly additions: readonly TargetAddition[];
};

/** How many additions a person has confirmed. */
export const confirmedAdditions = (additions: readonly TargetAddition[]): number =>
  additions.filter((a) => a.confirmed !== '').length;

/** How many behaviours an operation lists as its weakest. */
export const WEAKEST_SHOWN = 5;

const sharesOf = (behaviours: readonly Behaviour[]): readonly TierShare[] =>
  TIERS.map((tier) => {
    const count = behaviours.filter((b) => b.tier === tier).length;
    return { tier, count, share: behaviours.length === 0 ? 0 : count / behaviours.length };
  });

const byStrength = (a: Behaviour, b: Behaviour): number =>
  a.score - b.score || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id);

const basisTier = (basis: Basis): Tier => {
  switch (basis) {
    case 'read':
      return 'read';
    case 'platform':
      return 'platform';
    case 'default':
      return 'default';
    default:
      return absurd(basis);
  }
};

const basisWords = (basis: Basis): string => {
  switch (basis) {
    case 'read':
      return 'built on the closest reading of the source, never seen running';
    case 'platform':
      return "built on how the source's platform behaves, never seen on the source";
    case 'default':
      return 'built on a choice with no evidence';
    default:
      return absurd(basis);
  }
};

/** Every behaviour of every moving contract, scored, and the port's confidence from them. */
export const confidenceReport = (view: PortView): ConfidenceReport => {
  const { ledger, project } = view;
  const moving = idsIn(project.scope, 'moves') as readonly string[];
  const shut = isSealed(ledger) && !isOpen(ledger);
  const blocked = blockedCases(view.contracts, view.mappings);
  const covered = new Set(project.declaredBreaks.flatMap((b) => b.covers));
  const tagged = tagsById(view.target);
  const known = contractIds(view);

  const verified = (contract: string): boolean => {
    const m = currentMove(view.moves, contract);
    return m !== undefined && (m.archived || m.move.state === 'verified' || m.move.state === 'closed');
  };
  const result = (id: string, kind: string) =>
    view.results.find((r) => r.case === id && r.kind === kind)?.outcome ?? '';
  const differs = (id: string, contract: string) =>
    view.confidence.differences.filter((d) => d.appliesTo.includes(id) || d.appliesTo.includes(contract));
  const oracleOf = (contract: string) => view.contracts.find((c) => (c.id as string) === contract)?.oracleClass ?? 3;

  const make = (
    b: Omit<Behaviour, 'score' | 'modifiers' | 'lowers' | 'actions' | 'tagged'> & {
      readonly modifiers?: readonly Modifier[];
      readonly lowers: readonly string[];
      readonly actions: readonly string[];
      readonly tagged?: readonly string[];
    },
  ): Behaviour => {
    const env = differs(b.id, b.contract);
    const modifiers = [...(b.modifiers ?? []), ...(env.length === 0 ? [] : (['environment-differs'] as const))];
    return {
      ...b,
      modifiers,
      score: scoreOf(b.tier, modifiers),
      lowers: [...b.lowers, ...env.map((d) => `the verification environment differs from production: ${d.how}`)],
      actions: [
        ...b.actions,
        ...env.map((d) => `run it where the environment matches production, not where "${d.how}"`),
      ],
      tagged: b.tagged ?? [],
    };
  };

  // Live cases, on each moving contract's ledger, each scored from how it was seen.
  let notScored = 0;
  const caseBehaviour = (row: CheckRow): Behaviour | undefined => {
    const contract = row.contract as string;
    const id = row.id as string;
    if (isOrphaned(row) || row.calibration === 'rejected' || covered.has(id)) return undefined;
    if (row.partition === 'held-out' && shut) {
      notScored += 1;
      return undefined;
    }
    const kind = methodKindOf(row.method);
    const seenLive = claimsObservation(row.provenance) || kind === 'run' || kind === 'capture';
    const ran =
      row.partition === 'held-out'
        ? result(id, 'held-back') === 'holds'
        : row.calibration === 'calibrated' && !blocked.has(id) && verified(contract);
    const tier: Tier =
      seenLive && kind === 'capture' && ran ? 'live-matched' : seenLive ? 'live' : ran ? 'stand-in' : 'read';
    // A probe is advised only where one may be sent: under a probe allowance that stands and
    // names the contract (R-18). The class of the source does not allow anything by itself,
    // and the advice once told a port with no allowance to probe a class 1 source (R-18).
    const probe = mayProbe(project, known, contract)
      ? `send ${id}'s WHEN to the source as a probe, inside the probe allowance, and record the answer: speclift contract case ${contract} --provenance probed`
      : `confirm it with a caller's code or captured traffic, and record it: speclift contract case ${contract} --provenance observed` +
        (oracleOf(contract) === 1
          ? `. The source answers, and no probe allowance names ${contract}: a named person may declare one in project.md, under '${PROBE_HEADING}'`
          : '');
    const lowers: string[] = [];
    const actions: string[] = [];
    switch (tier) {
      case 'live-matched':
        break;
      case 'live':
        if (kind !== 'capture') {
          lowers.push('seen on the live source, never compared byte for byte');
          actions.push(`compare it with a capture byte for byte: speclift checks calibrate ${id} --accept --method "capture <file>"`);
        }
        if (!ran) {
          lowers.push('not yet run in verification');
          actions.push(`verify the move for ${contract}`);
        }
        break;
      case 'stand-in':
        lowers.push('read from the source; run only against a stand-in in verification');
        actions.push(probe);
        break;
      case 'read':
        lowers.push(
          row.calibration === 'uncalibrated'
            ? 'read from the source only, and never tried against it'
            : blocked.has(id)
              ? `read from the source only, and waiting on ${(blocked.get(id) ?? []).join(', ')}`
              : 'read from the source only, and not yet run in verification',
        );
        actions.push(probe);
        if (blocked.has(id)) actions.push(`decide ${(blocked.get(id) ?? []).join(', ')}`);
        else actions.push(`verify the move for ${contract}`);
        break;
      default:
        return absurd(tier);
    }
    return make({ kind: 'case', id, contract, what: `case ${id}`, tier, lowers, actions, needsOwnerAcceptance: false });
  };

  const mappingBehaviour = (mm: Mapping, contract: string): Behaviour => {
    if (isUndecided(mm)) {
      return make({
        kind: 'mapping',
        id: mm.id,
        contract,
        what: mm.construct,
        tier: 'default',
        lowers: ['undecided, so the builder built the most likely behaviour with no decision behind it'],
        actions: [`decide ${mm.id}: a person writes its target side in mappings.md`],
        needsOwnerAcceptance: false,
      });
    }
    const ran = mm.assumption === 'testable' && view.confidence.runs.some((r) => r.mapping === mm.id);
    return make({
      kind: 'mapping',
      id: mm.id,
      contract,
      what: mm.construct,
      tier: 'platform',
      modifiers: ran ? ['claim-run'] : [],
      lowers: [
        mm.assumption === 'testable'
          ? ran
            ? "platform knowledge, with its testable claim run"
            : 'platform knowledge; its testable claim was never run'
          : 'platform knowledge, accepted on a claim no query can test',
      ],
      actions:
        mm.assumption === 'testable'
          ? ran
            ? []
            : [`run the claim "${mm.claim}" and record what it returned: speclift confidence ran ${mm.id} --note "..."`]
          : [`confirm with a caller's code that ${mm.claim}`],
      needsOwnerAcceptance: false,
    });
  };

  const breakBehaviour = (b: DeclaredBreak): Behaviour => {
    const counted = b.covers.filter((c) => {
      const row = ledger.rows.find((r) => (r.id as string) === c);
      return (
        row !== undefined &&
        row.calibration === 'calibrated' &&
        !isOrphaned(row) &&
        !(shut && row.partition === 'held-out')
      );
    });
    const outcomes = counted.map((c) => result(c, `break ${b.id}`));
    // The same rule `declare` holds a break to (R-14, R-23), so the two never disagree.
    const accepted = notAPerson(b.signed) === undefined;
    const tier: Tier = outcomes.includes('did-not-hold')
      ? 'default'
      : outcomes.length > 0 && outcomes.every((o) => o === 'held')
        ? 'stand-in'
        : 'read';
    const lowers: string[] = [];
    const actions: string[] = [];
    switch (tier) {
      case 'default':
        lowers.push('a case it covers did not hold, so what was built is not the replacement declared');
        actions.push(`rebuild ${b.contract} to ${b.id}'s expect, verify, and record its cases again`);
        break;
      case 'stand-in':
        lowers.push("the replacement is the target's own, so it was never seen on the source; it held in verification");
        break;
      case 'read':
        lowers.push('the replacement is declared in writing, and no result shows it held');
        actions.push(`record what each case ${b.id} covers showed: speclift results record <case> --break ${b.id} --outcome held|did-not-hold`);
        break;
      default:
        return absurd(tier);
    }
    if (!accepted) {
      const s = parseSignature(b.signed);
      lowers.push(
        `needs owner acceptance: ${s === undefined ? 'nobody signed it' : 'it was signed under a delegated policy, not by a person'}`,
      );
      actions.push(`accept break ${b.id}: a person signs it in project.md and records the change with speclift amend`);
    }
    return make({
      kind: 'break',
      id: b.id,
      contract: b.contract as string,
      what: `replaced by: ${b.expect}`,
      tier,
      lowers,
      actions,
      needsOwnerAcceptance: !accepted,
    });
  };

  const itemBehaviour = (item: ConfidenceItem, cases: readonly Behaviour[]): Behaviour => {
    const where = tagged.get(item.id) ?? [];
    const base = { kind: 'item' as const, id: item.id, contract: item.contract as string, what: item.what, needsOwnerAcceptance: false, tagged: where };
    const standsFor = item.resolvedBy === '' ? undefined : cases.find((c) => c.id === item.resolvedBy);
    if (standsFor !== undefined) {
      return make({
        ...base,
        tier: standsFor.tier,
        modifiers: standsFor.modifiers.filter((m) => m !== 'environment-differs'),
        lowers: [`resolved by ${standsFor.id}`, ...standsFor.lowers.filter((l) => !l.startsWith('the verification environment'))],
        actions: standsFor.actions.filter((a) => !a.startsWith('run it where the environment')),
      });
    }
    if (item.gap !== '' && !isConfirmedByPerson(item)) {
      return make({
        ...base,
        tier: 'default',
        lowers: [`implements the declared gap ${item.gap}, and the person who owns the rule has not confirmed it`, basisWords(item.basis)],
        actions: [`a person confirms it: speclift confidence confirm ${item.id} --who NAME`, item.action],
      });
    }
    return make({ ...base, tier: basisTier(item.basis), lowers: [basisWords(item.basis)], actions: [item.action] });
  };

  const operations: OperationConfidence[] = moving.map((contract) => {
    const cases = ledger.rows
      .filter((r) => (r.contract as string) === contract)
      .map(caseBehaviour)
      .filter((b): b is Behaviour => b !== undefined);
    const mappings = view.mappings
      .filter((mm) => mm.affects.some((a) => (a as string) === contract))
      .map((mm) => mappingBehaviour(mm, contract));
    const breaks = project.declaredBreaks.filter((b) => (b.contract as string) === contract).map(breakBehaviour);
    // Only what concerns the source is scored. What the target adds is listed apart (R-55, R-81).
    const items = view.confidence.items
      .filter((i) => (i.contract as string) === contract && i.concerns === 'source')
      .map((i) => itemBehaviour(i, cases));
    const declared = view.contracts.find((c) => (c.id as string) === contract)?.gaps ?? [];
    const gaps = declared
      .filter((g) => !view.confidence.items.some((i) => (i.contract as string) === contract && i.gap === g.id))
      .map((g) =>
        make({
          kind: 'gap',
          id: `gap ${g.id}`,
          contract,
          what: g.what,
          tier: 'default',
          lowers: ['a declared gap no confidence item records, so nothing says how it was built'],
          actions: [`build it on the most likely behaviour and record it: speclift confidence add --contract ${contract} --gap ${g.id}`],
          needsOwnerAcceptance: false,
        }),
      );
    const all = [...cases, ...mappings, ...breaks, ...items, ...gaps].toSorted(byStrength);
    return {
      contract,
      score: all.length === 0 ? SCORE_TABLE.default.score : Math.min(...all.map((b) => b.score)),
      behaviours: all.length,
      shares: sharesOf(all),
      weakest: all.filter((b) => b.score < SCORE_TABLE['live-matched'].score).slice(0, WEAKEST_SHOWN),
      all,
    };
  });

  // A mapping affecting several operations is one behaviour of the port, counted once.
  const unique = [
    ...new Map(operations.flatMap((o) => o.all).map((b) => [`${b.kind} ${b.id}`, b] as const)).values(),
  ];
  const weakest = operations.toSorted((a, b) => a.score - b.score || a.contract.localeCompare(b.contract))[0];
  return {
    score: weakest?.score,
    weakest: weakest?.contract,
    shares: sharesOf(unique),
    behaviours: unique.length,
    operations,
    belowSixty: operations.filter((o) => o.score < 60).map((o) => ({ contract: o.contract, score: o.score })),
    needsOwnerAcceptance: project.declaredBreaks
      .filter((b) => moving.includes(b.contract as string) && notAPerson(b.signed) !== undefined)
      .map((b) => b.id),
    notScored,
    additions: view.confidence.items
      .filter((i) => i.concerns === 'target' && moving.includes(i.contract as string))
      .map((i) => ({
        id: i.id,
        contract: i.contract as string,
        what: i.what,
        tagged: tagged.get(i.id) ?? [],
        confirmBy: i.confirmBy,
        action: i.action,
        confirmed: isConfirmedByPerson(i) ? i.confirmed : '',
      })),
  };
};
