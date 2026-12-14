import test from 'node:test';
import assert from 'node:assert/strict';
import { createIssueIntelligenceResolvers } from '../functions/resolvers/issue-intelligence.js';
import { appError } from '../shared/errors.js';

const repositories = {
  issueRepository: {
    getForIssue: async (issueContext) => ({
      issueContext: { ...issueContext, summary: 'Platform-derived summary', projectName: 'Identity Modernization' },
      relatedWork: [],
      evidence: [],
    }),
  },
};

const request = {
  payload: { issueKey: 'ATTACKER-9' },
  context: { extension: { issue: { key: 'IDENT-204', id: '204' }, project: { key: 'IDENT' } } },
};

test('getIssueBriefing derives issue identity from Forge context and ignores payload identifiers', async () => {
  const resolvers = createIssueIntelligenceResolvers(repositories);
  const result = await resolvers.getIssueBriefing(request);

  assert.equal(result.issueContext.issueKey, 'IDENT-204');
  assert.equal(result.issueContext.summary, 'Platform-derived summary');
  assert.equal(result.relatedWork.length, 0);
});

test('resolver validates payload types and requires platform issue context', async () => {
  const resolvers = createIssueIntelligenceResolvers(repositories);
  const invalidPayload = await resolvers.getIssueBriefing({ ...request, payload: ['bad'] });
  assert.equal(invalidPayload.error.code, 'INVALID_INPUT');

  const result = await resolvers.getIssueBriefing({ payload: { issueKey: 'IDENT-204' }, context: {} });
  assert.equal(result.error.code, 'INVALID_ISSUE_CONTEXT');
  assert.doesNotMatch(result.error.message, /IDENT-204/);
});

test('resolver converts repository errors to safe responses', async () => {
  const resolvers = createIssueIntelligenceResolvers({ issueRepository: { getForIssue: async () => {
    throw appError('NOT_FOUND_OR_HIDDEN', 'private Jira details');
  } } });
  const result = await resolvers.getIssueBriefing(request);
  assert.equal(result.error.code, 'NOT_FOUND_OR_HIDDEN');
  assert.doesNotMatch(result.error.message, /private Jira details/);
});

test('historical search uses the Jira repository project key and trusted Forge site context', async () => {
  const searches = [];
  const scopedRepositories = {
    issueRepository: { getForIssue: async ({ issueKey }) => ({
      issueContext: { issueKey, projectKey: 'CANONICAL', summary: 'Verified', projectName: 'Canonical project' },
      relatedWork: [], evidence: [],
    }) },
    decisionRepository: { getById: async () => null },
    associationRepository: { search: async (query) => {
      searches.push(query);
      return { associations: [], coverage: { isPartial: false }, nextCursor: undefined };
    } },
  };
  const resolvers = createIssueIntelligenceResolvers(scopedRepositories);
  const result = await resolvers.getIssueBriefing({
    payload: { issueKey: 'ATTACKER-9', projectKey: 'ATTACKER' },
    context: { cloudId: 'trusted-site', extension: { issue: { key: 'IDENT-204', id: '204' }, project: { key: 'FORGED' } } },
  });
  assert.equal(result.issueContext.issueKey, 'IDENT-204');
  assert.equal(result.issueContext.projectKey, 'CANONICAL');
  assert.ok(searches.every((query) => query.siteId === 'trusted-site'));
  assert.ok(searches.some((query) => query.selectorType === 'project' && query.selectorKey === 'CANONICAL'));
  assert.ok(searches.every((query) => query.selectorKey !== 'ATTACKER' && query.selectorKey !== 'FORGED'));
});

test('historical search fails closed when Forge site context is missing', async () => {
  const resolvers = createIssueIntelligenceResolvers({ ...repositories, decisionRepository: {} });
  const result = await resolvers.getIssueBriefing(request);
  assert.equal(result.error.code, 'INVALID_ISSUE_CONTEXT');
});

test('capture resolver accepts only decision input and derives site, actor, and issue from Forge context', async () => {
  let captured;
  const resolvers = createIssueIntelligenceResolvers({
    issueRepository: { getForIssue: async (context) => ({
      issueContext: { issueKey: context.issueKey, issueId: '204', projectKey: 'IDENT' },
      evidence: [{ id: 'JIRA-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) },
    decisionRepository: { commitMutation: async (mutation) => {
      captured = mutation;
      return { decisionId: mutation.record.id, version: 1, status: 'accepted', createdAt: '2026-12-14T12:00:00.000Z', updatedAt: '2026-12-14T12:00:00.000Z', replayed: false };
    } },
  });
  const result = await resolvers.captureDecision({
    payload: { title: 'Decision', statement: 'Use the approved solution.', confirmed: true, idempotencyKey: 'resolver-key-00000001' },
    context: { cloudId: 'trusted-site', accountId: 'trusted-account', extension: { issue: { key: 'IDENT-204' } } },
  });
  assert.equal(result.status, 'accepted');
  assert.equal(captured.siteId, 'trusted-site');
  assert.equal(captured.actorAccountId, 'trusted-account');
  assert.equal(captured.associations[0].issueKey, 'IDENT-204');

  const spoofed = await resolvers.captureDecision({
    payload: { title: 'Decision', statement: 'Use the approved solution.', confirmed: true, idempotencyKey: 'resolver-key-00000002', issueKey: 'OTHER-1' },
    context: { cloudId: 'trusted-site', accountId: 'trusted-account', extension: { issue: { key: 'IDENT-204' } } },
  });
  assert.equal(spoofed.error.code, 'INVALID_INPUT');
});
