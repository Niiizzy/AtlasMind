import { appError } from '../../shared/errors.js';
import { assertDecisionStatus } from './decision-lifecycle.js';

export const DECISION_RECORD_SCHEMA_VERSION = 1;

export const DECISION_RECORD_LIMITS = Object.freeze({
  id: 128,
  siteId: 255,
  title: 300,
  statement: 4000,
  ownerAccountId: 128,
  evidenceReferences: 50,
  evidenceId: 128,
  sourceProduct: 64,
  sourceType: 64,
  sourceId: 256,
  canonicalUrl: 2048,
  relationship: 160,
});

function requireBoundedString(value, name, maximum, { optional = false } = {}) {
  if (optional && value === undefined) return;
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
    throw appError('INVALID_DECISION_RECORD', `Decision ${name} is missing or exceeds its supported limit.`);
  }
}

function validateTimestamp(value, name) {
  requireBoundedString(value, name, 40);
  if (!Number.isFinite(Date.parse(value))) {
    throw appError('INVALID_DECISION_RECORD', `Decision ${name} must be a valid timestamp.`);
  }
}

function normalizeEvidenceReference(reference) {
  if (!reference || typeof reference !== 'object' || Array.isArray(reference)) {
    throw appError('INVALID_DECISION_RECORD', 'Decision evidence must contain source references.');
  }

  const { id, sourceProduct, sourceType, sourceId, canonicalUrl, relationship, observedAt, checkedAt } = reference;
  requireBoundedString(id, 'evidence ID', DECISION_RECORD_LIMITS.evidenceId);
  requireBoundedString(sourceProduct, 'evidence product', DECISION_RECORD_LIMITS.sourceProduct);
  requireBoundedString(sourceType, 'evidence type', DECISION_RECORD_LIMITS.sourceType);
  requireBoundedString(sourceId, 'evidence source ID', DECISION_RECORD_LIMITS.sourceId);
  requireBoundedString(canonicalUrl, 'evidence URL', DECISION_RECORD_LIMITS.canonicalUrl);
  requireBoundedString(relationship, 'evidence relationship', DECISION_RECORD_LIMITS.relationship);
  let parsedUrl;
  try {
    parsedUrl = new URL(canonicalUrl);
  } catch {
    throw appError('INVALID_DECISION_RECORD', 'Decision evidence must include a valid source URL.');
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw appError('INVALID_DECISION_RECORD', 'Decision evidence URLs must use HTTP or HTTPS.');
  }
  validateTimestamp(observedAt, 'evidence observation time');
  if (checkedAt !== undefined) validateTimestamp(checkedAt, 'evidence check time');

  // Deliberately retain references only; source bodies are never copied here.
  return {
    id,
    sourceProduct,
    sourceType,
    sourceId,
    canonicalUrl: parsedUrl.toString(),
    relationship,
    observedAt,
    ...(checkedAt === undefined ? {} : { checkedAt }),
  };
}

/** AtlasMind-authored decision metadata plus pointer-only source evidence. */
export class DecisionRecord {
  constructor({
    id,
    siteId,
    title,
    statement,
    status = 'proposed',
    ownerAccountId,
    createdAt = new Date().toISOString(),
    updatedAt = createdAt,
    version = 1,
    schemaVersion = DECISION_RECORD_SCHEMA_VERSION,
    evidenceReferences = [],
  } = {}) {
    requireBoundedString(id, 'ID', DECISION_RECORD_LIMITS.id);
    requireBoundedString(siteId, 'site ID', DECISION_RECORD_LIMITS.siteId);
    requireBoundedString(title, 'title', DECISION_RECORD_LIMITS.title);
    requireBoundedString(statement, 'statement', DECISION_RECORD_LIMITS.statement);
    if (ownerAccountId !== undefined) {
      requireBoundedString(ownerAccountId, 'owner account ID', DECISION_RECORD_LIMITS.ownerAccountId);
    }
    assertDecisionStatus(status);
    validateTimestamp(createdAt, 'creation time');
    validateTimestamp(updatedAt, 'update time');
    if (!Number.isSafeInteger(version) || version < 1) {
      throw appError('INVALID_DECISION_RECORD', 'Decision version must be a positive integer.');
    }
    if (!Number.isSafeInteger(schemaVersion) || schemaVersion < 1) {
      throw appError('INVALID_DECISION_RECORD', 'Decision schema version must be a positive integer.');
    }
    if (!Array.isArray(evidenceReferences) || evidenceReferences.length > DECISION_RECORD_LIMITS.evidenceReferences) {
      throw appError('INVALID_DECISION_RECORD', 'Decision evidence must be a bounded list of source references.');
    }

    Object.assign(this, {
      id,
      siteId,
      title,
      statement,
      status,
      ...(ownerAccountId === undefined ? {} : { ownerAccountId }),
      createdAt,
      updatedAt,
      version,
      schemaVersion,
      evidenceReferences: evidenceReferences.map(normalizeEvidenceReference),
    });
  }
}
