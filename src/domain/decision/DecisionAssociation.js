import { appError } from '../../shared/errors.js';
import { isDecisionStatus } from './decision-lifecycle.js';

export const DECISION_ASSOCIATION_SCHEMA_VERSION = 1;
export const MAX_DECISION_ASSOCIATIONS = 10;

const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,99}$/;

function requireString(value, field, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw appError('INVALID_INPUT', `Decision association ${field} is invalid.`);
  }
  return value;
}

/** A bounded, site-scoped relation between an AtlasMind decision and Jira. */
export class DecisionAssociation {
  constructor({
    associationId,
    siteId,
    decisionId,
    decisionVersion,
    status,
    decisionUpdatedAt,
    targetType,
    targetId,
    issueKey,
    projectKey,
    relationship = 'applies-to',
    sourceEvidenceReferenceId,
    createdAt,
    schemaVersion = DECISION_ASSOCIATION_SCHEMA_VERSION,
  } = {}) {
    requireString(associationId, 'ID', 128);
    requireString(siteId, 'site ID', 255);
    requireString(decisionId, 'decision ID', 128);
    requireString(status, 'status', 32);
    requireString(decisionUpdatedAt, 'decision update time', 40);
    requireString(targetId, 'target ID', 128);
    requireString(relationship, 'relationship', 160);
    requireString(createdAt, 'creation time', 40);

    if (targetType !== 'issue' && targetType !== 'project') {
      throw appError('INVALID_INPUT', 'Decision association target type must be an issue or project.');
    }
    if (!isDecisionStatus(status)) {
      throw appError('INVALID_INPUT', 'Decision association status is unsupported.');
    }
    if (targetType === 'issue' && (typeof issueKey !== 'string' || !ISSUE_KEY.test(issueKey))) {
      throw appError('INVALID_INPUT', 'Decision issue association requires a valid Jira issue key.');
    }
    if (targetType === 'project' && (typeof projectKey !== 'string' || !PROJECT_KEY.test(projectKey))) {
      throw appError('INVALID_INPUT', 'Decision project association requires a valid Jira project key.');
    }
    if (targetType === 'issue' && projectKey !== undefined && !PROJECT_KEY.test(projectKey)) {
      throw appError('INVALID_INPUT', 'Decision issue association has an invalid Jira project key.');
    }
    if (targetType === 'project' && issueKey !== undefined) {
      throw appError('INVALID_INPUT', 'Decision project association cannot contain an issue key.');
    }
    if (sourceEvidenceReferenceId !== undefined) {
      requireString(sourceEvidenceReferenceId, 'evidence reference ID', 128);
    }
    if (!Number.isSafeInteger(decisionVersion) || decisionVersion < 1 ||
      !Number.isSafeInteger(schemaVersion) || schemaVersion < 1) {
      throw appError('INVALID_INPUT', 'Decision association versions must be positive integers.');
    }
    if (!Number.isFinite(Date.parse(decisionUpdatedAt)) || !Number.isFinite(Date.parse(createdAt))) {
      throw appError('INVALID_INPUT', 'Decision association timestamps must be valid.');
    }

    Object.assign(this, {
      associationId,
      siteId,
      decisionId,
      decisionVersion,
      status,
      decisionUpdatedAt,
      targetProduct: 'jira',
      targetType,
      targetId,
      ...(issueKey === undefined ? {} : { issueKey }),
      ...(projectKey === undefined ? {} : { projectKey }),
      relationship,
      ...(sourceEvidenceReferenceId === undefined ? {} : { sourceEvidenceReferenceId }),
      createdAt,
      schemaVersion,
    });
  }
}
