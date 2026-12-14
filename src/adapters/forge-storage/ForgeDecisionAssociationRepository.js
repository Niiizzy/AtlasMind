import { createHash } from 'node:crypto';
import { kvs, Sort, WhereConditions } from '@forge/kvs';
import { DecisionAssociation, MAX_DECISION_ASSOCIATIONS } from '../../domain/decision/DecisionAssociation.js';
import { isDecisionStatus } from '../../domain/decision/decision-lifecycle.js';
import { DecisionAssociationRepository } from '../../application/ports/DecisionAssociationRepository.js';
import { appError } from '../../shared/errors.js';

export const DECISION_ASSOCIATION_ENTITY = 'decision-association';
export const ASSOCIATION_QUERY_LIMITS = Object.freeze({ defaultPageSize: 10, maxPageSize: 25, maxScanned: 100 });

const SELECTOR_INDEXES = Object.freeze({
  issue: { withStatus: 'by-site-issue-status-updated', withoutStatus: 'by-site-issue-updated', field: 'issueKey' },
  project: { withStatus: 'by-site-project-status-updated', withoutStatus: 'by-site-project-updated', field: 'projectKey' },
});

function required(value, field, max = 255) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw appError('INVALID_INPUT', `${field} is required.`);
  }
  return value;
}

function siteDecisionPartition(siteId, decisionId) {
  return [siteId, decisionId];
}

function hashKey(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function getDecisionAssociationKey(siteId, decisionId, targetType, targetId) {
  return `assoc-${hashKey(`${siteId}\u0000${decisionId}\u0000${targetType}\u0000${targetId}`)}`;
}

function cursorFingerprint(query) {
  return hashKey(JSON.stringify({
    siteId: query.siteId,
    selectorType: query.selectorType,
    selectorKey: query.selectorKey,
    status: query.status ?? null,
    updatedAfter: query.updatedAfter ?? null,
    updatedBefore: query.updatedBefore ?? null,
    limit: query.limit,
  }));
}

function encodeCursor(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decodeCursor(cursor, fingerprint) {
  if (cursor === undefined) return undefined;
  if (typeof cursor !== 'string' || cursor.length > 8192) {
    throw appError('INVALID_INPUT', 'The decision search cursor is invalid.');
  }
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (value.version !== 1 || value.filter !== fingerprint || typeof value.nativeCursor !== 'string' ||
      !Number.isSafeInteger(value.scanned) || value.scanned < 0 || value.scanned >= ASSOCIATION_QUERY_LIMITS.maxScanned) {
      throw new Error('Cursor does not match this search.');
    }
    return value;
  } catch {
    throw appError('INVALID_INPUT', 'The decision search cursor is invalid or belongs to different filters.');
  }
}

function validateQuery(query = {}) {
  const siteId = required(query.siteId, 'A trusted site context');
  const selectorType = query.selectorType;
  const selector = SELECTOR_INDEXES[selectorType];
  if (!selector) throw appError('INVALID_INPUT', 'Decision search must be scoped to a Jira issue or project.');
  const selectorKey = required(query.selectorKey, 'A validated Jira selector', 128);
  if (query.status !== undefined && !isDecisionStatus(query.status)) {
    throw appError('INVALID_INPUT', 'Decision search status is unsupported.');
  }
  for (const [field, value] of [['updatedAfter', query.updatedAfter], ['updatedBefore', query.updatedBefore]]) {
    if (value !== undefined && (!Number.isFinite(Date.parse(value)) || typeof value !== 'string')) {
      throw appError('INVALID_INPUT', `${field} must be an ISO timestamp.`);
    }
  }
  if (query.updatedAfter && query.updatedBefore && Date.parse(query.updatedAfter) >= Date.parse(query.updatedBefore)) {
    throw appError('INVALID_INPUT', 'The decision update range is invalid.');
  }
  const requestedLimit = query.limit ?? ASSOCIATION_QUERY_LIMITS.defaultPageSize;
  if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1) {
    throw appError('INVALID_INPUT', 'Decision search limit must be a positive integer.');
  }
  return {
    siteId,
    selectorType,
    selectorKey,
    status: query.status,
    updatedAfter: query.updatedAfter,
    updatedBefore: query.updatedBefore,
    limit: Math.min(requestedLimit, ASSOCIATION_QUERY_LIMITS.maxPageSize),
    selector,
  };
}

