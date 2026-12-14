import { RiskFinding } from '../../domain/models/RiskFinding.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { normalizeIssueContext } from '../normalize-issue-context.js';
import { appError } from '../../shared/errors.js';

export async function identifyRisks(issueContext, repository) {
  const context = normalizeIssueContext(issueContext);
  if (!repository || typeof repository.findForIssue !== 'function') {
    throw appError('REPOSITORY_UNAVAILABLE', 'The risk repository is unavailable.');
  }

  const findings = await repository.findForIssue(context);
  if (!Array.isArray(findings)) {
    throw appError('INVALID_BRIEFING_DATA', 'The risk repository returned invalid data.');
  }

  return findings.map((finding) => new RiskFinding({
    ...finding,
    evidenceReferences: (finding.evidenceReferences || []).map((evidence) =>
      evidence instanceof EvidenceReference ? evidence : new EvidenceReference(evidence)),
  }));
}
