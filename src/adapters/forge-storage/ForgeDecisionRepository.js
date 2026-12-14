import { createHash } from 'node:crypto';
import { kvs, Filter, FilterConditions } from '@forge/kvs';
import { DecisionRepository } from '../../application/ports/DecisionRepository.js';
import { DecisionRecord } from '../../domain/decision/DecisionRecord.js';
import { MAX_DECISION_ASSOCIATIONS } from '../../domain/decision/DecisionAssociation.js';
import { ForgeDecisionAssociationRepository, DECISION_ASSOCIATION_ENTITY } from './ForgeDecisionAssociationRepository.js';
import { associationToStoredValue, associationWriteDelta, buildDecisionAssociations } from './decision-association-storage.js';
import { assertExpectedVersion, nextDecisionVersion } from '../../domain/decision/decision-version.js';
import {
  DEFAULT_IDEMPOTENCY_TTL_MS,
  IDEMPOTENCY_RECORD_ENTITY,
  IdempotencyRecord,
  assertIdempotencyKey,
  assertMutationOperation,
  buildIdempotencyRecord,
  deriveIdempotencyKeyHash,
  getIdempotencyStorageKey,
} from '../../domain/decision/idempotency-record.js';
import { computeRequestHash } from '../../domain/decision/request-fingerprint.js';
import { appError } from '../../shared/errors.js';
import { logEvent, logFailure } from '../../shared/logging.js';

export const DECISION_RECORD_ENTITY = 'decision-record';

const CAPTURE_OPERATION = 'decision.capture';
const UPDATE_OPERATION = 'decision.update';

/** Fields a client may change through an update; `version` is never included. */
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

function requireTtlMs(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw appError('INVALID_INPUT', 'An idempotency TTL must be a positive number of milliseconds.');
  }
  return value;
}

