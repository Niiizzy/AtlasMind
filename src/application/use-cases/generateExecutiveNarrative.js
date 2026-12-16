import { ExecutiveNarrative, EXECUTIVE_NARRATIVE_LIMITS } from '../../domain/models/ExecutiveNarrative.js';
import { EXECUTIVE_BRIEF_FALLBACKS } from '../../domain/models/ExecutiveBrief.js';

/**
 * Severity ordering used to pick the "most important" risk when the narrative
 * has to choose one. It mirrors the Risk Signal severity vocabulary.
 */
const SEVERITY_RANK = Object.freeze({ HIGH: 3, MEDIUM: 2, LOW: 1 });

/**
 * Tie-breaker so a dependency-related risk is preferred over other risks of the
 * same severity — dependencies are the most actionable executive signal.
 */
const CATEGORY_PRIORITY = Object.freeze({
  'blocked-work': 5,
  dependency: 4,
  'blocked-near-deadline': 4,
  'dependency-deadline': 4,
  overdue: 3,
  'imminent-deadline': 3,
  'decision-gap': 2,
  requirements: 2,
  coordination: 2,
  'missing-due-date': 1,
});

/**
 * Plain-language phrasing for each risk category. The narrative reuses the risk
 * category the Risk Engine already produced; only the wording is new.
 */
const RISK_PHRASES = Object.freeze({
  'blocked-work': 'a blocking dependency is preventing dependent work from proceeding',
  'blocked-near-deadline': 'a blocking dependency is putting the near-term deadline at risk',
  dependency: 'unresolved linked dependencies could affect delivery',
  'dependency-deadline': 'linked work is already past its due date',
  overdue: 'this issue is already past its due date',
  'imminent-deadline': 'this issue is approaching its due date',
  'missing-due-date': 'this issue has no due date to track delivery against',
  'decision-gap': 'a required historical decision has not been recorded',
  requirements: 'the issue description is too thin to confirm requirements',
  coordination: 'the volume of linked work requires additional coordination',
});

