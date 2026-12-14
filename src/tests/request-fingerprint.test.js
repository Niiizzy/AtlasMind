import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRequestHash } from '../domain/decision/request-fingerprint.js';

const CAPTURE = Object.freeze({
  operation: 'decision.capture',
  title: 'Adopt the approved identity provider',
  statement: 'Adopt the approved identity provider for new services.',
  status: 'proposed',
  ownerAccountId: 'acct-1',
  evidenceReferenceIds: ['evidence-2', 'evidence-1'],
});

test('fingerprint is stable across key order, whitespace, and evidence ordering', () => {
  const base = computeRequestHash(CAPTURE);
  assert.match(base, /^[a-f0-9]{64}$/);

  // Same logical request, different object insertion order.
  const reordered = computeRequestHash({
    evidenceReferenceIds: CAPTURE.evidenceReferenceIds,
    ownerAccountId: CAPTURE.ownerAccountId,
    status: CAPTURE.status,
    statement: CAPTURE.statement,
    title: CAPTURE.title,
    operation: CAPTURE.operation,
  });
  assert.equal(reordered, base);

  // Surrounding and repeated whitespace is normalized away.
  const padded = computeRequestHash({
    ...CAPTURE,
    title: `  ${CAPTURE.title}  `,
    statement: 'Adopt the approved   identity provider for new services.',
  });
  assert.equal(padded, base);

  // Evidence ordering does not matter; IDs are sorted.
  const reorderedEvidence = computeRequestHash({
    ...CAPTURE,
    evidenceReferenceIds: ['evidence-1', 'evidence-2'],
  });
  assert.equal(reorderedEvidence, base);
});

test('fingerprint changes when the logical request changes', () => {
  const base = computeRequestHash(CAPTURE);
  assert.notEqual(computeRequestHash({ ...CAPTURE, operation: 'decision.update' }), base);
  assert.notEqual(computeRequestHash({ ...CAPTURE, title: 'Different title' }), base);
  assert.notEqual(computeRequestHash({ ...CAPTURE, statement: 'Different statement' }), base);
  assert.notEqual(computeRequestHash({ ...CAPTURE, status: 'accepted' }), base);
  assert.notEqual(computeRequestHash({ ...CAPTURE, ownerAccountId: 'acct-2' }), base);
  assert.notEqual(computeRequestHash({ ...CAPTURE, evidenceReferenceIds: ['evidence-1'] }), base);
});

test('fingerprint includes decisionId and expectedVersion, so key reuse with a different precondition differs', () => {
  const update = {
    operation: 'decision.update',
    decisionId: 'decision-1',
    expectedVersion: 3,
    title: 'Adopt the approved identity provider',
    statement: 'Adopt the approved identity provider for new services.',
    status: 'accepted',
    ownerAccountId: 'acct-1',
    evidenceReferenceIds: [],
  };
  const base = computeRequestHash(update);
  assert.notEqual(computeRequestHash({ ...update, expectedVersion: 4 }), base);
  assert.notEqual(computeRequestHash({ ...update, decisionId: 'decision-2' }), base);
  // A capture omitting these is clearly distinct from an update.
  assert.notEqual(computeRequestHash({ ...update, decisionId: null, expectedVersion: null }), base);
});

test('fingerprint tolerates absent optional fields and rejects unknown operations', () => {
  const capture = { operation: 'decision.capture' };
  assert.match(computeRequestHash(capture), /^[a-f0-9]{64}$/);
  assert.equal(computeRequestHash(capture), computeRequestHash({ operation: 'decision.capture', title: null }));
  assert.throws(() => computeRequestHash({ operation: 'decision.delete' }), { code: 'INVALID_INPUT' });
});
