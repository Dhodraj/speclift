import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import * as app from '../../src/application/index.ts';
import { gateDecision, validate } from '../../src/domain/index.ts';
import { fromFixture, notStaging, smokePassed, type Harness } from '../support/harness.ts';

/**
 * The fixture's target mandate says the target runs in staging (R-65). A run's target was
 * never shown running as a service; now a move closes, and the gate passes, only on a passing
 * smoke run against the target as it stands.
 */
const STAGING = [
  '# Staging',
  '',
  '- start: `node adapters/main.ts`',
  '- health: `GET /health` answers 200',
  '- logs: standard error, one JSON object per line',
  '- shutdown: on SIGTERM, finish what is in flight, close the pool, exit',
  '- smoke: `node test/smoke.ts`',
  '',
  '## Configuration',
  '',
  '| variable | required | meaning |',
  '|---|---|---|',
  '| `DATABASE_URL` | yes | the staging copy of the database |',
  '',
].join('\n');

const serve = (h: Harness): void => {
  h.files.write('/port/target/STAGING.md', STAGING);
  h.files.write(
    '/port/target/adapters/main.ts',
    "const url = process.env.DATABASE_URL;\nif (path === '/health') answer(200);\nprocess.on('SIGTERM', stop);\n",
  );
};

const passMove = (h: Harness): void => {
  assert.ok(app.createMove(h, 'card_check', false).ok);
  const dir = `${h.layout.moves}/001-card_check`;
  const e = h.files.read(`${dir}/evidence.md`);
  assert.ok(e.ok);
  h.files.write(`${dir}/evidence.md`, e.value.replace(/- outcome: .*/, '- outcome: passed'));
  const t = h.files.read(`${dir}/tasks.md`);
  assert.ok(t.ok);
  h.files.write(`${dir}/tasks.md`, t.value.replaceAll('- [ ]', '- [x]'));
};

const stagingErrors = (h: Harness): readonly string[] =>
  validate(app.readView(h), 'gate')
    .filter((d) => d.severity === 'error' && (d.where === 'staging.md' || d.where.startsWith('target/STAGING.md')))
    .map((d) => `${d.where}: ${d.message}`);

describe('speclift staging record', () => {
  test('records a run with its command, result, evidence and the target it ran against', () => {
    const h = fromFixture();
    h.files.write('/port/smoke.log', 'started\nGET /health 200 ok\nstopped\n');
    const r = app.recordSmoke(h, { command: 'node test/smoke.ts', result: 'passed', evidence: 'smoke.log' });
    assert.ok(r.ok);
    assert.equal(r.value.target, app.readView(h).target.version);
    const runs = app.readView(h).staging.runs;
    assert.deepEqual(runs, [r.value], 'written through the codec and read back the same');
    const text = h.files.read(h.layout.staging);
    assert.ok(text.ok);
    assert.match(text.value, /Written by `speclift staging record`, never by hand/);
  });

  test('refuses what cannot stand as evidence', () => {
    const h = fromFixture();
    const rec = (over: Partial<app.NewSmokeRun>) =>
      app.recordSmoke(h, { command: 'node test/smoke.ts', result: 'passed', evidence: 'smoke.log', ...over });
    const none = rec({});
    assert.ok(!none.ok);
    assert.match(JSON.stringify(none.error), /not a file with anything in it/);
    h.files.write('/port/smoke.log', '   \n');
    assert.ok(!rec({}).ok, 'an empty file is no evidence');
    h.files.write('/port/smoke.log', 'ran\n');
    assert.ok(!rec({ command: '' }).ok);
    assert.ok(!rec({ result: 'mostly' }).ok);
    assert.ok(!rec({ evidence: '' }).ok);
    assert.ok(rec({}).ok);
  });

  test('refuses when the target mandate does not name staging', () => {
    const h = fromFixture();
    notStaging(h);
    h.files.write('/port/smoke.log', 'ran\n');
    const r = app.recordSmoke(h, { command: 'c', result: 'passed', evidence: 'smoke.log' });
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /does not name staging/);
  });
});

