import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRiskSignals } from '../application/use-cases/generateRiskSignals.js';

const evidence = (id) => ({
  id,
  label: id,
  sourceUrl: `https://tenant.atlassian.net/browse/${id}`,
  sourceType: 'Jira issue',
});

function work(count, status = 'Done') {
  return Array.from({ length: count }, (_, index) => ({
    id: `ATLAS-${index + 1}`,
    status,
    evidenceReferences: [evidence(`ATLAS-${index + 1}`)],
  }));
}

const acceptedDecision = { id: 'DEC-1', status: 'accepted', evidenceReferences: [] };

test('returns no risks when the issue has sufficient requirements, accepted decisions, and manageable completed work', () => {
  const risks = generateRiskSignals({
    relatedWork: work(2),
    relatedWorkCount: 2,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssueEvidence: [evidence('ATLAS-100')],
  });

  assert.deepEqual(risks, []);
});

test('creates high dependency risk for three or more linked items with at least two unfinished', () => {
  const risks = generateRiskSignals({
    relatedWork: [...work(2, 'In Progress'), ...work(1)],
    relatedWorkCount: 3,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
  });

  assert.equal(risks[0].title, 'Dependency Risk');
  assert.equal(risks[0].severity, 'HIGH');
  assert.equal(risks[0].category, 'dependency');
});

test('creates high blocked-work risk for Blocked and On Hold statuses', () => {
  const risks = generateRiskSignals({
    relatedWork: [{ ...work(1)[0], status: 'Blocked' }, { ...work(1)[0], id: 'ATLAS-2', status: 'On Hold' }],
    relatedWorkCount: 2,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
  });

  assert.equal(risks[0].title, 'Blocked Dependency');
  assert.equal(risks[0].severity, 'HIGH');
  assert.match(risks[0].rationale, /2 linked Jira work items/);
});

test('uses Teamwork Graph blocking relationships as evidence for Blocked Dependency risk', () => {
  const graphEvidence = { ...evidence('ATLAS-2'), source: 'teamwork-graph' };
  const risks = generateRiskSignals({
    relatedWork: [{
      id: 'ATLAS-2', title: 'Blocking issue', status: 'In Progress', relationship: 'Blocked by this issue',
      relationshipKind: 'BLOCKED_BY', source: 'teamwork-graph', evidenceReferences: [graphEvidence],
    }],
    relatedWorkCount: 1,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
  });

  assert.equal(risks[0].title, 'Blocked Dependency');
  assert.match(risks[0].rationale, /Teamwork Graph/);
  assert.equal(risks[0].evidence[0].source, 'teamwork-graph');
});

test('does not count Graph-only work with unknown status as unfinished dependency evidence', () => {
  const graphWork = Array.from({ length: 3 }, (_, index) => ({
    id: `ATLAS-${index + 1}`,
    title: 'Graph-discovered work',
    status: '',
    source: 'teamwork-graph',
    evidenceReferences: [evidence(`ATLAS-${index + 1}`)],
  }));
  const risks = generateRiskSignals({
    relatedWork: graphWork,
    relatedWorkCount: graphWork.length,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
  });

  assert.equal(risks.some((risk) => risk.category === 'dependency'), false);
});

test('creates a medium decision-gap risk when no accepted decisions exist', () => {
  const risks = generateRiskSignals({
    relatedWork: work(1),
    relatedWorkCount: 1,
    historicalDecisions: [{ id: 'DEC-2', status: 'rejected' }],
    descriptionCharacterCount: 100,
  });

  assert.equal(risks[0].title, 'Decision Gap');
  assert.equal(risks[0].severity, 'MEDIUM');
});

test('does not claim a decision gap when historical-decision search coverage is partial', () => {
  const risks = generateRiskSignals({
    relatedWork: work(1),
    relatedWorkCount: 1,
    historicalDecisions: [],
    historicalDecisionCoverage: { isPartial: true, state: 'partial' },
    descriptionCharacterCount: 100,
  });

  assert.equal(risks.some((risk) => risk.category === 'decision-gap'), false);
});

test('creates a medium requirements risk when description is absent or shorter than 100 characters', () => {
  for (const descriptionCharacterCount of [undefined, 0, 99]) {
    const risks = generateRiskSignals({
      relatedWork: work(1),
      relatedWorkCount: 1,
      historicalDecisions: [acceptedDecision],
      descriptionCharacterCount,
    });
    assert.equal(risks[0].title, 'Requirements Ambiguity');
    assert.equal(risks[0].severity, 'MEDIUM');
  }
});

test('creates high coordination risk when linked work exceeds ten', () => {
  const risks = generateRiskSignals({
    relatedWork: work(10),
    relatedWorkCount: 11,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
  });

  assert.equal(risks[0].title, 'Coordination Complexity');
  assert.equal(risks[0].severity, 'HIGH');
});

test('returns multiple simultaneous risks in deterministic rule order with bounded Jira evidence', () => {
  const risks = generateRiskSignals({
    relatedWork: [
      { ...work(1, 'Blocked')[0], status: 'Blocked' },
      ...work(10, 'In Progress'),
    ],
    relatedWorkCount: 11,
    historicalDecisions: [],
    descriptionCharacterCount: 20,
    currentIssueEvidence: [evidence('ATLAS-100')],
  });

  assert.deepEqual(risks.map((risk) => risk.title), [
    'Dependency Risk',
    'Blocked Dependency',
    'Decision Gap',
    'Requirements Ambiguity',
    'Coordination Complexity',
  ]);
  assert.ok(risks.every((risk) => risk.evidence.length <= 3));
  assert.ok(risks.every((risk) => risk.rationale.length > 0));
});
