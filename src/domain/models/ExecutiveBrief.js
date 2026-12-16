import { appError } from '../../shared/errors.js';
import { BRIEFING_LIMITS } from '../../shared/briefing-limits.js';

/** Project health tiers shown at the top of the AtlasMind issue panel. */
export const EXECUTIVE_HEALTH_LEVELS = Object.freeze(['HIGH RISK', 'MEDIUM RISK', 'LOW RISK']);

/** Schedule status values for the current Jira issue. */
export const EXECUTIVE_SCHEDULE_STATUSES = Object.freeze(['ON TRACK', 'AT RISK', 'NO DUE DATE', 'UNKNOWN']);

/**
 * Fallback values used when a section cannot be determined from the briefing.
 * Keeping them here means the domain, use case, and UI agree on one wording.
 */
export const EXECUTIVE_BRIEF_FALLBACKS = Object.freeze({
  projectHealth: 'LOW RISK',
  scheduleStatus: 'UNKNOWN',
  recommendedNextAction: 'No recommendation available',
});

/**
 * The deterministic, five-second summary shown above every other AtlasMind
 * section. The model only validates and holds values; all calculation lives in
 * the `generateExecutiveBrief` use case so the UI stays presentation-only.
 */
export class ExecutiveBrief {
  constructor({
    projectHealth,
    dependencyCount = 0,
    historicalDecisionCount = 0,
    scheduleStatus,
    recommendedNextAction,
  } = {}) {
    if (!EXECUTIVE_HEALTH_LEVELS.includes(projectHealth)) {
      throw appError('INVALID_EXECUTIVE_BRIEF', 'An executive brief requires a supported project health value.');
    }
    if (!EXECUTIVE_SCHEDULE_STATUSES.includes(scheduleStatus)) {
      throw appError('INVALID_EXECUTIVE_BRIEF', 'An executive brief requires a supported schedule status value.');
    }
    if (!Number.isSafeInteger(dependencyCount) || dependencyCount < 0) {
      throw appError('INVALID_EXECUTIVE_BRIEF', 'An executive brief requires a non-negative dependency count.');
    }
    if (!Number.isSafeInteger(historicalDecisionCount) || historicalDecisionCount < 0) {
      throw appError('INVALID_EXECUTIVE_BRIEF', 'An executive brief requires a non-negative historical decision count.');
    }
    if (typeof recommendedNextAction !== 'string' || !recommendedNextAction.trim() ||
      recommendedNextAction.length > BRIEFING_LIMITS.textCharacters) {
      throw appError('INVALID_EXECUTIVE_BRIEF', 'An executive brief requires a bounded recommended next action.');
    }

    Object.assign(this, {
      projectHealth,
      dependencyCount,
      historicalDecisionCount,
      scheduleStatus,
      recommendedNextAction,
    });
  }
}
