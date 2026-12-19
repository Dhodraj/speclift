import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import {
  contractId,
  contractIds,
  discoveryProblems,
  mayProbe,
  signedDecisions,
  standingAllowance,
  validate,
  type Discovery,
} from '../../src/domain/index.ts';
import * as render from '../../src/cli/render.ts';
import { empty, fromFixture, type Harness } from '../support/harness.ts';

/**
 * A source that answers may be sent only what a named person allowed (R-18). A port
 * classed such a source as a recording, treated the requests it had been allowed as a closed
 * list, and recorded its probed cases with nothing saying what it was permitted to send.
 */
const ROOT = join(import.meta.dirname, '..', '..');

const FIELDS = [
  '- address: the staging copy of the service',
  '- may send: `Due_Date` with an item type and a date',
  '- never send: a request that writes, and any other operation',
  '- contracts: due_date',
  '- approved by: the engineer',
];

/** Rewrite the fixture's `## Probe allowance` section, or take it out, and record the change. */
const allowance = (h: Harness, lines: readonly string[] | undefined): void => {
  const text = h.files.read(h.layout.project);
  assert.ok(text.ok);
  const without = text.value.replace(/\n## Probe allowance\n[\s\S]*?\n(?=## )/, '\n');
  assert.notEqual(without, text.value, 'the fixture declares an allowance');
  h.files.write(
    h.layout.project,
    lines === undefined ? without : without.replace('\n## Target\n', `\n## Probe allowance\n\n${lines.join('\n')}\n\n## Target\n`),
  );
  const amended = app.amend(h, { kind: 'change', who: 'the engineer', what: 'the probe allowance', why: 'a test', invalidates: ['nothing'] });
  assert.ok(amended.ok, amended.ok ? '' : JSON.stringify(amended.error));
};

const field = (name: string, value: string): readonly string[] =>
  FIELDS.map((line) => (line.startsWith(`- ${name}:`) ? `- ${name}: ${value}` : line));

const declareErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'declare')
    .filter((d) => d.severity === 'error' && d.stage === 'declare')
    .map((d) => `${d.where}: ${d.message}`);

const at = (lines: readonly string[]): readonly string[] => {
  const h = fromFixture();
  allowance(h, lines);
  return declareErrors(h).filter((e) => e.startsWith('project.md#Probe allowance'));
};

const edit = (h: Harness, id: string, change: (text: string) => string): void => {
  const path = `${h.layout.contracts}/${id}.md`;
  const text = h.files.read(path);
  assert.ok(text.ok);
  h.files.write(path, change(text.value));
};

