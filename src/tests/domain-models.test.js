import test from 'node:test';
import assert from 'node:assert/strict';
import { IssueContext } from '../domain/models/IssueContext.js';
import { DecisionRecord } from '../domain/models/DecisionRecord.js';
import { EvidenceReference } from '../domain/models/EvidenceReference.js';
import { ContextBriefing } from '../domain/models/ContextBriefing.js';
import { RiskFinding } from '../domain/models/RiskFinding.js';
import { RiskSignal } from '../domain/models/RiskSignal.js';
import { Recommendation } from '../domain/models/Recommendation.js';
import { ExecutiveBrief } from '../domain/models/ExecutiveBrief.js';
import { BRIEFING_LIMITS } from '../shared/briefing-limits.js';

test('IssueContext validates and retains the current Jira identity', () => {
  const context = new IssueContext({ issueKey: 'IDENT-204', projectKey: 'IDENT', projectName: 'Identity Modernization' });
  assert.equal(context.issueKey, 'IDENT-204');
  assert.throws(() => new IssueContext({ issueKey: 'bad-key' }), { code: 'INVALID_ISSUE_CONTEXT' });
  assert.throws(() => new IssueContext(), { code: 'INVALID_ISSUE_CONTEXT' });
});

test('DecisionRecord requires a supported status and evidence references', () => {
  const decision = new DecisionRecord({
    id: 'ADR-14', title: 'Authentication standard', decision: 'Use centralized authentication',
    status: 'accepted', evidenceReferences: [],
  });
  assert.equal(decision.status, 'accepted');
  assert.throws(() => new DecisionRecord({ id: 'ADR-15', title: 'A decision', decision: 'Do it', status: 'unknown' }));
  assert.throws(() => new DecisionRecord({ id: 'ADR-16', title: 'A decision', decision: 'Do it', evidenceReferences: 'not-a-list' }));
});

test('EvidenceReference accepts only web URLs', () => {
  assert.equal(new EvidenceReference({ id: 'E-1', label: 'ADR-14', sourceUrl: 'https://example.atlassian.net/wiki/ADR-14' }).id, 'E-1');
  assert.throws(() => new EvidenceReference({ id: 'E-2', label: 'Bad source', sourceUrl: 'javascript:alert(1)' }));
  assert.throws(() => new EvidenceReference({ id: 'E-3', label: 'Missing URL' }));
  assert.throws(() => new EvidenceReference({ sourceUrl: 'https://example.atlassian.net' }));
});

test('RiskFinding and Recommendation keep evidence-backed rationale', () => {
  assert.equal(new RiskFinding({ id: 'RISK-1', title: 'Approval delay', severity: 'high', rationale: 'Approvals are outstanding.' }).severity, 'high');
  assert.equal(new Recommendation({ id: 'REC-1', title: 'Engage IAM', rationale: 'Approval is outstanding.' }).title, 'Engage IAM');
  assert.throws(() => new RiskFinding({ id: 'RISK-2', title: 'Unknown severity', severity: 'critical', rationale: 'Unsupported.' }));
  assert.throws(() => new RiskFinding({ id: 'RISK-3', title: 'Bad evidence', rationale: 'Evidence must be a list.', evidenceReferences: {} }));
  assert.throws(() => new Recommendation({ id: 'REC-2', title: 'Bad evidence', rationale: 'Evidence must be a list.', evidenceReferences: {} }));
});

