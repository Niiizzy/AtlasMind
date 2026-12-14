import { ContextBriefing } from '../../domain/models/ContextBriefing.js';
import { normalizeIssueContext } from '../normalize-issue-context.js';
import { generateRecommendations } from './generateRecommendations.js';

function uniqueEvidence(references) {
  const byId = new Map();
  references.forEach((reference) => {
    if (reference?.id && !byId.has(reference.id)) byId.set(reference.id, reference);
  });
  return [...byId.values()];
}

/** Coordinates the Phase 1 repositories into one issue-view briefing. */
export async function buildIssueBriefing({ issueContext, repositories, generatedAt } = {}) {
  const context = normalizeIssueContext(issueContext);
  if (!repositories?.issueRepository || typeof repositories.issueRepository.getForIssue !== 'function') {
    const error = new Error('The Jira issue repository is unavailable.');
    error.code = 'REPOSITORY_UNAVAILABLE';
    throw error;
  }

  const issueData = await repositories.issueRepository.getForIssue(context);
  const relatedWork = issueData.relatedWork;
  const historicalDecisions = [];
  const risks = [];
  const recommendations = generateRecommendations({ issueContext: context, relatedWork, historicalDecisions, risks });
  const evidence = uniqueEvidence([
    ...issueData.evidence,
    ...relatedWork.flatMap((item) => item.evidenceReferences),
    ...historicalDecisions.flatMap((decision) => decision.evidenceReferences),
    ...risks.flatMap((risk) => risk.evidenceReferences),
    ...recommendations.flatMap((recommendation) => recommendation.evidenceReferences),
  ]);

  return new ContextBriefing({
    issueContext: issueData.issueContext,
    relatedWork,
    historicalDecisions,
    risks,
    recommendations,
    evidence,
    coverage: issueData.coverage,
    generatedAt,
    isMockData: false,
  });
}
