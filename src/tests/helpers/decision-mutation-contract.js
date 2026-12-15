import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveIdempotencyKeyHash } from '../../domain/decision/idempotency-record.js';

/**
 * The single Phase 2B mutation contract, run against every repository adapter.
 *
 * Both the Forge-storage adapter and the mock must satisfy these behaviours
 * identically (design §12.2 "identical surface"). Tests only use the public
 * repository surface so they are adapter-agnostic.
 */

export const CONTRACT_SITE = 'site-1';
export const CONTRACT_ACTOR = 'acct-1';
export const CAPTURE_NOW = '2026-12-14T12:00:00.000Z';
export const UPDATE_NOW = '2026-12-14T12:30:00.000Z';
export const CAPTURE_KEY = 'capture-key-000000000001';
export const UPDATE_KEY = 'update-key-000000000002';

export function captureRequest(overrides = {}) {
  return {
    operation: 'decision.capture',
    siteId: CONTRACT_SITE,
    actorAccountId: CONTRACT_ACTOR,
    record: {
      id: 'decision-1',
      title: 'Adopt the approved identity provider',
      statement: 'Adopt the approved identity provider for new services.',
      status: 'proposed',
      evidenceReferences: [],
    },
    idempotencyKey: CAPTURE_KEY,
    now: CAPTURE_NOW,
    ...overrides,
  };
}

export function updateRequest(overrides = {}) {
  return {
    operation: 'decision.update',
    siteId: CONTRACT_SITE,
    actorAccountId: CONTRACT_ACTOR,
    decisionId: 'decision-1',
    changes: { title: 'Adopt the approved identity provider (revised)' },
    expectedVersion: 1,
    idempotencyKey: UPDATE_KEY,
    now: UPDATE_NOW,
    ...overrides,
  };
}

export async function rejection(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject, but it resolved.');
}

