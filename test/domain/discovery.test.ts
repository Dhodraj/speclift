import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  DISCOVERY_SOURCES,
  bestCoverage,
  boundsInputs,
  contractId,
  coverageCeiling,
  discoveryProblems,
  isLocal,
  provenanceCeiling,
  requiresOracleClass,
  summariseDiscovery,
  type Discovery,
  type DiscoveryAttempt,
  type DiscoverySource,
} from '../../src/domain/index.ts';

const attempt = (over: Partial<DiscoveryAttempt> = {}): DiscoveryAttempt => ({
  source: 'traffic',
  coverage: 'sampled',
  what: 'six weeks of captured requests',
  found: 12,
  note: '',
  environment: '',
  ...over,
});

const discovery = (over: Partial<Discovery> = {}): Discovery => ({
  endpoint: contractId('due_date'),
  attempts: [attempt()],
  found: [],
  fence: { kind: 'allow-list', what: 'only discovered shapes pass', reviewAfter: '' },
  ...over,
});

const known = new Set(['due_date']);

describe('the discovery ladder', () => {
  test('only the three sources that send something to the source need it running', () => {
    assert.equal(requiresOracleClass('traffic'), 2);
    assert.equal(requiresOracleClass('caller-replay'), 1);
    assert.equal(requiresOracleClass('probe'), 1);

    // Seventeen need nothing, which is the whole point of having a ladder.
    const free = DISCOVERY_SOURCES.filter(
      (source: DiscoverySource) => requiresOracleClass(source) === undefined,
    );
    assert.equal(free.length, 17);
    for (const s of ['tests', 'application-log', 'support-history', 'change-history', 'data-forensics'] as const) {
      assert.ok(free.includes(s), `${s} should need no oracle class`);
    }
  });

  test('a test suite needs no oracle class to be read', () => {
    assert.ok(boundsInputs('tests'));
    assert.equal(requiresOracleClass('tests'), undefined);
  });

  test('a test suite is bounded by what its author thought to test', () => {
    assert.equal(coverageCeiling('tests'), 'bounded');

    const found = discoveryProblems(
      [
        discovery({
          attempts: [
            attempt({
              source: 'tests',
              coverage: 'complete',
              what: '84 integration tests against the HTTP surface',
              found: 31,
            }),
          ],
        }),
      ],
      known,
      3,
    );
    const message = found.find((p) => /cannot claim complete/.test(p.message))?.message ?? '';
    assert.match(message, /what the test author thought to test/);
    assert.ok(!/which callers you hold/.test(message), 'the reason must fit the source');
  });

  test('a test suite earns a bound on a class 3 source, where traffic cannot', () => {
    const fromTests = discoveryProblems(
      [
        discovery({
          attempts: [
            attempt({
              source: 'tests',
              coverage: 'bounded',
              what: '84 integration tests against the HTTP surface',
              found: 31,
            }),
          ],
          fence: { kind: 'allow-list', what: 'only discovered shapes pass', reviewAfter: '' },
        }),
      ],
      known,
      3,
    );
    assert.deepEqual(fromTests, []);

    const fromTraffic = discoveryProblems(
      [discovery({ attempts: [attempt({ source: 'traffic', coverage: 'sampled', found: 12 })] })],
      known,
      3,
    );
    assert.match(
      fromTraffic[0]?.message ?? '',
      /cannot discover from traffic you do not have/,
    );
  });

  test('a source that cannot bound the inputs is graded, not refused', () => {
    assert.ok(!boundsInputs('probe'));
    assert.ok(!boundsInputs('schema-synthesis'));
    assert.ok(boundsInputs('traffic'));
    assert.ok(boundsInputs('people'));
  });

  test('a source that runs something locally is marked as such', () => {
    assert.ok(isLocal('caller-replay'));
    assert.ok(!isLocal('traffic'));
    assert.ok(!isLocal('caller-source'));
  });

  test('only a closed set you can count reaches complete', () => {
    // Reading every call site in client code you hold, and the published interface.
    assert.equal(coverageCeiling('caller-source'), undefined);
    assert.equal(coverageCeiling('published-interface'), undefined);

    // Captured traffic is a sample of what callers send over the capture window.
    assert.equal(coverageCeiling('traffic'), 'sampled');
    assert.equal(coverageCeiling('caller-replay'), 'bounded');
    assert.equal(coverageCeiling('schema-synthesis'), 'speculative');
  });

  test('coverage is the best any attempt achieved, and nothing attempted is speculative', () => {
    assert.equal(bestCoverage([]), 'speculative');
    assert.equal(
      bestCoverage([attempt({ coverage: 'speculative' }), attempt({ coverage: 'bounded' })]),
      'bounded',
    );
  });
});

