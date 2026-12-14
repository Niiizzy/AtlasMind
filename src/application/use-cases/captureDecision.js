import { randomUUID } from 'node:crypto';
import { normalizeIssueContext } from '../normalize-issue-context.js';
import { DECISION_RECORD_LIMITS } from '../../domain/decision/DecisionRecord.js';
import { assertIdempotencyKey } from '../../domain/decision/idempotency-record.js';
import { appError } from '../../shared/errors.js';

const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/;

function requiredText(value, field, maximum) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum) {
    throw appError('INVALID_INPUT', `Decision ${field} is required and must be within its supported length.`);
  }
  return value.trim();
}

/**
 * Saves a user-confirmed accepted decision for the platform-selected Jira
 * issue. Jira identity and evidence are rebuilt from a current-user Jira read;
 * caller-supplied issue IDs, project keys, URLs, and evidence are never used.
 */
export async function captureDecision({
  issueContext,
  title,
  statement,
  confirmed,
  idempotencyKey,
  siteId,
  actorAccountId,
  repositories,
  now = new Date().toISOString(),
  createId = randomUUID,
} = {}) {
  if (confirmed !== true) {
    throw appError('INVALID_INPUT', 'Confirm the decision before saving it.');
  }
  if (typeof siteId !== 'string' || !siteId.trim() ||
    typeof actorAccountId !== 'string' || !actorAccountId.trim()) {
    throw appError('INVALID_ISSUE_CONTEXT', 'A trusted Jira site and user context is required.');
  }
  if (!repositories?.issueRepository || typeof repositories.issueRepository.getForIssue !== 'function' ||
    !repositories.decisionRepository || typeof repositories.decisionRepository.commitMutation !== 'function') {
    throw appError('REPOSITORY_UNAVAILABLE', 'Decision capture is temporarily unavailable.');
  }

  const context = normalizeIssueContext(issueContext);
  const boundedTitle = requiredText(title, 'title', DECISION_RECORD_LIMITS.title);
  const boundedStatement = requiredText(statement, 'statement', DECISION_RECORD_LIMITS.statement);
  assertIdempotencyKey(idempotencyKey);

  // This permission-aware read proves that the current Jira user can see the
  // platform-selected issue and provides its canonical project and source URL.
  const issueData = await repositories.issueRepository.getForIssue(context);
  const verifiedContext = issueData?.issueContext;
  if (!verifiedContext || verifiedContext.issueKey !== context.issueKey ||
    typeof verifiedContext.issueId !== 'string' || !ISSUE_KEY_PATTERN.test(verifiedContext.issueKey) ||
    (verifiedContext.projectKey !== null && verifiedContext.projectKey !== undefined &&
      !/^[A-Z][A-Z0-9_]{0,99}$/.test(verifiedContext.projectKey))) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned incomplete issue details.');
  }

  const currentEvidence = Array.isArray(issueData.evidence)
    ? issueData.evidence.find((item) => item?.id === `JIRA-${verifiedContext.issueId}`)
    : undefined;
  if (!currentEvidence || typeof currentEvidence.sourceUrl !== 'string' ||
    currentEvidence.sourceUrl.length > DECISION_RECORD_LIMITS.canonicalUrl) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira did not return verifiable evidence for this issue.');
  }
  let sourceUrl;
  try {
    sourceUrl = new URL(currentEvidence.sourceUrl);
  } catch {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }
  if (sourceUrl.protocol !== 'https:' || sourceUrl.pathname !== `/browse/${verifiedContext.issueKey}`) {
    throw appError('INVALID_JIRA_RESPONSE', 'Jira returned an invalid issue reference.');
  }

  const evidenceReference = {
    id: currentEvidence.id,
    sourceProduct: 'jira',
    sourceType: 'Jira issue',
    sourceId: verifiedContext.issueKey,
    canonicalUrl: sourceUrl.toString(),
    relationship: 'decision-context',
    observedAt: now,
  };
  const decisionId = createId();
  const outcome = await repositories.decisionRepository.commitMutation({
    operation: 'decision.capture',
    siteId,
    actorAccountId,
    idempotencyKey,
    now,
    record: {
      id: decisionId,
      title: boundedTitle,
      statement: boundedStatement,
      status: 'accepted',
      ownerAccountId: actorAccountId,
      evidenceReferences: [evidenceReference],
    },
    associations: [{
      targetType: 'issue',
      targetId: verifiedContext.issueId,
      issueKey: verifiedContext.issueKey,
      projectKey: verifiedContext.projectKey || undefined,
      relationship: 'decided-for',
      sourceEvidenceReferenceId: evidenceReference.id,
    }],
  });

  return {
    decisionId: outcome.decisionId,
    version: outcome.version,
    status: outcome.status,
    createdAt: outcome.createdAt,
    updatedAt: outcome.updatedAt,
    replayed: outcome.replayed,
  };
}
