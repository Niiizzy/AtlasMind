import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRecommendations } from '../application/use-cases/generateRecommendations.js';
import { generateRiskSignals } from '../application/use-cases/generateRiskSignals.js';
import { BRIEFING_LIMITS } from '../shared/briefing-limits.js';

const evidence = (id, source = 'jira') => ({
  id,
  label: id,
  sourceUrl: `https://tenant.atlassian.net/browse/${id}`,
  source,
  sourceType: 'Jira issue',
});

/** Minimal RiskSignal-shaped fixture for a single category. */
const risk = (category, { severity = 'HIGH', rationale = `${category} rationale`, refs } = {}) => ({
  id: `risk-${category}`,
  category,
  severity,
  title: category,
  rationale,
  evidence: refs ?? [evidence(`E-${category}`)],
});

const NOW = '2026-12-14T12:00:00.000Z';

test('returns no recommendations when there are no signals and no evidence', () => {
  assert.deepEqual(generateRecommendations(), []);
  assert.deepEqual(generateRecommendations({ risks: [risk('overdue', { refs: [] })] }), []);
});

test('ignores risk fixtures without a recognised category', () => {
  assert.deepEqual(generateRecommendations({ risks: [{ id: 'RISK-IAM-APPROVAL', title: 'IAM approvals delayed launch' }] }), []);
});

test('orders recommendations by the required priority: blocked, overdue, dependency, requirements, decision gap', () => {
  const recommendations = generateRecommendations({
    risks: [
      risk('requirements', { severity: 'MEDIUM' }),
      risk('decision-gap', { severity: 'MEDIUM' }),
      risk('dependency'),
      risk('overdue'),
      risk('blocked-work'),
    ],
  });

  assert.deepEqual(recommendations.map((recommendation) => recommendation.id), [
    'rec-unblock-dependent-work',
    'rec-recover-overdue-work',
    'rec-resolve-linked-dependencies',
    'rec-clarify-requirements',
    'rec-close-decision-gap',
  ]);
});

test('a missing due date is the lowest-priority tier and is dropped first when the budget is full', () => {
  const recommendations = generateRecommendations({
    risks: [
      risk('missing-due-date', { severity: 'LOW' }),
      risk('decision-gap', { severity: 'MEDIUM' }),
      risk('requirements', { severity: 'MEDIUM' }),
      risk('dependency'),
      risk('overdue'),
      risk('blocked-work'),
    ],
  });

  // Six tiers compete for a five-slot budget; the missing due date ranks last
  // and is the one signal that does not make the cut.
  assert.deepEqual(recommendations.map((recommendation) => recommendation.id), [
    'rec-unblock-dependent-work',
    'rec-recover-overdue-work',
    'rec-resolve-linked-dependencies',
    'rec-clarify-requirements',
    'rec-close-decision-gap',
  ]);
  assert.equal(recommendations.length, BRIEFING_LIMITS.recommendations);
});

test('a LOW missing due date never outranks a MEDIUM requirements gap (ATM-2 case)', () => {
  const recommendations = generateRecommendations({
    risks: [
      risk('missing-due-date', { severity: 'LOW', rationale: 'No due date is set.' }),
      risk('requirements', { severity: 'MEDIUM', rationale: 'The description is too thin to plan.' }),
    ],
  });

  assert.deepEqual(recommendations.map((recommendation) => recommendation.id), [
    'rec-clarify-requirements',
    'rec-set-due-date',
  ]);
  assert.equal(recommendations[0].priority, 'medium');
  assert.equal(recommendations[1].priority, 'low');
});

test('keeps the six-tier priority ordering even when severities are inverted', () => {
  // Severity labels a recommendation but must never reorder categories: a
  // LOW-severity dependency still outranks a HIGH-severity missing due date.
  const recommendations = generateRecommendations({
    risks: [
      risk('missing-due-date', { severity: 'HIGH' }),
      risk('dependency', { severity: 'LOW' }),
    ],
  });

  assert.deepEqual(recommendations.map((recommendation) => recommendation.id), [
    'rec-resolve-linked-dependencies',
    'rec-set-due-date',
  ]);
  assert.equal(recommendations[0].priority, 'low');
  assert.equal(recommendations[1].priority, 'high');
});

test('blocked work produces an evidence-backed unblock recommendation', () => {
  const [recommendation] = generateRecommendations({
    risks: [risk('blocked-work', { rationale: '2 linked Jira work items are marked Blocked or On Hold.' })],
  });

  assert.equal(recommendation.id, 'rec-unblock-dependent-work');
  assert.equal(recommendation.title, 'Unblock dependent work');
  assert.equal(recommendation.priority, 'high');
  assert.equal(recommendation.ownerTeam, 'Delivery team');
  assert.match(recommendation.rationale, /2 linked Jira work items are marked Blocked or On Hold\./);
  assert.equal(recommendation.evidenceReferences.length, 1);
  assert.equal(recommendation.evidenceReferences[0].id, 'E-blocked-work');
});

test('overdue work produces an overdue recovery recommendation', () => {
  const [recommendation] = generateRecommendations({ risks: [risk('overdue')] });
  assert.equal(recommendation.id, 'rec-recover-overdue-work');
  assert.equal(recommendation.priority, 'high');
});