describe('grading rather than refusing', () => {
  test('a probe of 40 inputs is admitted and capped at speculative coverage', () => {
    const overclaimed = discoveryProblems(
      [
        discovery({
          attempts: [
            attempt({ source: 'probe', found: 40, coverage: 'bounded', environment: 'local' }),
          ],
        }),
      ],
      known,
      1,
    );
    const message = overclaimed.find((p) => /cannot claim bounded/.test(p.message))?.message ?? '';
    assert.match(message, /You chose the inputs/);
    assert.match(message, /The most it can claim is speculative/);

    // Graded honestly, the same 40 inputs are admissible with no complaint.
    const honest = discoveryProblems(
      [
        discovery({
          attempts: [
            attempt({ source: 'probe', found: 40, coverage: 'speculative', environment: 'local' }),
          ],
          fence: {
            kind: 'record-and-pass',
            what: 'everything passes and is recorded',
            reviewAfter: 'the first 1000 recorded shapes',
          },
        }),
      ],
      known,
      1,
    );
    assert.deepEqual(honest, []);
  });

  test('a probe is strong evidence about behaviour and no evidence about coverage', () => {
    assert.equal(provenanceCeiling('probe'), 'probed');
    assert.equal(coverageCeiling('probe'), 'speculative');
  });

  test('a witnessed recording may claim an observation, and a document may not', () => {
    assert.equal(provenanceCeiling('screen-recording'), 'observed');
    assert.equal(provenanceCeiling('audio-recording'), 'observed');
    assert.equal(provenanceCeiling('support-history'), 'observed');
    assert.equal(provenanceCeiling('documentation'), 'read');
    assert.equal(provenanceCeiling('people'), 'read');
    assert.equal(provenanceCeiling('data-forensics'), 'read');
  });

  test('a recording covers one session, so it is capped at sampled', () => {
    assert.equal(coverageCeiling('screen-recording'), 'sampled');
    const found = discoveryProblems(
      [discovery({ attempts: [attempt({ source: 'screen-recording', coverage: 'bounded' })] })],
      known,
      3,
    );
    assert.match(found[0]?.message ?? '', /It is one session/);
  });

  test('an unnamed source is admitted and must say what it was', () => {
    const silent = discoveryProblems(
      [discovery({ attempts: [attempt({ source: 'other', coverage: 'speculative', note: '' })] })],
      known,
      3,
    );
    assert.match(silent[0]?.message ?? '', /needs a note saying what the source was/);

    const described = discoveryProblems(
      [
        discovery({
          attempts: [
            attempt({
              source: 'other',
              coverage: 'speculative',
              note: 'a printed runbook photographed by the operations team',
            }),
          ],
          fence: {
            kind: 'record-and-pass',
            what: 'everything passes and is recorded',
            reviewAfter: 'the first 1000 recorded shapes',
          },
        }),
      ],
      known,
      3,
    );
    assert.deepEqual(described, []);
  });

  test('an unavailable source recorded as found nothing is allowed', () => {
    // The ladder asks for a record even when a source yielded nothing, because an
    // unattempted source and an exhausted one need different responses.
    const found = discoveryProblems(
      [
        discovery({
          attempts: [attempt({ source: 'traffic', found: 0, coverage: 'speculative' })],
          fence: { kind: 'record-and-pass', what: 'records everything', reviewAfter: '3 months' },
        }),
      ],
      known,
      3,
    );
    assert.deepEqual(found, []);
  });

  test('a source claiming a result it could not have had is refused', () => {
    const found = discoveryProblems(
      [discovery({ attempts: [attempt({ source: 'traffic', found: 12 })] })],
      known,
      3,
    );
    assert.ok(found.some((p) => /cannot discover from traffic you do not have/.test(p.message)));
  });

  test('a local source must say how the environment differed', () => {
    const found = discoveryProblems(
      [
        discovery({
          attempts: [attempt({ source: 'caller-replay', coverage: 'bounded', environment: '' })],
        }),
      ],
      known,
      1,
    );
    assert.ok(found.some((p) => /how the local environment differed/.test(p.message)));
  });

  test('caller-replay claiming complete coverage is refused', () => {
    const found = discoveryProblems(
      [
        discovery({
          attempts: [
            attempt({ source: 'caller-replay', coverage: 'complete', environment: 'local clock' }),
          ],
        }),
      ],
      known,
      1,
    );
    assert.ok(found.some((p) => /cannot claim complete coverage/.test(p.message)));
  });

  test('schema synthesis claiming any bound is capped at speculative', () => {
    const found = discoveryProblems(
      [discovery({ attempts: [attempt({ source: 'schema-synthesis', coverage: 'bounded' })] })],
      known,
      1,
    );
    const message = found.find((p) => /cannot claim bounded/.test(p.message))?.message ?? '';
    assert.match(message, /enumerates what could be asked, not what is/);
    assert.match(message, /The most it can claim is speculative/);
  });

  test('a test suite read needs no environment note, and a probe does', () => {
    assert.ok(!isLocal('tests'));
    assert.ok(isLocal('probe'));
  });
});