test('RiskSignal validates its closed categories, uppercase severities, and bounded evidence', () => {
  const evidence = new EvidenceReference({ id: 'E-1', label: 'ATM-1', sourceUrl: 'https://tenant.atlassian.net/browse/ATM-1' });
  const risk = new RiskSignal({
    id: 'risk-dependency', category: 'dependency', severity: 'HIGH',
    title: 'Dependency Risk', rationale: 'Two linked items are unfinished.', evidence: [evidence],
  });
  assert.equal(risk.severity, 'HIGH');
  assert.equal(risk.evidence[0].id, 'E-1');
  assert.throws(() => new RiskSignal({
    id: 'risk-x', category: 'unknown', severity: 'HIGH', title: 'Risk', rationale: 'Bad category.',
  }), { code: 'INVALID_RISK_SIGNAL' });
  assert.throws(() => new RiskSignal({
    id: 'risk-x', category: 'dependency', severity: 'high', title: 'Risk', rationale: 'Bad severity.',
  }), { code: 'INVALID_RISK_SIGNAL' });
  assert.throws(() => new RiskSignal({
    id: 'risk-x', category: 'dependency', severity: 'HIGH', title: 'Risk', rationale: 'Too much evidence.',
    evidence: Array.from({ length: BRIEFING_LIMITS.evidencePerRiskSignal + 1 }, (_, index) => new EvidenceReference({
      id: `E-${index}`, label: `E-${index}`, sourceUrl: `https://tenant.atlassian.net/browse/ATM-${index}`,
    })),
  }), { code: 'INVALID_RISK_SIGNAL' });
});

test('ContextBriefing requires all user-facing sections', () => {
  assert.throws(() => new ContextBriefing({}), { code: 'INVALID_BRIEFING_DATA' });
  assert.throws(() => new ContextBriefing({
    issueContext: new IssueContext({ issueKey: 'IDENT-204' }),
    relatedWork: [], historicalDecisions: [], risks: [], recommendations: [],
  }), { code: 'INVALID_BRIEFING_DATA' });
});

test('ContextBriefing rejects response arrays and strings above the declared bounds', () => {
  const issue = new IssueContext({ issueKey: 'IDENT-204' });
  const common = {
    issueContext: issue,
    historicalDecisions: [],
    risks: [],
    recommendations: [],
    evidence: [],
  };
  assert.throws(() => new ContextBriefing({
    ...common,
    relatedWork: Array.from({ length: BRIEFING_LIMITS.relatedWork + 1 }, (_, index) => ({ id: `I-${index}` })),
  }), { code: 'INVALID_BRIEFING_DATA' });
  assert.throws(() => new ContextBriefing({
    ...common,
    relatedWork: [],
    issueContext: { ...issue, summary: 'x'.repeat(BRIEFING_LIMITS.textCharacters + 1) },
  }), { code: 'INVALID_BRIEFING_DATA' });
  assert.throws(() => new ContextBriefing({
    ...common,
    relatedWork: [],
    recommendations: Array.from({ length: BRIEFING_LIMITS.recommendations + 1 }, (_, index) => ({ id: `REC-${index}` })),
  }), { code: 'INVALID_BRIEFING_DATA' });
  assert.throws(() => new ContextBriefing({
    ...common,
    relatedWork: [],
    evidence: Array.from({ length: BRIEFING_LIMITS.evidenceReferences + 1 }, (_, index) => ({ id: `E-${index}` })),
  }), { code: 'INVALID_BRIEFING_DATA' });
  assert.throws(() => new ContextBriefing({
    ...common,
    relatedWork: [],
    risks: Array.from({ length: BRIEFING_LIMITS.riskSignals + 1 }, (_, index) => new RiskSignal({
      id: `risk-${index}`, category: 'dependency', severity: 'HIGH', title: 'Risk', rationale: 'Bounded risk.',
    })),
  }), { code: 'INVALID_BRIEFING_DATA' });
});