function normalizeStoredAssociation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    return new DecisionAssociation(value);
  } catch {
    return null;
  }
}

/** Forge-backed read/query adapter. Mutation writes are included by the decision repository transaction. */
export class ForgeDecisionAssociationRepository extends DecisionAssociationRepository {
  constructor(storage = kvs) {
    super();
    this.storage = storage;
  }

  async findForDecision(siteId, decisionId) {
    required(siteId, 'A trusted site context');
    required(decisionId, 'A decision ID', 128);
    const result = await this.storage.entity(DECISION_ASSOCIATION_ENTITY)
      .query()
      .index('by-site-decision', { partition: siteDecisionPartition(siteId, decisionId) })
      .limit(MAX_DECISION_ASSOCIATIONS + 1)
      .getMany();
    if (result.results.length > MAX_DECISION_ASSOCIATIONS || result.nextCursor) {
      throw appError('ASSOCIATION_LIMIT_EXCEEDED', 'Decision association coverage exceeds its supported limit.');
    }
    return result.results
      .map(({ value }) => normalizeStoredAssociation(value))
      .filter((association) => association && association.siteId === siteId && association.decisionId === decisionId);
  }

  async search(rawQuery = {}) {
    const query = validateQuery(rawQuery);
    const fingerprint = cursorFingerprint(query);
    const cursorState = decodeCursor(rawQuery.cursor, fingerprint);
    const scannedBefore = cursorState?.scanned ?? 0;
    const remainingScan = ASSOCIATION_QUERY_LIMITS.maxScanned - scannedBefore;
    if (remainingScan <= 0) {
      return {
        associations: [],
        nextCursor: rawQuery.cursor,
        coverage: { isPartial: true, hasMore: true, scannedCount: scannedBefore, matchedCount: 0, partialReasons: ['SCAN_LIMIT'] },
      };
    }

    const indexName = query.status ? query.selector.withStatus : query.selector.withoutStatus;
    const partition = query.status
      ? [query.siteId, query.selectorKey, query.status]
      : [query.siteId, query.selectorKey];
    let nativeQuery = this.storage.entity(DECISION_ASSOCIATION_ENTITY)
      .query()
      .index(indexName, { partition })
      .sort(Sort.DESC)
      .limit(Math.min(query.limit, remainingScan));
    // Use the declared index range for one bound so Jira-scoped queries remain
    // selective in storage. The second bound, when present, is also checked
    // against the returned rows below because Forge accepts one range predicate.
    if (query.updatedAfter) {
      nativeQuery = nativeQuery.where(WhereConditions.greaterThanEqualTo(query.updatedAfter));
    } else if (query.updatedBefore) {
      nativeQuery = nativeQuery.where(WhereConditions.lessThan(query.updatedBefore));
    }
    if (cursorState) nativeQuery = nativeQuery.cursor(cursorState.nativeCursor);

    const result = await nativeQuery.getMany();
    const selectorField = query.selector.field;
    const associations = result.results
      .map(({ value }) => normalizeStoredAssociation(value))
      .filter((association) => association && association.siteId === query.siteId &&
        association[selectorField] === query.selectorKey &&
        (!query.status || association.status === query.status) &&
        (!query.updatedAfter || Date.parse(association.decisionUpdatedAt) >= Date.parse(query.updatedAfter)) &&
        (!query.updatedBefore || Date.parse(association.decisionUpdatedAt) < Date.parse(query.updatedBefore)));

    const scannedCount = scannedBefore + result.results.length;
    const hitScanLimit = scannedCount >= ASSOCIATION_QUERY_LIMITS.maxScanned && Boolean(result.nextCursor);
    const nextCursor = result.nextCursor && !hitScanLimit
      ? encodeCursor({ version: 1, filter: fingerprint, nativeCursor: result.nextCursor, scanned: scannedCount })
      : undefined;
    const hasMore = Boolean(result.nextCursor);
    const partialReasons = [];
    if (hasMore) partialReasons.push(hitScanLimit ? 'SCAN_LIMIT' : 'PAGE_LIMIT');

    return {
      associations,
      nextCursor,
      coverage: {
        isPartial: partialReasons.length > 0,
        hasMore,
        scannedCount,
        matchedCount: associations.length,
        consistency: 'eventual',
        partialReasons,
      },
    };
  }
}