describe('the fence', () => {
  test('an allow-list on speculative coverage refuses callers nobody saw', () => {
    const found = discoveryProblems(
      [discovery({ attempts: [attempt({ coverage: 'speculative', found: 0 })] })],
      known,
      2,
    );
    assert.ok(found.some((p) => /refuses callers nobody ever saw/.test(p.message)));
  });

  test('refusing the endpoint needs complete coverage', () => {
    const found = discoveryProblems(
      [discovery({ fence: { kind: 'refuse', what: 'gone', reviewAfter: '' } })],
      known,
      2,
    );
    assert.ok(found.some((p) => /Only complete coverage earns that/.test(p.message)));
  });

  test('record and pass needs a review point, or the recording is a log nobody reads', () => {
    const found = discoveryProblems(
      [discovery({ fence: { kind: 'record-and-pass', what: 'records', reviewAfter: '' } })],
      known,
      2,
    );
    assert.ok(found.some((p) => /needs a review point/.test(p.message)));
  });

  test('an endpoint that moves with no fence is refused', () => {
    const found = discoveryProblems([discovery({ fence: undefined })], known, 2);
    assert.ok(found.some((p) => /no fence/.test(p.message)));
  });

  test('record and pass is allowed on speculative coverage, which is the point', () => {
    const found = discoveryProblems(
      [
        discovery({
          attempts: [attempt({ coverage: 'speculative', found: 0 })],
          fence: { kind: 'record-and-pass', what: 'records everything', reviewAfter: '3 months' },
        }),
      ],
      known,
      2,
    );
    assert.deepEqual(found, []);
  });
});

describe('the summary', () => {
  test('reports the worst coverage across endpoints, and how many are unfenced', () => {
    const s = summariseDiscovery([
      discovery({ attempts: [attempt({ coverage: 'bounded' })], found: [contractId('due_date')] }),
      discovery({ attempts: [attempt({ coverage: 'speculative' })], fence: undefined }),
    ]);
    assert.equal(s.endpoints, 2);
    assert.equal(s.found, 1);
    assert.equal(s.worstCoverage, 'speculative');
    assert.equal(s.unfenced, 1);
  });
});
