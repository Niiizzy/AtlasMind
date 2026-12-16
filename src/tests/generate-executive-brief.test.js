import test from 'node:test';
import assert from 'node:assert/strict';
import { generateExecutiveBrief } from '../application/use-cases/generateExecutiveBrief.js';
import { buildIssueBriefing } from '../application/use-cases/buildIssueBriefing.js';
import { ExecutiveBrief } from '../domain/models/ExecutiveBrief.js';
import { IssueContext } from '../domain/models/IssueContext.js';

const issueContext = new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' });

/** Minimal RiskSignal-shaped fixture for a single category/severity pair. */
const risk = (category, severity = 'HIGH') => ({ id: `risk-${category}`, category, severity, title: category, rationale: `${category} rationale` });
const recommendation = (title) => ({ id: 'rec-x', title, rationale: 'Do the thing.', evidenceReferences: [] });

test('falls back to safe values when the briefing has no derivable signal', () => {
  const brief = generateExecutiveBrief();

  assert.ok(brief instanceof ExecutiveBrief);
  assert.equal(brief.projectHealth, 'LOW RISK');
  assert.equal(brief.dependencyCount, 0);
  assert.equal(brief.historicalDecisionCount, 0);
  assert.equal(brief.scheduleStatus, 'UNKNOWN');
  assert.equal(brief.recommendedNextAction, 'No recommendation available');
});

test('counts related work and historical decisions from the existing outputs', () => {
  const brief = generateExecutiveBrief({
    issueContext: { dueDate: '2027-06-01' },
    relatedWork: [{ id: 'IDENT-1' }, { id: 'IDENT-2' }, { id: 'IDENT-3' }],
    historicalDecisions: [{ id: 'DEC-1' }],
    risks: [],
    recommendations: [recommendation('Review the linked delivery context before planning')],
  });

  assert.equal(brief.dependencyCount, 3);
  assert.equal(brief.historicalDecisionCount, 1);
  assert.equal(brief.projectHealth, 'LOW RISK');
  assert.equal(brief.scheduleStatus, 'ON TRACK');
  assert.equal(brief.recommendedNextAction, 'Review the linked delivery context before planning');
});

test('marks HIGH RISK for a blocking dependency', () => {
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: '2027-06-01' }, risks: [risk('blocked-work', 'HIGH')] }).projectHealth, 'HIGH RISK');
  // A blocking Teamwork Graph relationship is a blocking dependency even if it
  // did not surface as a blocked-work risk category.
  const graphBlocked = generateExecutiveBrief({
    issueContext: { dueDate: '2027-06-01' },
    relatedWork: [{ id: 'ATLAS-9', relationshipKind: 'BLOCKED_BY' }],
  });
  assert.equal(graphBlocked.projectHealth, 'HIGH RISK');
});

test('marks HIGH RISK for a critical (HIGH severity) risk', () => {
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: '2027-06-01' }, risks: [risk('coordination', 'HIGH')] }).projectHealth, 'HIGH RISK');
});

test('marks HIGH RISK when schedule intelligence indicates risk', () => {
  const brief = generateExecutiveBrief({ issueContext: { dueDate: '2026-12-01' }, risks: [risk('overdue', 'HIGH')] });
  assert.equal(brief.projectHealth, 'HIGH RISK');
  assert.equal(brief.scheduleStatus, 'AT RISK');
});

test('marks MEDIUM RISK for an unresolved dependency or a warning-level risk', () => {
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: '2027-06-01' }, risks: [risk('dependency', 'HIGH')] }).projectHealth, 'MEDIUM RISK');
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: '2027-06-01' }, risks: [risk('requirements', 'MEDIUM')] }).projectHealth, 'MEDIUM RISK');
});

test('derives NO DUE DATE, ON TRACK, and AT RISK schedule statuses', () => {
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: null } }).scheduleStatus, 'NO DUE DATE');
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: '2027-06-01' } }).scheduleStatus, 'ON TRACK');
  assert.equal(generateExecutiveBrief({ issueContext: { dueDate: '2026-12-01' }, risks: [risk('overdue', 'HIGH')] }).scheduleStatus, 'AT RISK');
  // No due-date property at all cannot be determined.
  assert.equal(generateExecutiveBrief({ issueContext: {} }).scheduleStatus, 'UNKNOWN');
});

test('uses the highest-priority existing recommendation as the next action', () => {
  const brief = generateExecutiveBrief({
    issueContext: { dueDate: '2027-06-01' },
    recommendations: [recommendation('Unblock dependent work'), recommendation('Recover overdue work')],
  });
  assert.equal(brief.recommendedNextAction, 'Unblock dependent work');
});

test('is deterministic for a given set of outputs', () => {
  const outputs = () => ({
    issueContext: { dueDate: '2026-12-01' },
    relatedWork: [{ id: 'IDENT-1' }],
    risks: [risk('blocked-work', 'HIGH'), risk('decision-gap', 'MEDIUM')],
    recommendations: [recommendation('Unblock dependent work')],
  });
  assert.deepEqual({ ...generateExecutiveBrief(outputs()) }, { ...generateExecutiveBrief(outputs()) });
});

test('integration: buildIssueBriefing embeds a HIGH RISK executive brief for blocked, overdue work', async () => {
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

  assert.ok(briefing.executiveBrief instanceof ExecutiveBrief);
  assert.equal(briefing.executiveBrief.projectHealth, 'HIGH RISK');
  assert.equal(briefing.executiveBrief.dependencyCount, 1);
  assert.equal(briefing.executiveBrief.historicalDecisionCount, 0);
  assert.equal(briefing.executiveBrief.scheduleStatus, 'AT RISK');
  // The next action is exactly the top Recommendation Intelligence v2 item.
  assert.equal(briefing.executiveBrief.recommendedNextAction, briefing.recommendations[0].title);
  assert.equal(briefing.executiveBrief.recommendedNextAction, 'Unblock dependent work');
});

test('integration: buildIssueBriefing embeds a LOW RISK, ON TRACK executive brief for healthy work', async () => {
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
  const briefing = await buildIssueBriefing({
    issueContext,
    siteId: 'site-1',
    repositories: {
      issueRepository: { getForIssue: async () => issueData },
      decisionRepository: { getById: async () => acceptedRecord },
      associationRepository: { search: async (query) => ({
        associations: query.selectorType === 'issue' && query.status === 'accepted' ? [association] : [],
        coverage: { isPartial: false },
      }) },
    },
  });

  assert.equal(briefing.risks.length, 0);
  assert.equal(briefing.executiveBrief.projectHealth, 'LOW RISK');
  assert.equal(briefing.executiveBrief.scheduleStatus, 'ON TRACK');
  assert.equal(briefing.executiveBrief.dependencyCount, 1);
  assert.equal(briefing.executiveBrief.historicalDecisionCount, 1);
});

test('integration: buildIssueBriefing reports NO DUE DATE when the issue has no due date', async () => {
  const briefing = await buildIssueBriefing({
    issueContext,
    repositories: { issueRepository: { getForIssue: async () => ({
      issueContext: { issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization', status: 'In Progress', dueDate: null },
      relatedWork: [], relatedWorkCount: 0, descriptionCharacterCount: 100,
      evidence: [{ id: 'JIRA-204', label: 'IDENT-204', sourceUrl: 'https://tenant.atlassian.net/browse/IDENT-204' }],
    }) } },
  });

  assert.equal(briefing.executiveBrief.scheduleStatus, 'NO DUE DATE');
});
