import { ContextBriefing } from '../../domain/models/ContextBriefing.js';
import { EvidenceReference } from '../../domain/models/EvidenceReference.js';
import { IssueContext } from '../../domain/models/IssueContext.js';
import { normalizeIssueContext } from '../normalize-issue-context.js';
import { generateRecommendations } from './generateRecommendations.js';
import { generateExecutiveBrief } from './generateExecutiveBrief.js';
import { resolveExecutiveNarrative } from './resolveExecutiveNarrative.js';
import { BRIEFING_LIMITS, truncateBriefingText } from '../../shared/briefing-limits.js';
import { getHistoricalDecisions } from './getHistoricalDecisions.js';
import { generateRiskSignals } from './generateRiskSignals.js';
import { RiskSignal } from '../../domain/models/RiskSignal.js';
import { logEvent } from '../../shared/logging.js';

function invalidRepositoryOutput() {
  const error = new Error('The Jira repository returned invalid briefing data.');
  error.code = 'INVALID_BRIEFING_DATA';
  return error;
}

function logTeamworkGraphBoundaryError(issueContext, siteId, error) {
  logEvent('teamworkGraph.error', {
    issueKey: issueContext?.issueKey ?? null,
    issueId: issueContext?.issueId ?? null,
    siteId: siteId ?? null,
    queryName: 'atlasmind_issueHierarchy',
    responseStatus: null,
    graphqlErrors: [],
    exceptionName: typeof error?.name === 'string' ? error.name.slice(0, 128) : 'Error',
    exceptionMessage: (error?.message === undefined ? String(error) : String(error.message)).slice(0, 1024),
    stage: 'briefing-validation',
  });
}

function boundedText(value, _field, markPartial, { optional = false, max = BRIEFING_LIMITS.textCharacters } = {}) {
  if (optional && (value === undefined || value === null)) return '';
  if (typeof value !== 'string') throw invalidRepositoryOutput();
  const bounded = truncateBriefingText(value, max);
  if (bounded.truncated) markPartial();
  return bounded.value;
}

function boundedIssueContext(value, markPartial) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidRepositoryOutput();
  return new IssueContext({
    issueKey: boundedText(value.issueKey, 'issue key', markPartial),
    issueId: value.issueId == null ? null : boundedText(value.issueId, 'issue ID', markPartial),
    projectKey: value.projectKey == null ? null : boundedText(value.projectKey, 'project key', markPartial),
    projectName: boundedText(value.projectName, 'project name', markPartial, { optional: true }),
    summary: boundedText(value.summary, 'issue summary', markPartial, { optional: true }),
    status: boundedText(value.status, 'issue status', markPartial, { optional: true }),
    issueType: boundedText(value.issueType, 'issue type', markPartial, { optional: true }),
    priority: boundedText(value.priority, 'issue priority', markPartial, { optional: true }),
    dueDate: value.dueDate == null
      ? null
      : boundedText(value.dueDate, 'issue due date', markPartial, { optional: true }) || null,
  });
}

function boundedEvidence(value, markPartial) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidRepositoryOutput();
  if (typeof value.sourceUrl !== 'string' || value.sourceUrl.length > BRIEFING_LIMITS.evidenceUrlCharacters) {
    throw invalidRepositoryOutput();
  }
  const sourceUrl = value.sourceUrl;
  return new EvidenceReference({
    id: boundedText(value.id, 'evidence ID', markPartial),
    label: boundedText(value.label, 'evidence label', markPartial),
    sourceUrl,
    source: value.source ?? 'jira',
    sourceType: boundedText(value.sourceType, 'evidence source type', markPartial, { optional: true }) || 'Jira issue',
    summary: boundedText(value.summary, 'evidence summary', markPartial, { optional: true }),
    relationship: boundedText(value.relationship, 'evidence relationship', markPartial, { optional: true }),
  });
}

