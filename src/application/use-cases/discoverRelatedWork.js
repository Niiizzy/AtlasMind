import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { normalizeIssueContext } from '../normalize-issue-context.js';
import { appError } from '../../shared/errors.js';

export async function discoverRelatedWork(issueContext, repository) {
  const context = normalizeIssueContext(issueContext);
  if (!repository || typeof repository.findForIssue !== 'function') {
    throw appError('REPOSITORY_UNAVAILABLE', 'The related work repository is unavailable.');
  }

  const workItems = await repository.findForIssue(context);
  if (!Array.isArray(workItems)) {
    throw appError('INVALID_BRIEFING_DATA', 'The related work repository returned invalid data.');
  }

  return workItems.map((item) => ({
    ...item,
    evidenceReferences: (item.evidenceReferences || []).map((evidence) =>
      evidence instanceof EvidenceReference ? evidence : new EvidenceReference(evidence)),
  }));
}
