import { BRIEFING_LIMITS } from '../../shared/briefing-limits.js';

const SEARCH_STATUSES = ['accepted', 'rejected', 'superseded'];
const MAX_EVIDENCE_CHECKS = BRIEFING_LIMITS.relatedWork;

function markPartial(coverage, reason) {
  coverage.isPartial = true;
  if (!coverage.partialReasons.includes(reason)) coverage.partialReasons.push(reason);
}

/**
 * Retrieves only decisions related to the Jira issue already read as the
 * current user. Project-wide records are included only when that issue's Jira
 * response supplied its canonical project key.
 */
export async function getHistoricalDecisions({
  issueData,
  siteId,
  decisionRepository,
  associationRepository,
  issueRepository,
  limit = BRIEFING_LIMITS.relatedWork,
} = {}) {
  const coverage = { isPartial: false, state: 'complete', partialReasons: [] };
  if (!issueData?.issueContext?.issueKey || !siteId || !decisionRepository || !associationRepository) {
    // Unit and non-ledger callers can still build the original Jira briefing.
    // The production resolver always supplies site-scoped ledger repositories.
    return { items: [], coverage: { isPartial: false, state: 'not-configured', partialReasons: [] } };
  }

  const boundedLimit = Math.min(limit, BRIEFING_LIMITS.relatedWork);
  const selectors = [
    { selectorType: 'issue', selectorKey: issueData.issueContext.issueKey },
    ...(issueData.issueContext.projectKey
      ? [{ selectorType: 'project', selectorKey: issueData.issueContext.projectKey }]
      : []),
  ];
  const allowedIssueKey = issueData.issueContext.issueKey;
  const allowedProjectKey = issueData.issueContext.projectKey;
  const associations = [];

  // Separate status queries use the declared composite indexes and avoid
  // letting proposed or archived records crowd out historical outcomes.
  for (const selector of selectors) {
    for (const status of SEARCH_STATUSES) {
      try {
        const result = await associationRepository.search({
          siteId,
          ...selector,
          status,
          limit: boundedLimit,
        });
        associations.push(...result.associations);
        if (result.coverage?.isPartial || result.nextCursor) markPartial(coverage, 'SEARCH_PAGE_LIMIT');
      } catch {
        markPartial(coverage, 'SEARCH_UNAVAILABLE');
      }
    }
  }

  const uniqueAssociations = new Map();
  for (const association of associations) {
    if (association?.siteId !== siteId) {
      markPartial(coverage, 'UNAUTHORIZED_ASSOCIATION');
      continue;
    }
    if (association?.issueKey !== allowedIssueKey &&
      (!allowedProjectKey || association?.projectKey !== allowedProjectKey)) {
      markPartial(coverage, 'UNAUTHORIZED_ASSOCIATION');
      continue;
    }
    if (association && !uniqueAssociations.has(association.decisionId)) {
      uniqueAssociations.set(association.decisionId, association);
    }
  }

  const records = [];
  for (const association of uniqueAssociations.values()) {
    try {
      const record = await decisionRepository.getById(association.decisionId, { siteId });
      if (!record || record.siteId !== siteId || record.status !== association.status ||
        record.version !== association.decisionVersion || record.updatedAt !== association.decisionUpdatedAt) {
        markPartial(coverage, 'STALE_ASSOCIATION');
        continue;
      }
      records.push({ record, association });
    } catch {
      markPartial(coverage, 'DECISION_READ_UNAVAILABLE');
    }
  }
  records.sort((left, right) => right.record.updatedAt.localeCompare(left.record.updatedAt));
  if (records.length > boundedLimit) markPartial(coverage, 'RESULT_LIMIT');

  const items = [];
  let evidenceChecks = 0;
  for (const { record, association } of records.slice(0, boundedLimit)) {
    const item = {
      id: record.id,
      title: record.title,
      decision: record.statement,
      status: record.status,
      decidedAt: record.createdAt,
      updatedAt: record.updatedAt,
      evidenceReferences: [],
    };
    const evidence = association.sourceEvidenceReferenceId
      ? record.evidenceReferences.filter((reference) => reference.id === association.sourceEvidenceReferenceId)
      : record.evidenceReferences.slice(0, 1);
    if (record.evidenceReferences.length > evidence.length) markPartial(coverage, 'EVIDENCE_LIMIT');

    for (const reference of evidence) {
      if (evidenceChecks >= MAX_EVIDENCE_CHECKS) {
        markPartial(coverage, 'EVIDENCE_CHECK_LIMIT');
        break;
      }
      evidenceChecks += 1;
      const issueKey = reference.sourceProduct === 'jira' && reference.sourceType === 'Jira issue' && association.targetType === 'issue' &&
        association.sourceEvidenceReferenceId === reference.id
        ? association.issueKey
        : reference.sourceProduct === 'jira' && reference.sourceType === 'Jira issue' && /^[A-Z][A-Z0-9_]{0,99}-\d{1,10}$/.test(reference.sourceId)
          ? reference.sourceId
          : null;
      if (!issueKey || typeof issueRepository?.getForIssue !== 'function') {
        markPartial(coverage, 'EVIDENCE_NOT_VERIFIED');
        continue;
      }
      try {
        const verified = await issueRepository.getForIssue({ issueKey });
        const source = verified.evidence?.find((candidate) => candidate.id);
        if (!source) {
          markPartial(coverage, 'EVIDENCE_NOT_VERIFIED');
          continue;
        }
        item.evidenceReferences.push({
          id: reference.id,
          label: source.label,
          sourceUrl: source.sourceUrl,
          sourceType: 'Jira issue',
          relationship: reference.relationship,
        });
      } catch {
        markPartial(coverage, 'EVIDENCE_NOT_ACCESSIBLE');
      }
    }
    items.push(item);
  }

  if (coverage.isPartial) coverage.state = 'partial';
  return { items, coverage };
}
