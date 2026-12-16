import { ExecutiveBrief, EXECUTIVE_BRIEF_FALLBACKS } from '../../domain/models/ExecutiveBrief.js';

/**
 * Risk categories that describe a problem with this issue's own delivery
 * schedule. They are produced by the Risk Engine, so the Executive Brief reuses
 * existing schedule intelligence instead of recomputing due-date maths.
 */
const SCHEDULE_RISK_CATEGORIES = Object.freeze(['overdue', 'imminent-deadline', 'blocked-near-deadline']);

/** Risk categories that represent a blocking dependency this issue depends on. */
const BLOCKING_DEPENDENCY_CATEGORIES = Object.freeze(['blocked-work', 'blocked-near-deadline']);

/** Risk categories that represent an unresolved (non-blocking) dependency. */
const UNRESOLVED_DEPENDENCY_CATEGORIES = Object.freeze(['dependency', 'dependency-deadline']);

/** Teamwork Graph relationship kinds that mean "this work is blocked". */
const BLOCKING_RELATIONSHIP_KINDS = Object.freeze(['BLOCKED_BY', 'BLOCKS']);

/**
 * Every risk category that describes a dependency relationship. The Risk Engine
 * emits dependency signals with HIGH severity, so they are recognised by
 * category here: a blocking dependency is a HIGH-tier concern while an
 * unresolved (non-blocking) dependency is a MEDIUM-tier one.
 */
const DEPENDENCY_FAMILY_CATEGORIES = Object.freeze([
  'blocked-work', 'blocked-near-deadline', 'dependency', 'dependency-deadline',
]);

/** Reads a risk's category, tolerating both RiskSignal models and raw fixtures. */
function categoryOf(risk) {
  return typeof risk?.category === 'string' ? risk.category : '';
}

function hasAnyCategory(risks, categories) {
  return risks.some((risk) => categories.includes(categoryOf(risk)));
}

function hasSeverity(risks, severity) {
  return risks.some((risk) => String(risk?.severity ?? '').toUpperCase() === severity);
}

/** A "critical" risk: a HIGH-severity signal outside the dependency family. */
function hasCriticalRisk(risks) {
  return risks.some((risk) => String(risk?.severity ?? '').toUpperCase() === 'HIGH' &&
    !DEPENDENCY_FAMILY_CATEGORIES.includes(categoryOf(risk)));
}

function hasBlockingRelationship(relatedWork) {
  return relatedWork.some((item) => BLOCKING_RELATIONSHIP_KINDS.includes(item?.relationshipKind));
}

/**
 * Deterministic project health derived from signals the Risk Engine already
 * produced. The rules are fixed and explainable:
 *   HIGH   - a blocking dependency, a critical risk, or schedule risk
 *   MEDIUM - an unresolved dependency or a warning-level risk
 *   LOW    - otherwise
 *
 * Dependency risk categories are classified by category rather than severity so
 * the "blocking" (HIGH) and "unresolved" (MEDIUM) rules stay distinct even
 * though the Risk Engine marks both as HIGH.
 */
function deriveProjectHealth({ relatedWork, risks }) {
  const hasBlockingDependency = hasAnyCategory(risks, BLOCKING_DEPENDENCY_CATEGORIES) ||
    hasBlockingRelationship(relatedWork);
  const scheduleIndicatesRisk = hasAnyCategory(risks, SCHEDULE_RISK_CATEGORIES);
  if (hasBlockingDependency || hasCriticalRisk(risks) || scheduleIndicatesRisk) return 'HIGH RISK';

  const hasUnresolvedDependency = hasAnyCategory(risks, UNRESOLVED_DEPENDENCY_CATEGORIES);
  const hasWarningRisk = hasSeverity(risks, 'MEDIUM');
  if (hasUnresolvedDependency || hasWarningRisk) return 'MEDIUM RISK';

  return 'LOW RISK';
}

/**
 * Deterministic schedule status derived from the Jira due date plus the
 * schedule signals the Risk Engine already computed. `UNKNOWN` is the fallback
 * when the due date cannot be determined at all.
 */
function deriveScheduleStatus({ issueContext, risks }) {
  if (!issueContext || !Object.hasOwn(issueContext, 'dueDate')) {
    return EXECUTIVE_BRIEF_FALLBACKS.scheduleStatus;
  }
  if (issueContext.dueDate === null || issueContext.dueDate === '') return 'NO DUE DATE';
  return hasAnyCategory(risks, SCHEDULE_RISK_CATEGORIES) ? 'AT RISK' : 'ON TRACK';
}

/** The highest-priority Recommendation Intelligence v2 action, or a safe fallback. */
function deriveNextAction(recommendations) {
  const top = recommendations[0];
  return typeof top?.title === 'string' && top.title.trim()
    ? top.title
    : EXECUTIVE_BRIEF_FALLBACKS.recommendedNextAction;
}

/**
 * Builds the five-second Executive Brief from the outputs AtlasMind already
 * produces: risk signals, related work, historical decisions, and
 * Recommendation Intelligence v2. It introduces no new intelligence — health,
 * schedule status, and the next action are all derived deterministically from
 * existing results, so the panel needs no extra repository round-trips.
 */
export function generateExecutiveBrief({
  issueContext,
  relatedWork = [],
  historicalDecisions = [],
  risks = [],
  recommendations = [],
} = {}) {
  const safeRelatedWork = Array.isArray(relatedWork) ? relatedWork : [];
  const safeDecisions = Array.isArray(historicalDecisions) ? historicalDecisions : [];
  const safeRisks = Array.isArray(risks) ? risks : [];
  const safeRecommendations = Array.isArray(recommendations) ? recommendations : [];

  return new ExecutiveBrief({
    projectHealth: deriveProjectHealth({ relatedWork: safeRelatedWork, risks: safeRisks }),
    dependencyCount: safeRelatedWork.length,
    historicalDecisionCount: safeDecisions.length,
    scheduleStatus: deriveScheduleStatus({ issueContext, risks: safeRisks }),
    recommendedNextAction: deriveNextAction(safeRecommendations),
  });
}
