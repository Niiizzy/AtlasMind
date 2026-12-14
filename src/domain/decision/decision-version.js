import { appError } from '../../shared/errors.js';

/**
 * Version arithmetic for the Decision Ledger (Phase 2B).
 *
 * All version math lives here so the `DecisionRecord` value type is never
 * extended or redefined. A decision version is a positive, safe integer and
 * every committed mutation increments it by exactly one.
 */

/** True when `value` is a usable committed decision version. */
export function isDecisionVersion(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

/** Server-side guard for a version read back from storage. */
export function assertDecisionVersion(value, name = 'Decision version') {
  if (!isDecisionVersion(value)) {
    throw appError('INVALID_INPUT', `${name} must be a positive integer.`);
  }
  return value;
}

/**
 * Validates the client-supplied `expectedVersion` precondition.
 *
 * The value is a precondition only, never an authority: the server still reads
 * the authoritative version inside the transaction. A malformed value is an
 * `INVALID_INPUT` (not a race), so it can never be surfaced as a conflict.
 */
export function assertExpectedVersion(value) {
  if (
    typeof value !== 'number'
    || !Number.isInteger(value)
    || value < 1
    || value > Number.MAX_SAFE_INTEGER
  ) {
    throw appError('INVALID_INPUT', 'An expected version must be a positive integer.');
  }
  return value;
}

/** Computes the next committed version. */
export function nextDecisionVersion(version) {
  return assertDecisionVersion(version) + 1;
}
