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
const NOW = '2026-12-14T12:00:00.000Z';
const SAFE_DUE_DATE = '2027-06-01';

test('returns no risks when the issue has sufficient requirements, accepted decisions, manageable completed work, and a healthy due date', () => {
  const risks = generateRiskSignals({
    relatedWork: work(2),
    relatedWorkCount: 2,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssueEvidence: [evidence('ATLAS-100')],
    currentIssue: { status: 'In Progress', dueDate: SAFE_DUE_DATE },
    now: NOW,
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
    currentIssue: { status: 'In Progress', dueDate: SAFE_DUE_DATE },
    now: NOW,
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

test('Rule A: a missing due date produces a LOW "No Due Date" signal', () => {
  const risks = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: null },
    now: NOW,
  });

  const missingDueDate = risks.find((risk) => risk.category === 'missing-due-date');
  assert.equal(missingDueDate.title, 'No Due Date');
  assert.equal(missingDueDate.severity, 'LOW');
});

test('Rule B: a past due date on incomplete work produces a HIGH "Overdue Work" signal', () => {
  const overdue = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: '2026-12-10' },
    now: NOW,
  });

  const overdueSignal = overdue.find((risk) => risk.category === 'overdue');
  assert.equal(overdueSignal.title, 'Overdue Work');
  assert.equal(overdueSignal.severity, 'HIGH');

  const completed = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'Done', dueDate: '2026-12-10' },
    now: NOW,
  });
  assert.equal(completed.some((risk) => risk.category === 'overdue'), false);
});

test('Rule C: a due date within 3 days on incomplete work produces a MEDIUM "Imminent Deadline" signal', () => {
  for (const dueDate of ['2026-12-14', '2026-12-16', '2026-12-17']) {
    const risks = generateRiskSignals({
      historicalDecisions: [acceptedDecision],
      descriptionCharacterCount: 100,
      currentIssue: { status: 'In Progress', dueDate },
      now: NOW,
    });
    const imminent = risks.find((risk) => risk.category === 'imminent-deadline');
    assert.equal(imminent.title, 'Imminent Deadline');
    assert.equal(imminent.severity, 'MEDIUM');
  }

  const beyondWindow = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: '2026-12-18' },
    now: NOW,
  });
  assert.equal(beyondWindow.some((risk) => risk.category === 'imminent-deadline'), false);
});

test('Rule D: a blocked issue due within 7 days produces a HIGH "Blocked Near Deadline" signal', () => {
  const risks = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'Blocked', dueDate: '2026-12-20' },
    now: NOW,
  });

  const blockedNearDeadline = risks.find((risk) => risk.category === 'blocked-near-deadline');
  assert.equal(blockedNearDeadline.title, 'Blocked Near Deadline');
  assert.equal(blockedNearDeadline.severity, 'HIGH');

  const notBlocked = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: '2026-12-20' },
    now: NOW,
  });
  assert.equal(notBlocked.some((risk) => risk.category === 'blocked-near-deadline'), false);

  const outsideWindow = generateRiskSignals({
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'Blocked', dueDate: '2026-12-25' },
    now: NOW,
  });
  assert.equal(outsideWindow.some((risk) => risk.category === 'blocked-near-deadline'), false);
});

test('Rule E: overdue related work produces a HIGH "Dependency Deadline Risk" signal', () => {
  const overdueDependency = {
    id: 'ATLAS-2', status: 'In Progress', dueDate: '2026-12-01', evidenceReferences: [evidence('ATLAS-2')],
  };
  const risks = generateRiskSignals({
    relatedWork: [overdueDependency],
    relatedWorkCount: 1,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: SAFE_DUE_DATE },
    now: NOW,
  });

  const dependencyDeadline = risks.find((risk) => risk.category === 'dependency-deadline');
  assert.equal(dependencyDeadline.title, 'Dependency Deadline Risk');
  assert.equal(dependencyDeadline.severity, 'HIGH');

  const notOverdue = generateRiskSignals({
    relatedWork: [{ ...overdueDependency, dueDate: '2027-01-01' }],
    relatedWorkCount: 1,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: SAFE_DUE_DATE },
    now: NOW,
  });
  assert.equal(notOverdue.some((risk) => risk.category === 'dependency-deadline'), false);

  const completedDependency = generateRiskSignals({
    relatedWork: [{ ...overdueDependency, status: 'Done' }],
    relatedWorkCount: 1,
    historicalDecisions: [acceptedDecision],
    descriptionCharacterCount: 100,
    currentIssue: { status: 'In Progress', dueDate: SAFE_DUE_DATE },
    now: NOW,
  });
  assert.equal(completedDependency.some((risk) => risk.category === 'dependency-deadline'), false);
});
