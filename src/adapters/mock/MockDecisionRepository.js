import { DecisionRecord } from '../../domain/models/DecisionRecord.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { SEEDED_ORGANIZATIONAL_DATA } from './seeded-organizational-data.js';
import { DecisionRecord as LedgerDecisionRecord } from '../../domain/decision/DecisionRecord.js';
import { assertExpectedVersion, nextDecisionVersion } from '../../domain/decision/decision-version.js';
import {
  DEFAULT_IDEMPOTENCY_TTL_MS,
  assertIdempotencyKey,
  assertMutationOperation,
  buildIdempotencyRecord,
  deriveIdempotencyKeyHash,
} from '../../domain/decision/idempotency-record.js';
import { computeRequestHash } from '../../domain/decision/request-fingerprint.js';
import { appError } from '../../shared/errors.js';

/**
 * Offline double for the Forge-storage adapter. It exposes the identical
 * Phase 2B surface (`create`/`getById`/`commitMutation`/`findIdempotencyRecord`)
 * so the same contract suite runs against both implementations.
 *
 * `findForIssue` (Phase 2A briefing path) is unchanged and still served from the
 * seeded organizational data.
 */

const CAPTURE_OPERATION = 'decision.capture';
const UPDATE_OPERATION = 'decision.update';

const MUTABLE_FIELDS = Object.freeze([
  'title',
  'statement',
  'status',
  'ownerAccountId',
  'evidenceReferences',
]);

function requireSiteId(siteId) {
  if (typeof siteId !== 'string' || !siteId.trim()) {
    throw appError('INVALID_INPUT', 'A trusted site context is required for decision storage.');
  }
  return siteId;
}

function requireActorAccountId(actorAccountId) {
  if (typeof actorAccountId !== 'string' || !actorAccountId.trim() || actorAccountId.length > 128) {
    throw appError('INVALID_INPUT', 'A trusted actor context is required for decision storage.');
  }
  return actorAccountId;
}

function requireIsoTimestamp(value, name) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw appError('INVALID_INPUT', `${name} must be a valid timestamp.`);
  }
  return value;
}

function partitionKey(siteId, decisionId) {
  return `${siteId}::${decisionId}`;
}

function toStoredValue(record) {
  return {
    id: record.id,
    siteId: record.siteId,
    schemaVersion: record.schemaVersion,
    title: record.title,
    statement: record.statement,
    status: record.status,
    ...(record.ownerAccountId === undefined ? {} : { ownerAccountId: record.ownerAccountId }),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    version: record.version,
    evidenceReferences: record.evidenceReferences,
  };
}

