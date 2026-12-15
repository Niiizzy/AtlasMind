import { appError } from './errors.js';

/**
 * These limits define the maximum shape of the Phase 1 Jira briefing. Keeping
 * them in one place makes the adapter, application use case, and final domain
 * response agree on the same budget.
 */
export const BRIEFING_LIMITS = Object.freeze({
  jiraIssueLinksToInspect: 50,
  teamworkGraphPages: 5,
  relatedWork: 10,
  evidenceReferences: 11, // The current issue plus one source for each linked issue.
  // Recommendation Intelligence v2 surfaces one recommendation per priority
  // signal (blocked, overdue, missing due date, dependency, decision gap), so
  // the budget must be able to hold all five.
  recommendations: 5,
  riskSignals: 10,
  evidencePerRelatedWorkItem: 1,
  evidencePerRecommendation: 3,
  evidencePerRiskSignal: 3,
  textCharacters: 512,
  evidenceUrlCharacters: 2048,
  serializedBytes: 64 * 1024,
  objectNodes: 1000,
  objectProperties: 32,
});

export function truncateBriefingText(value, maxCharacters = BRIEFING_LIMITS.textCharacters) {
  if (typeof value !== 'string') {
    throw appError('INVALID_BRIEFING_DATA', 'Briefing text fields must be strings.');
  }
  if (value.length <= maxCharacters) return { value, truncated: false };
  return { value: `${value.slice(0, maxCharacters - 1)}…`, truncated: true };
}

/** Validates the final serializable response so alternate repository adapters cannot bypass limits. */
export function assertBriefingWithinBounds(briefing) {
  const arrayLimits = {
    relatedWork: BRIEFING_LIMITS.relatedWork,
    historicalDecisions: BRIEFING_LIMITS.relatedWork,
    risks: BRIEFING_LIMITS.riskSignals,
    recommendations: BRIEFING_LIMITS.recommendations,
    evidence: BRIEFING_LIMITS.evidenceReferences,
    evidenceReferences: BRIEFING_LIMITS.evidenceReferences,
  };
  const pending = [{ value: briefing, key: 'briefing', depth: 0 }];
  const activePath = new WeakSet();
  let visitedCount = 0;

  while (pending.length) {
    const current = pending.pop();
    if (current.exit) {
      activePath.delete(current.value);
      continue;
    }
    const value = current.value;
    visitedCount += 1;
    if (visitedCount > BRIEFING_LIMITS.objectNodes || current.depth > 8) {
      throw appError('INVALID_BRIEFING_DATA', 'Briefing structure exceeds its supported bounds.');
    }

    if (typeof value === 'string') {
      const maxCharacters = current.key === 'sourceUrl'
        ? BRIEFING_LIMITS.evidenceUrlCharacters
        : BRIEFING_LIMITS.textCharacters;
      if (value.length > maxCharacters) {
        throw appError('INVALID_BRIEFING_DATA', 'Briefing text exceeds its supported bounds.');
      }
      continue;
    }
    if (value === null || typeof value === 'boolean') continue;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        throw appError('INVALID_BRIEFING_DATA', 'Briefing contains a non-finite number.');
      }
      continue;
    }
    if (!value || typeof value !== 'object') {
      throw appError('INVALID_BRIEFING_DATA', 'Briefing contains a non-serializable value.');
    }
    if (activePath.has(value)) {
      throw appError('INVALID_BRIEFING_DATA', 'Briefing contains a cyclic object.');
    }
    activePath.add(value);
    pending.push({ value, exit: true, depth: current.depth });

    if (Array.isArray(value)) {
      const maxItems = arrayLimits[current.key] ?? BRIEFING_LIMITS.evidenceReferences;
      if (value.length > maxItems) {
        throw appError('INVALID_BRIEFING_DATA', 'Briefing section exceeds its supported item limit.');
      }
      value.forEach((item) => pending.push({ value: item, key: 'item', depth: current.depth + 1 }));
      continue;
    }

    let propertyCount = 0;
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      propertyCount += 1;
      if (propertyCount > BRIEFING_LIMITS.objectProperties) {
        throw appError('INVALID_BRIEFING_DATA', 'Briefing object exceeds its supported field limit.');
      }
      pending.push({ value: value[key], key, depth: current.depth + 1 });
    }
  }

  let serialized;
  try {
    serialized = JSON.stringify(briefing);
  } catch {
    throw appError('INVALID_BRIEFING_DATA', 'Briefing could not be serialized.');
  }
  if (new TextEncoder().encode(serialized).byteLength > BRIEFING_LIMITS.serializedBytes) {
    throw appError('INVALID_BRIEFING_DATA', 'Briefing exceeds its supported response size.');
  }
}
