import { appError } from '../../shared/errors.js';

const REQUIRED_LISTS = ['relatedWork', 'historicalDecisions', 'risks', 'recommendations', 'evidence'];

export class ContextBriefing {
  constructor({ issueContext, relatedWork, historicalDecisions, risks, recommendations, evidence, coverage = { source: 'Jira', isPartial: false }, generatedAt = new Date().toISOString(), isMockData = false } = {}) {
    const listsAreValid = REQUIRED_LISTS.every((key) => Array.isArray({ relatedWork, historicalDecisions, risks, recommendations, evidence }[key]));
    if (!issueContext?.issueKey || !listsAreValid) {
      throw appError('INVALID_BRIEFING_DATA', 'Context briefing is missing its issue context or one of its required sections.');
    }

    Object.assign(this, {
      issueContext,
      projectName: issueContext.projectName,
      relatedWork,
      historicalDecisions,
      risks,
      recommendations,
      evidence,
      coverage,
      generatedAt,
      isMockData,
    });
  }
}