/** Strips punctuation that would confuse sentence counting, and trims. */
function cleanFragment(value) {
  return typeof value === 'string' ? value.replace(/[.!?]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

/** Truncates a fragment so a single embedded value can never blow the budget. */
function boundFragment(value, max) {
  const text = cleanFragment(value);
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function categoryOf(risk) {
  return typeof risk?.category === 'string' ? risk.category : '';
}

function severityOf(risk) {
  return String(risk?.severity ?? '').toUpperCase();
}

function lowerFirst(value) {
  return value ? `${value.charAt(0).toLowerCase()}${value.slice(1)}` : value;
}

/** Picks the most important risk: highest severity, then dependency-first. */
function mostImportantRisk(risks) {
  return risks.reduce((best, risk) => {
    if (!best) return risk;
    const severityDelta = (SEVERITY_RANK[severityOf(risk)] ?? 0) - (SEVERITY_RANK[severityOf(best)] ?? 0);
    if (severityDelta !== 0) return severityDelta > 0 ? risk : best;
    const priorityDelta = (CATEGORY_PRIORITY[categoryOf(risk)] ?? 0) - (CATEGORY_PRIORITY[categoryOf(best)] ?? 0);
    if (priorityDelta !== 0) return priorityDelta > 0 ? risk : best;
    return best;
  }, null);
}

/** Sentence 1: the current project status. */
function statusSentence({ issueContext, executiveBrief }) {
  const reference = cleanFragment(issueContext?.issueKey) || 'this issue';
  const status = cleanFragment(issueContext?.status);
  const suffix = status ? `, which is currently ${status}` : '';
  const health = executiveBrief?.projectHealth;

  if (health === 'HIGH RISK') return `AtlasMind identified elevated delivery risk for ${reference}${suffix}.`;
  if (health === 'MEDIUM RISK') return `AtlasMind identified moderate delivery risk for ${reference}${suffix}.`;
  if (health === 'LOW RISK') return `AtlasMind found no significant delivery risk for ${reference}${suffix}.`;
  return `AtlasMind reviewed the available Jira context for ${reference}${suffix}.`;
}

/** Sentence 2: the most important risk or dependency signal. */
function riskSentence({ risks, relatedWork, executiveBrief }) {
  const top = mostImportantRisk(risks);
  if (top) {
    const phrase = RISK_PHRASES[categoryOf(top)];
    if (phrase) return `The primary concern is that ${phrase}.`;
    const title = boundFragment(top.title, 80);
    if (title) return `The most significant identified risk is ${lowerFirst(title)}.`;
  }

  const dependencyCount = Number.isSafeInteger(executiveBrief?.dependencyCount)
    ? executiveBrief.dependencyCount
    : relatedWork.length;
  if (dependencyCount > 0) {
    const noun = dependencyCount === 1 ? 'work item represents' : 'work items represent';
    return `${dependencyCount} linked ${noun} a dependency signal to review.`;
  }

  return 'No material risks or dependency signals were detected.';
}

/** Optional sentence: the historical decision context, when any exists. */
function decisionSentence({ historicalDecisions, executiveBrief }) {
  const count = Number.isSafeInteger(executiveBrief?.historicalDecisionCount)
    ? executiveBrief.historicalDecisionCount
    : historicalDecisions.length;
  if (count <= 0) return '';
  return `${count} related historical ${count === 1 ? 'decision provides' : 'decisions provide'} context for this issue.`;
}

/** Sentence 3: the recommended next action, taken from the existing ranking. */
function actionSentence({ recommendations, executiveBrief }) {
  const action = cleanFragment(executiveBrief?.recommendedNextAction) ||
    cleanFragment(recommendations[0]?.title);
  if (!action || action === cleanFragment(EXECUTIVE_BRIEF_FALLBACKS.recommendedNextAction)) {
    return 'No immediate next action is recommended from the available Jira context.';
  }
  return `The recommended next action is to ${lowerFirst(boundFragment(action, 200))}.`;
}

/** Joins sentences in order, skipping any that would exceed the character budget. */
function assembleWithinBudget(sentences, maxCharacters) {
  const kept = [];
  let length = 0;
  for (const sentence of sentences) {
    if (!sentence) continue;
    const addition = kept.length ? sentence.length + 1 : sentence.length;
    if (length + addition > maxCharacters) continue;
    kept.push(sentence);
    length += addition;
  }
  return kept.join(' ');
}

/**
 * Builds the Executive Narrative from outputs AtlasMind already produces. It is
 * fully deterministic (no LLM provider exists in AtlasMind, and none is
 * introduced): the narrative is assembled from fixed templates over the
 * Executive Brief, the top risk, the decision context, and the top
 * recommendation. It adds no new intelligence of its own.
 */
export function generateExecutiveNarrative({
  issueContext,
  executiveBrief,
  risks = [],
  relatedWork = [],
  historicalDecisions = [],
  recommendations = [],
} = {}) {
  const safeRisks = Array.isArray(risks) ? risks : [];
  const safeRelatedWork = Array.isArray(relatedWork) ? relatedWork : [];
  const safeDecisions = Array.isArray(historicalDecisions) ? historicalDecisions : [];
  const safeRecommendations = Array.isArray(recommendations) ? recommendations : [];

  const sentences = [
    statusSentence({ issueContext, executiveBrief }),
    riskSentence({ risks: safeRisks, relatedWork: safeRelatedWork, executiveBrief }),
    decisionSentence({ historicalDecisions: safeDecisions, executiveBrief }),
    actionSentence({ recommendations: safeRecommendations, executiveBrief }),
  ];

  return new ExecutiveNarrative({
    text: assembleWithinBudget(sentences, EXECUTIVE_NARRATIVE_LIMITS.maxCharacters),
  });
}
