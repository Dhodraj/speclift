import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  healthPath,
  smokeProblem,
  STAGING_REQUIREMENTS,
  stagingProblems,
  type SmokeRun,
  type StagingDoc,
  type TargetFile,
} from '../../src/domain/index.ts';

const doc = (over: Partial<StagingDoc> = {}): StagingDoc => ({
  start: '`node adapters/main.ts`',
  health: '`GET /health` answers 200 with `ok`',
  logs: 'standard error, one JSON object per line',
  shutdown: 'on SIGTERM, stop accepting, finish in-flight requests, close the pool, exit 0',
  smoke: '`node test/smoke.ts`',
  configuration: [{ variable: 'DATABASE_URL', required: 'yes', meaning: 'the staging database' }],
  ...over,
});

const code: readonly TargetFile[] = [
  { path: 'adapters/http.ts', text: "if (url === '/health') return reply(200, 'ok');\nprocess.on('SIGTERM', stop);\n" },
];

const run = (over: Partial<SmokeRun> = {}): SmokeRun => ({
  at: '2026-09-29T12:00:00Z',
  result: 'passed',
  command: 'node test/smoke.ts',
  evidence: 'smoke.log',
  target: 'v1',
  ...over,
});

describe('what running in staging requires', () => {
  test('six requirements, each with an id', () => {
    assert.deepEqual(STAGING_REQUIREMENTS.map((r) => r.id), ['ST-START', 'ST-CONFIG', 'ST-HEALTH', 'ST-LOGS', 'ST-SHUTDOWN', 'ST-SMOKE']);
    assert.match(STAGING_REQUIREMENTS.find((r) => r.id === 'ST-SMOKE')!.statement, /starts the real service as a process against a real database/);
  });

  test('a complete STAGING.md and code that serves it has nothing missing', () => {
    assert.deepEqual(stagingProblems(doc(), code), []);
  });

  test('no STAGING.md leaves every requirement undocumented', () => {
    const p = stagingProblems(undefined, code);
    assert.deepEqual(p.map((x) => x.id), STAGING_REQUIREMENTS.map((r) => r.id));
    assert.ok(p.every((x) => /no STAGING\.md at its root/.test(x.message)));
  });

  test('each missing field, an empty configuration table, an unserved health path and no stop signal are named', () => {
    const p = stagingProblems(doc({ start: '', logs: '', smoke: '', configuration: [], health: '`/ready`' }), [
      { path: 'adapters/http.ts', text: "if (url === '/health') return 1;\n" },
      { path: 'STAGING.md', text: '/ready and SIGTERM, only in the documentation' },
    ]);
    assert.deepEqual(p.map((x) => x.id), ['ST-START', 'ST-CONFIG', 'ST-HEALTH', 'ST-LOGS', 'ST-SHUTDOWN', 'ST-SMOKE']);
    assert.match(p.find((x) => x.id === 'ST-HEALTH')!.message, /serves '\/ready'/);
  });

  test('the health path is the first thing that starts with a slash', () => {
    assert.equal(healthPath('`GET /health` answers 200'), '/health');
    assert.equal(healthPath('/status/live'), '/status/live');
    assert.equal(healthPath('a health check'), '');
  });
});

describe('the smoke runs', () => {
  test('none recorded, the latest failed, or the target changed since: each says what to do', () => {
    assert.match(smokeProblem([], 'v1')!, /no smoke run is recorded.*speclift staging record/);
    assert.match(smokeProblem([run(), run({ result: 'failed', evidence: 'second.log' })], 'v1')!, /failed \(evidence: second\.log\)/);
    assert.match(smokeProblem([run()], 'v2')!, /changed since \(v1, now v2\)/);
  });

  test('the latest run decides, so a pass on the target as it stands clears an earlier failure', () => {
    assert.equal(smokeProblem([run({ result: 'failed' }), run()], 'v1'), undefined);
  });
});
