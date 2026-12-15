import { EvidenceReference } from './EvidenceReference.js';
import { appError } from '../../shared/errors.js';
import { BRIEFING_LIMITS } from '../../shared/briefing-limits.js';

export const RISK_CATEGORIES = Object.freeze([
  'dependency',
  'blocked-work',
  'decision-gap',
  'requirements',
  'coordination',
  'missing-due-date',
  'overdue',
  'imminent-deadline',
  'blocked-near-deadline',
  'dependency-deadline',
]);

const ALLOWED_SEVERITIES = new Set(['LOW', 'MEDIUM', 'HIGH']);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Validated, deterministic risk signal included in a Jira issue briefing. */
export class RiskSignal {
  constructor({ id, category, severity, title, rationale, evidence = [] } = {}) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id) || !RISK_CATEGORIES.includes(category) ||
      !ALLOWED_SEVERITIES.has(severity) || typeof title !== 'string' || !title.trim() ||
      title.length > BRIEFING_LIMITS.textCharacters || typeof rationale !== 'string' || !rationale.trim() ||
      rationale.length > BRIEFING_LIMITS.textCharacters) {
      throw appError('INVALID_RISK_SIGNAL', 'A risk signal requires a valid ID, category, severity, title, and rationale.');
    }
    if (!Array.isArray(evidence) || evidence.length > BRIEFING_LIMITS.evidencePerRiskSignal) {
      throw appError('INVALID_RISK_SIGNAL', 'Risk evidence exceeds its supported item limit.');
    }

    const validatedEvidence = evidence.map((reference) => reference instanceof EvidenceReference
      ? reference
      : new EvidenceReference(reference));

    Object.assign(this, { id, category, severity, title, rationale, evidence: validatedEvidence });
  }
}
