import { createHash } from 'node:crypto';
import { DecisionAssociation, MAX_DECISION_ASSOCIATIONS } from '../../domain/decision/DecisionAssociation.js';
import { appError } from '../../shared/errors.js';

function associationIdFor(siteId, decisionId, targetType, targetId) {
  return createHash('sha256')
    .update(`${siteId}\u0000${decisionId}\u0000${targetType}\u0000${targetId}`)
    .digest('hex');
}

/** Validates explicit associations and attaches the authoritative decision snapshot. */
export function buildDecisionAssociations({ siteId, decision, associations, existing = [] }) {
  const references = new Set(decision.evidenceReferences.map((reference) => reference.id));
  const source = associations === undefined ? existing.map((row) => ({
    targetType: row.targetType,
    targetId: row.targetId,
    issueKey: row.issueKey,
    projectKey: row.projectKey,
    relationship: row.relationship,
    sourceEvidenceReferenceId: row.sourceEvidenceReferenceId,
  })) : associations;

  if (!Array.isArray(source) || source.length > MAX_DECISION_ASSOCIATIONS) {
    throw appError('INVALID_INPUT', `A decision may have at most ${MAX_DECISION_ASSOCIATIONS} Jira associations.`);
  }

  const rows = source.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw appError('INVALID_INPUT', 'Decision associations must be a list of Jira issue or project references.');
    }
    const association = new DecisionAssociation({
      associationId: associationIdFor(siteId, decision.id, item.targetType, item.targetId),
      siteId,
      decisionId: decision.id,
      decisionVersion: decision.version,
      status: decision.status,
      decisionUpdatedAt: decision.updatedAt,
      targetType: item.targetType,
      targetId: item.targetId,
      issueKey: item.issueKey,
      projectKey: item.projectKey,
      relationship: item.relationship,
      sourceEvidenceReferenceId: item.sourceEvidenceReferenceId,
      createdAt: existing.find((row) => row.associationId === associationIdFor(siteId, decision.id, item.targetType, item.targetId))?.createdAt
        ?? decision.createdAt,
    });
    if (association.sourceEvidenceReferenceId && !references.has(association.sourceEvidenceReferenceId)) {
      throw appError('INVALID_INPUT', 'Decision association provenance must reference evidence on the decision.');
    }
    return association;
  });

  const unique = new Set(rows.map((row) => row.associationId));
  if (unique.size !== rows.length) {
    throw appError('INVALID_INPUT', 'A decision cannot contain duplicate Jira associations.');
  }
  return rows;
}

export function associationToStoredValue(association) {
  return {
    associationId: association.associationId,
    siteId: association.siteId,
    decisionId: association.decisionId,
    decisionVersion: association.decisionVersion,
    status: association.status,
    decisionUpdatedAt: association.decisionUpdatedAt,
    targetProduct: association.targetProduct,
    targetType: association.targetType,
    targetId: association.targetId,
    ...(association.issueKey === undefined ? {} : { issueKey: association.issueKey }),
    ...(association.projectKey === undefined ? {} : { projectKey: association.projectKey }),
    relationship: association.relationship,
    ...(association.sourceEvidenceReferenceId === undefined ? {} : { sourceEvidenceReferenceId: association.sourceEvidenceReferenceId }),
    createdAt: association.createdAt,
    schemaVersion: association.schemaVersion,
  };
}

/** Creates one transaction-safe association delta, with each storage key used once. */
export function associationWriteDelta(siteId, decisionId, previous, next) {
  const keyFor = (row) => `assoc-${associationIdFor(siteId, decisionId, row.targetType, row.targetId)}`;
  const previousByKey = new Map(previous.map((row) => [keyFor(row), row]));
  const nextByKey = new Map(next.map((row) => [keyFor(row), row]));
  const deletes = [...previousByKey.keys()].filter((key) => !nextByKey.has(key));
  const sets = [...nextByKey.entries()].map(([key, value]) => ({ key, value: associationToStoredValue(value) }));
  return { deletes, sets };
}
