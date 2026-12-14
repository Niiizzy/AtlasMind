import test from 'node:test';
import assert from 'node:assert/strict';
import { IssueContext } from '../domain/models/IssueContext.js';
import { buildIssueBriefing } from '../application/use-cases/buildIssueBriefing.js';
import { discoverRelatedWork } from '../application/use-cases/discoverRelatedWork.js';
import { discoverHistoricalDecisions } from '../application/use-cases/discoverHistoricalDecisions.js';
import { identifyRisks } from '../application/use-cases/identifyRisks.js';
import { generateRecommendations } from '../application/use-cases/generateRecommendations.js';
import { createMockRepositories } from '../adapters/mock/createMockRepositories.js';
import { BRIEFING_LIMITS } from '../shared/briefing-limits.js';

const issueContext = new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' });

test('each discovery use case returns the relevant seeded records', async () => {
  const repositories = createMockRepositories();
  assert.ok((await discoverRelatedWork(issueContext, repositories.relatedWorkRepository)).length > 0);
  assert.ok((await discoverHistoricalDecisions(issueContext, repositories.decisionRepository)).some((decision) => decision.id === 'ADR-14'));
  assert.ok((await identifyRisks(issueContext, repositories.riskRepository)).some((risk) => risk.id === 'RISK-IAM-APPROVAL'));
});

test('discovery use cases reject missing repositories and malformed repository results', async () => {
  await assert.rejects(discoverRelatedWork(issueContext, null), { code: 'REPOSITORY_UNAVAILABLE' });
  await assert.rejects(discoverRelatedWork(issueContext, { findForIssue: async () => ({}) }), { code: 'INVALID_BRIEFING_DATA' });
  await assert.rejects(discoverHistoricalDecisions(issueContext, null), { code: 'REPOSITORY_UNAVAILABLE' });
  await assert.rejects(discoverHistoricalDecisions(issueContext, { findForIssue: async () => ({}) }), { code: 'INVALID_BRIEFING_DATA' });
  await assert.rejects(identifyRisks(issueContext, null), { code: 'REPOSITORY_UNAVAILABLE' });
  await assert.rejects(identifyRisks(issueContext, { findForIssue: async () => ({}) }), { code: 'INVALID_BRIEFING_DATA' });
});

test('recommendation generation ties the next action to the approval risk', () => {
  const recommendations = generateRecommendations({ issueContext, risks: [{ id: 'RISK-IAM-APPROVAL', title: 'IAM approvals delayed launch' }] });
  assert.equal(recommendations[0].title, 'Engage IAM team before planning');
});

test('recommendation generation provides a general review or no action when appropriate', () => {
  assert.equal(generateRecommendations({ risks: [{ id: 'RISK-OTHER' }] })[0].id, 'REC-REVIEW-CONTEXT');
  assert.deepEqual(generateRecommendations({}), []);
});

test('buildIssueBriefing combines all repositories into a complete briefing', async () => {
  const repositories = { issueRepository: { getForIssue: async () => ({
    issueContext: { ...issueContext, status: 'In Progress', issueType: 'Story', priority: 'High' },
    relatedWork: [{ id: 'IDENT-118', title: 'Related work', evidenceReferences: [] }],
    evidence: [],
  }) } };
  const briefing = await buildIssueBriefing({ issueContext, repositories });

  assert.equal(briefing.projectName, 'Identity Modernization');
  assert.ok(briefing.relatedWork.length > 0);
  assert.equal(briefing.historicalDecisions.length, 0);
  assert.equal(briefing.risks.length, 0);
  assert.ok(briefing.recommendations.length > 0);
  assert.equal(briefing.issueContext.status, 'In Progress');
  assert.equal(briefing.isMockData, false);
});

test('buildIssueBriefing requires repositories and normalizes plain issue context', async () => {
  await assert.rejects(buildIssueBriefing({ issueContext }), { code: 'REPOSITORY_UNAVAILABLE' });
  const briefing = await buildIssueBriefing({
    issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' },
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' },
      relatedWork: [], evidence: [],
    }) } },
  });
  assert.equal(briefing.issueContext.issueKey, 'IDENT-204');
});

test('caps repository evidence fan-out and marks briefing coverage partial', async () => {
  const repositories = { issueRepository: { getForIssue: async () => ({
    issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' },
    relatedWork: [],
    evidence: Array.from({ length: BRIEFING_LIMITS.evidenceReferences + 20 }, (_, index) => ({
      id: `JIRA-${index}`,
      label: `Issue ${index}`,
      sourceUrl: `https://tenant.atlassian.net/browse/IDENT-${index}`,
      sourceType: 'Jira issue',
      summary: `Summary ${index}`,
      relationship: 'Current issue',
    })),
  }) } };

  const briefing = await buildIssueBriefing({ issueContext, repositories });

  assert.equal(briefing.evidence.length, BRIEFING_LIMITS.evidenceReferences);
  assert.equal(briefing.coverage.isPartial, true);
});

test('caps oversized repository output and preserves truthful partial coverage', async () => {
  const repositories = { issueRepository: { getForIssue: async () => ({
    issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' },
    relatedWork: Array.from({ length: BRIEFING_LIMITS.relatedWork + 5 }, (_, index) => ({
      id: `IDENT-${300 + index}`,
      title: 'x'.repeat(BRIEFING_LIMITS.textCharacters + 50),
      status: 'Open',
      relationship: 'blocks',
      summary: 'Related issue',
      evidenceReferences: [],
    })),
    evidence: [],
  }) } };

  const briefing = await buildIssueBriefing({ issueContext, repositories });

  assert.equal(briefing.relatedWork.length, BRIEFING_LIMITS.relatedWork);
  assert.equal(briefing.relatedWork[0].title.length, BRIEFING_LIMITS.textCharacters);
  assert.ok(briefing.relatedWork[0].title.endsWith('…'));
  assert.equal(briefing.coverage.isPartial, true);
});

test('rejects malformed repository response collections before building a briefing', async () => {
  const repositories = { issueRepository: { getForIssue: async () => ({
    issueContext: { issueKey: 'IDENT-204' },
    relatedWork: {},
    evidence: [],
  }) } };
  await assert.rejects(buildIssueBriefing({ issueContext, repositories }), { code: 'INVALID_BRIEFING_DATA' });
});
