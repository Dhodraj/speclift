import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import {
  countSignatures,
  gateDecision,
  parseSignature,
  signatureProblem,
  signatureText,
  signedDecisions,
  validate,
} from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { fromFixture, type Harness } from '../support/harness.ts';

/**
 * A delegated signature is marked (R-86). An agent that signs as the engineer is not
 * reported as a person.
 */

const POLICY = "the port's default: keep observed behaviour";

const edit = (h: Harness, path: string, from: string | RegExp, to: string): void => {
  const text = h.files.read(path);
  assert.ok(text.ok);
  const next = text.value.replace(from, to);
  assert.notEqual(next, text.value, `nothing to replace in ${path}`);
  h.files.write(path, next);
};

const packOf = (h: Harness): string => {
  const built = app.buildEvidence(h, '2026-09-29');
  assert.ok(built.ok);
  const pack = h.files.read(built.value.path);
  assert.ok(pack.ok);
  return pack.value;
};

const section = (pack: string, heading: string): string =>
  pack.split(`## ${heading}`)[1]!.split('\n## ')[0]!;

const mappings = (h: Harness): string => `${h.layout.root}/mappings.md`;

/** Delegate MAP-2, as an agent deciding under the port's default would. */
const delegateMap2 = (h: Harness): void =>
  edit(
    h,
    mappings(h),
    /(### MAP-2\n[^]*?)- signature: [^\n]+/,
    `$1- signature: delegated by agent: ${POLICY}`,
  );

describe('a signature has a kind', () => {
  test('a name is a person, and delegated names its policy', () => {
    assert.deepEqual(parseSignature('the engineer, 2026-09-21'), { kind: 'person', who: 'the engineer, 2026-09-21' });
    assert.deepEqual(parseSignature('person: Alex'), { kind: 'person', who: 'Alex' });
    assert.deepEqual(parseSignature(`delegated: ${POLICY}`), { kind: 'delegated', who: '', policy: POLICY });
    assert.deepEqual(parseSignature(`delegated by agent: ${POLICY}`), { kind: 'delegated', who: 'agent', policy: POLICY });
    assert.equal(parseSignature(''), undefined);
    assert.match(signatureProblem('delegated') ?? '', /names the policy/);
    assert.equal(signatureText('agent', POLICY), `delegated by agent: ${POLICY}`);
    assert.equal(signatureText('Alex', ''), 'Alex');
  });
});

describe('every place the record takes a signature accepts the kind', () => {
  test('a mapping, a break and an evolvability target, each delegated', () => {
    const h = fromFixture();
    delegateMap2(h);
    edit(h, h.layout.project, '- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: the engineer\n', `- covers: fine_amount:returned-the-day-after-the-due-date\n- signed: delegated: ${POLICY}\n`);
    edit(
      h,
      h.layout.project,
      '| kind | places | why |\n|---|---|---|\n| adding | 1 | A new operation is new files and one line in the composition root. |',
      `| kind | places | why | signed |\n|---|---|---|---|\n| adding | 1 | A new operation is new files and one line in the composition root. | delegated: ${POLICY} |`,
    );
    const view = app.readView(h);
    assert.equal(view.project.declaredBreaks.find((b) => b.id === 'BRK-1')?.signed, `delegated: ${POLICY}`);
    const kinds = signedDecisions(view)
      .filter((d) => d.signature?.kind === 'delegated')
      .map((d) => d.where);
    assert.deepEqual(kinds.sort(), ['mappings.md#MAP-2', 'project.md#BRK-1', 'project.md#Evolvability targets.adding']);
    // A break is the one of the three only a person may sign (R-14, R-23); the others stand.
    const signatureErrors = validate(view, 'declare').filter((d) => d.severity === 'error' && /signature|policy|signed|delegation/.test(d.message));
    assert.deepEqual(signatureErrors.map((d) => d.where), ['project.md#BRK-1']);
    assert.match(signatureErrors[0]!.message, /^is signed by an agent or under a delegation\. A break departs from what the source was seen to do, so only a person decides it/);
  });

  test('an amendment and an accepted question, delegated through the commands', () => {
    const h = fromFixture();
    edit(h, h.layout.project, '## Working rules', '## Working rules\n\n<!-- changed -->');
    const amended = app.amend(h, {
      kind: 'change',
      who: signatureText('agent', POLICY),
      what: 'w',
      why: 'y',
      invalidates: ['nothing'],
    });
    assert.ok(amended.ok, amended.ok ? '' : JSON.stringify(amended.error));
    const q = app.resolveQuestion(h, 'Q-3', 'accepted', 'kept as observed', signatureText('', POLICY));
    assert.ok(q.ok);
    const view = app.readView(h);
    assert.equal(view.questions.find((x) => x.id === 'Q-3')?.signed, `delegated: ${POLICY}`);
    assert.equal(countSignatures(signedDecisions(view)).delegated, 2);
  });

  test('a delegation with no policy is refused, wherever it is written', () => {
    const h = fromFixture();
    edit(h, mappings(h), /(### MAP-2\n[^]*?)- signature: [^\n]+/, '$1- signature: delegated');
    assert.ok(
      validate(app.readView(h), 'declare').some(
        (d) => d.severity === 'error' && d.where === 'mappings.md#MAP-2' && /names the policy/.test(d.message),
      ),
    );
    assert.ok(!app.amend(h, { kind: 'change', who: 'delegated by agent', what: 'w', why: 'y', invalidates: ['nothing'] }).ok);
    assert.ok(!app.resolveQuestion(h, 'Q-3', 'accepted', 'why', 'delegated').ok);
  });
});

describe('delegated decisions are counted apart', () => {
  test('the pack never reports a delegated mapping as signed by a person', () => {
    const h = fromFixture();
    delegateMap2(h);
    const pack = packOf(h);
    const map2 = section(pack, 'Mappings, and what stands behind each')
      .split('\n')
      .find((l) => l.includes('**MAP-2**'))!;
    assert.ok(!/signed by/.test(map2), map2);
    assert.match(map2, /\*\*delegated\*\* to agent under the policy "the port's default: keep observed behaviour"; no person signed it/);
    const who = section(pack, 'Who decided');
    assert.match(who, /\*\*\d+ signed by a person\*\*, \*\*1 delegated under a policy\*\*/);
    assert.match(who, /\*\*Delegated, not taken by a person:\*\*\n\n- mappings\.md#MAP-2/);
  });

  test('an evolvability target set under a delegation is not the engineer\'s in the pack', () => {
    const h = fromFixture();
    edit(
      h,
      h.layout.project,
      '| kind | places | why |\n|---|---|---|',
      '| kind | places | why | signed |\n|---|---|---|---|',
    );
    edit(h, h.layout.project, /^(\| extending \| 1 \| [^|]+\|)$/m, `$1 delegated: ${POLICY} |`);
    const table = section(packOf(h), 'Did it become easier to change');
    const row = table.split('\n').find((l) => l.startsWith('| extending'))!;
    assert.ok(!/\| engineer \|/.test(row), row);
    assert.match(row, /\*\*delegated\*\*/);
  });

  test('speclift status counts them, and the gate lists them as not a person\'s judgement', () => {
    const h = fromFixture();
    delegateMap2(h);
    const status = app.reportStatus(h);
    assert.equal(status.decisions.delegated, 1);
    assert.match(render.status(status), /decisions: \d+ signed by a person, 1 delegated under a policy, \d+ unsigned/);
    const d = gateDecision(app.readView(h), status.blockers);
    assert.match(d.doesNotRestOn.join('\n'), /a person's judgement on 1 decision\(s\) delegated under a policy/);
  });
});
