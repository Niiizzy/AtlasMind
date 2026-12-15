import { RiskSignal } from '../../domain/models/RiskSignal.js';
import { BRIEFING_LIMITS } from '../../shared/briefing-limits.js';

const COMPLETED_STATUSES = new Set(['done', 'closed', 'resolved', 'complete', 'completed']);
const BLOCKED_STATUSES = new Set(['blocked', 'on hold']);
const MAX_SIGNAL_EVIDENCE = BRIEFING_LIMITS.evidencePerRiskSignal;

function normalizedStatus(item) {
  return typeof item?.status === 'string' ? item.status.trim().toLowerCase() : '';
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

  return risks.slice(0, BRIEFING_LIMITS.riskSignals);
}