function boundedRelatedWork(value, markPartial) {
  if (!Array.isArray(value)) throw invalidRepositoryOutput();
  if (value.length > BRIEFING_LIMITS.relatedWork) markPartial();

  return value.slice(0, BRIEFING_LIMITS.relatedWork).map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !Array.isArray(item.evidenceReferences)) {
      throw invalidRepositoryOutput();
    }
    if (item.evidenceReferences.length > BRIEFING_LIMITS.evidencePerRelatedWorkItem) markPartial();
    const source = item.source === undefined ? 'jira' : boundedText(item.source, 'relationship source', markPartial);
    const sources = item.sources === undefined ? [source] : item.sources;
    if (!Array.isArray(sources) || sources.length < 1 || sources.length > 2 ||
      !sources.every((value) => value === 'jira' || value === 'teamwork-graph')) {
      throw invalidRepositoryOutput();
    }
    return {
      id: boundedText(item.id, 'related issue ID', markPartial),
      title: boundedText(item.title, 'related issue title', markPartial),
      status: boundedText(item.status, 'related issue status', markPartial, { optional: true }),
      relationship: boundedText(item.relationship, 'issue relationship', markPartial, { optional: true }),
      relationshipKind: item.relationshipKind === undefined
        ? ''
        : boundedText(item.relationshipKind, 'issue relationship kind', markPartial),
      source,
      sources: [...new Set(sources)],
      summary: boundedText(item.summary, 'related issue summary', markPartial, { optional: true }),
      evidenceReferences: item.evidenceReferences
        .slice(0, BRIEFING_LIMITS.evidencePerRelatedWorkItem)
        .map((reference) => boundedEvidence(reference, markPartial)),
    };
  });
}

const GRAPH_COVERAGE_STATES = new Set([
  'not-configured', 'complete', 'partial', 'unavailable', 'empty-or-unreadable',
]);

function validatedGraphResult(value, markPartial) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.items) ||
    !value.coverage || typeof value.coverage !== 'object' || Array.isArray(value.coverage) ||
    !GRAPH_COVERAGE_STATES.has(value.coverage.state) || typeof value.coverage.isPartial !== 'boolean' ||
    !Number.isSafeInteger(value.coverage.pageCount) || value.coverage.pageCount < 0 ||
    value.coverage.pageCount > BRIEFING_LIMITS.teamworkGraphPages ||
    !Number.isSafeInteger(value.coverage.resultCount) || value.coverage.resultCount < 0 ||
    value.coverage.resultCount > BRIEFING_LIMITS.relatedWork || value.coverage.resultCount !== value.items.length) {
    throw invalidRepositoryOutput();
  }
  if (value.coverage.isPartial || ['unavailable', 'empty-or-unreadable'].includes(value.coverage.state)) markPartial();
  return { items: value.items, coverage: value.coverage };
}

function mergeRelatedWork(jiraItems, graphItems, markPartial) {
  const merged = [...jiraItems];
  const byId = new Map(merged.map((item, index) => [item.id.toUpperCase(), index]));

  for (const graphItem of graphItems) {
    const normalizedId = graphItem.id.toUpperCase();
    const existingIndex = byId.get(normalizedId);
    if (existingIndex !== undefined) {
      const jiraItem = merged[existingIndex];
      merged[existingIndex] = {
        ...jiraItem,
        relationship: graphItem.relationship,
        relationshipKind: graphItem.relationshipKind,
        source: 'teamwork-graph',
        sources: [...new Set([...(jiraItem.sources ?? ['jira']), ...(graphItem.sources ?? ['teamwork-graph'])])],
        evidenceReferences: graphItem.evidenceReferences,
      };
      continue;
    }
    if (merged.length >= BRIEFING_LIMITS.relatedWork) {
      markPartial();
      continue;
    }
    byId.set(normalizedId, merged.length);
    merged.push(graphItem);
  }
  return merged;
}