function getEntityKey(siteId, decisionId) {
  // Hash both opaque identifiers so arbitrary site/decision IDs cannot violate
  // Forge's entity-key grammar, and keep site data in its own explicit partition.
  const sitePartition = createHash('sha256').update(siteId).digest('hex');
  const decisionKey = createHash('sha256').update(decisionId).digest('hex');
  return `site-${sitePartition}#decision-${decisionKey}`;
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

/** The committed-outcome projection stored on the idempotency record. */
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

/** Extracts the fingerprint inputs from the *submitted* request payload only. */
function resolveFingerprintInputs(operation, record, changes) {
  const source = operation === CAPTURE_OPERATION ? record : changes;
  const payload = source && typeof source === 'object' ? source : {};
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

function fingerprintAssociations(associations) {
  if (!Array.isArray(associations) || associations.length > MAX_DECISION_ASSOCIATIONS) {
    throw appError('INVALID_INPUT', `A decision may have at most ${MAX_DECISION_ASSOCIATIONS} Jira associations.`);
  }
  return associations.map((association) => {
    if (!association || typeof association !== 'object' || Array.isArray(association)) {
      throw appError('INVALID_INPUT', 'Decision associations must be valid Jira issue or project references.');
    }
    return {
      targetType: association.targetType ?? null,
      targetId: association.targetId ?? null,
      issueKey: association.issueKey ?? null,
      projectKey: association.projectKey ?? null,
      relationship: association.relationship ?? 'applies-to',
      sourceEvidenceReferenceId: association.sourceEvidenceReferenceId ?? null,
    };
  }).sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
}

/** Builds the new version-1 record for a capture; server owns id/version/site. */
function buildCapturedRecord({ siteId, record, now }) {
  const source = record && typeof record === 'object' ? record : {};
  return new DecisionRecord({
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

/** Applies a partial change set to the authoritative record, bumping version by 1. */
function buildUpdatedRecord({ current, changes, now }) {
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
  return new DecisionRecord(merged);
}

/**
 * Commits one all-or-nothing Forge transaction (§9.2/§9.3).
 *
 * - update: CAS the record's `version`, require the idempotency key to be absent.
 * - capture: require the record key AND the idempotency key to be absent.
 * A key-absence precondition is expressed with a `NOT_EXISTS` filter, which holds
 * only when no value is stored at that key (§9.7).
 */
async function executeMutationTransaction(storage, plan) {
  const decisionConditions = plan.isUpdate
    ? new Filter().and('version', FilterConditions.equalTo(plan.expectedVersion))
    : new Filter().and('id', FilterConditions.notExists());

  // The preconditions are attached *inline* to each write instead of as separate
  // `check` operations. Forge states that "Each key can only be used once in a
  // transaction", so `check(key)` followed by `set(key)` for the same key makes
  // the whole transaction fail; the conditional-set form is the supported way to
  // guard the key being written.
  let transaction = storage.transact().set(plan.decisionKey, plan.decisionValue, {
    entityName: DECISION_RECORD_ENTITY,
    conditions: decisionConditions,
  });

  if (plan.idempotencyKey) {
    transaction = transaction.set(
      plan.idempotencyKey,
      plan.idempotencyValue,
      {
        entityName: IDEMPOTENCY_RECORD_ENTITY,
        conditions: new Filter().and('state', FilterConditions.notExists()),
      },
      // The dedupe marker carries a storage-level TTL (§9.2/§9.3) so Forge reaps it
      // at the same instant `expiresAt` passes, keeping the key-absence precondition
      // valid after the replay window closes. `ttl` is part of `SetOptions` — the
      // fourth argument of `transact().set`, not the entity argument.
      { ttl: plan.idempotencyTtl },
    );
  }

  for (const key of plan.associationDeletes ?? []) {
    transaction = transaction.delete(key, { entityName: DECISION_ASSOCIATION_ENTITY });
  }
  for (const association of plan.associationSets ?? []) {
    transaction = transaction.set(association.key, association.value, { entityName: DECISION_ASSOCIATION_ENTITY });
  }

  logEvent('decision.transaction.commit', {
    operation: plan.isUpdate ? UPDATE_OPERATION : CAPTURE_OPERATION,
    decisionKey: plan.decisionKey,
    writes: (plan.associationSets?.length ?? 0) + 1,
    deletes: plan.associationDeletes?.length ?? 0,
    idempotencyKey: plan.idempotencyKey ?? null,
    idempotencyTtl: plan.idempotencyKey ? plan.idempotencyTtl : null,
  });

  try {
    await transaction.execute();
  } catch (error) {
    logFailure('decision.transaction.failed', {
      operation: plan.isUpdate ? UPDATE_OPERATION : CAPTURE_OPERATION,
      decisionKey: plan.decisionKey,
      idempotencyKey: plan.idempotencyKey ?? null,
      writes: (plan.associationSets?.length ?? 0) + 1,
      deletes: plan.associationDeletes?.length ?? 0,
    }, error);
    throw error;
  }
}

/**
 * Forge Custom Entity adapter for create-only and point-read operations, plus the
 * Phase 2B versioned + idempotent mutation path.
 */
export class ForgeDecisionRepository extends DecisionRepository {
  constructor(storage = kvs) {
    super();
    this.storage = storage;
    this.associationRepository = new ForgeDecisionAssociationRepository(storage);
  }

  async create(record, { siteId, associations } = {}) {
    requireSiteId(siteId);
    const decision = record instanceof DecisionRecord ? record : new DecisionRecord(record);
    if (decision.siteId !== siteId) {
      throw appError('INVALID_INPUT', 'Decision site context does not match the current installation.');
    }

    if (associations === undefined) {
      await this.storage.entity(DECISION_RECORD_ENTITY).set(
        getEntityKey(siteId, decision.id),
        toStoredValue(decision),
        { keyPolicy: 'FAIL_IF_EXISTS' },
      );
    } else {
      const nextAssociations = buildDecisionAssociations({ siteId, decision, associations });
      // Insert-if-absent is expressed as an inline condition on the write: a key
      // may only be used once per transaction, so there is no separate `check`.
      let transaction = this.storage.transact()
        .set(getEntityKey(siteId, decision.id), toStoredValue(decision), {
          entityName: DECISION_RECORD_ENTITY,
          conditions: new Filter().and('id', FilterConditions.notExists()),
        });
      for (const association of nextAssociations) {
        transaction = transaction.set(
          `assoc-${association.associationId}`,
          associationToStoredValue(association),
          { entityName: DECISION_ASSOCIATION_ENTITY },
        );
      }
      await transaction.execute();
    }
    return decision;
  }

  async getById(id, { siteId } = {}) {
    requireSiteId(siteId);
    if (typeof id !== 'string' || !id.trim()) {
      throw appError('INVALID_INPUT', 'A decision ID is required.');
    }

    const key = getEntityKey(siteId, id);
    let stored;
    try {
      stored = await this.storage.entity(DECISION_RECORD_ENTITY).get(key);
      logEvent('decision.read', { entityName: DECISION_RECORD_ENTITY, key, found: stored !== undefined });
    } catch (error) {
      logFailure('decision.read.failed', { entityName: DECISION_RECORD_ENTITY, key }, error);
      throw error;
    }
    if (stored === undefined || stored.siteId !== siteId || stored.id !== id) return null;
    return new DecisionRecord(stored);
  }

  /**
   * Phase 2B: reads the unexpired idempotency record for a scope tuple.
   * Expired records are treated as absent (§5.2 step 4).
   */
  async findIdempotencyRecord(siteId, operation, actorAccountId, keyHash, options = {}) {
    requireSiteId(siteId);
    assertMutationOperation(operation);
    requireActorAccountId(actorAccountId);
    const nowMs = options.now === undefined ? Date.now() : Date.parse(requireIsoTimestamp(options.now, 'Reference time'));

    const key = getIdempotencyStorageKey(keyHash);
    let stored;
    try {
      stored = await this.storage.entity(IDEMPOTENCY_RECORD_ENTITY).get(key);
      logEvent('idempotency.read', { entityName: IDEMPOTENCY_RECORD_ENTITY, key, found: stored !== undefined && stored !== null });
    } catch (error) {
      logFailure('idempotency.read.failed', { entityName: IDEMPOTENCY_RECORD_ENTITY, key }, error);
      throw error;
    }
    if (stored === undefined || stored === null) return null;

    const record = new IdempotencyRecord(stored);
    if (record.operation !== operation) return null;
    if (record.actorAccountId !== actorAccountId) return null;
    if (record.keyHash !== keyHash) return null;
    if (record.isExpired(nowMs)) return null;
    return record;
  }

  /**
   * Phase 2B: the single canonical, atomic decision mutation path.
   *
   * Workflow (§2): validate → load (update) → replay pre-check → CAS commit →
   * resolve (replay / STALE_VERSION / unavailable).
   */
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
      associations,
      now = new Date().toISOString(),
      idempotencyTtlMs = DEFAULT_IDEMPOTENCY_TTL_MS,
    } = mutation;

    assertMutationOperation(operation);
    requireSiteId(siteId);
    requireActorAccountId(actorAccountId);
    assertIdempotencyKey(idempotencyKey);
    requireIsoTimestamp(now, 'Mutation time');
    requireTtlMs(idempotencyTtlMs);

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
    logEvent('decision.mutation.start', {
      operation,
      siteId,
      actorAccountId,
      decisionId: isUpdate ? decisionId : null,
      keyHash,
    });
    const requestHash = computeRequestHash({
      operation,
      decisionId: isUpdate ? decisionId : null,
      expectedVersion: isUpdate ? expectedVersion : null,
      ...resolveFingerprintInputs(operation, record, changes),
      ...(associations === undefined ? {} : { associations: fingerprintAssociations(associations) }),
    });

    // The authoritative read happens before conflict logic so a hidden record is
    // reported as NOT_FOUND_OR_HIDDEN rather than a conflict (§3).
    let current = null;
    if (isUpdate) {
      current = await this.getById(decisionId, { siteId });
      if (!current) {
        throw appError('NOT_FOUND_OR_HIDDEN', 'This decision was not found or is not visible to you.');
      }
    }

    // Replay fast-path: a sequential retry short-circuits before any write (§7).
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

    const next = isUpdate
      ? buildUpdatedRecord({ current, changes, now })
      : buildCapturedRecord({ siteId, record, now });
    const previousAssociations = isUpdate
      ? await this.associationRepository.findForDecision(siteId, next.id)
      : [];
    const nextAssociations = buildDecisionAssociations({
      siteId,
      decision: next,
      associations: isUpdate && associations === undefined ? undefined : (associations ?? []),
      existing: previousAssociations,
    });
    const associationDelta = associationWriteDelta(siteId, next.id, previousAssociations, nextAssociations);
    logEvent('decision.associations.delta', {
      siteId,
      decisionId: next.id,
      deletes: associationDelta.deletes.length,
      sets: associationDelta.sets.length,
    });
    if (associationDelta.deletes.length + associationDelta.sets.length + 4 > 25) {
      throw appError('INVALID_INPUT', `A decision may have at most ${MAX_DECISION_ASSOCIATIONS} Jira associations.`);
    }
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
    logEvent('idempotency.record.build', { operation, keyHash, expiresAt: idempotencyRecord.expiresAt });

    try {
      await executeMutationTransaction(this.storage, {
        isUpdate,
        expectedVersion: isUpdate ? expectedVersion : null,
        decisionKey: getEntityKey(siteId, next.id),
        decisionValue: toStoredValue(next),
        idempotencyKey: getIdempotencyStorageKey(keyHash),
        idempotencyValue: idempotencyRecord.toStoredValue(),
        associationDeletes: associationDelta.deletes,
        associationSets: associationDelta.sets,
        // Forge TTL granularity is seconds; round up so the marker never expires
        // earlier than the logical `expiresAt`.
        idempotencyTtl: { value: Math.ceil(idempotencyTtlMs / 1000), unit: 'SECONDS' },
      });
      logEvent('decision.mutation.committed', {
        operation,
        decisionId: next.id,
        version: outcome.version,
        keyHash,
      });
      return { ...outcome, replayed: false };
    } catch (error) {
      // Surface the *original* storage failure before it is folded into a generic
      // response. Without this the transaction error never reaches `forge logs`.
      logFailure('decision.mutation.failed', {
        operation,
        keyHash,
      }, error);
      // A failed transaction is state-preserving. A concurrent duplicate may have
      // just committed; re-read once to replay it, otherwise classify the conflict.
      let replay = null;
      try {
        replay = await this.findIdempotencyRecord(siteId, operation, actorAccountId, keyHash, { now });
      } catch (recoveryError) {
        // Recovery is best-effort. Preserve the original transaction failure as
        // the primary diagnostic and keep the response safe for the user.
        logFailure('decision.mutation.recovery-read.failed', { operation, keyHash }, recoveryError);
      }
      if (replay) {
        if (replay.requestHash === requestHash) return { ...replay.outcome, replayed: true };
        throw this.conflictPayloadMismatch(replay, { expectedVersion });
      }

      if (isUpdate) {
        let latest = null;
        try {
          latest = await this.getById(decisionId, { siteId });
        } catch (recoveryError) {
          logFailure('decision.mutation.recovery-read.failed', { operation, keyHash, entityName: DECISION_RECORD_ENTITY }, recoveryError);
        }
        if (latest) {
          if (latest.version !== expectedVersion) {
            throw this.conflictStaleVersion(latest, { expectedVersion, keyHash });
          }
        }
      }

      logEvent('decision.mutation.unavailable', { operation, keyHash, reason: 'transaction-rejected' });
      throw appError('REPOSITORY_UNAVAILABLE', 'AtlasMind could not save this decision. Try again shortly.');
    }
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