describe('what may be sent to the source is declared', () => {
  test('the fixture declares one, approved by the engineer, and it stands', () => {
    const view = app.readView(fromFixture());
    assert.deepEqual(standingAllowance(view.project, contractIds(view)), {
      kind: 'declared',
      address: 'the staging copy of the service, `https://lending-staging.example/loans`',
      maySend: '`Due_Date` with an item type and a date, one request at a time',
      neverSend: 'a request that writes, locks or changes the schema, any other operation, and anything to production',
      contracts: ['due_date'],
      approvedBy: 'the engineer',
    });
    assert.ok(mayProbe(view.project, contractIds(view), 'due_date'));
    assert.ok(!mayProbe(view.project, contractIds(view), 'fine_amount'));
    const d = signedDecisions(view).find((x) => x.where === 'project.md#Probe allowance');
    assert.equal(d?.signature?.kind, 'person');
  });

  test('a port that says nothing declares none, and so does the template', () => {
    const h = empty();
    assert.ok(app.initialisePort(h, { name: 'x', source: './legacy', target: './target', force: false }).ok);
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    assert.match(project.value, /^## Probe allowance$/m);
    assert.match(project.value, /^- allowed: no$/m);
    assert.deepEqual(app.readView(h).project.probeAllowance, { kind: 'none' });
    const bare = fromFixture();
    allowance(bare, undefined);
    assert.deepEqual(app.readView(bare).project.probeAllowance, { kind: 'none' });
  });

  test('declare refuses one with no address, no limit, no contract or nobody who approved it', () => {
    assert.deepEqual(at(FIELDS), []);
    assert.match(at(field('address', ''))[0]!, /does not say where probes are sent/);
    assert.match(at(field('may send', ''))[0]!, /does not say what may be sent/);
    assert.match(at(field('never send', ''))[0]!, /does not say what may never be sent/);
    assert.match(at(field('contracts', ''))[0]!, /names no contract/);
    assert.match(at(field('approved by', ''))[0]!, /names nobody who approved it\. A probe is sent to a running system, so only a named person approves what may be sent/);
    assert.match(at(field('contracts', 'due_date, no_such_contract'))[0]!, /names 'no_such_contract', which is not a contract/);
    // What a template shows in place of an answer is not an answer.
    assert.match(at(field('approved by', '<the name of the person who approved it>'))[0]!, /names nobody/);
    assert.match(at(field('never send', '-'))[0]!, /does not say what may never be sent/);
    // Saying yes and nothing else declares an allowance with everything missing.
    assert.equal(at(['- allowed: yes']).length, 5);
    assert.deepEqual(at(['- allowed: no']), []);
  });

  test('only a named person approves it, never a delegation', () => {
    const errors = at(field('approved by', 'delegated by agent: the port needs probes'));
    assert.equal(errors.length, 1);
    assert.match(errors[0]!, /is approved under a delegation\. A probe is sent to a running system, so only a named person approves what may be sent, never an agent under a policy/);
  });
});

describe('what is written where a name or a limit should be has to be one (R-87)', () => {
  test('a word that names nobody is refused as the approver', () => {
    for (const nobody of ['TBD', 'tbc', 'n/a', 'N/A', '?', 'none', 'nobody', 'unknown', 'to be decided', 'not applicable']) {
      const errors = at(field('approved by', nobody));
      assert.equal(errors.length, 1, `'${nobody}': ${errors.join('\n')}`);
      assert.match(errors[0]!, /names nobody who approved it/);
    }
  });

  test('any form of delegation is refused as the approver, however it is worded', () => {
    for (const delegated of [
      "delegated to the agent under the engineer's policy",
      'the agent, delegated',
      'delegation from the engineer',
      'Delegated',
    ]) {
      const errors = at(field('approved by', delegated));
      assert.ok(errors.some((e) => /is approved under a delegation/.test(e)), `'${delegated}': ${errors.join('\n')}`);
      assert.ok(!errors.some((e) => /names nobody/.test(e)));
    }
  });

  test('a placeholder is refused as the address and as either limit', () => {
    assert.match(at(field('address', 'TBD'))[0]!, /does not say where probes are sent/);
    assert.match(at(field('may send', 'tbd'))[0]!, /does not say what may be sent/);
    assert.match(at(field('may send', 'n/a'))[0]!, /does not say what may be sent/);
    assert.match(at(field('never send', '?'))[0]!, /does not say what may never be sent/);
  });

  test('`allowed: no` beside the allowance is two answers, and nothing may be sent', () => {
    const h = fromFixture();
    allowance(h, ['- allowed: no', ...FIELDS]);
    const view = app.readView(h);
    assert.equal(view.project.probeAllowance.kind, 'unreadable');
    assert.equal(standingAllowance(view.project, contractIds(view)), undefined);
    assert.ok(!mayProbe(view.project, contractIds(view), 'due_date'));
    const errors = declareErrors(h).filter((e) => e.startsWith('project.md#Probe allowance'));
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /says `- allowed: no` and also writes `address`, `may send`, `never send`, `contracts`, `approved by`\. That is two answers, so nothing may be sent/);
    assert.match(render.status(app.reportStatus(h)), /^probe allowance: not readable, so nothing may be sent to the source\./m);
    assert.match(at(['- allowed: perhaps'])[0]!, /'perhaps' is neither yes nor no/);
  });

  test('an allowance that names something that is not a contract stands for nothing', () => {
    const h = fromFixture();
    allowance(h, field('contracts', 'due_date, no_such_contract'));
    const view = app.readView(h);
    assert.equal(standingAllowance(view.project, contractIds(view)), undefined);
    assert.ok(!mayProbe(view.project, contractIds(view), 'due_date'), 'not for the contract it names correctly either');
    assert.equal(app.reportStatus(h).probes.stands, false);
    assert.equal(declareErrors(h).filter((e) => /no probe allowance that stands/.test(e)).length, 2);
    const refused = app.addCase(h, {
      contract: 'due_date',
      requirement: 'A probed answer',
      statement: 'The system SHALL answer.',
      unnamed: false,
      title: 'asked the source',
      provenance: 'probed',
      source: 'probe',
      evidence: 'captures/asked.http',
      when: 'the operation is called with a statement that selects one row',
      then: 'the status is 200',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
    });
    assert.ok(!refused.ok);
    assert.match(JSON.stringify(refused.error), /does not stand, so no probed case is accepted: it names 'no_such_contract', which is not a contract/);
  });
});

