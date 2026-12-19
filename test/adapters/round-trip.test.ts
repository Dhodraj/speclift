import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { markdownCodec } from '../../src/adapters/markdown/index.ts';
import {
  checkId,
  contractId,
  timestamp,
  type AmendmentLog,
  type CaseResult,
  type Addition,
  type Evolvability,
  type Ledger,
} from '../../src/domain/index.ts';

/**
 * Encode then decode is the identity, for every artefact the codec writes.
 *
 * Each artefact is tested twice: once with every optional field empty and once with every
 * field populated. The empty case is the one that matters. The codec writes `-` for an
 * empty cell, and three times a field was written as `-` and read back as the literal
 * string `-`. Each time the existing round-trip test missed it because its fixture used a
 * populated value, and a test written against the defect confirms the defect.
 */

const codec = markdownCodec;

describe('the ledger round-trips', () => {
  const empty: Ledger = {
    seal: {
      fraction: 0.25,
      salt: 'salt',
      sealedAt: '',
      heldOutCount: 0,
      digest: '',
      openings: [],
    },
    rules: [{ id: 'INV-1', verdict: 'uncalibrated', note: '' }],
    rows: [
      {
        id: checkId('a:one'),
        contract: contractId('a'),
        source: '',
        provenance: 'read',
        partition: 'tuned',
        calibration: 'uncalibrated',
        note: '',
        calibratedAgainst: '',
        method: '',
        compared: '',
        batch: '',
      },
    ],
  };

  const full: Ledger = {
    seal: {
      fraction: 0.25,
      salt: 'salt',
      sealedAt: '2026-09-28T00:00:00Z',
      heldOutCount: 1,
      digest: 'sha256:abcd',
      openings: [{ at: '2026-09-28T01:00:00Z', who: 'someone', why: 'the gate' }],
    },
    rules: [{ id: 'INV-1', verdict: 'holds', note: 'no target code breaks it' }],
    rows: [
      {
        id: checkId('a:one'),
        contract: contractId('a'),
        source: 'b',
        provenance: 'observed',
        partition: 'held-out',
        calibration: 'calibrated',
        note: 'accepted',
        calibratedAgainst: 'vabc1234567',
        method: 'capture captures/one.xml',
        compared: 'the body, byte for byte',
        batch: '2026-09-28T00:30:00Z',
      },
    ],
  };

  test('with every optional field empty', () => {
    assert.deepEqual(codec.decodeLedger(codec.encodeLedger(empty)), empty);
  });

  test('with every field populated', () => {
    assert.deepEqual(codec.decodeLedger(codec.encodeLedger(full)), full);
  });
});

describe('evolvability round-trips', () => {
  const empty: Evolvability = {
    measures: [
      {
        kind: 'adding',
        on: 'source',
        what: 'a new operation',
        placesChanged: 3,
        takenAt: '2026-09-28T00:00:00Z',
        slot: '',
        beside: '',
        note: '',
      },
    ],
  };

  const full: Evolvability = {
    measures: [
      {
        kind: 'inserting',
        on: 'target',
        what: 'a step that times each query',
        placesChanged: 1,
        takenAt: '2026-09-28T00:00:00Z',
        slot: 'SLOT-1',
        beside: 'the Oracle adapter',
        note: 'main.ts only',
      },
    ],
  };

  test('with every optional field empty', () => {
    assert.deepEqual(codec.decodeEvolvability(codec.encodeEvolvability(empty, {})), empty);
  });

  test('with every field populated', () => {
    assert.deepEqual(codec.decodeEvolvability(codec.encodeEvolvability(full, { inserting: 1 })), full);
  });
});

describe('additions round-trip', () => {
  const empty: Addition = {
    id: 'ADD-1',
    what: 'target/main.ts',
    kind: 'scaffolding',
    why: 'the one place an adapter is chosen',
    reachable: false,
    slot: '',
    fromMove: '',
  };

  const full: Addition = {
    id: 'ADD-2',
    what: 'target/adapters/db/stub.ts',
    kind: 'insertion-stub',
    why: 'proves the slot',
    reachable: true,
    slot: 'SLOT-1',
    fromMove: contractId('due_date'),
  };

  test('with no additions at all', () => {
    assert.deepEqual(codec.decodeAdditions(codec.encodeAdditions([])), []);
  });

  test('with every optional field empty', () => {
    assert.deepEqual(codec.decodeAdditions(codec.encodeAdditions([empty])), [empty]);
  });

  test('with every field populated', () => {
    assert.deepEqual(codec.decodeAdditions(codec.encodeAdditions([full])), [full]);
  });
});

describe('amendments round-trip', () => {
  const log: AmendmentLog = {
    entries: [
      {
        kind: 'initial',
        from: '',
        to: 'v1111111111',
        at: timestamp('2026-09-28T00:00:00Z'),
        who: 'someone',
        what: 'the declaration as approved',
        why: 'the version everything is measured against',
        invalidated: [],
      },
      {
        kind: 'withdrawal',
        from: 'v1111111111',
        to: 'v2222222222',
        at: timestamp('2026-09-28T01:00:00Z'),
        who: 'someone',
        what: 'a rule taken back',
        why: 'it was wrong',
        invalidated: ['a:one', 'a:two'],
      },
    ],
  };

  test('with an empty from and an empty invalidated list, and with both populated', () => {
    assert.deepEqual(codec.decodeAmendments(codec.encodeAmendments(log)), log);
  });

  test('a stated nothing stays stated, however it was written', () => {
    // `none` went through a helper that treats it as an empty cell, so a person saying a
    // change invalidated nothing was read back as nobody having said.
    const said: AmendmentLog = {
      entries: [...log.entries, { ...log.entries[1]!, kind: 'change', invalidated: ['nothing'] }],
    };
    assert.deepEqual(codec.decodeAmendments(codec.encodeAmendments(said)), said);
    const written = codec.encodeAmendments(said).replace(/\| nothing \|\s*$/m, '| none |');
    assert.deepEqual(codec.decodeAmendments(written).entries.at(-1)?.invalidated, ['nothing']);
  });
});

describe('gate results round-trip', () => {
  test('every outcome, an empty one, and both kinds', () => {
    const results: readonly CaseResult[] = [
      { case: 'a:one', kind: 'held-back', outcome: 'holds', note: '' },
      { case: 'a:two', kind: 'held-back', outcome: '', note: '' },
      { case: 'a:three', kind: 'break BRK-1', outcome: 'did-not-hold', note: 'a note' },
    ];
    assert.deepEqual(codec.decodeResults(codec.encodeResults(results)), results);
  });
});

