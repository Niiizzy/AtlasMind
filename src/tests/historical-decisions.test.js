import test from 'node:test';
import assert from 'node:assert/strict';
import { getHistoricalDecisions } from '../application/use-cases/getHistoricalDecisions.js';
import { ForgeDecisionRepository } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { createMemoryKvsStorage } from './helpers/memory-kvs.js';

const siteId = 'trusted-cloud';
const sourceKey = 'ATLAS-17';
const baseEvidence = {
  id: 'evidence-17', sourceProduct: 'jira', sourceType: 'Jira issue', sourceId: sourceKey,
  canonicalUrl: 'https://example.invalid/browse/ATLAS-17', relationship: 'supports',
  observedAt: '2026-12-14T10:00:00.000Z',
};

function issueData(projectKey = 'ATLAS') {
  return { issueContext: { issueKey: 'ATLAS-1', projectKey }, evidence: [] };
}

test('historical retrieval uses verified issue and project scope and verifies evidence as the current Jira user', async () => {
  const repository = new ForgeDecisionRepository(createMemoryKvsStorage());
  await repository.create({
    id: 'historic-1', siteId, title: 'Use the shared service', statement: 'Use the shared service for this project.',
    status: 'accepted', createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-12T10:00:00.000Z',
    version: 1, schemaVersion: 1, evidenceReferences: [baseEvidence],
  }, { siteId, associations: [{ targetType: 'issue', targetId: sourceKey, issueKey: sourceKey, projectKey: 'ATLAS', sourceEvidenceReferenceId: baseEvidence.id }] });
  const verifiedCalls = [];
  const result = await getHistoricalDecisions({
    issueData: issueData(), siteId, decisionRepository: repository,
    associationRepository: repository.associationRepository,
    issueRepository: { getForIssue: async ({ issueKey }) => {
      verifiedCalls.push(issueKey);
      return { evidence: [{ id: 'JIRA-17', label: `${issueKey} - Verified`, sourceUrl: 'https://tenant.atlassian.net/browse/ATLAS-17' }] };
    } },
  });

  assert.deepEqual(verifiedCalls, [sourceKey]);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].status, 'accepted');
  assert.equal(result.items[0].evidenceReferences[0].sourceUrl, 'https://tenant.atlassian.net/browse/ATLAS-17');
  assert.equal(result.coverage.isPartial, false);
});

test('project associations are not queried unless the Jira repository returned the project key', async () => {
  const queries = [];
  const associationRepository = { search: async (query) => {
    queries.push(query);
    return { associations: [], coverage: { isPartial: false }, nextCursor: undefined };
  } };
  const result = await getHistoricalDecisions({
    issueData: issueData(null), siteId,
    decisionRepository: { getById: async () => null }, associationRepository,
    issueRepository: { getForIssue: async () => ({ evidence: [] }) },
  });
  assert.ok(queries.length > 0);
  assert.ok(queries.every((query) => query.selectorType === 'issue' && query.selectorKey === 'ATLAS-1'));
  assert.equal(result.items.length, 0);
});

test('partial search and inaccessible evidence are disclosed as partial coverage', async () => {
  const association = {
    siteId, decisionId: 'history-partial', status: 'accepted', decisionVersion: 1,
    decisionUpdatedAt: '2026-12-12T10:00:00.000Z', targetType: 'issue', issueKey: sourceKey, projectKey: 'ATLAS',
    sourceEvidenceReferenceId: baseEvidence.id,
  };
  const result = await getHistoricalDecisions({
    issueData: issueData(), siteId,
    decisionRepository: { getById: async () => ({
      id: association.decisionId, siteId, title: 'Decision with restricted source', statement: 'A bounded statement.',
      status: association.status, version: 1, updatedAt: association.decisionUpdatedAt,
      createdAt: '2026-12-10T10:00:00.000Z', evidenceReferences: [baseEvidence],
    }) },
    associationRepository: { search: async () => ({
      associations: [association], nextCursor: 'more', coverage: { isPartial: true },
    }) },
    issueRepository: { getForIssue: async () => { throw Object.assign(new Error('private Jira details'), { code: 'NOT_AUTHORIZED' }); } },
  });
  assert.equal(result.items.length, 1);
  assert.deepEqual(result.items[0].evidenceReferences, []);
  assert.equal(result.coverage.isPartial, true);
  assert.ok(result.coverage.partialReasons.includes('SEARCH_PAGE_LIMIT'));
  assert.ok(result.coverage.partialReasons.includes('EVIDENCE_NOT_ACCESSIBLE'));
});

test('cross-site and stale associations are rejected and reported as partial', async () => {
  const association = {
    siteId: 'other-site', decisionId: 'hidden-record', status: 'accepted', decisionVersion: 1,
    decisionUpdatedAt: '2026-12-12T10:00:00.000Z',
  };
  const result = await getHistoricalDecisions({
    issueData: issueData(), siteId,
    decisionRepository: { getById: async () => { throw new Error('must not read cross-site decision'); } },
    associationRepository: { search: async () => ({ associations: [association], coverage: { isPartial: false } }) },
    issueRepository: { getForIssue: async () => ({ evidence: [] }) },
  });
  assert.equal(result.items.length, 0);
  assert.equal(result.coverage.isPartial, true);
  assert.ok(result.coverage.partialReasons.includes('UNAUTHORIZED_ASSOCIATION'));
});
