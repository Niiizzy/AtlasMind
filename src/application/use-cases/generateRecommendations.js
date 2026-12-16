import { Recommendation } from '../../domain/models/Recommendation.js';
import { BRIEFING_LIMITS } from '../../shared/briefing-limits.js';

const MAX_EVIDENCE = BRIEFING_LIMITS.evidencePerRecommendation;

/**
 * Deterministic recommendation rules.
 *
 * Each rule maps exactly one RiskSignal category to a single next action. The
 * Risk Engine already distils Teamwork Graph relationships, schedule signals,
 * and historical-decision coverage into those categories, so the rules stay
 * deterministic and need no AI or external service to run.
 *
 * Array order is the priority order required by Recommendation Intelligence v2:
 * blocked work, overdue work, dependency risk, requirements ambiguity, decision
 * gaps, missing due dates, then the remaining signals. Rules are evaluated in
 * this fixed order, so a given briefing always yields the same recommendations.
 *
 * Severity only labels a recommendation ("high"/"medium"/"low"); it never
 * changes this ordering. A lower-severity signal therefore cannot outrank a
 * higher-priority category — a LOW "no due date" never precedes a MEDIUM
 * requirements gap.
 */
const RECOMMENDATION_RULES = Object.freeze([
  // Priority 1: blocked work.
  {
    category: 'blocked-work',
    id: 'rec-unblock-dependent-work',
    title: 'Unblock dependent work',
    ownerTeam: 'Delivery team',
    action: 'Resolve the blocking dependency so dependent work can resume.',
  },
  {
    category: 'blocked-near-deadline',
    id: 'rec-unblock-before-deadline',
    title: 'Unblock work before its deadline',
    ownerTeam: 'Delivery team',
    action: 'Escalate the blocker now so the issue can still meet its due date.',
  },
  // Priority 2: overdue work.
  {
    category: 'overdue',
    id: 'rec-recover-overdue-work',
    title: 'Recover overdue work',
    ownerTeam: 'Delivery team',
    action: 'Re-plan or escalate the overdue issue and agree a new completion date.',
  },
  // Priority 3: dependency risk.
  {
    category: 'dependency',
    id: 'rec-resolve-linked-dependencies',
    title: 'Resolve linked dependencies',
    ownerTeam: 'Delivery team',
    action: 'Confirm ownership and status of the unfinished linked work before proceeding.',
  },
  {
    category: 'dependency-deadline',
    id: 'rec-recover-overdue-dependencies',
    title: 'Recover overdue dependencies',
    ownerTeam: 'Delivery team',
    action: 'Address related work that is already past its due date.',
  },
  // Priority 4: requirements ambiguity.
  {
    category: 'requirements',
    id: 'rec-clarify-requirements',
    title: 'Clarify requirements',
    ownerTeam: 'Product owner',
    action: 'Close the description gap before implementation starts.',
  },
  // Priority 5: decision gaps.
  {
    category: 'decision-gap',
    id: 'rec-close-decision-gap',
    title: 'Record the missing decision',
    ownerTeam: 'Decision owners',
    action: 'Capture the accepted decision that planning currently depends on.',
  },
  // Priority 6: missing due dates (lowest-severity scheduling signal).
  {
    category: 'missing-due-date',
    id: 'rec-set-due-date',
    title: 'Set a delivery due date',
    ownerTeam: 'Delivery lead',
    action: 'Assign a due date so the issue can be tracked against a delivery window.',
  },
  // Remaining, lower-priority signals.
  {
    category: 'imminent-deadline',
    id: 'rec-protect-imminent-deadline',
    title: 'Protect the imminent deadline',
    ownerTeam: 'Delivery team',
    action: 'Focus effort on the near-term due date or renegotiate it explicitly.',
  },
  {
    category: 'coordination',
    id: 'rec-reduce-coordination-load',
    title: 'Reduce coordination load',
    ownerTeam: 'Delivery lead',
    action: 'Split or consolidate the linked work to reduce coordination overhead.',
  },
]);

const SEVERITY_PRIORITIES = Object.freeze({ HIGH: 'high', MEDIUM: 'medium', LOW: 'low' });

/** Reads the risk category from a bounded RiskSignal, tolerating raw fixtures. */
function riskCategory(risk) {
  if (typeof risk?.category === 'string' && risk.category.trim()) return risk.category.trim();
  if (typeof risk?.id === 'string' && risk.id.startsWith('risk-')) return risk.id.slice('risk-'.length);
  return '';
}

/** Collects bounded, de-duplicated evidence from risks, related work, or decisions. */
function collectEvidence(items, limit = MAX_EVIDENCE) {
  const evidence = [];
  const seen = new Set();
  for (const item of items) {
    const references = item?.evidenceReferences ?? item?.evidence ?? [];
    for (const reference of references) {
      if (!reference || typeof reference !== 'object' || seen.has(reference.id)) continue;
      seen.add(reference.id);
      evidence.push(reference);
      if (evidence.length >= limit) return evidence;
    }
  }
  return evidence;
}

function priorityFor(risk) {
  const severity = typeof risk?.severity === 'string' ? risk.severity.toUpperCase() : '';
  return SEVERITY_PRIORITIES[severity] ?? 'normal';
}

/** The recommendation reason: the prescribed action plus the deterministic risk rationale. */
function reasonFor(rule, risk) {
  const detail = typeof risk?.rationale === 'string' ? risk.rationale.trim() : '';
  return detail ? `${rule.action} ${detail}` : rule.action;
}

/**
 * Builds deterministic, evidence-backed recommendations from the existing
 * briefing signals (Teamwork Graph relationships, risk signals, schedule
 * signals, and historical decisions).
 *
 * Every recommendation cites a reason (its rationale) and references at least
 * one piece of supporting evidence. A signal that carries no evidence is not
 * promoted into a recommendation, so no recommendation is ever unfounded.
 */
export function generateRecommendations({ risks = [], relatedWork = [], historicalDecisions = [] } = {}) {
  const riskByCategory = new Map();
  for (const risk of risks) {
    const category = riskCategory(risk);
    if (category && !riskByCategory.has(category)) riskByCategory.set(category, risk);
  }

  const contextEvidence = collectEvidence([...relatedWork, ...historicalDecisions]);
  const recommendations = [];

  for (const rule of RECOMMENDATION_RULES) {
    if (recommendations.length >= BRIEFING_LIMITS.recommendations) break;
    const risk = riskByCategory.get(rule.category);
    if (!risk) continue;
    const evidence = collectEvidence([risk]);
    const supportingEvidence = evidence.length ? evidence : contextEvidence;
    // Requirement: a recommendation is only issued when it can cite evidence.
    if (!supportingEvidence.length) continue;
    recommendations.push(new Recommendation({
      id: rule.id,
      title: rule.title,
      rationale: reasonFor(rule, risk),
      ownerTeam: rule.ownerTeam,
      priority: priorityFor(risk),
      evidenceReferences: supportingEvidence,
    }));
  }

  // Fallback: context exists but no specific signal fired. Kept evidence-bound
  // so it still satisfies the "reference supporting evidence" requirement.
  if (recommendations.length === 0 && contextEvidence.length &&
    (risks.length || relatedWork.length || historicalDecisions.length)) {
    recommendations.push(new Recommendation({
      id: 'rec-review-linked-context',
      title: 'Review the linked delivery context before planning',
      rationale: 'No blocking, schedule, dependency, or decision signal fired; confirm the approach against the linked work and historical decisions.',
      ownerTeam: 'Current delivery team',
      priority: 'normal',
      evidenceReferences: contextEvidence,
    }));
  }

  return recommendations;
}
