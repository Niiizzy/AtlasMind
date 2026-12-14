import { createHash } from 'node:crypto';
import { appError } from '../../shared/errors.js';

/**
 * Idempotency domain types for Phase 2B decision mutations.
 *
 * Idempotency records are stored in a **separate, additive key family** so the
 * Phase 2A decision storage schema is never altered. The record stores only a
 * request fingerprint and the committed outcome pointer — never a decision body
 * or evidence text.
 */

export const IDEMPOTENCY_RECORD_SCHEMA_VERSION = 1;

/** Custom-entity name for the additive idempotency key family. */
export const IDEMPOTENCY_RECORD_ENTITY = 'idempotency-record';

/** Reserved key prefix so idempotency keys can never collide with decision keys. */
export const IDEMPOTENCY_KEY_PREFIX = 'atlasmind:idempotency';

/** The closed set of Phase 2B mutation operations. */
export const DECISION_MUTATION_OPERATIONS = Object.freeze([
  'decision.capture',
  'decision.update',
]);

/** The only persisted lifecycle state, because Forge transactions are atomic. */
export const IDEMPOTENCY_STATE_SUCCEEDED = 'SUCCEEDED';

/** Default dedupe window: comfortably exceeds realistic client retry windows. */
export const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

/** Raw keys are opaque, untrusted, and never used directly as a storage key. */
const RAW_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const HASH_PATTERN = /^[a-f0-9]{64}$/;

function requireBoundedString(value, name, maximum) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
    throw appError('INVALID_INPUT', `${name} is missing or exceeds its supported limit.`);
  }
  return value;
}

/** Validates the closed set of mutation operations. */
export function assertMutationOperation(operation) {
  if (!DECISION_MUTATION_OPERATIONS.includes(operation)) {
    throw appError('INVALID_INPUT', 'Unsupported decision mutation operation.');
  }
  return operation;
}

/** Validates the client-supplied idempotency key (charset + bounds). */
export function assertIdempotencyKey(rawKey) {
  if (typeof rawKey !== 'string' || !RAW_KEY_PATTERN.test(rawKey)) {
    throw appError(
      'INVALID_INPUT',
      'An idempotency key must be 16-128 characters using letters, numbers, hyphen, or underscore.',
    );
  }
  return rawKey;
}

/**
 * Derives the bounded `keyHash` used as the storage key.
 *
 * `siteId`, `operation`, and `actorAccountId` are part of the scope so a key
 * can never dedupe across sites, across operations, or across users.
 */
export function deriveIdempotencyKeyHash({ siteId, operation, actorAccountId, rawKey }) {
  requireBoundedString(siteId, 'A trusted site context', 255);
  assertMutationOperation(operation);
  requireBoundedString(actorAccountId, 'A trusted actor context', 128);
  assertIdempotencyKey(rawKey);
  return createHash('sha256')
    .update(`${siteId}:${operation}:${actorAccountId}:${rawKey}`)
    .digest('hex');
}

/** Storage key for the additive idempotency key family (§6.2). */
export function getIdempotencyStorageKey(keyHash) {
  if (typeof keyHash !== 'string' || !HASH_PATTERN.test(keyHash)) {
    throw appError('INVALID_INPUT', 'An idempotency key hash must be a SHA-256 hex digest.');
  }
  return `${IDEMPOTENCY_KEY_PREFIX}:${IDEMPOTENCY_RECORD_SCHEMA_VERSION}:${keyHash}`;
}

/**
 * Terminal idempotency record: written atomically with its effect, replayable
 * until `expiresAt`.
 */
export class IdempotencyRecord {
  constructor({
    operation,
    actorAccountId,
    keyHash,
    requestHash,
    outcome,
    createdAt,
    expiresAt,
    state = IDEMPOTENCY_STATE_SUCCEEDED,
    schemaVersion = IDEMPOTENCY_RECORD_SCHEMA_VERSION,
  } = {}) {
    assertMutationOperation(operation);
    requireBoundedString(actorAccountId, 'Idempotency actor', 128);
    if (typeof keyHash !== 'string' || !HASH_PATTERN.test(keyHash)) {
      throw appError('INVALID_DECISION_RECORD', 'Idempotency key hash is malformed.');
    }
    if (typeof requestHash !== 'string' || !HASH_PATTERN.test(requestHash)) {
      throw appError('INVALID_DECISION_RECORD', 'Idempotency request hash is malformed.');
    }
    if (state !== IDEMPOTENCY_STATE_SUCCEEDED) {
      throw appError('INVALID_DECISION_RECORD', 'Idempotency records may only be SUCCEEDED.');
    }
    if (!outcome || typeof outcome !== 'object' || typeof outcome.decisionId !== 'string') {
      throw appError('INVALID_DECISION_RECORD', 'Idempotency records must store a committed outcome.');
    }
    for (const [name, value] of [['created time', createdAt], ['expiry time', expiresAt]]) {
      if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
        throw appError('INVALID_DECISION_RECORD', `Idempotency ${name} must be a valid timestamp.`);
      }
    }
    if (!Number.isSafeInteger(schemaVersion) || schemaVersion < 1) {
      throw appError('INVALID_DECISION_RECORD', 'Idempotency schema version must be a positive integer.');
    }

    Object.assign(this, {
      operation,
      actorAccountId,
      keyHash,
      requestHash,
      state,
      outcome: {
        decisionId: outcome.decisionId,
        version: outcome.version,
        status: outcome.status,
        createdAt: outcome.createdAt,
        updatedAt: outcome.updatedAt,
      },
      createdAt,
      expiresAt,
      schemaVersion,
    });
  }

  /** Expired records are treated as absent even before any retention sweep. */
  isExpired(nowMs) {
    return Date.parse(this.expiresAt) <= nowMs;
  }

  toStoredValue() {
    return {
      operation: this.operation,
      actorAccountId: this.actorAccountId,
      keyHash: this.keyHash,
      requestHash: this.requestHash,
      state: this.state,
      outcome: this.outcome,
      createdAt: this.createdAt,
      expiresAt: this.expiresAt,
      schemaVersion: this.schemaVersion,
    };
  }
}

/** Builds the stored idempotency value for a committed mutation. */
export function buildIdempotencyRecord({
  operation,
  actorAccountId,
  keyHash,
  requestHash,
  outcome,
  now,
  ttlMs = DEFAULT_IDEMPOTENCY_TTL_MS,
}) {
  if (!Number.isSafeInteger(ttlMs) || ttlMs < 1) {
    throw appError('INVALID_INPUT', 'An idempotency TTL must be a positive number of milliseconds.');
  }
  return new IdempotencyRecord({
    operation,
    actorAccountId,
    keyHash,
    requestHash,
    outcome,
    createdAt: now,
    expiresAt: new Date(Date.parse(now) + ttlMs).toISOString(),
  });
}
