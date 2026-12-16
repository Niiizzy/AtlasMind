import { appError } from '../../shared/errors.js';
import { assertBriefingWithinBounds, BRIEFING_LIMITS } from '../../shared/briefing-limits.js';
import { RiskSignal } from './RiskSignal.js';
import { ExecutiveBrief } from './ExecutiveBrief.js';
import { ExecutiveNarrative } from './ExecutiveNarrative.js';

const REQUIRED_LISTS = ['relatedWork', 'historicalDecisions', 'risks', 'recommendations', 'evidence'];

export class ContextBriefing {
  constructor({ issueContext, relatedWork, historicalDecisions, risks, recommendations, evidence, coverage = { source: 'Jira', isPartial: false }, generatedAt = new Date().toISOString(), isMockData = false, executiveBrief, executiveNarrative } = {}) {
    const sections = { relatedWork, historicalDecisions, risks, recommendations, evidence };
    const listsAreValid = REQUIRED_LISTS.every((key) => Array.isArray(sections[key]));
    if (!issueContext?.issueKey || !listsAreValid || !coverage || typeof coverage !== 'object' || Array.isArray(coverage)) {
      throw appError('INVALID_BRIEFING_DATA', 'Context briefing is missing its issue context or one of its required sections.');
    }
    if (
      relatedWork.length > BRIEFING_LIMITS.relatedWork ||
      historicalDecisions.length > BRIEFING_LIMITS.relatedWork ||
      risks.length > BRIEFING_LIMITS.riskSignals ||
      recommendations.length > BRIEFING_LIMITS.recommendations ||
      evidence.length > BRIEFING_LIMITS.evidenceReferences ||
      !relatedWork.every((item) => Array.isArray(item?.evidenceReferences) &&
        item.evidenceReferences.length <= BRIEFING_LIMITS.evidencePerRelatedWorkItem) ||
      !recommendations.every((item) => Array.isArray(item?.evidenceReferences) &&
        item.evidenceReferences.length <= BRIEFING_LIMITS.evidencePerRecommendation) ||
      !risks.every((risk) => risk instanceof RiskSignal && Array.isArray(risk.evidence) &&
        risk.evidence.length <= BRIEFING_LIMITS.evidencePerRiskSignal) ||
      !relatedWork.every((item) => (item?.source === undefined || ['jira', 'teamwork-graph'].includes(item.source)) &&
        (item.sources === undefined || (Array.isArray(item.sources) && item.sources.length >= 1 &&
          item.sources.length <= 2 && item.sources.every((source) => ['jira', 'teamwork-graph'].includes(source)))) &&
        (item.relationshipKind === '' || item.relationshipKind === undefined ||
          ['BLOCKED_BY', 'BLOCKS', 'PARENT', 'CHILD', 'LINKED'].includes(item.relationshipKind))) ||
      (coverage.teamworkGraph !== undefined && (!coverage.teamworkGraph ||
        typeof coverage.teamworkGraph !== 'object' || Array.isArray(coverage.teamworkGraph) ||
        !['not-configured', 'complete', 'partial', 'unavailable', 'empty-or-unreadable'].includes(coverage.teamworkGraph.state) ||
        typeof coverage.teamworkGraph.isPartial !== 'boolean' ||
        !Number.isSafeInteger(coverage.teamworkGraph.pageCount) ||
        coverage.teamworkGraph.pageCount < 0 ||
        coverage.teamworkGraph.pageCount > BRIEFING_LIMITS.teamworkGraphPages ||
        !Number.isSafeInteger(coverage.teamworkGraph.resultCount) ||
        coverage.teamworkGraph.resultCount < 0 ||
        coverage.teamworkGraph.resultCount > BRIEFING_LIMITS.relatedWork))
    ) {
      throw appError('INVALID_BRIEFING_DATA', 'Context briefing exceeds its supported section limits.');
    }
    // The Executive Brief is an optional, additive summary of the sections
    // above. When present it must be the validated domain model so the panel can
    // trust its derived counts and health tier.
    if (executiveBrief !== undefined && !(executiveBrief instanceof ExecutiveBrief)) {
      throw appError('INVALID_BRIEFING_DATA', 'Context briefing executive brief is malformed.');
    }
    // The Executive Narrative is likewise optional and additive — it is omitted
    // entirely when narrative generation fails, so the panel still renders.
    if (executiveNarrative !== undefined && !(executiveNarrative instanceof ExecutiveNarrative)) {
      throw appError('INVALID_BRIEFING_DATA', 'Context briefing executive narrative is malformed.');
    }

    const briefing = {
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
    };
    if (executiveBrief !== undefined) briefing.executiveBrief = executiveBrief;
    if (executiveNarrative !== undefined) briefing.executiveNarrative = executiveNarrative;
    assertBriefingWithinBounds(briefing);
    Object.assign(this, briefing);
  }
}
