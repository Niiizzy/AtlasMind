import { createHash } from 'node:crypto';
import { assertMutationOperation } from './idempotency-record.js';

/**
 * Canonical request fingerprinting for Phase 2B idempotency.
 *
 * The fingerprint is a pure function of the **submitted** logical request, not
 * of the server's current state, so a genuine retry produces a byte-identical
 * hash while a different logical request does not. Field order, surrounding
 * whitespace, and evidence ordering are normalized away.
 */

function normalizeText(value) {
  if (typeof value !== 'string') return null;
  return value.trim().replace(/\s+/g, ' ');
}

function normalizeNullable(value) {
  return value === undefined ? null : value;
}

/**
 * Computes the SHA-256 `requestHash`.
 *
 * `decisionId` and `expectedVersion` are deliberately included for updates:
 * they change the request's meaning, so reusing a key with a different
 * `expectedVersion` is a client error, not a legitimate retry.
 */
export function computeRequestHash({
  operation,
  decisionId = null,
  expectedVersion = null,
  title = null,
  statement = null,
  status = null,
  ownerAccountId = null,
  evidenceReferenceIds = [],
  associations,
}) {
  assertMutationOperation(operation);
  if (!Array.isArray(evidenceReferenceIds)) {
    evidenceReferenceIds = [];
  }

  // Fixed insertion order makes `JSON.stringify` a stable canonical form.
  const canonical = {
    operation,
    decisionId: normalizeNullable(decisionId),
    expectedVersion: normalizeNullable(expectedVersion),
    title: normalizeText(title),
    statement: normalizeText(statement),
    status: normalizeNullable(status),
    ownerAccountId: normalizeNullable(ownerAccountId),
    evidenceReferenceIds: evidenceReferenceIds.map((id) => String(id)).sort(),
  };

  // Keep legacy Phase 2B hashes byte-for-byte stable when no associations are
  // supplied. New association-bearing writes include their explicit targets so
  // a retry cannot replay a different set of search relationships.
  if (associations !== undefined) canonical.associations = associations;

  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