/** Coordinates the Phase 1 repositories into one issue-view briefing. */
export async function buildIssueBriefing({ issueContext, repositories, generatedAt, siteId, narrativeProviders } = {}) {
  const context = normalizeIssueContext(issueContext);
  if (!repositories?.issueRepository || typeof repositories.issueRepository.getForIssue !== 'function') {
    const error = new Error('The Jira issue repository is unavailable.');
    error.code = 'REPOSITORY_UNAVAILABLE';
    throw error;
  }

  const issueData = await repositories.issueRepository.getForIssue(context);
  if (!issueData || typeof issueData !== 'object' || Array.isArray(issueData) || !Array.isArray(issueData.evidence)) {
    throw invalidRepositoryOutput();
  }

  let coveragePartial = issueData.coverage?.isPartial === true;
  const markPartial = () => { coveragePartial = true; };
  const resultIssueContext = boundedIssueContext(issueData.issueContext, markPartial);
  const jiraRelatedWork = boundedRelatedWork(issueData.relatedWork, markPartial);
  if (issueData.descriptionCharacterCount !== undefined &&
    (!Number.isSafeInteger(issueData.descriptionCharacterCount) || issueData.descriptionCharacterCount < 0 ||
      issueData.descriptionCharacterCount > 100)) {
    throw invalidRepositoryOutput();
  }
  if (issueData.relatedWorkCount !== undefined &&
    (!Number.isSafeInteger(issueData.relatedWorkCount) || issueData.relatedWorkCount < 0)) {
    throw invalidRepositoryOutput();
  }
  const relatedWorkCount = issueData.relatedWorkCount ?? issueData.relatedWork.length;
  let graphResult = {
    items: [],
    coverage: { state: 'not-configured', isPartial: false, pageCount: 0, resultCount: 0, pageLimit: BRIEFING_LIMITS.teamworkGraphPages },
  };
  if (repositories.teamworkGraphRepository && typeof repositories.teamworkGraphRepository.findForIssue === 'function') {
    try {
      const rawGraphResult = await repositories.teamworkGraphRepository.findForIssue({
        issueContext: resultIssueContext,
        siteId,
        sourceIssueUrl: issueData.evidence[0]?.sourceUrl,
      });
      graphResult = validatedGraphResult(rawGraphResult, markPartial);
    } catch (error) {
      logTeamworkGraphBoundaryError(resultIssueContext, siteId, error);
      // Graph is optional enrichment. Keep the Jira issue briefing available
      // and make the failed source visible through coverage metadata.
      graphResult = {
        items: [],
        coverage: { state: 'unavailable', isPartial: true, pageCount: 0, resultCount: 0, pageLimit: BRIEFING_LIMITS.teamworkGraphPages },
      };
      markPartial();
    }
  }
  let boundedGraphItems = [];
  try {
    boundedGraphItems = boundedRelatedWork(graphResult.items, markPartial);
  } catch (error) {
    logTeamworkGraphBoundaryError(resultIssueContext, siteId, error);
    graphResult = {
      items: [],
      coverage: { state: 'unavailable', isPartial: true, pageCount: 0, resultCount: 0, pageLimit: BRIEFING_LIMITS.teamworkGraphPages },
    };
    markPartial();
  }
  let graphMergeLimitReached = false;
  const markGraphMergePartial = () => {
    graphMergeLimitReached = true;
    markPartial();
  };
  const relatedWork = mergeRelatedWork(jiraRelatedWork, boundedGraphItems, markGraphMergePartial);
  const mergedRelatedWorkCount = Math.max(
    relatedWorkCount,
    relatedWork.length + (graphResult.coverage.state === 'partial' || graphMergeLimitReached ? 1 : 0),
  );
  const historicalResult = await getHistoricalDecisions({
    issueData,
    siteId,
    decisionRepository: repositories.decisionRepository,
    associationRepository: repositories.associationRepository ?? repositories.decisionRepository?.associationRepository,
    issueRepository: repositories.issueRepository,
  });
  const historicalDecisions = historicalResult.items.slice(0, BRIEFING_LIMITS.relatedWork).map((item) => ({
    ...item,
    title: boundedText(item.title, 'historical decision title', markPartial),
    decision: boundedText(item.decision, 'historical decision statement', markPartial),
    status: boundedText(item.status, 'historical decision status', markPartial),
    decidedAt: boundedText(item.decidedAt, 'decision creation time', markPartial),
    evidenceReferences: item.evidenceReferences.slice(0, 1).map((reference) => boundedEvidence(reference, markPartial)),
  }));
  if (historicalResult.coverage.isPartial) markPartial();
  const generatedRiskSignals = generateRiskSignals({
    relatedWork,
    relatedWorkCount: mergedRelatedWorkCount,
    historicalDecisions,
    historicalDecisionCoverage: historicalResult.coverage,
    descriptionCharacterCount: issueData.descriptionCharacterCount ?? 0,
    currentIssueEvidence: issueData.evidence.slice(0, 1),
    currentIssue: { status: resultIssueContext.status, dueDate: resultIssueContext.dueDate },
    now: generatedAt,
  });
  if (generatedRiskSignals.length > BRIEFING_LIMITS.riskSignals) markPartial();
  const risks = generatedRiskSignals.slice(0, BRIEFING_LIMITS.riskSignals).map((risk) => new RiskSignal({
    ...risk,
    title: boundedText(risk.title, 'risk title', markPartial),
    rationale: boundedText(risk.rationale, 'risk rationale', markPartial),
    evidence: risk.evidence.slice(0, BRIEFING_LIMITS.evidencePerRiskSignal)
      .map((reference) => boundedEvidence(reference, markPartial)),
  }));
  const rawRecommendations = generateRecommendations({ issueContext: context, relatedWork, historicalDecisions, risks });
  if (rawRecommendations.length > BRIEFING_LIMITS.recommendations) markPartial();
  const recommendations = rawRecommendations.slice(0, BRIEFING_LIMITS.recommendations).map((item) => {
    if (!Array.isArray(item.evidenceReferences)) throw invalidRepositoryOutput();
    if (item.evidenceReferences.length > BRIEFING_LIMITS.evidencePerRecommendation) markPartial();
    return {
      ...item,
      id: boundedText(item.id, 'recommendation ID', markPartial),
      title: boundedText(item.title, 'recommendation title', markPartial),
      rationale: boundedText(item.rationale, 'recommendation rationale', markPartial),
      ownerTeam: boundedText(item.ownerTeam, 'recommendation owner', markPartial, { optional: true }),
      priority: boundedText(item.priority, 'recommendation priority', markPartial, { optional: true }),
      evidenceReferences: item.evidenceReferences
        .slice(0, BRIEFING_LIMITS.evidencePerRecommendation)
        .map((reference) => boundedEvidence(reference, markPartial)),
    };
  });

  const executiveBrief = generateExecutiveBrief({
    issueContext: resultIssueContext,
    relatedWork,
    historicalDecisions,
    risks,
    recommendations,
  });

  // The narrative is derived from outputs that already exist. It is strictly
  // additive: the resolver tries the configured providers (for example the Forge
  // LLM) and always keeps the deterministic generator as its fallback, so the
  // briefing is returned without a narrative only if every provider fails. The
  // panel — and the Executive Brief above it — keep rendering either way.
  const executiveNarrative = await resolveExecutiveNarrative({
    providers: narrativeProviders,
    request: {
      issueContext: resultIssueContext,
      executiveBrief,
      risks,
      relatedWork,
      historicalDecisions,
      recommendations,
    },
  });

  const evidenceById = new Map();
  const addEvidence = (item) => {
    const reference = boundedEvidence(item, markPartial);
    if (evidenceById.has(reference.id)) return;
    if (evidenceById.size === BRIEFING_LIMITS.evidenceReferences) {
      markPartial();
      return;
    }
    evidenceById.set(reference.id, reference);
  };

  if (issueData.evidence.length > BRIEFING_LIMITS.evidenceReferences) markPartial();
  const evidenceInputLimit = Math.min(issueData.evidence.length, BRIEFING_LIMITS.evidenceReferences + 1);
  for (let index = 0; index < evidenceInputLimit; index += 1) addEvidence(issueData.evidence[index]);
  relatedWork.forEach((item) => item.evidenceReferences.forEach(addEvidence));
  recommendations.forEach((item) => item.evidenceReferences.forEach(addEvidence));
  const evidence = [...evidenceById.values()];

  const rawCoverage = issueData.coverage ?? {};
  if (typeof rawCoverage !== 'object' || Array.isArray(rawCoverage) ||
    (rawCoverage.isPartial !== undefined && typeof rawCoverage.isPartial !== 'boolean')) {
    throw invalidRepositoryOutput();
  }
  const boundedGeneratedAt = generatedAt === undefined
    ? undefined
    : boundedText(generatedAt, 'generation timestamp', markPartial);
  const coverageSource = graphResult.coverage.state === 'not-configured'
    ? rawCoverage.source ?? 'Jira'
    : 'Jira + Teamwork Graph';
  const coverage = {
    source: boundedText(coverageSource, 'coverage source', markPartial),
    isPartial: coveragePartial,
    relatedWorkLimit: BRIEFING_LIMITS.relatedWork,
    issueLinkTraversalLimit: BRIEFING_LIMITS.jiraIssueLinksToInspect,
    teamworkGraph: {
      state: graphResult.coverage.state,
      isPartial: graphResult.coverage.isPartial,
      pageCount: graphResult.coverage.pageCount,
      resultCount: graphResult.coverage.resultCount,
      pageLimit: BRIEFING_LIMITS.teamworkGraphPages,
    },
    historicalDecisions: historicalResult.coverage,
  };
  coverage.isPartial = coveragePartial;

  return new ContextBriefing({
    issueContext: resultIssueContext,
    relatedWork,
    historicalDecisions,
    risks,
    recommendations,
    evidence,
    coverage,
    generatedAt: boundedGeneratedAt,
    isMockData: false,
    executiveBrief,
    executiveNarrative,
  });
}