describe('the verifier of every move runs the smoke test', () => {
  test('a move does not close without a smoke run', () => {
    const h = fromFixture();
    passMove(h);
    const r = app.archiveMove(h, '001-card_check');
    assert.ok(!r.ok);
    assert.match(JSON.stringify(r.error), /runs in staging, and no smoke run is recorded/);
  });

  test('nor on a failed one, nor on a pass against a target changed since', () => {
    const h = fromFixture();
    passMove(h);
    h.files.write('/port/smoke.log', 'the service did not start\n');
    assert.ok(app.recordSmoke(h, { command: 'c', result: 'failed', evidence: 'smoke.log' }).ok);
    assert.match(JSON.stringify((app.archiveMove(h, '001-card_check') as { error: unknown }).error), /failed \(evidence: smoke\.log\)/);
    assert.ok(smokePassed(h));
    h.files.write('/port/target/domain/later.ts', 'export type Later = number;\n');
    assert.match(JSON.stringify((app.archiveMove(h, '001-card_check') as { error: unknown }).error), /changed since/);
    assert.ok(smokePassed(h));
    assert.ok(app.archiveMove(h, '001-card_check').ok);
  });

  test('a target whose mandate names another state closes without one', () => {
    const h = fromFixture();
    notStaging(h);
    passMove(h);
    const r = app.archiveMove(h, '001-card_check');
    assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error));
  });
});

describe('the gate needs the final target running in staging', () => {
  test('refuses a target with no STAGING.md and no smoke run', () => {
    const errors = stagingErrors(fromFixture());
    assert.ok(errors.some((e) => /^target\/STAGING\.md#ST-START: the target has no STAGING\.md/.test(e)));
    assert.ok(errors.some((e) => /^staging\.md: no smoke run is recorded/.test(e)));
  });

  test('passes on a documented target that serves its health path, handles a stop signal, and passed a smoke run as it stands', () => {
    const h = fromFixture();
    serve(h);
    assert.ok(smokePassed(h));
    assert.deepEqual(stagingErrors(h), []);
    const d = gateDecision(app.readView(h), []);
    assert.ok(d.restsOn.some((x) => /the target running in staging: a smoke run passed on the target as it stands/.test(x)));
  });

  test('a change to the target after the last run takes it back', () => {
    const h = fromFixture();
    serve(h);
    assert.ok(smokePassed(h));
    h.files.write('/port/target/adapters/main.ts', "if (path === '/health') answer(200);\nprocess.on('SIGINT', stop);\n");
    assert.ok(stagingErrors(h).some((e) => /changed since/.test(e)));
    assert.ok(gateDecision(app.readView(h), []).doesNotRestOn.some((x) => /running in staging/.test(x)));
  });

  test('asks nothing of a target whose mandate names another state', () => {
    const h = fromFixture();
    notStaging(h);
    assert.deepEqual(stagingErrors(h), []);
    assert.equal(app.reportStaging(h).required, false);
  });

  test('speclift staging reports each requirement and the runs', () => {
    const h = fromFixture();
    serve(h);
    const r = app.reportStaging(h);
    assert.ok(r.required);
    assert.ok(r.requirements.every((x) => x.problems.length === 0));
    assert.match(r.smoke!, /no smoke run/);
  });
});

describe('the brief says what running in staging requires', () => {
  test('under the mandate, from the first move on', () => {
    const b = app.buildBrief(fromFixture(), 'card_check', 1);
    assert.ok(b.ok);
    const mandate = b.value.split('## The target mandate')[1]!.split('\n## ')[0]!;
    assert.match(mandate, /Build them from the first move on/);
    assert.match(mandate, /- \*\*ST-SMOKE\*\*: A smoke test/);
    assert.match(mandate, /- \*\*ST-CONFIG\*\*: Configuration from the environment only/);
  });

  test('and nothing about staging when the mandate names another state', () => {
    const h = fromFixture();
    notStaging(h);
    const b = app.buildBrief(h, 'card_check', 1);
    assert.ok(b.ok);
    assert.doesNotMatch(b.value, /ST-SMOKE/);
  });
});
