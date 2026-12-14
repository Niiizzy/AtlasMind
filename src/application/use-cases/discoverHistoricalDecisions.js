import { DecisionRecord } from '../../domain/models/DecisionRecord.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { normalizeIssueContext } from '../normalize-issue-context.js';
import { appError } from '../../shared/errors.js';

export async function discoverHistoricalDecisions(issueContext, repository) {
  const context = normalizeIssueContext(issueContext);
  if (!repository || typeof repository.findForIssue !== 'function') {
    throw appError('REPOSITORY_UNAVAILABLE', 'The decision repository is unavailable.');
  }

  const decisions = await repository.findForIssue(context);
  if (!Array.isArray(decisions)) {
    throw appError('INVALID_BRIEFING_DATA', 'The decision repository returned invalid data.');
  }

  return decisions.map((decision) => new DecisionRecord({
    ...decision,
    evidenceReferences: (decision.evidenceReferences || []).map((evidence) =>
      evidence instanceof EvidenceReference ? evidence : new EvidenceReference(evidence)),
  }));
}