test('ContextBriefing rejects a serialized response above the byte budget', () => {
  const makeEvidence = (index) => new EvidenceReference({
    id: `E-${index}`,
    label: 'L'.repeat(BRIEFING_LIMITS.textCharacters),
    sourceUrl: `https://example.atlassian.net/${'p'.repeat(BRIEFING_LIMITS.evidenceUrlCharacters - 32)}`,
    sourceType: 'S'.repeat(BRIEFING_LIMITS.textCharacters),
    summary: 'M'.repeat(BRIEFING_LIMITS.textCharacters),
    relationship: 'R'.repeat(BRIEFING_LIMITS.textCharacters),
  });
  const issue = new IssueContext({ issueKey: 'IDENT-204' });

  assert.throws(() => new ContextBriefing({
    issueContext: issue,
    relatedWork: Array.from({ length: BRIEFING_LIMITS.relatedWork }, (_, index) => ({
      id: `IDENT-${index}`,
      title: 'T'.repeat(BRIEFING_LIMITS.textCharacters),
      status: 'O'.repeat(BRIEFING_LIMITS.textCharacters),
      relationship: 'B'.repeat(BRIEFING_LIMITS.textCharacters),
      summary: 'U'.repeat(BRIEFING_LIMITS.textCharacters),
      evidenceReferences: [makeEvidence(index)],
    })),
    historicalDecisions: [],
    risks: [],
    recommendations: Array.from({ length: BRIEFING_LIMITS.recommendations }, (_, index) => ({
      id: `REC-${index}`,
      title: 'T'.repeat(BRIEFING_LIMITS.textCharacters),
      rationale: 'R'.repeat(BRIEFING_LIMITS.textCharacters),
      evidenceReferences: Array.from({ length: BRIEFING_LIMITS.evidencePerRecommendation }, (_, evidenceIndex) => makeEvidence(index * 10 + evidenceIndex)),
    })),
    evidence: Array.from({ length: BRIEFING_LIMITS.evidenceReferences }, (_, index) => makeEvidence(index + 100)),
  }), { code: 'INVALID_BRIEFING_DATA' });
});

test('ExecutiveBrief validates its health, schedule, counts, and next action', () => {
  const brief = new ExecutiveBrief({
    projectHealth: 'HIGH RISK',
    dependencyCount: 2,
    historicalDecisionCount: 1,
    scheduleStatus: 'AT RISK',
    recommendedNextAction: 'Unblock dependent work',
  });
  assert.equal(brief.projectHealth, 'HIGH RISK');
  assert.equal(brief.dependencyCount, 2);
  assert.equal(brief.scheduleStatus, 'AT RISK');

  assert.throws(() => new ExecutiveBrief({ projectHealth: 'UNKNOWN', scheduleStatus: 'ON TRACK', recommendedNextAction: 'Do it' }), { code: 'INVALID_EXECUTIVE_BRIEF' });
  assert.throws(() => new ExecutiveBrief({ projectHealth: 'LOW RISK', scheduleStatus: 'SOON', recommendedNextAction: 'Do it' }), { code: 'INVALID_EXECUTIVE_BRIEF' });
  assert.throws(() => new ExecutiveBrief({ projectHealth: 'LOW RISK', scheduleStatus: 'ON TRACK', dependencyCount: -1, recommendedNextAction: 'Do it' }), { code: 'INVALID_EXECUTIVE_BRIEF' });
  assert.throws(() => new ExecutiveBrief({ projectHealth: 'LOW RISK', scheduleStatus: 'ON TRACK', historicalDecisionCount: 1.5, recommendedNextAction: 'Do it' }), { code: 'INVALID_EXECUTIVE_BRIEF' });
  assert.throws(() => new ExecutiveBrief({ projectHealth: 'LOW RISK', scheduleStatus: 'ON TRACK', recommendedNextAction: '   ' }), { code: 'INVALID_EXECUTIVE_BRIEF' });
});

test('ContextBriefing accepts a valid executive brief and rejects a malformed one', () => {
  const common = {
    issueContext: new IssueContext({ issueKey: 'IDENT-204' }),
    relatedWork: [],
    historicalDecisions: [],
    risks: [],
    recommendations: [],
    evidence: [],
  };
  const brief = new ExecutiveBrief({
    projectHealth: 'LOW RISK', scheduleStatus: 'ON TRACK', recommendedNextAction: 'Review the linked delivery context before planning',
  });
  const briefing = new ContextBriefing({ ...common, executiveBrief: brief });
  assert.equal(briefing.executiveBrief, brief);

  assert.throws(() => new ContextBriefing({ ...common, executiveBrief: { projectHealth: 'LOW RISK' } }), { code: 'INVALID_BRIEFING_DATA' });
});