describe('a case recorded from a probe falls inside the allowance', () => {
  test('with no allowance, no probed case is accepted', () => {
    const h = fromFixture();
    assert.deepEqual(declareErrors(h), []);
    allowance(h, undefined);
    const errors = declareErrors(h);
    assert.equal(errors.length, 2, errors.join('\n'));
    assert.match(
      errors[0]!,
      /^contracts\/due_date\.md#due_date:a-dvd-is-due-after-7-days: was recorded from a probe, and the declaration holds no probe allowance that stands\. Nothing says what may be sent to the source or who approved sending it, so no probed case is accepted/,
    );
    assert.match(errors[1]!, /^contracts\/due_date\.md#due_date:an-unknown-item-type-answers-with-a-success: /);
    // It is an open decision on the contract, so no move of it starts.
    assert.ok(!app.createMove(h, 'due_date', false).ok);
    assert.ok(app.createMove(h, 'card_check', false).ok);
  });

  test('an allowance that declare refuses takes no effect', () => {
    const h = fromFixture();
    allowance(h, field('approved by', 'delegated by agent: the port needs probes'));
    assert.equal(standingAllowance(app.readView(h).project, contractIds(app.readView(h))), undefined);
    assert.equal(declareErrors(h).filter((e) => /no probe allowance that stands/.test(e)).length, 2);
  });

  test('a case on a contract the allowance does not name is refused', () => {
    const h = fromFixture();
    allowance(h, field('contracts', 'loan_history'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 2, errors.join('\n'));
    assert.match(errors[0]!, /was recorded from a probe, and the probe allowance does not name 'due_date'\. It allows probes for loan_history\./);
  });

  test('a case that names a probe as its source needs it too, whatever provenance it claims', () => {
    const h = fromFixture();
    edit(h, 'loan_history', (t) => t.replace('- **WHEN** Loan_History is called with a member id', '- **SOURCE** probe\n- **WHEN** Loan_History is called with a member id'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /^contracts\/loan_history\.md#loan_history:a-members-history-runs-its-fixed-statement: was recorded from a probe, and the probe allowance does not name 'loan_history'/);
  });

  test('a held-back case outside it is refused without being named', () => {
    const h = fromFixture();
    // loan_history holds this case back, and the allowance does not name loan_history.
    edit(h, 'loan_history', (t) => t.replace('- **WHEN** the member has loans', '- **SOURCE** probe\n- **WHEN** the member has loans'));
    const errors = declareErrors(h);
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0]!, /^contracts\/loan_history\.md#Recorded behaviour: a held-back case was recorded from a probe/);
    assert.ok(!errors[0]!.includes('a-history-is-written-as-csv-lines'));
  });

  test('a probed case in the behaviour delta of an open move is held to it as well', () => {
    const h = fromFixture();
    assert.ok(app.createMove(h, 'card_check', false).ok);
    h.files.write(
      `${h.layout.moves}/001-card_check/behaviour-delta.md`,
      '# D\n\n## ADDED Requirements\n\n### Requirement: R\n\nThe system SHALL.\n\n#### Scenario: asked\n\n- **PROVENANCE** probed\n- **SOURCE** probe\n- **EVIDENCE** captures/asked.http\n- **WHEN** a\n- **THEN** b\n',
    );
    assert.ok(declareErrors(h).some((e) => /card_check:asked, in the behaviour delta of move 001-card_check: was recorded from a probe, and the probe allowance does not name 'card_check'/.test(e)));
  });

  test('recording one through the CLI refuses the same, before anything is written', () => {
    const input = (contract: string) => ({
      contract,
      requirement: 'A probed answer',
      statement: 'The system SHALL answer.',
      unnamed: false,
      title: 'asked the source',
      provenance: 'probed',
      source: 'probe',
      evidence: 'captures/asked.http',
      when: 'the operation is called with a statement that selects one row',
      then: 'the status is 200',
      who: '',
      where: '',
      why: '',
      affects: [],
      mappings: [],
    });
    const h = fromFixture();
    const outside = app.addCase(h, input('loan_history'));
    assert.ok(!outside.ok);
    assert.match(JSON.stringify(outside.error), /the probe allowance does not name 'loan_history'\. It allows probes for due_date/);
    const inside = app.addCase(h, input('due_date'));
    assert.ok(inside.ok, inside.ok ? '' : JSON.stringify(inside.error));

    const none = fromFixture();
    allowance(none, undefined);
    const refused = app.addCase(none, input('due_date'));
    assert.ok(!refused.ok);
    assert.match(JSON.stringify(refused.error), /holds no probe allowance that stands, so no probed case is accepted/);
  });
});

describe('the allowance is what lets a source that does not run on demand be asked', () => {
  const probing: Discovery = {
    endpoint: contractId('due_date'),
    attempts: [{ source: 'probe', coverage: 'speculative', what: 'item type and date requests', found: 12, note: '', environment: 'the staging copy' }],
    found: [],
    fence: { kind: 'record-and-pass', what: 'everything passes and is recorded', reviewAfter: 'three months of traffic' },
  };

  test('a probe attempt on a class 2 source is refused without one, and admitted with one that names the endpoint', () => {
    const known = new Set(['due_date']);
    assert.ok(discoveryProblems([probing], known, 2).some((p) => /claims discovery from probe while the source is oracle class 2/.test(p.message)));
    assert.deepEqual(discoveryProblems([probing], known, 2, (endpoint) => endpoint === 'due_date'), []);
    assert.ok(discoveryProblems([probing], known, 2, (endpoint) => endpoint === 'loan_history').length > 0);
    // On a source that runs on demand the ladder asked for nothing more, and still does not.
    assert.deepEqual(discoveryProblems([probing], known, 1), []);
  });

  test('a contract discovered from probes on a class 2 source is accepted when the allowance names it', () => {
    const h = fromFixture();
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(h.layout.project, project.value.replace('- oracle class: 1 probe', '- oracle class: 2 recorded observation'));
    assert.ok(app.amend(h, { kind: 'change', who: 'the engineer', what: 'the class', why: 'a test', invalidates: ['nothing'] }).ok);
    edit(h, 'due_date', (t) => t.replace('- oracle class: 1', '- oracle class: 2').replace('- discovered from: read', '- discovered from: probe'));
    assert.deepEqual(declareErrors(h), []);
    allowance(h, field('contracts', 'loan_history'));
    assert.ok(declareErrors(h).some((e) => /discovered from probe while the source is oracle class 2/.test(e)));
  });
});

describe('where the allowance is shown', () => {
  test('a class 2 source with an allowance is not listed as one that cannot be probed at all', () => {
    const h = fromFixture();
    const blocks = (): string => app.reportUnknowns(h).find((u) => u.where === 'project.md#Source')?.blocks ?? '';
    const project = h.files.read(h.layout.project);
    assert.ok(project.ok);
    h.files.write(h.layout.project, project.value.replace('- oracle class: 1 probe', '- oracle class: 2 recorded observation'));
    assert.match(blocks(), /^probing outside the declared allowance, replay/);
    allowance(h, undefined);
    assert.match(blocks(), /^probing, replay/);
  });

  test('status prints it, so a builder or a verifier reads it before sending anything', () => {
    const text = render.status(app.reportStatus(fromFixture()));
    assert.match(text, /^probe allowance: approved by the engineer, for due_date\. Nothing outside it is ever sent$/m);
    assert.match(text, /^ {2}address: the staging copy of the service/m);
    assert.match(text, /^ {2}may send: `Due_Date` with an item type and a date/m);
    assert.match(text, /^ {2}never send: a request that writes/m);

    const none = fromFixture();
    allowance(none, undefined);
    assert.match(render.status(app.reportStatus(none)), /^probe allowance: none declared\. Nothing may be sent to the source, and no probed case is accepted$/m);

    const refused = fromFixture();
    allowance(refused, field('approved by', ''));
    assert.match(render.status(app.reportStatus(refused)), /^probe allowance: declared, and refused at 'declare', so it does not stand\. Nothing may be sent under it$/m);
  });

  test('the pack says what was allowed, who approved it, and how many checks are probed', () => {
    const h = fromFixture();
    const built = app.buildEvidence(h, '2026-09-30');
    assert.ok(built.ok);
    const pack = h.files.read(built.value.path);
    assert.ok(pack.ok);
    assert.match(pack.value, /Probes were allowed, approved by \*\*the engineer\*\*, for `due_date`, at the staging copy of the service/);
    assert.match(pack.value, /2 check\(s\) are recorded as probed\./);
  });

  test('the commands say to ask inside it, to save each answer whole, to ask a surprise again, and to send nothing outside it', () => {
    const command = (name: string): string => readFileSync(join(ROOT, 'commands', `${name}.md`), 'utf8');
    for (const name of ['observe', 'implement', 'verify']) {
      const text = command(name);
      assert.match(text, /speclift status/, name);
      assert.match(text, /probe allowance/, name);
      assert.match(text, /[Nn]othing outside (it|the\s+allowance) is ever sent|nothing outside it/, name);
      assert.match(text, /whole/, name);
      assert.match(text, /again/, name);
    }
    assert.match(command('observe'), /a bound on what may be sent, not a list of requests/);
    assert.match(command('declare'), /Only a named person approves it/);
  });
});
