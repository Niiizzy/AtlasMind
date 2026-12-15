import test from 'node:test';
import assert from 'node:assert/strict';
import { ForgeDecisionRepository, DECISION_RECORD_ENTITY } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { DEFAULT_IDEMPOTENCY_TTL_MS, IDEMPOTENCY_RECORD_ENTITY, deriveIdempotencyKeyHash } from '../domain/decision/idempotency-record.js';
import { createMemoryKvsStorage } from './helpers/memory-kvs.js';
import {
  CONTRACT_ACTOR,
  CONTRACT_SITE,
  CAPTURE_NOW,
  CAPTURE_KEY,
  UPDATE_KEY,
  captureRequest,
  updateRequest,
  rejection,
} from './helpers/decision-mutation-contract.js';

/**
 * Forge-adapter-specific guarantees that the public contract cannot observe:
 * transaction atomicity, the TTL on the dedupe marker, and the concurrent-duplicate
 * loser path (post-commit re-read).
 */

function updateKeyHash() {
  return deriveIdempotencyKeyHash({
    siteId: CONTRACT_SITE,
    operation: 'decision.update',
    actorAccountId: CONTRACT_ACTOR,
    rawKey: UPDATE_KEY,
  });
}

test('a stale-version conflict is state-preserving and runs no transaction', async () => {
  const storage = createMemoryKvsStorage();
  const repository = new ForgeDecisionRepository(storage);
  await repository.commitMutation(captureRequest());

  const before = storage.calls.length;
  const error = await rejection(repository.commitMutation(updateRequest({ expectedVersion: 9 })));
  assert.equal(error.code, 'CONFLICT');
  assert.equal(error.conflict.reason, 'STALE_VERSION');

  // Only authoritative reads happened — no write and no transaction.
  const attempted = storage.calls.slice(before);
  assert.ok(attempted.length > 0);
  assert.ok(attempted.every((call) => call.operation === 'get'));

  assert.equal(await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.update', CONTRACT_ACTOR, updateKeyHash()), null);
  assert.equal((await repository.getById('decision-1', { siteId: CONTRACT_SITE })).version, 1);
});

test('a committed mutation writes the record and the dedupe marker in one transaction', async () => {
  const storage = createMemoryKvsStorage();
  const repository = new ForgeDecisionRepository(storage);
  await repository.commitMutation(captureRequest());

  const transactions = storage.calls.filter((call) => call.operation === 'transact');
  assert.equal(transactions.length, 1);
  const [transaction] = transactions;

  // The guards are attached inline to the writes, so no key is used twice and
  // there are no separate check operations.
  assert.equal(transaction.checks.length, 0);
  assert.deepEqual(
    transaction.sets.map((item) => item.entityName),
    [DECISION_RECORD_ENTITY, IDEMPOTENCY_RECORD_ENTITY],
  );
  // Both writes carry their precondition — the effect and its marker are guarded
  // in the same transaction.
  assert.ok(transaction.sets.every((item) => item.hasConditions));

  // The dedupe marker carries the storage TTL (default 24h → 86 400 seconds).
  const idempotencyWrite = transaction.sets.find((item) => item.entityName === IDEMPOTENCY_RECORD_ENTITY);
  assert.deepEqual(idempotencyWrite.ttl, { value: 86400, unit: 'SECONDS' });

  // Both keys are now present — never one without the other.
  assert.ok(await repository.getById('decision-1', { siteId: CONTRACT_SITE }));
  assert.ok(await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.capture', CONTRACT_ACTOR, deriveIdempotencyKeyHash({
    siteId: CONTRACT_SITE,
    operation: 'decision.capture',
    actorAccountId: CONTRACT_ACTOR,
    rawKey: CAPTURE_KEY,
  }), { now: CAPTURE_NOW }));
});

/**
 * The dedupe marker's presence is decided by the caller's reference time, not by
 * the wall clock. If a presence assertion is read at real "now" while the marker
 * was written at a fixed earlier logical time, the assertion silently expires the
 * moment the wall clock passes `expiresAt` — the failure this guards against.
 */
