import test from 'node:test';
import assert from 'node:assert/strict';
import { IssueContext } from '../domain/models/IssueContext.js';
import { buildIssueBriefing } from '../application/use-cases/buildIssueBriefing.js';
import { discoverRelatedWork } from '../application/use-cases/discoverRelatedWork.js';
import { discoverHistoricalDecisions } from '../application/use-cases/discoverHistoricalDecisions.js';
import { identifyRisks } from '../application/use-cases/identifyRisks.js';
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

test('buildIssueBriefing prioritizes blocked work ahead of overdue work in its recommendations', async () => {
  const blockedEvidence = {
    id: 'JIRA-118', label: 'IDENT-118', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-118', source: 'jira',
  };
  const briefing = await buildIssueBriefing({
    issueContext,
    generatedAt: '2026-12-14T12:00:00.000Z',
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: {
        issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization',
        status: 'In Progress', dueDate: '2026-12-01',
      },
      relatedWork: [{
        id: 'IDENT-118', title: 'Blocked linked work', status: 'Blocked',
        relationship: 'blocks', relationshipKind: 'BLOCKS', evidenceReferences: [blockedEvidence],
      }],
      relatedWorkCount: 1,
      descriptionCharacterCount: 100,
      evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) } },
  });

  assert.deepEqual(briefing.risks.map((risk) => risk.category), ['blocked-work', 'overdue']);
  assert.deepEqual(
    briefing.recommendations.map((recommendation) => recommendation.id),
    ['rec-unblock-dependent-work', 'rec-recover-overdue-work'],
  );
  assert.ok(briefing.recommendations.every((recommendation) =>
    recommendation.rationale.length > 0 && recommendation.evidenceReferences.length > 0));
});

test('buildIssueBriefing combines all repositories into a complete briefing', async () => {
  const issueData = {
    issueContext: { ...issueContext, status: 'In Progress', issueType: 'Story', priority: 'High', dueDate: '2027-06-01' },
    relatedWork: [{ id: 'IDENT-118', title: 'Related work', status: 'Done', evidenceReferences: [] }],
    relatedWorkCount: 1,
    descriptionCharacterCount: 100,
    evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
  };
  const acceptedRecord = {
    id: 'DEC-1', siteId: 'site-1', status: 'accepted', version: 1,
    title: 'Approved direction', statement: 'Proceed with the approved direction.',
    createdAt: '2026-12-14T12:00:00.000Z', updatedAt: '2026-12-14T12:00:00.000Z',
    evidenceReferences: [{
      id: 'JIRA-204', sourceProduct: 'jira', sourceType: 'Jira issue', sourceId: 'IDENT-204',
      relationship: 'decision-context',
    }],
  };
  const association = {
    siteId: 'site-1', decisionId: 'DEC-1', issueKey: 'IDENT-204', projectKey: 'IDENT',
    targetType: 'issue', status: 'accepted', decisionVersion: 1,
    decisionUpdatedAt: acceptedRecord.updatedAt, sourceEvidenceReferenceId: 'JIRA-204',
  };
  const repositories = {
    issueRepository: { getForIssue: async () => issueData },
    decisionRepository: { getById: async () => acceptedRecord },
    associationRepository: { search: async (query) => ({
      associations: query.selectorType === 'issue' && query.status === 'accepted' ? [association] : [],
      coverage: { isPartial: false },
    }) },
  };
  const briefing = await buildIssueBriefing({ issueContext, repositories, siteId: 'site-1' });

  assert.equal(briefing.projectName, 'Identity Modernization');
  assert.ok(briefing.relatedWork.length > 0);
  assert.equal(briefing.historicalDecisions.length, 1);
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

test('buildIssueBriefing includes generated RiskSignal domain models in the briefing', async () => {
  const briefing = await buildIssueBriefing({
    issueContext,
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', dueDate: '2027-06-01' },
      relatedWorkCount: 3,
      descriptionCharacterCount: 100,
      relatedWork: ['Open', 'In Progress', 'Done'].map((status, index) => ({
        id: `IDENT-${300 + index}`, title: 'Linked task', status,
        evidenceReferences: [],
      })),
      evidence: [],
    }) } },
  });

  assert.deepEqual(briefing.risks.map((risk) => risk.title), ['Dependency Risk']);
  assert.equal(briefing.risks[0].severity, 'HIGH');
  assert.equal(typeof briefing.risks[0].rationale, 'string');
});

