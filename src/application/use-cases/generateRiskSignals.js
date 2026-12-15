import { RiskSignal } from '../../domain/models/RiskSignal.js';
import { BRIEFING_LIMITS } from '../../shared/briefing-limits.js';

const COMPLETED_STATUSES = new Set(['done', 'closed', 'resolved', 'complete', 'completed']);
const BLOCKED_STATUSES = new Set(['blocked', 'on hold']);
const MAX_SIGNAL_EVIDENCE = BRIEFING_LIMITS.evidencePerRiskSignal;
const DUE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizedStatus(item) {
  return typeof item?.status === 'string' ? item.status.trim().toLowerCase() : '';
}

/** Parses a Jira calendar due date (`YYYY-MM-DD`) to UTC-midnight milliseconds. */
function dueDateMilliseconds(value) {
  if (typeof value !== 'string' || !DUE_DATE_PATTERN.test(value)) return null;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

/** UTC midnight of the reference day so calendar dates compare day-to-day. */
function startOfUtcDay(milliseconds) {
  const date = new Date(milliseconds);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function collectEvidence(items = []) {
  const evidence = [];
  const seen = new Set();
  for (const item of items) {
    for (const reference of item?.evidenceReferences ?? []) {
      if (!reference || seen.has(reference.id)) continue;
      seen.add(reference.id);
      evidence.push(reference);
      if (evidence.length >= MAX_SIGNAL_EVIDENCE) return evidence;
    }
  }
  return evidence;
}

function signal(category, severity, title, rationale, evidence) {
  return new RiskSignal({
    id: `risk-${category}`,
    category,
    severity,
    title,
    rationale,
    evidence: evidence.slice(0, MAX_SIGNAL_EVIDENCE),
  });
}

/**
 * Applies fixed, explainable rules to current Jira work and verified historical
 * decisions. The count inputs are bounded/saturated by their callers, so risk
 * evaluation never needs an unbounded Jira traversal.
 */
export function generateRiskSignals({
  relatedWork = [],
  relatedWorkCount = relatedWork.length,
  historicalDecisions = [],
  historicalDecisionCoverage = { isPartial: false, state: 'complete' },
  descriptionCharacterCount = 0,
  currentIssueEvidence = [],
  currentIssue = {},
  now,
} = {}) {
  const linkedCount = Number.isSafeInteger(relatedWorkCount) && relatedWorkCount >= 0
    ? relatedWorkCount
    : relatedWork.length;
  const unfinished = relatedWork.filter((item) => {
    const status = normalizedStatus(item);
    // Unknown Graph-only status is not evidence that work is unfinished.
    return status !== '' && !COMPLETED_STATUSES.has(status);
  });
  const blockedByStatus = relatedWork.filter((item) => BLOCKED_STATUSES.has(normalizedStatus(item)));
  const blockedByGraphRelationship = relatedWork.filter((item) =>
    item?.source === 'teamwork-graph' && ['BLOCKED_BY', 'BLOCKS'].includes(item.relationshipKind));
  const blockedById = new Map();
  for (const item of [...blockedByStatus, ...blockedByGraphRelationship]) {
    blockedById.set(item.id, item);
  }
  const blocked = [...blockedById.values()];
  const acceptedCount = historicalDecisions.filter((decision) => decision?.status === 'accepted').length;
  const descriptionLength = Number.isSafeInteger(descriptionCharacterCount) && descriptionCharacterCount >= 0
    ? descriptionCharacterCount
    : 0;
  const risks = [];

  if (linkedCount >= 3 && unfinished.length >= 2) {
    risks.push(signal(
      'dependency', 'HIGH', 'Dependency Risk',
      `${linkedCount} linked Jira work items are present and ${unfinished.length} are unfinished.`,
      collectEvidence(relatedWork),
    ));
  }

  if (blocked.length > 0) {
    const graphBlockedCount = blockedByGraphRelationship.length;
    const blockedRationale = blockedByStatus.length
      ? `${blockedByStatus.length} linked Jira work item${blockedByStatus.length === 1 ? ' is' : 's are'} marked Blocked or On Hold.`
      : `${graphBlockedCount} blocking relationship${graphBlockedCount === 1 ? ' was' : 's were'} identified by Teamwork Graph.`;
    risks.push(signal(
      'blocked-work', 'HIGH', 'Blocked Dependency',
      blockedRationale,
      collectEvidence(blocked),
    ));
  }

  const historicalDecisionSearchComplete = historicalDecisionCoverage?.isPartial !== true &&
    historicalDecisionCoverage?.state !== 'not-configured';
  if (acceptedCount === 0 && historicalDecisionSearchComplete) {
    risks.push(signal(
      'decision-gap', 'MEDIUM', 'Decision Gap',
      'No accepted historical decision is associated with this Jira issue or project.',
      currentIssueEvidence,
    ));
  }

  if (descriptionLength < 100) {
    risks.push(signal(
      'requirements', 'MEDIUM', 'Requirements Ambiguity',
      `The Jira issue description is absent or has fewer than 100 characters (${descriptionLength} observed).`,
      currentIssueEvidence,
    ));
  }

  if (linkedCount > BRIEFING_LIMITS.relatedWork) {
    risks.push(signal(
      'coordination', 'HIGH', 'Coordination Complexity',
      `${linkedCount} linked Jira work items exceed the coordination threshold of ${BRIEFING_LIMITS.relatedWork}.`,
      collectEvidence(relatedWork),
    ));
  }

  // Schedule intelligence: deterministic due-date rules over Jira data only.
  // Due dates are calendar dates, so all comparisons happen at UTC midnight.
  const referenceMs = Number.isFinite(Date.parse(now)) ? Date.parse(now) : Date.now();
  const todayMs = startOfUtcDay(referenceMs);
  const currentStatus = normalizedStatus(currentIssue);
  const currentDueMs = dueDateMilliseconds(currentIssue?.dueDate);
  const currentComplete = COMPLETED_STATUSES.has(currentStatus);
  const currentBlocked = BLOCKED_STATUSES.has(currentStatus);
  const daysUntilCurrentDue = currentDueMs === null ? null : Math.round((currentDueMs - todayMs) / DAY_MS);

  // Rule A: Missing Due Date.
  if (currentDueMs === null) {
    risks.push(signal(
      'missing-due-date', 'LOW', 'No Due Date',
      'This Jira issue has no due date, so it cannot be tracked against a delivery window.',
      currentIssueEvidence,
    ));
  }

  // Rule B: Overdue Work.
  if (currentDueMs !== null && !currentComplete && daysUntilCurrentDue < 0) {
    risks.push(signal(
      'overdue', 'HIGH', 'Overdue Work',
      `This Jira issue is past its due date (${currentIssue.dueDate}) and is not complete.`,
      currentIssueEvidence,
    ));
  }

  // Rule C: Imminent Deadline.
  if (currentDueMs !== null && !currentComplete && daysUntilCurrentDue >= 0 && daysUntilCurrentDue <= 3) {
    risks.push(signal(
      'imminent-deadline', 'MEDIUM', 'Imminent Deadline',
      `This Jira issue is due within 3 days (${currentIssue.dueDate}) and is not complete.`,
      currentIssueEvidence,
    ));
  }

  // Rule D: Blocked Near Deadline.
  if (currentBlocked && currentDueMs !== null && daysUntilCurrentDue >= 0 && daysUntilCurrentDue <= 7) {
    risks.push(signal(
      'blocked-near-deadline', 'HIGH', 'Blocked Near Deadline',
      `This Jira issue is blocked and its due date (${currentIssue.dueDate}) is within 7 days.`,
      currentIssueEvidence,
    ));
  }

  // Rule E: Dependency Deadline Risk.
  const overdueRelatedWork = relatedWork.filter((item) => {
    const dueMs = dueDateMilliseconds(item?.dueDate);
    const status = normalizedStatus(item);
    return dueMs !== null && dueMs < todayMs && status !== '' && !COMPLETED_STATUSES.has(status);
  });
  if (relatedWork.length > 0 && overdueRelatedWork.length > 0) {
    risks.push(signal(
      'dependency-deadline', 'HIGH', 'Dependency Deadline Risk',
      `${overdueRelatedWork.length} related Jira work item${overdueRelatedWork.length === 1 ? ' is' : 's are'} past their due date.`,
      collectEvidence(overdueRelatedWork),
    ));
  }

  return risks.slice(0, BRIEFING_LIMITS.riskSignals);
}