function toOutcome(record) {
  return {
    decisionId: record.id,
    version: record.version,
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function conflictError(reason, detail) {
  const error = appError('CONFLICT', 'This decision changed since you opened it. Reload and try again.');
  error.conflict = { reason, ...detail };
  return error;
}

function fingerprintInputs(operation, record, changes) {
  const payload = (operation === CAPTURE_OPERATION ? record : changes) || {};
  const evidence = Array.isArray(payload.evidenceReferences) ? payload.evidenceReferences : [];
  return {
    title: payload.title ?? null,
    statement: payload.statement ?? null,
    status: payload.status ?? null,
    ownerAccountId: payload.ownerAccountId ?? null,
    evidenceReferenceIds: evidence
      .map((item) => (item && typeof item === 'object' ? item.id : item))
      .filter((id) => id !== undefined),
  };
}

function buildCaptured({ siteId, record, now }) {
  const source = record && typeof record === 'object' ? record : {};
  return new LedgerDecisionRecord({
    id: source.id,
    siteId,
    title: source.title,
    statement: source.statement,
    status: source.status ?? 'proposed',
    ...(source.ownerAccountId === undefined ? {} : { ownerAccountId: source.ownerAccountId }),
    createdAt: now,
    updatedAt: now,
    version: 1,
    evidenceReferences: Array.isArray(source.evidenceReferences) ? source.evidenceReferences : [],
  });
}

function buildUpdated({ current, changes, now }) {
  const source = changes && typeof changes === 'object' ? changes : {};
  const merged = {
    id: current.id,
    siteId: current.siteId,
    title: current.title,
    statement: current.statement,
    status: current.status,
    ...(current.ownerAccountId === undefined ? {} : { ownerAccountId: current.ownerAccountId }),
    createdAt: current.createdAt,
    updatedAt: now,
    version: nextDecisionVersion(current.version),
    schemaVersion: current.schemaVersion,
    evidenceReferences: current.evidenceReferences,
  };
  for (const field of MUTABLE_FIELDS) {
    if (source[field] !== undefined) merged[field] = source[field];
  }
  return new LedgerDecisionRecord(merged);
}

export class MockDecisionRepository {
  constructor() {
    this.decisions = new Map();
    this.idempotency = new Map();
  }

  async findForIssue() {
    return SEEDED_ORGANIZATIONAL_DATA.decisions.map((record) => new DecisionRecord({
      ...structuredClone(record),
      evidenceReferences: record.evidenceReferences.map((item) => new EvidenceReference(item)),
    }));
  }

  async create(record, { siteId } = {}) {
    requireSiteId(siteId);
    const decision = record instanceof LedgerDecisionRecord ? record : new LedgerDecisionRecord(record);
    if (decision.siteId !== siteId) {
      throw appError('INVALID_INPUT', 'Decision site context does not match the current installation.');
    }
    const key = partitionKey(siteId, decision.id);
    if (this.decisions.has(key)) {
      const error = appError('KEY_ALREADY_EXISTS', 'The key already exists.');
      error.code = 'KEY_ALREADY_EXISTS';
      throw error;
    }
    this.decisions.set(key, toStoredValue(decision));
    return decision;
  }

  async getById(id, { siteId } = {}) {
    requireSiteId(siteId);
    if (typeof id !== 'string' || !id.trim()) {
      throw appError('INVALID_INPUT', 'A decision ID is required.');
    }
    const stored = this.decisions.get(partitionKey(siteId, id));
    return stored ? new LedgerDecisionRecord(structuredClone(stored)) : null;
  }

  async findIdempotencyRecord(siteId, operation, actorAccountId, keyHash, options = {}) {
    requireSiteId(siteId);
    assertMutationOperation(operation);
    requireActorAccountId(actorAccountId);
    const nowMs = options.now === undefined ? Date.now() : Date.parse(requireIsoTimestamp(options.now, 'Reference time'));

    const record = this.idempotency.get(keyHash);
    if (!record) return null;
    if (record.operation !== operation) return null;
    if (record.actorAccountId !== actorAccountId) return null;
    if (record.keyHash !== keyHash) return null;
    if (record.isExpired(nowMs)) return null;
    return record;
  }

  async commitMutation(mutation = {}) {
    const {
      operation,
      siteId,
      actorAccountId,
      decisionId,
      record,
      changes,
      expectedVersion,
      idempotencyKey,
      now = new Date().toISOString(),
      idempotencyTtlMs = DEFAULT_IDEMPOTENCY_TTL_MS,
    } = mutation;

    assertMutationOperation(operation);
    requireSiteId(siteId);
    requireActorAccountId(actorAccountId);
    assertIdempotencyKey(idempotencyKey);
    requireIsoTimestamp(now, 'Mutation time');
    if (!Number.isSafeInteger(idempotencyTtlMs) || idempotencyTtlMs < 1) {
      throw appError('INVALID_INPUT', 'An idempotency TTL must be a positive number of milliseconds.');
    }

    const isUpdate = operation === UPDATE_OPERATION;
    if (isUpdate) {
      if (typeof decisionId !== 'string' || !decisionId.trim()) {
        throw appError('INVALID_INPUT', 'An update requires a target decision ID.');
      }
      assertExpectedVersion(expectedVersion);
    } else if (expectedVersion !== undefined && expectedVersion !== null) {
      throw appError('INVALID_INPUT', 'A capture must not supply an expected version.');
    }

    const keyHash = deriveIdempotencyKeyHash({ siteId, operation, actorAccountId, rawKey: idempotencyKey });
    const requestHash = computeRequestHash({
      operation,
      decisionId: isUpdate ? decisionId : null,
      expectedVersion: isUpdate ? expectedVersion : null,
      ...fingerprintInputs(operation, record, changes),
    });

    let current = null;
    if (isUpdate) {
      current = await this.getById(decisionId, { siteId });
      if (!current) {
        throw appError('NOT_FOUND_OR_HIDDEN', 'This decision was not found or is not visible to you.');
      }
    }

    const existing = await this.findIdempotencyRecord(siteId, operation, actorAccountId, keyHash, { now });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw this.conflictPayloadMismatch(existing, { expectedVersion });
      }
      return { ...existing.outcome, replayed: true };
    }

    if (isUpdate && current.version !== expectedVersion) {
      throw this.conflictStaleVersion(current, { expectedVersion, keyHash });
    }

    const next = isUpdate ? buildUpdated({ current, changes, now }) : buildCaptured({ siteId, record, now });
    const outcome = toOutcome(next);
    const idempotencyRecord = buildIdempotencyRecord({
      operation,
      actorAccountId,
      keyHash,
      requestHash,
      outcome,
      now,
      ttlMs: idempotencyTtlMs,
    });

    // In-memory equivalent of the atomic conditional transaction: both guards
    // must hold, then the record write and the dedupe marker apply together.
    const decisionKey = partitionKey(siteId, next.id);
    const guardHolds = isUpdate
      ? this.decisions.get(decisionKey)?.version === expectedVersion
      : !this.decisions.has(decisionKey);
    if (!guardHolds || this.idempotency.has(keyHash)) {
      const replay = await this.findIdempotencyRecord(siteId, operation, actorAccountId, keyHash, { now });
      if (replay) {
        if (replay.requestHash === requestHash) return { ...replay.outcome, replayed: true };
        throw this.conflictPayloadMismatch(replay, { expectedVersion });
      }
      if (isUpdate) {
        const latest = await this.getById(decisionId, { siteId });
        if (!latest) {
          throw appError('NOT_FOUND_OR_HIDDEN', 'This decision was not found or is not visible to you.');
        }
        if (latest.version !== expectedVersion) {
          throw this.conflictStaleVersion(latest, { expectedVersion, keyHash });
        }
      }
      throw appError('REPOSITORY_UNAVAILABLE', 'AtlasMind could not save this decision. Try again shortly.');
    }

    this.decisions.set(decisionKey, toStoredValue(next));
    this.idempotency.set(keyHash, idempotencyRecord);
    return { ...outcome, replayed: false };
  }

  conflictStaleVersion(record, { expectedVersion, keyHash }) {
    return conflictError('STALE_VERSION', {
      decisionId: record.id,
      expectedVersion,
      actualVersion: record.version,
      serverStatus: record.status,
      updatedAt: record.updatedAt,
      correlationId: keyHash,
    });
  }

  conflictPayloadMismatch(idempotencyRecord, { expectedVersion }) {
    return conflictError('IDEMPOTENCY_PAYLOAD_MISMATCH', {
      decisionId: idempotencyRecord.outcome.decisionId,
      expectedVersion: Number.isInteger(expectedVersion) ? expectedVersion : null,
      actualVersion: idempotencyRecord.outcome.version,
      serverStatus: idempotencyRecord.outcome.status,
      updatedAt: idempotencyRecord.outcome.updatedAt,
      correlationId: idempotencyRecord.keyHash,
    });
  }
}