test('the dedupe marker is readable at its reference time and absent once that time passes expiry', async () => {
  const storage = createMemoryKvsStorage();
  const repository = new ForgeDecisionRepository(storage);
  await repository.commitMutation(captureRequest());

  const keyHash = deriveIdempotencyKeyHash({
    siteId: CONTRACT_SITE,
    operation: 'decision.capture',
    actorAccountId: CONTRACT_ACTOR,
    rawKey: CAPTURE_KEY,
  });

  const atCommitTime = await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.capture', CONTRACT_ACTOR, keyHash, { now: CAPTURE_NOW });
  assert.ok(atCommitTime);
  assert.equal(atCommitTime.outcome.version, 1);

  const afterExpiry = new Date(Date.parse(CAPTURE_NOW) + DEFAULT_IDEMPOTENCY_TTL_MS).toISOString();
  assert.equal(await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.capture', CONTRACT_ACTOR, keyHash, { now: afterExpiry }), null);
});

test('a storage transaction failure is logged to stderr while the repository returns a safe error', async () => {
  const storage = createMemoryKvsStorage();
  const transactionError = new Error('Forge transaction rejected the write.');
  transactionError.code = 'STORAGE_WRITE_FAILED';
  storage.transact = () => ({
    set() { return this; },
    delete() { return this; },
    check() { return this; },
    async execute() { throw transactionError; },
  });

  const logged = [];
  const originalConsoleError = console.error;
  console.error = (line) => logged.push(String(line));
  try {
    const repository = new ForgeDecisionRepository(storage);
    const error = await rejection(repository.commitMutation(captureRequest()));

    assert.equal(error.code, 'REPOSITORY_UNAVAILABLE');
    assert.doesNotMatch(error.message, /Forge transaction rejected/);
    assert.ok(logged.some((line) => {
      const event = JSON.parse(line);
      return event.event === 'decision.transaction.failed'
        && event.errorCode === 'STORAGE_WRITE_FAILED'
        && event.errorMessage === transactionError.message
        && event.stack.includes(transactionError.message);
    }));
    assert.ok(logged.some((line) => JSON.parse(line).event === 'decision.mutation.failed'));
  } finally {
    console.error = originalConsoleError;
  }
});

/**
 * Serves a stale (pre-race) view on the first read of each key, then the real
 * shared state — and fails every transaction — so the loser takes the
 * post-commit re-read path rather than the sequential fast path.
 */
function createStaleThenFreshStorage(shared, staleDecision) {
  let decisionReads = 0;
  let idempotencyReads = 0;
  return {
    calls: shared.calls,
    entity(name) {
      const entity = shared.entity(name);
      if (name === DECISION_RECORD_ENTITY) {
        return {
          ...entity,
          async get(key) {
            decisionReads += 1;
            return decisionReads === 1 ? structuredClone(staleDecision) : entity.get(key);
          },
        };
      }
      if (name === IDEMPOTENCY_RECORD_ENTITY) {
        return {
          ...entity,
          async get(key) {
            idempotencyReads += 1;
            return idempotencyReads === 1 ? undefined : entity.get(key);
          },
        };
      }
      return entity;
    },
    transact() {
      const builder = {
        set() { return builder; },
        delete() { return builder; },
        check() { return builder; },
        async execute() {
          const error = new Error('A transaction condition was not met.');
          error.code = 'CONDITIONAL_CHECK_FAILED';
          throw error;
        },
      };
      return builder;
    },
  };
}

test('the losing request of a concurrent duplicate replays via the post-commit re-read', async () => {
  const shared = createMemoryKvsStorage();
  const repository = new ForgeDecisionRepository(shared);

  await repository.commitMutation(captureRequest());
  const preRaceSnapshot = await repository.getById('decision-1', { siteId: CONTRACT_SITE });
  const winner = await repository.commitMutation(updateRequest());
  assert.equal(winner.version, 2);

  // The loser read v1 and saw no marker, then its transaction lost the race.
  const loser = new ForgeDecisionRepository(createStaleThenFreshStorage(shared, preRaceSnapshot));
  const replay = await loser.commitMutation(updateRequest());

  assert.equal(replay.replayed, true);
  assert.equal(replay.version, 2);
  assert.equal(replay.updatedAt, winner.updatedAt);
  // Exactly one effect: the version was not bumped a second time.
  assert.equal((await repository.getById('decision-1', { siteId: CONTRACT_SITE })).version, 2);
});
