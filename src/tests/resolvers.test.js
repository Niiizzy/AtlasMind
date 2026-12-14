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
