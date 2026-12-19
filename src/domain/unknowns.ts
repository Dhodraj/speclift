import { bestCoverage } from './discovery/index.ts';
import { BASELINE_KINDS, baselineFor } from './evolvability/index.ts';
import { reservesGaps } from './contract/index.ts';
import { isConfirmedByPerson } from './confidence/index.ts';
import { isUndecided } from './mapping/index.ts';
import { beyondEndpoint } from './question/index.ts';
import { standingAllowance } from './project/index.ts';
import { contractIds, type PortView } from './view.ts';

/**
 * Something the port has recorded that it does not know.
 *
 * Collected rather than discovered one refusal at a time. An engineer should be able to
 * see the whole set of open questions in one place, because a framework that reveals them
 * one at a time is a framework that looks nearly finished for a long time.
 */
export type Unknown = {
  readonly where: string;
  readonly what: string;
  /** What it blocks, so the list can be worked in order of consequence. */
  readonly blocks: string;
};

export const unknowns = (view: PortView): readonly Unknown[] => {
  const out: Unknown[] = [];
  for (const q of view.questions.filter((x) => x.status === 'open')) {
    out.push({
      where: `questions.md#${q.id}`,
      what: `${q.text} (asked in ${q.from})`,
      blocks: 'the gate, until the record answers it or someone accepts leaving it',
    });
  }
  for (const q of view.questions.filter((x) => x.status === 'beyond')) {
    out.push({
      where: `questions.md#${q.id}`,
      what: `${q.text} (asked in ${q.from})`,
      blocks: `nothing now; the fence on ${beyondEndpoint(q) ?? 'its endpoint'} answers it from real traffic at its review`,
    });
  }
  const { project } = view;

  if (project.reconciliation.identity === '') {
    out.push({
      where: 'project.md#Source identity',
      what: 'whether the code we hold is the code that is deployed',
      blocks: 'everything. No contract derived from unidentified code means anything',
    });
  }
  if (project.reconciliation.identity === 'contradicted') {
    out.push({
      where: 'project.md#Source identity',
      what: 'where the deployed source actually is',
      blocks: 'the whole port, at assess',
    });
  }
  if (project.source.oracleClass !== 1) {
    out.push({
      where: 'project.md#Source',
      what: `what the source does, beyond what can be read. Oracle class ${project.source.oracleClass}`,
      // A declared probe allowance lets a source that answers be asked, within its limits
      // (R-18). A class 3 source was only ever read.
      blocks:
        project.source.oracleClass === 2 && standingAllowance(project, contractIds(view)) !== undefined
          ? 'probing outside the declared allowance, replay, and anything the evidence pack could otherwise claim'
          : 'probing, replay, and anything the evidence pack could otherwise claim',
    });
  }

  for (const dep of project.dependencies) {
    if (dep.version === '' || /unknown/i.test(dep.version)) {
      out.push({
        where: `project.md#${dep.id}`,
        what: `the version of ${dep.what.slice(0, 60)}`,
        blocks: 'knowing what was pinned, and reproducing the source later',
      });
    }
  }

  for (const mapping of view.mappings) {
    if (mapping.assumption === 'accepted' && mapping.signature === '') {
      out.push({
        where: `mappings.md#${mapping.id}`,
        what: `whether ${mapping.claim}`,
        blocks: 'declare. No query can settle it, so a person has to sign',
      });
    }
    if (isUndecided(mapping)) {
      out.push({
        where: `mappings.md#${mapping.id}`,
        what: `what preserves ${mapping.construct} in the target`,
        blocks: 'anything a person writes that depends on it',
      });
    }
  }

  for (const d of view.discoveries) {
    if (bestCoverage(d.attempts) === 'speculative') {
      out.push({
        where: `discovery.md#${d.endpoint}`,
        what: 'what callers actually send to this endpoint',
        blocks: 'enumerating it. The fence is carrying this instead',
      });
    }
  }

  for (const contract of view.contracts) {
    if (!reservesGaps(contract.authorship)) continue;
    for (const gap of contract.gaps) {
      const confirmed = view.confidence.items.some(
        (i) => i.contract === contract.id && i.gap === gap.id && isConfirmedByPerson(i),
      );
      if (confirmed) continue;
      out.push({
        where: `contracts/${contract.id}.md#Gap.${gap.id}`,
        what: gap.what,
        blocks:
          'nothing. It is built on the most likely behaviour and scored low until the person ' +
          'who owns the rule confirms it',
      });
    }
  }

  for (const kind of BASELINE_KINDS) {
    if (baselineFor(view.evolvability, kind) === undefined) {
      out.push({
        where: 'evolvability.md',
        what: `how many places change to ${kind} something, on the source`,
        blocks: 'the completion test for that kind, permanently once building starts',
      });
    }
  }

  return out;
};
