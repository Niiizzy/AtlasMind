import test from 'node:test';
import assert from 'node:assert/strict';
import { IssueContext } from '../domain/models/IssueContext.js';
import { DecisionRecord } from '../domain/models/DecisionRecord.js';
import { EvidenceReference } from '../domain/models/EvidenceReference.js';
import { ContextBriefing } from '../domain/models/ContextBriefing.js';
import { RiskFinding } from '../domain/models/RiskFinding.js';
import { Recommendation } from '../domain/models/Recommendation.js';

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

test('ContextBriefing requires all user-facing sections', () => {
  assert.throws(() => new ContextBriefing({}), { code: 'INVALID_BRIEFING_DATA' });
  assert.throws(() => new ContextBriefing({
    issueContext: new IssueContext({ issueKey: 'IDENT-204' }),
    relatedWork: [], historicalDecisions: [], risks: [], recommendations: [],
  }), { code: 'INVALID_BRIEFING_DATA' });
});
