import { appError } from '../../shared/errors.js';

/**
 * Statuses accepted by the Decision Ledger. These values describe the full
 * lifecycle vocabulary; this foundation does not expose lifecycle commands.
 */
export const DECISION_STATUSES = Object.freeze([
  'proposed',
  'accepted',
  'rejected',
  'superseded',
  'archived',
]);

const STATUS_SET = new Set(DECISION_STATUSES);

/**
 * Legal lifecycle edges are kept in one place so future write operations can
 * share the same rules instead of reimplementing status checks.
 */
const ALLOWED_TRANSITIONS = Object.freeze({
  proposed: Object.freeze(['accepted', 'rejected', 'archived']),
  accepted: Object.freeze(['superseded', 'archived']),
  rejected: Object.freeze(['archived']),
  superseded: Object.freeze(['archived']),
  archived: Object.freeze([]),
});

export function isDecisionStatus(status) {
  return STATUS_SET.has(status);
}

export function assertDecisionStatus(status) {
  if (!isDecisionStatus(status)) {
    throw appError('INVALID_DECISION_RECORD', 'A decision must use a supported lifecycle status.');
  }
  return status;
}

export function canTransitionDecisionStatus(from, to) {
  return isDecisionStatus(from) && ALLOWED_TRANSITIONS[from].includes(to);
}