test('a missing due date produces a low-priority scheduling recommendation', () => {
  const [recommendation] = generateRecommendations({ risks: [risk('missing-due-date', { severity: 'LOW' })] });
  assert.equal(recommendation.id, 'rec-set-due-date');
  assert.equal(recommendation.priority, 'low');
  assert.equal(recommendation.ownerTeam, 'Delivery lead');
});

test('unresolved dependencies produce a dependency recommendation', () => {
  const [recommendation] = generateRecommendations({ risks: [risk('dependency')] });
  assert.equal(recommendation.id, 'rec-resolve-linked-dependencies');
});

test('a decision gap produces a decision recommendation', () => {
  const [recommendation] = generateRecommendations({ risks: [risk('decision-gap', { severity: 'MEDIUM' })] });
  assert.equal(recommendation.id, 'rec-close-decision-gap');
  assert.equal(recommendation.priority, 'medium');
  assert.equal(recommendation.ownerTeam, 'Decision owners');
});

test('falls back to related-work evidence when a signal carries none', () => {
  const recommendations = generateRecommendations({
    risks: [risk('dependency', { refs: [] })],
    relatedWork: [{ id: 'IDENT-118', evidenceReferences: [evidence('E-118')] }],
  });

  assert.equal(recommendations[0].id, 'rec-resolve-linked-dependencies');
  assert.equal(recommendations[0].evidenceReferences[0].id, 'E-118');
});

test('every recommendation cites a reason and references supporting evidence', () => {
  const recommendations = generateRecommendations({
    risks: [
      risk('blocked-work'), risk('overdue'), risk('missing-due-date'), risk('dependency'),
      risk('decision-gap'), risk('imminent-deadline'), risk('requirements'), risk('coordination'),
    ],
  });

  assert.ok(recommendations.length > 0);
  for (const recommendation of recommendations) {
    assert.ok(recommendation.rationale.length > 0);
    assert.ok(recommendation.evidenceReferences.length > 0);
    assert.ok(recommendation.evidenceReferences.length <= BRIEFING_LIMITS.evidencePerRecommendation);
  }
});

test('never exceeds the recommendation budget and it holds all five priority signals', () => {
  const recommendations = generateRecommendations({
    risks: [
      'blocked-work', 'blocked-near-deadline', 'overdue', 'missing-due-date', 'dependency',
      'dependency-deadline', 'decision-gap', 'imminent-deadline', 'requirements', 'coordination',
    ].map((category) => risk(category)),
  });

  assert.equal(BRIEFING_LIMITS.recommendations, 5);
  assert.equal(recommendations.length, BRIEFING_LIMITS.recommendations);
});

test('is deterministic for a given briefing', () => {
  const briefing = () => ({
    risks: [risk('blocked-work'), risk('overdue'), risk('decision-gap', { severity: 'MEDIUM' })],
    relatedWork: [{ id: 'IDENT-118', evidenceReferences: [evidence('E-118')] }],
    historicalDecisions: [{ id: 'DEC-1', evidenceReferences: [evidence('E-DEC-1')] }],
  });

  assert.deepEqual(generateRecommendations(briefing()), generateRecommendations(briefing()));
});

test('falls back to a context review only when no specific signal fired', () => {
  const recommendations = generateRecommendations({
    relatedWork: [{ id: 'IDENT-118', evidenceReferences: [evidence('E-118')] }],
  });

  assert.deepEqual(recommendations.map((recommendation) => recommendation.id), ['rec-review-linked-context']);
  assert.equal(recommendations[0].evidenceReferences[0].id, 'E-118');

  const withSignal = generateRecommendations({
    risks: [risk('overdue')],
    relatedWork: [{ id: 'IDENT-118', evidenceReferences: [evidence('E-118')] }],
  });
  assert.equal(withSignal.some((recommendation) => recommendation.id === 'rec-review-linked-context'), false);
});

test('end to end: Graph, schedule, and decision signals combine into prioritized recommendations', () => {
  const risks = generateRiskSignals({
    relatedWork: [{
      id: 'ATLAS-9', title: 'Blocking issue', status: 'In Progress', relationship: 'Blocked by this issue',
      relationshipKind: 'BLOCKED_BY', source: 'teamwork-graph', evidenceReferences: [evidence('ATLAS-9', 'teamwork-graph')],
    }],
    relatedWorkCount: 1,
    historicalDecisions: [],
    historicalDecisionCoverage: { isPartial: false, state: 'complete' },
    descriptionCharacterCount: 100,
    currentIssueEvidence: [evidence('ATLAS-100')],
    currentIssue: { status: 'In Progress', dueDate: '2026-12-01' },
    now: NOW,
  });

  const recommendations = generateRecommendations({ risks });

  assert.deepEqual(recommendations.map((recommendation) => recommendation.id), [
    'rec-unblock-dependent-work',
    'rec-recover-overdue-work',
    'rec-close-decision-gap',
  ]);
  assert.equal(recommendations[0].evidenceReferences[0].source, 'teamwork-graph');
});