export function runDecisionMutationContract({ label, createRepository }) {
  const register = (name, fn) => test(`[${label}] ${name}`, fn);

  register('capture commits version 1 and persists the record', async () => {
    const repository = createRepository();
    const outcome = await repository.commitMutation(captureRequest());
    assert.deepEqual(outcome, {
      decisionId: 'decision-1',
      version: 1,
      status: 'proposed',
      createdAt: CAPTURE_NOW,
      updatedAt: CAPTURE_NOW,
      replayed: false,
    });
    const stored = await repository.getById('decision-1', { siteId: CONTRACT_SITE });
    assert.equal(stored.version, 1);
    assert.equal(stored.title, 'Adopt the approved identity provider');
  });

  register('capture must not supply an expectedVersion', async () => {
    const repository = createRepository();
    const error = await rejection(repository.commitMutation(captureRequest({ expectedVersion: 1 })));
    assert.equal(error.code, 'INVALID_INPUT');
  });

  register('update increments the version by exactly one', async () => {
    const repository = createRepository();
    await repository.commitMutation(captureRequest());
    const outcome = await repository.commitMutation(updateRequest());
    assert.equal(outcome.version, 2);
    assert.equal(outcome.replayed, false);
    assert.equal(outcome.createdAt, CAPTURE_NOW);
    assert.equal(outcome.updatedAt, UPDATE_NOW);
    const stored = await repository.getById('decision-1', { siteId: CONTRACT_SITE });
    assert.equal(stored.version, 2);
    assert.equal(stored.title, 'Adopt the approved identity provider (revised)');
    assert.equal(stored.createdAt, CAPTURE_NOW);
  });

  register('a missing or malformed expectedVersion is INVALID_INPUT, not a conflict', async () => {
    const repository = createRepository();
    await repository.commitMutation(captureRequest());
    const malformed = [undefined, null, 0, -1, 1.5, '1', true, {}, []];
    let n = 0;
    for (const expectedVersion of malformed) {
      n += 1;
      const error = await rejection(repository.commitMutation(updateRequest({
        expectedVersion,
        idempotencyKey: `update-key-malformed-000000${n}`,
      })));
      assert.equal(error.code, 'INVALID_INPUT', `expectedVersion ${String(expectedVersion)}`);
    }
  });

  register('an unknown or cross-site decision is NOT_FOUND_OR_HIDDEN', async () => {
    const repository = createRepository();
    await repository.commitMutation(captureRequest());
    const missing = await rejection(repository.commitMutation(updateRequest({
      decisionId: 'decision-unknown',
      idempotencyKey: 'update-key-unknown000000001',
    })));
    assert.equal(missing.code, 'NOT_FOUND_OR_HIDDEN');
    const crossSite = await rejection(repository.commitMutation(updateRequest({
      siteId: 'site-2',
      idempotencyKey: 'update-key-crosssite00000001',
    })));
    assert.equal(crossSite.code, 'NOT_FOUND_OR_HIDDEN');
  });

  register('a stale expectedVersion is CONFLICT/STALE_VERSION and changes nothing', async () => {
    const repository = createRepository();
    await repository.commitMutation(captureRequest());
    const error = await rejection(repository.commitMutation(updateRequest({ expectedVersion: 5 })));
    assert.equal(error.code, 'CONFLICT');
    assert.equal(error.conflict.reason, 'STALE_VERSION');
    assert.equal(error.conflict.decisionId, 'decision-1');
    assert.equal(error.conflict.expectedVersion, 5);
    assert.equal(error.conflict.actualVersion, 1);
    assert.equal(error.conflict.serverStatus, 'proposed');
    assert.equal(error.conflict.updatedAt, CAPTURE_NOW);
    assert.match(error.conflict.correlationId, /^[a-f0-9]{64}$/);
    const stored = await repository.getById('decision-1', { siteId: CONTRACT_SITE });
    assert.equal(stored.version, 1);
    assert.equal(stored.title, 'Adopt the approved identity provider');
  });

  register('a sequential duplicate key replays the identical outcome with no version bump', async () => {
    const repository = createRepository();
    const first = await repository.commitMutation(captureRequest());
    const second = await repository.commitMutation(captureRequest());
    assert.equal(first.replayed, false);
    assert.equal(second.replayed, true);
    assert.deepEqual({ ...second, replayed: undefined }, { ...first, replayed: undefined });
    assert.equal((await repository.getById('decision-1', { siteId: CONTRACT_SITE })).version, 1);
  });

  register('reusing a key with a different payload is CONFLICT/IDEMPOTENCY_PAYLOAD_MISMATCH and preserves the original', async () => {
    const repository = createRepository();
    await repository.commitMutation(captureRequest());
    const error = await rejection(repository.commitMutation(captureRequest({
      record: { ...captureRequest().record, title: 'A different title' },
    })));
    assert.equal(error.code, 'CONFLICT');
    assert.equal(error.conflict.reason, 'IDEMPOTENCY_PAYLOAD_MISMATCH');
    assert.equal(error.conflict.decisionId, 'decision-1');
    assert.equal(error.conflict.actualVersion, 1);
    assert.equal(error.conflict.serverStatus, 'proposed');
    const stored = await repository.getById('decision-1', { siteId: CONTRACT_SITE });
    assert.equal(stored.title, 'Adopt the approved identity provider');
  });

  register('an expired idempotency record is treated as absent', async () => {
    const repository = createRepository();
    await repository.commitMutation(captureRequest({ idempotencyTtlMs: 60_000 }));
    await repository.commitMutation(updateRequest({ idempotencyTtlMs: 60_000 }));
    const error = await rejection(repository.commitMutation(updateRequest({ now: '2026-12-14T14:00:00.000Z' })));
    assert.equal(error.code, 'CONFLICT');
    assert.equal(error.conflict.reason, 'STALE_VERSION');
    assert.equal(error.conflict.actualVersion, 2);
  });

  register('idempotency is scoped by site and by actor', async () => {
    const repository = createRepository();
    const first = await repository.commitMutation(captureRequest());
    assert.equal(first.replayed, false);
    // Same raw key, different site → a distinct key, committed independently.
    const otherSite = await repository.commitMutation(captureRequest({ siteId: 'site-2' }));
    assert.equal(otherSite.replayed, false);
    assert.equal(otherSite.version, 1);
    // Same raw key, different actor, at the same site → committed independently.
    const otherActor = await repository.commitMutation(captureRequest({
      actorAccountId: 'acct-2',
      record: { ...captureRequest().record, id: 'decision-2' },
    }));
    assert.equal(otherActor.replayed, false);
    assert.equal(otherActor.decisionId, 'decision-2');
  });

  register('findIdempotencyRecord exposes the committed outcome for a scope tuple only', async () => {
    const repository = createRepository();
    const keyHash = deriveIdempotencyKeyHash({
      siteId: CONTRACT_SITE,
      operation: 'decision.capture',
      actorAccountId: CONTRACT_ACTOR,
      rawKey: CAPTURE_KEY,
    });
    assert.equal(await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.capture', CONTRACT_ACTOR, keyHash), null);
    await repository.commitMutation(captureRequest());
    // Read at the same logical clock the record was written with: presence must
    // not depend on the wall clock being inside the (fixed) dedupe window.
    const record = await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.capture', CONTRACT_ACTOR, keyHash, { now: CAPTURE_NOW });
    assert.ok(record);
    assert.equal(record.outcome.version, 1);
    assert.equal(record.outcome.decisionId, 'decision-1');
    assert.equal(record.state, 'SUCCEEDED');
    // The key hash is the tenant discriminator: another site derives a distinct
    // key that never resolves this record (no cross-site dedupe).
    const otherSiteHash = deriveIdempotencyKeyHash({
      siteId: 'site-2',
      operation: 'decision.capture',
      actorAccountId: CONTRACT_ACTOR,
      rawKey: CAPTURE_KEY,
    });
    assert.notEqual(otherSiteHash, keyHash);
    assert.equal(await repository.findIdempotencyRecord('site-2', 'decision.capture', CONTRACT_ACTOR, otherSiteHash), null);
    // A different operation or actor in the scope tuple must not resolve it either.
    assert.equal(await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.update', CONTRACT_ACTOR, keyHash), null);
    assert.equal(await repository.findIdempotencyRecord(CONTRACT_SITE, 'decision.capture', 'acct-2', keyHash), null);
  });
}
