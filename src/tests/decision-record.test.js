import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DECISION_RECORD_SCHEMA_VERSION,
  DecisionRecord,
} from '../domain/decision/DecisionRecord.js';
import {
  DECISION_STATUSES,
  canTransitionDecisionStatus,
  isDecisionStatus,
} from '../domain/decision/decision-lifecycle.js';

const evidence = {
  id: 'evidence-1',
  sourceProduct: 'Jira',
  sourceType: 'Issue',
  sourceId: 'ATM-42',
  canonicalUrl: 'https://example.atlassian.net/browse/ATM-42',
  relationship: 'supports',
  observedAt: '2026-12-14T12:00:00.000Z',
};

function validDecision(overrides = {}) {
  return new DecisionRecord({
    id: 'decision-1',
    siteId: 'site-1',
    title: 'Use the new identity provider',
    statement: 'Adopt the approved identity provider for new services.',
    createdAt: '2026-12-14T12:00:00.000Z',
    updatedAt: '2026-12-14T12:00:00.000Z',
    evidenceReferences: [evidence],
    ...overrides,
  });
}

test('DecisionRecord defaults to proposed lifecycle state and schema version 1', () => {
  const record = validDecision();
  assert.equal(record.status, 'proposed');
  assert.equal(record.version, 1);
  assert.equal(record.schemaVersion, DECISION_RECORD_SCHEMA_VERSION);
  assert.equal(record.evidenceReferences[0].sourceId, 'ATM-42');
  assert.equal('body' in record.evidenceReferences[0], false);
});

test('DecisionRecord validates required identity, content, status, versions, and evidence pointers', () => {
  assert.throws(() => validDecision({ siteId: '' }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => validDecision({ title: '' }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => validDecision({ status: 'unknown' }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => validDecision({ schemaVersion: 0 }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => validDecision({ version: 0 }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => validDecision({ evidenceReferences: [{ ...evidence, canonicalUrl: 'javascript:alert(1)' }] }), { code: 'INVALID_DECISION_RECORD' });
  assert.throws(() => validDecision({ evidenceReferences: [{ ...evidence, sourceId: 'x'.repeat(257) }] }), { code: 'INVALID_DECISION_RECORD' });
});

test('Decision lifecycle vocabulary and transition definitions are constrained', () => {
  assert.deepEqual(DECISION_STATUSES, ['proposed', 'accepted', 'rejected', 'superseded', 'archived']);
  for (const status of DECISION_STATUSES) assert.equal(isDecisionStatus(status), true);
  assert.equal(isDecisionStatus('deleted'), false);
  assert.equal(canTransitionDecisionStatus('proposed', 'accepted'), true);
  assert.equal(canTransitionDecisionStatus('proposed', 'rejected'), true);
  assert.equal(canTransitionDecisionStatus('accepted', 'superseded'), true);
  assert.equal(canTransitionDecisionStatus('accepted', 'proposed'), false);
  assert.equal(canTransitionDecisionStatus('archived', 'accepted'), false);
});
