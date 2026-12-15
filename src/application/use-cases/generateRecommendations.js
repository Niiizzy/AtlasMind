import { Recommendation } from '../../domain/models/Recommendation.js';

export function generateRecommendations({ risks = [], relatedWork = [], historicalDecisions = [] } = {}) {
  const approvalRisk = risks.find((risk) => risk.id === 'RISK-IAM-APPROVAL');
  const riskEvidence = (risk) => risk.evidenceReferences ?? risk.evidence ?? [];

  if (approvalRisk) {
    return [new Recommendation({
      id: 'REC-ENGAGE-IAM',
      title: 'Engage IAM team before planning',
      rationale: 'Confirm approval ownership and timing before committing to a launch plan.',
      ownerTeam: 'Identity and Access Management',
      priority: 'high',
      evidenceReferences: riskEvidence(approvalRisk),
    })];
  }

  if (risks.length || historicalDecisions.length || relatedWork.length) {
    return [new Recommendation({
      id: 'REC-REVIEW-CONTEXT',
      title: 'Review the linked organizational context before planning',
      rationale: 'Use the related work, decisions, and risk evidence to confirm the implementation approach.',
      ownerTeam: 'Current delivery team',
      priority: 'normal',
      evidenceReferences: [
        ...risks.flatMap(riskEvidence),
        ...historicalDecisions.flatMap((decision) => decision.evidenceReferences),
      ],
    })];
  }

  return [];
}
