import test from 'node:test';
import assert from 'node:assert/strict';
import { captureDecision } from '../application/use-cases/captureDecision.js';
import { buildIssueBriefing } from '../application/use-cases/buildIssueBriefing.js';
import { ForgeDecisionRepository } from '../adapters/forge-storage/ForgeDecisionRepository.js';
import { createMemoryKvsStorage } from './helpers/memory-kvs.js';

const issueContext = { issueKey: 'ATM-1', issueId: '10001' };
const siteId = 'trusted-atlas-site';
const actorAccountId = 'current-user';
const idempotencyKey = 'capture-demo-key-00000001';
const capturedAt = '2026-12-14T12:00:00.000Z';

function createIssueRepository() {
  const calls = [];
  return {
    calls,
    async getForIssue(context) {
      calls.push(context.issueKey);
      return {
        issueContext: {
          issueKey: 'ATM-1', issueId: '10001', projectKey: 'ATM', projectName: 'AtlasMind',
          summary: 'Demonstrate historical decisions', status: 'In Progress', issueType: 'Task', priority: '',
        },
        relatedWork: [],
        evidence: [{
          id: 'JIRA-10001', label: 'ATM-1 - Demonstrate historical decisions',
          sourceUrl: 'https://tenant.atlassian.net/browse/ATM-1', sourceType: 'Jira issue',
          summary: 'Demonstrate historical decisions', relationship: 'Current issue',
        }],
        coverage: { isPartial: false },
      };
    },
  };
}

test('capture requires confirmation and does not read or write before confirmation', async () => {
  let issueRead = false;
  await assert.rejects(captureDecision({
    issueContext, title: 'Use a decision ledger', statement: 'Use the decision ledger.',
    confirmed: false, idempotencyKey, siteId, actorAccountId,
    repositories: {
      issueRepository: { getForIssue: async () => { issueRead = true; } },
      decisionRepository: { commitMutation: async () => assert.fail('must not write') },
    },
  }), { code: 'INVALID_INPUT' });
  assert.equal(issueRead, false);
});

test('capture stores an accepted decision with verified issue evidence and an issue association', async () => {
  const issueRepository = createIssueRepository();
  const mutations = [];
  const result = await captureDecision({
    issueContext, title: 'Keep decision history in AtlasMind',
    statement: 'Store accepted decisions with links to the Jira issue that motivated them.',
    confirmed: true, idempotencyKey, siteId, actorAccountId,
    repositories: {
      issueRepository,
      decisionRepository: { commitMutation: async (mutation) => {
        mutations.push(mutation);
        return { decisionId: mutation.record.id, version: 1, status: 'accepted', createdAt: capturedAt, updatedAt: capturedAt, replayed: false };
      } },
    },
    now: capturedAt,
    createId: () => 'decision-demo-1',
  });

  assert.deepEqual(issueRepository.calls, ['ATM-1']);
  assert.equal(result.status, 'accepted');
  assert.equal(result.decisionId, 'decision-demo-1');
  assert.equal(mutations[0].operation, 'decision.capture');
  assert.equal(mutations[0].record.evidenceReferences[0].sourceId, 'ATM-1');
  assert.equal(mutations[0].record.evidenceReferences[0].canonicalUrl, 'https://tenant.atlassian.net/browse/ATM-1');
  assert.deepEqual(mutations[0].associations, [{
    targetType: 'issue', targetId: '10001', issueKey: 'ATM-1', projectKey: 'ATM',
    relationship: 'decided-for', sourceEvidenceReferenceId: 'JIRA-10001',
  }]);
});

test('captured ATM-1 decision is retrieved with verified provenance in Historical Decisions', async () => {
  const storage = createMemoryKvsStorage();
  const decisionRepository = new ForgeDecisionRepository(storage);
  const issueRepository = createIssueRepository();
  const repositories = { issueRepository, decisionRepository, associationRepository: decisionRepository.associationRepository };

  const first = await captureDecision({
    issueContext, title: 'Keep decision history in AtlasMind',
    statement: 'Store accepted decisions with links to the Jira issue that motivated them.',
    confirmed: true, idempotencyKey, siteId, actorAccountId, repositories,
    now: capturedAt, createId: () => 'decision-demo-1',
  });
  const replay = await captureDecision({
    issueContext, title: 'Keep decision history in AtlasMind',
    statement: 'Store accepted decisions with links to the Jira issue that motivated them.',
    confirmed: true, idempotencyKey, siteId, actorAccountId, repositories,
    now: '2026-12-14T12:01:00.000Z', createId: () => 'different-retry-id',
  });
  assert.equal(replay.decisionId, first.decisionId);
  assert.equal(replay.replayed, true);

  const briefing = await buildIssueBriefing({
    issueContext, repositories, siteId, generatedAt: '2026-12-14T12:02:00.000Z',
  });
  assert.equal(briefing.historicalDecisions.length, 1);
  assert.equal(briefing.historicalDecisions[0].id, first.decisionId);
  assert.equal(briefing.historicalDecisions[0].status, 'accepted');
  assert.equal(briefing.historicalDecisions[0].title, 'Keep decision history in AtlasMind');
  assert.equal(briefing.historicalDecisions[0].evidenceReferences[0].sourceUrl, 'https://tenant.atlassian.net/browse/ATM-1');
  assert.equal(briefing.coverage.historicalDecisions.isPartial, false);
});

test('capture fails closed when the current-user Jira read is denied', async () => {
  const error = Object.assign(new Error('private Jira details'), { code: 'NOT_AUTHORIZED' });
  const decisionRepository = { commitMutation: async () => assert.fail('must not write after denial') };
  await assert.rejects(captureDecision({
    issueContext, title: 'Decision', statement: 'A valid decision statement.', confirmed: true,
    idempotencyKey, siteId, actorAccountId,
    repositories: { issueRepository: { getForIssue: async () => { throw error; } }, decisionRepository },
  }), { code: 'NOT_AUTHORIZED' });
});
