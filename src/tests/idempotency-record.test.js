import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDEMPOTENCY_KEY_PREFIX,
  IDEMPOTENCY_RECORD_ENTITY,
  IdempotencyRecord,
  assertIdempotencyKey,
  assertMutationOperation,
  buildIdempotencyRecord,
  deriveIdempotencyKeyHash,
  getIdempotencyStorageKey,
} from '../domain/decision/idempotency-record.js';

const SCOPE = Object.freeze({
  siteId: 'site-1',
  operation: 'decision.capture',
  actorAccountId: 'acct-1',
  rawKey: 'capture-key-000000000001',
});

test('idempotency key validation enforces charset and length bounds', () => {
  assert.equal(assertIdempotencyKey('capture-key-000000000001'), 'capture-key-000000000001');
  assert.equal(assertIdempotencyKey('A'.repeat(128)), 'A'.repeat(128));
  const malformed = [
    undefined,
    null,
    '',
    'short',
    'x'.repeat(15),
    'x'.repeat(129),
    'bad key with spaces',
    'unicode-key-0000000001🚀',
  ];
  for (const value of malformed) {
    assert.throws(() => assertIdempotencyKey(value), { code: 'INVALID_INPUT' });
  }
});

test('mutation operations are a closed vocabulary', () => {
  assert.equal(assertMutationOperation('decision.capture'), 'decision.capture');
  assert.equal(assertMutationOperation('decision.update'), 'decision.update');
  assert.throws(() => assertMutationOperation('decision.delete'), { code: 'INVALID_INPUT' });
  assert.throws(() => assertMutationOperation(undefined), { code: 'INVALID_INPUT' });
});

test('derived key hash is deterministic and scoped by site, operation, and actor', () => {
  const base = deriveIdempotencyKeyHash(SCOPE);
  assert.match(base, /^[a-f0-9]{64}$/);
  assert.equal(deriveIdempotencyKeyHash({ ...SCOPE }), base);
  assert.notEqual(deriveIdempotencyKeyHash({ ...SCOPE, siteId: 'site-2' }), base);
  assert.notEqual(deriveIdempotencyKeyHash({ ...SCOPE, operation: 'decision.update' }), base);
  assert.notEqual(deriveIdempotencyKeyHash({ ...SCOPE, actorAccountId: 'acct-2' }), base);
  assert.notEqual(deriveIdempotencyKeyHash({ ...SCOPE, rawKey: 'capture-key-000000000002' }), base);
});

test('idempotency storage key uses the reserved additive key family', () => {
  const key = getIdempotencyStorageKey(deriveIdempotencyKeyHash(SCOPE));
  assert.ok(key.startsWith(`${IDEMPOTENCY_KEY_PREFIX}:1:`));
  assert.match(key, /^atlasmind:idempotency:1:[a-f0-9]{64}$/);
  assert.throws(() => getIdempotencyStorageKey('not-a-hash'), { code: 'INVALID_INPUT' });
  assert.equal(IDEMPOTENCY_RECORD_ENTITY, 'idempotency-record');
});

test('idempotency records are terminal, replayable until expiry, and store no body', () => {
  const record = buildIdempotencyRecord({
    operation: SCOPE.operation,
    actorAccountId: SCOPE.actorAccountId,
    keyHash: deriveIdempotencyKeyHash(SCOPE),
    requestHash: 'a'.repeat(64),
    outcome: {
      decisionId: 'decision-1',
      version: 1,
      status: 'proposed',
      createdAt: '2026-12-14T12:00:00.000Z',
      updatedAt: '2026-12-14T12:00:00.000Z',
    },
    now: '2026-12-14T12:00:00.000Z',
    ttlMs: 60_000,
  });

  assert.equal(record.state, 'SUCCEEDED');
  assert.equal(record.isExpired(Date.parse('2026-12-14T12:00:30.000Z')), false);
  assert.equal(record.isExpired(Date.parse('2026-12-14T12:01:00.000Z')), true);

  const stored = record.toStoredValue();
  assert.equal(stored.expiresAt, '2026-12-14T12:01:00.000Z');
  assert.deepEqual(
    Object.keys(stored).sort(),
    ['actorAccountId', 'createdAt', 'expiresAt', 'keyHash', 'operation', 'outcome', 'requestHash', 'schemaVersion', 'state'],
  );
  // No decision body or evidence text is ever persisted alongside the marker.
  assert.equal('title' in stored, false);
  assert.equal('evidenceReferences' in stored, false);
});

test('idempotency record construction rejects malformed values', () => {
  const base = {
    operation: 'decision.capture',
    actorAccountId: 'acct-1',
    keyHash: 'a'.repeat(64),
    requestHash: 'b'.repeat(64),
    outcome: { decisionId: 'decision-1', version: 1, status: 'proposed', createdAt: '2026-12-14T12:00:00.000Z', updatedAt: '2026-12-14T12:00:00.000Z' },
    createdAt: '2026-12-14T12:00:00.000Z',
    expiresAt: '2026-12-14T12:01:00.000Z',
  };
  assert.throws(() => new IdempotencyRecord({ ...base, keyHash: 'nope' }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => new IdempotencyRecord({ ...base, outcome: {} }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => new IdempotencyRecord({ ...base, state: 'IN_PROGRESS' }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => new IdempotencyRecord({ ...base, expiresAt: 'not-a-time' }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(
    () => buildIdempotencyRecord({ ...base, ttlMs: 0 }),
    { code: 'INVALID_INPUT' },
  );
});