test('buildIssueBriefing derives schedule risk signals from the Jira due date', async () => {
  const build = (issueContextOverride) => buildIssueBriefing({
    issueContext,
    generatedAt: '2026-12-14T12:00:00.000Z',
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: {
        issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', ...issueContextOverride,
      },
      relatedWork: [], relatedWorkCount: 0, descriptionCharacterCount: 100, evidence: [],
    }) } },
  });

  const overdue = await build({ status: 'In Progress', dueDate: '2026-12-01' });
  assert.deepEqual(overdue.risks.map((risk) => risk.title), ['Overdue Work']);
  assert.equal(overdue.risks[0].severity, 'HIGH');

  const missing = await build({ status: 'In Progress', dueDate: null });
  assert.deepEqual(missing.risks.map((risk) => risk.title), ['No Due Date']);
  assert.equal(missing.risks[0].severity, 'LOW');

  const healthy = await build({ status: 'In Progress', dueDate: '2027-06-01' });
  assert.deepEqual(healthy.risks, []);
});

test('buildIssueBriefing merges Jira and Teamwork Graph work, deduplicates by key, and reports Graph coverage', async () => {
  const jiraEvidence = {
    id: 'JIRA-118', label: 'IDENT-118', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-118', source: 'jira',
  };
  const graphEvidence = {
    id: 'TWG-IDENT-118', label: 'IDENT-118', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-118',
    source: 'teamwork-graph', relationship: 'Blocked by this issue',
  };
  const graphEvidenceNew = {
    id: 'TWG-IDENT-119', label: 'IDENT-119', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-119',
    source: 'teamwork-graph', relationship: 'Parent of this issue',
  };
  const briefing = await buildIssueBriefing({
    issueContext,
    siteId: 'site-1',
    repositories: {
      issueRepository: { getForIssue: async () => ({
        issueContext: { ...issueContext, issueId: '204' },
        relatedWork: [{ id: 'IDENT-118', title: 'Jira linked issue', status: 'Open', relationship: 'relates to', evidenceReferences: [jiraEvidence] }],
        relatedWorkCount: 1,
        descriptionCharacterCount: 100,
        evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
      }) },
      teamworkGraphRepository: { findForIssue: async () => ({
        items: [
          { id: 'IDENT-118', title: 'Graph linked issue', status: '', relationship: 'Blocked by this issue', relationshipKind: 'BLOCKED_BY', source: 'teamwork-graph', evidenceReferences: [graphEvidence] },
          { id: 'IDENT-119', title: 'Graph parent', status: '', relationship: 'Parent of this issue', relationshipKind: 'PARENT', source: 'teamwork-graph', evidenceReferences: [graphEvidenceNew] },
        ],
        coverage: { state: 'complete', isPartial: false, pageCount: 5, resultCount: 2 },
      }) },
    },
  });

  assert.equal(briefing.relatedWork.length, 2);
  assert.deepEqual(briefing.relatedWork.map((item) => item.id), ['IDENT-118', 'IDENT-119']);
  assert.equal(briefing.relatedWork[0].source, 'teamwork-graph');
  assert.deepEqual(briefing.relatedWork[0].sources, ['jira', 'teamwork-graph']);
  assert.equal(briefing.relatedWork[0].status, 'Open');
  assert.equal(briefing.relatedWork[0].evidenceReferences[0].source, 'teamwork-graph');
  assert.equal(briefing.relatedWork[1].source, 'teamwork-graph');
  assert.equal(briefing.coverage.teamworkGraph.state, 'complete');
  assert.equal(briefing.coverage.isPartial, false);
});

test('buildIssueBriefing stays available and reports unavailable Graph coverage after a Graph repository failure', async () => {
  const briefing = await buildIssueBriefing({
    issueContext,
    siteId: 'site-1',
    repositories: {
      issueRepository: { getForIssue: async () => ({
        issueContext: { ...issueContext, issueId: '204' },
        relatedWork: [], relatedWorkCount: 0, descriptionCharacterCount: 100,
        evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
      }) },
      teamworkGraphRepository: { findForIssue: async () => { throw new Error('Graph transport failed'); } },
    },
  });

  assert.equal(briefing.issueContext.issueKey, 'IDENT-204');
  assert.equal(briefing.coverage.teamworkGraph.state, 'unavailable');
  assert.equal(briefing.coverage.isPartial, true);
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
